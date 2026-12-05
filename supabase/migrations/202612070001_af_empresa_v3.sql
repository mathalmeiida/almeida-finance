-- ============================================================
-- Almeida Empresas — financeiro v3
-- 1. Cliente/fornecedor (contraparte) em cada lançamento.
-- 2. Séries: contas recorrentes (mensais) e parcelamentos ligados por serie_id.
-- 3. Exclusão das parcelas futuras de uma série, em uma ação, com auditoria.
-- 4. Reserva de caixa (%) da empresa, usada no "Pode gastar hoje".
-- Incremental sobre 202612010001 (v2), 202612020001 (estornos) e 202612030002 (metas).
-- Aplicar SOMENTE no DEV (gxfcfpdwyjqcrfssxgbi) até a validação completa.
-- Idempotente. Não altera dados existentes (colunas novas são opcionais).
-- Rollback: supabase/rollback/202612070001_rollback_af_empresa_v3.sql
-- ============================================================
BEGIN;

ALTER TABLE public.af_empresas
  ADD COLUMN IF NOT EXISTS reserva_pct smallint NOT NULL DEFAULT 20;

ALTER TABLE public.af_empresa_lancamentos
  ADD COLUMN IF NOT EXISTS contraparte text,
  ADD COLUMN IF NOT EXISTS serie_id uuid,
  ADD COLUMN IF NOT EXISTS parcela smallint,
  ADD COLUMN IF NOT EXISTS parcelas smallint;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_empresas_reserva_ck') THEN
    ALTER TABLE public.af_empresas ADD CONSTRAINT af_empresas_reserva_ck CHECK (reserva_pct BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_lanc_contraparte_ck') THEN
    ALTER TABLE public.af_empresa_lancamentos ADD CONSTRAINT af_emp_lanc_contraparte_ck CHECK (contraparte IS NULL OR length(trim(contraparte)) BETWEEN 1 AND 80);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_lanc_serie_ck') THEN
    ALTER TABLE public.af_empresa_lancamentos ADD CONSTRAINT af_emp_lanc_serie_ck CHECK (
      (serie_id IS NULL AND parcela IS NULL AND parcelas IS NULL)
      OR (serie_id IS NOT NULL AND parcela IS NOT NULL AND parcelas IS NOT NULL
          AND parcelas BETWEEN 2 AND 60 AND parcela BETWEEN 1 AND parcelas));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS af_emp_lanc_serie ON public.af_empresa_lancamentos(empresa_id, serie_id) WHERE serie_id IS NOT NULL AND excluido_em IS NULL;

-- Colunas novas: inserção com série e contraparte; edição só da contraparte.
GRANT INSERT (contraparte, serie_id, parcela, parcelas) ON public.af_empresa_lancamentos TO authenticated;
GRANT UPDATE (contraparte) ON public.af_empresa_lancamentos TO authenticated;

-- Trava de edição (v2) + série imutável depois de criada.
CREATE OR REPLACE FUNCTION public.af_emp_lanc_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Lançamento excluído não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  NEW.id := OLD.id;
  NEW.empresa_id := OLD.empresa_id;
  NEW.criado_por := OLD.criado_por;
  NEW.criado_em := OLD.criado_em;
  NEW.serie_id := OLD.serie_id;
  NEW.parcela := OLD.parcela;
  NEW.parcelas := OLD.parcelas;
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.valor_realizado_centavos := OLD.valor_realizado_centavos;
    NEW.excluido_em := OLD.excluido_em;
    NEW.excluido_por := OLD.excluido_por;
    IF NEW.valor_centavos < OLD.valor_realizado_centavos THEN
      RAISE EXCEPTION 'O valor não pode ficar abaixo do que já foi pago ou recebido' USING ERRCODE = '22023';
    END IF;
    IF OLD.valor_realizado_centavos > 0 AND (NEW.situacao <> OLD.situacao OR NEW.tipo <> OLD.tipo) THEN
      RAISE EXCEPTION 'Conta com pagamentos registrados: registre o restante como pagamento para quitar' USING ERRCODE = '22023';
    END IF;
    NEW.atualizado_por := auth.uid();
    NEW.atualizado_em := now();
  END IF;
  RETURN NEW;
END $$;

-- Exclui (logicamente) a conta informada e as seguintes da mesma série que
-- ainda não têm pagamento. Parcelas pagas ou com pagamento parcial ficam.
CREATE OR REPLACE FUNCTION public.af_empresa_excluir_serie(p_id uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l record;
  v_total integer;
BEGIN
  SELECT id, empresa_id, serie_id, coalesce(vencimento, data) AS ref INTO l
    FROM public.af_empresa_lancamentos WHERE id = p_id AND excluido_em IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(public.af_empresa_papel_interno(l.empresa_id), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Somente titular ou administrador exclui lançamentos' USING ERRCODE = '42501';
  END IF;
  IF l.serie_id IS NULL THEN
    RAISE EXCEPTION 'Este lançamento não faz parte de uma série' USING ERRCODE = '22023';
  END IF;
  -- Trava a série inteira na mesma ordem (id) para não disputar com pagamentos.
  PERFORM 1 FROM public.af_empresa_lancamentos
    WHERE empresa_id = l.empresa_id AND serie_id = l.serie_id AND excluido_em IS NULL
    ORDER BY id FOR UPDATE;
  UPDATE public.af_empresa_lancamentos x SET excluido_em = now(), excluido_por = auth.uid()
   WHERE x.empresa_id = l.empresa_id AND x.serie_id = l.serie_id AND x.excluido_em IS NULL
     AND coalesce(x.vencimento, x.data) >= l.ref
     AND x.valor_realizado_centavos = 0
     AND NOT EXISTS (SELECT 1 FROM public.af_empresa_movimentos m WHERE m.lancamento_id = x.id AND NOT m.estornado);
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END $$;

-- Configuração lida por qualquer participante ativo (v2 + reserva).
CREATE OR REPLACE FUNCTION public.af_empresa_fin_config(p_empresa uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_papel text := public.af_empresa_papel_interno(p_empresa);
  e record;
BEGIN
  IF v_papel IS NULL THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  SELECT saldo_inicial_centavos, saldo_inicial_data, reserva_pct INTO e FROM public.af_empresas WHERE id = p_empresa;
  RETURN jsonb_build_object('papel', v_papel, 'saldo_inicial_centavos', e.saldo_inicial_centavos, 'saldo_inicial_data', e.saldo_inicial_data, 'reserva_pct', e.reserva_pct);
END $$;

CREATE OR REPLACE FUNCTION public.af_empresa_definir_reserva(p_empresa uuid, p_pct integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_pct IS NULL OR p_pct < 0 OR p_pct > 100 THEN
    RAISE EXCEPTION 'Informe uma reserva entre 0%% e 100%%' USING ERRCODE = '22023';
  END IF;
  UPDATE public.af_empresas SET reserva_pct = p_pct WHERE id = p_empresa AND ativo;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'editou', auth.uid(), jsonb_build_object('descricao', 'Reserva de caixa: ' || p_pct || '%'));
END $$;

REVOKE ALL ON FUNCTION public.af_emp_lanc_guarda() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.af_empresa_excluir_serie(uuid), public.af_empresa_fin_config(uuid), public.af_empresa_definir_reserva(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_empresa_excluir_serie(uuid), public.af_empresa_fin_config(uuid), public.af_empresa_definir_reserva(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

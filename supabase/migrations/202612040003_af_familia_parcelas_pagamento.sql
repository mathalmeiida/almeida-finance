-- Almeida Família — parcela compartilhada de cartão só vira "realizada" quando a
-- fatura pessoal da competência é efetivamente paga (faturas_cartao.pago).
-- Chegar ao vencimento não quita: a parcela segue prevista (ou vencida) até a confirmação.
-- Aplicar depois de 202612040002. Idempotente. Parcelas já compartilhadas sem competência
-- continuam previstas; basta compartilhar a compra de novo para passarem a acompanhar a fatura.
BEGIN;

ALTER TABLE public.af_familia_lancamentos ADD COLUMN IF NOT EXISTS origem_competencia text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_fam_lanc_competencia_ck') THEN
    ALTER TABLE public.af_familia_lancamentos ADD CONSTRAINT af_fam_lanc_competencia_ck
      CHECK (origem_competencia IS NULL OR origem_competencia ~ '^\d{4}-(0[1-9]|1[0-2])$');
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS af_fam_lanc_competencia_idx ON public.af_familia_lancamentos (origem_competencia) WHERE origem_competencia IS NOT NULL;

CREATE OR REPLACE FUNCTION public.af_familia_compartilhar(p_group uuid, p_tipo text, p_origem uuid, p_ocultar boolean DEFAULT false, p_parcelas jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_desc text; v_valor numeric; v_data date; v_tipo text; v_cat text := 'outros'; v_id uuid; v_centavos bigint; v_np int := 1; v_soma bigint; v_e jsonb; v_i int := 0; v_venc date; v_val bigint;
  v_cartao uuid; v_comp text; v_paga boolean;
BEGIN
  IF v_uid IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_tipo = 'despesa' THEN
    SELECT d.descricao, d.valor, d.data::date INTO v_desc, v_valor, v_data FROM public.despesas d WHERE d.id = p_origem AND d.usuario_id = v_uid;
    v_tipo := 'despesa';
  ELSIF p_tipo = 'receita' THEN
    SELECT r.descricao, r.valor, r.data::date INTO v_desc, v_valor, v_data FROM public.receitas r WHERE r.id = p_origem AND r.usuario_id = v_uid;
    v_tipo := 'receita';
  ELSIF p_tipo = 'compra_cartao' THEN
    SELECT c.descricao, c.valor_total, c.data_compra::date, greatest(coalesce(c.numero_parcelas, 1), 1), c.cartao_id INTO v_desc, v_valor, v_data, v_np, v_cartao FROM public.compras_cartao c WHERE c.id = p_origem AND c.usuario_id = v_uid;
    v_tipo := 'despesa'; v_cat := 'cartao';
  ELSE
    RAISE EXCEPTION 'Tipo inválido' USING ERRCODE = '22023';
  END IF;
  IF v_valor IS NULL THEN RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002'; END IF;
  v_centavos := round(v_valor * 100);
  IF v_centavos <= 0 OR v_centavos > 2147483647 THEN RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023'; END IF;
  IF p_ocultar THEN v_desc := CASE WHEN v_tipo = 'receita' THEN 'Receita pessoal compartilhada' ELSE 'Gasto pessoal compartilhado' END; END IF;
  v_desc := left(coalesce(nullif(trim(v_desc), ''), 'Lançamento compartilhado'), 140);

  PERFORM set_config('af.sync_origem', '1', true);
  DELETE FROM public.af_familia_lancamentos WHERE group_id = p_group AND origem_tipo = p_tipo AND origem_id = p_origem;

  IF p_tipo = 'compra_cartao' THEN
    IF v_np > 48 THEN RAISE EXCEPTION 'Compras acima de 48 parcelas não podem ser compartilhadas' USING ERRCODE = '22023'; END IF;
    IF p_parcelas IS NULL OR jsonb_typeof(p_parcelas) <> 'array' OR jsonb_array_length(p_parcelas) <> v_np THEN RAISE EXCEPTION 'Parcelas inválidas' USING ERRCODE = '22023'; END IF;
    SELECT coalesce(sum((e ->> 'valor_centavos')::bigint), 0) INTO v_soma FROM jsonb_array_elements(p_parcelas) e;
    IF v_soma <> v_centavos THEN RAISE EXCEPTION 'A soma das parcelas difere do valor da compra' USING ERRCODE = '22023'; END IF;
    FOR v_e IN SELECT e FROM jsonb_array_elements(p_parcelas) WITH ORDINALITY t(e, n) ORDER BY n LOOP
      v_i := v_i + 1;
      v_venc := (v_e ->> 'vencimento')::date; v_val := (v_e ->> 'valor_centavos')::bigint; v_comp := v_e ->> 'competencia';
      IF v_val <= 0 OR v_venc < v_data - 31 OR v_venc > v_data + 3700 OR v_comp IS NULL OR v_comp !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'Parcela inválida' USING ERRCODE = '22023'; END IF;
      -- Já paga? Só a fatura pessoal quitada da competência confirma o pagamento.
      v_paga := EXISTS (SELECT 1 FROM public.faturas_cartao f WHERE f.usuario_id = v_uid AND f.cartao_id = v_cartao AND f.ano_mes = v_comp AND f.pago IS TRUE);
      INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, vencimento, categoria, situacao, parcela, parcelas, responsavel_id, criado_por, origem_tipo, origem_id, origem_oculto, origem_competencia)
      VALUES (p_group, 'despesa', v_desc || CASE WHEN v_np > 1 THEN format(' (%s/%s)', v_i, v_np) ELSE '' END, v_val, v_venc, v_venc, 'cartao', CASE WHEN v_paga THEN 'realizado' ELSE 'previsto' END,
              CASE WHEN v_np > 1 THEN v_i END, CASE WHEN v_np > 1 THEN v_np END, v_uid, v_uid, p_tipo, p_origem, p_ocultar, v_comp)
      RETURNING id INTO v_id;
    END LOOP;
  ELSE
    INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, vencimento, categoria, situacao, responsavel_id, criado_por, origem_tipo, origem_id, origem_oculto)
    VALUES (p_group, v_tipo, v_desc, v_centavos, v_data, CASE WHEN v_data > current_date THEN v_data END, v_cat,
            CASE WHEN v_data > current_date THEN 'previsto' ELSE 'realizado' END, v_uid, v_uid, p_tipo, p_origem, p_ocultar)
    RETURNING id INTO v_id;
  END IF;
  PERFORM set_config('af.sync_origem', '', true);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_compartilhar(uuid, text, uuid, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_compartilhar(uuid, text, uuid, boolean, jsonb) TO authenticated;

-- Pagamento (ou estorno do pagamento) da fatura pessoal acompanha as parcelas copiadas.
-- Falha aqui nunca bloqueia o Almeida Pessoal.
CREATE OR REPLACE FUNCTION public.af_familia_fatura_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid; v_cartao uuid; v_comp text; v_paga boolean;
BEGIN
  BEGIN
    IF TG_OP = 'DELETE' THEN v_uid := OLD.usuario_id; v_cartao := OLD.cartao_id; v_comp := OLD.ano_mes; v_paga := false;
    ELSE v_uid := NEW.usuario_id; v_cartao := NEW.cartao_id; v_comp := NEW.ano_mes; v_paga := coalesce(NEW.pago, false);
    END IF;
    PERFORM set_config('af.sync_origem', '1', true);
    UPDATE public.af_familia_lancamentos l
       SET situacao = CASE WHEN v_paga THEN 'realizado' ELSE 'previsto' END
     WHERE l.origem_tipo = 'compra_cartao' AND l.origem_competencia = v_comp AND l.criado_por = v_uid
       AND l.situacao IS DISTINCT FROM (CASE WHEN v_paga THEN 'realizado' ELSE 'previsto' END)
       AND l.origem_id IN (SELECT c.id FROM public.compras_cartao c WHERE c.cartao_id = v_cartao AND c.usuario_id = v_uid);
    PERFORM set_config('af.sync_origem', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('af.sync_origem', '', true);
    RAISE WARNING 'af_familia_fatura_sync: %', SQLERRM;
  END;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_fatura_sync() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_fam_fatura_sync ON public.faturas_cartao;
CREATE TRIGGER af_fam_fatura_sync AFTER INSERT OR UPDATE OF pago OR DELETE ON public.faturas_cartao FOR EACH ROW EXECUTE FUNCTION public.af_familia_fatura_sync();

NOTIFY pgrst, 'reload schema';
COMMIT;

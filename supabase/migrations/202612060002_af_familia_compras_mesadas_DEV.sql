-- Almeida Família — lista de compras compartilhada e mesadas (Etapa 8).
-- Lista: qualquer integrante ativo adiciona e marca itens; quem marcou e quando fica
-- registrado pelo banco. Remover: quem criou ou administrador.
-- Mesadas: só o administrador cadastra e paga. Pagar uma mesada lança a despesa no caixa
-- da família (modelos parcial e tudo) e nunca paga duas vezes o mesmo período.
-- Aplicar depois de 202612050001. Idempotente. Somente DEV até validação.
BEGIN;

-- ── Lista de compras ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.af_familia_compras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  item text NOT NULL CHECK (length(trim(item)) BETWEEN 1 AND 80),
  quantidade text CHECK (quantidade IS NULL OR length(trim(quantidade)) BETWEEN 1 AND 20),
  valor_estimado_centavos integer CHECK (valor_estimado_centavos IS NULL OR valor_estimado_centavos BETWEEN 0 AND 100000000),
  comprado boolean NOT NULL DEFAULT false,
  comprado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  comprado_em timestamptz,
  criado_por uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_fam_compras_grupo_idx ON public.af_familia_compras (group_id, comprado, criado_em DESC);
ALTER TABLE public.af_familia_compras ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_compras FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_familia_compras TO authenticated;
GRANT INSERT (group_id, item, quantidade, valor_estimado_centavos) ON public.af_familia_compras TO authenticated;
GRANT UPDATE (item, quantidade, valor_estimado_centavos, comprado) ON public.af_familia_compras TO authenticated;
GRANT ALL ON public.af_familia_compras TO service_role;

DROP POLICY IF EXISTS af_fam_compras_leitura ON public.af_familia_compras;
CREATE POLICY af_fam_compras_leitura ON public.af_familia_compras FOR SELECT TO authenticated USING (public.af_familia_papel(group_id) IS NOT NULL);
DROP POLICY IF EXISTS af_fam_compras_insercao ON public.af_familia_compras;
CREATE POLICY af_fam_compras_insercao ON public.af_familia_compras FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_familia_papel(group_id) IS NOT NULL);
DROP POLICY IF EXISTS af_fam_compras_edicao ON public.af_familia_compras;
CREATE POLICY af_fam_compras_edicao ON public.af_familia_compras FOR UPDATE TO authenticated
  USING (public.af_familia_papel(group_id) IS NOT NULL) WITH CHECK (public.af_familia_papel(group_id) IS NOT NULL);
DROP POLICY IF EXISTS af_fam_compras_exclusao ON public.af_familia_compras;
CREATE POLICY af_fam_compras_exclusao ON public.af_familia_compras FOR DELETE TO authenticated
  USING (public.af_familia_papel(group_id) = 'admin' OR (criado_por = auth.uid() AND public.af_familia_papel(group_id) IS NOT NULL));

-- Quem marcou como comprado e quando: definidos pelo banco, nunca pelo cliente.
CREATE OR REPLACE FUNCTION public.af_fam_compras_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.comprado := false; NEW.comprado_por := NULL; NEW.comprado_em := NULL;
  ELSE
    NEW.group_id := OLD.group_id; NEW.criado_por := OLD.criado_por; NEW.criado_em := OLD.criado_em;
    IF NEW.comprado IS DISTINCT FROM OLD.comprado THEN
      NEW.comprado_por := CASE WHEN NEW.comprado THEN auth.uid() END;
      NEW.comprado_em := CASE WHEN NEW.comprado THEN now() END;
    ELSE
      NEW.comprado_por := OLD.comprado_por; NEW.comprado_em := OLD.comprado_em;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.af_fam_compras_guarda() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_fam_compras_guarda ON public.af_familia_compras;
CREATE TRIGGER af_fam_compras_guarda BEFORE INSERT OR UPDATE ON public.af_familia_compras FOR EACH ROW EXECUTE FUNCTION public.af_fam_compras_guarda();

-- ── Mesadas ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.af_familia_mesadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  beneficiario text NOT NULL CHECK (length(trim(beneficiario)) BETWEEN 1 AND 60),
  valor_centavos integer NOT NULL CHECK (valor_centavos > 0 AND valor_centavos <= 10000000),
  frequencia text NOT NULL DEFAULT 'mensal' CHECK (frequencia IN ('semanal', 'quinzenal', 'mensal')),
  ativa boolean NOT NULL DEFAULT true,
  criado_por uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_fam_mesadas_grupo_idx ON public.af_familia_mesadas (group_id);
ALTER TABLE public.af_familia_mesadas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_mesadas FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_familia_mesadas TO authenticated;
GRANT INSERT (group_id, beneficiario, valor_centavos, frequencia) ON public.af_familia_mesadas TO authenticated;
GRANT UPDATE (beneficiario, valor_centavos, frequencia, ativa) ON public.af_familia_mesadas TO authenticated;
GRANT ALL ON public.af_familia_mesadas TO service_role;
DROP POLICY IF EXISTS af_fam_mesadas_leitura ON public.af_familia_mesadas;
CREATE POLICY af_fam_mesadas_leitura ON public.af_familia_mesadas FOR SELECT TO authenticated USING (public.af_familia_papel(group_id) IS NOT NULL);
DROP POLICY IF EXISTS af_fam_mesadas_admin_ins ON public.af_familia_mesadas;
CREATE POLICY af_fam_mesadas_admin_ins ON public.af_familia_mesadas FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_familia_papel(group_id) = 'admin');
DROP POLICY IF EXISTS af_fam_mesadas_admin_upd ON public.af_familia_mesadas;
CREATE POLICY af_fam_mesadas_admin_upd ON public.af_familia_mesadas FOR UPDATE TO authenticated
  USING (public.af_familia_papel(group_id) = 'admin') WITH CHECK (public.af_familia_papel(group_id) = 'admin');
DROP POLICY IF EXISTS af_fam_mesadas_admin_del ON public.af_familia_mesadas;
CREATE POLICY af_fam_mesadas_admin_del ON public.af_familia_mesadas FOR DELETE TO authenticated USING (public.af_familia_papel(group_id) = 'admin');

CREATE TABLE IF NOT EXISTS public.af_familia_mesadas_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mesada_id uuid NOT NULL REFERENCES public.af_familia_mesadas(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  periodo text NOT NULL CHECK (periodo ~ '^\d{4}-(\d{2}|W\d{2}|\d{2}-[12])$'),
  valor_centavos integer NOT NULL CHECK (valor_centavos > 0),
  data date NOT NULL,
  lancamento_id uuid REFERENCES public.af_familia_lancamentos(id) ON DELETE SET NULL,
  pago_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mesada_id, periodo)
);
ALTER TABLE public.af_familia_mesadas_pagamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_mesadas_pagamentos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.af_familia_mesadas_pagamentos TO authenticated;
GRANT ALL ON public.af_familia_mesadas_pagamentos TO service_role;
DROP POLICY IF EXISTS af_fam_mesadas_pag_leitura ON public.af_familia_mesadas_pagamentos;
CREATE POLICY af_fam_mesadas_pag_leitura ON public.af_familia_mesadas_pagamentos FOR SELECT TO authenticated USING (public.af_familia_papel(group_id) IS NOT NULL);

-- Período de uma data conforme a frequência (mesma regra usada no app).
CREATE OR REPLACE FUNCTION public.af_familia_mesada_periodo(p_frequencia text, p_data date) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_frequencia
    WHEN 'semanal' THEN to_char(p_data, 'IYYY') || '-W' || to_char(p_data, 'IW')
    WHEN 'quinzenal' THEN to_char(p_data, 'YYYY-MM') || CASE WHEN extract(day FROM p_data) <= 15 THEN '-1' ELSE '-2' END
    ELSE to_char(p_data, 'YYYY-MM') END;
$$;
GRANT EXECUTE ON FUNCTION public.af_familia_mesada_periodo(text, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_mesada_pagar(p_group uuid, p_mesada uuid, p_data date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_m public.af_familia_mesadas%ROWTYPE; v_modelo text; v_periodo text; v_lanc uuid; v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Somente o administrador do grupo paga mesadas' USING ERRCODE = '42501'; END IF;
  IF p_data IS NULL OR p_data > current_date + 31 OR p_data < current_date - 366 THEN RAISE EXCEPTION 'Data inválida' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_m FROM public.af_familia_mesadas WHERE id = p_mesada AND group_id = p_group AND ativa FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mesada não encontrada' USING ERRCODE = 'P0002'; END IF;
  v_periodo := public.af_familia_mesada_periodo(v_m.frequencia, p_data);
  IF EXISTS (SELECT 1 FROM public.af_familia_mesadas_pagamentos WHERE mesada_id = p_mesada AND periodo = v_periodo) THEN
    RAISE EXCEPTION 'Esta mesada já foi paga neste período' USING ERRCODE = '23505';
  END IF;
  SELECT modelo_financeiro INTO v_modelo FROM public.family_groups WHERE id = p_group;
  -- Com caixa familiar, a mesada sai do caixa. Em contas separadas, só o registro.
  IF v_modelo IN ('parcial', 'tudo') THEN
    INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, categoria, situacao, criado_por)
    VALUES (p_group, 'despesa', left('Mesada • ' || v_m.beneficiario, 150), v_m.valor_centavos, p_data, 'mesada', 'realizado', auth.uid())
    RETURNING id INTO v_lanc;
  END IF;
  INSERT INTO public.af_familia_mesadas_pagamentos (mesada_id, group_id, periodo, valor_centavos, data, lancamento_id, pago_por)
  VALUES (p_mesada, p_group, v_periodo, v_m.valor_centavos, p_data, v_lanc, auth.uid()) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'periodo', v_periodo, 'lancamento_id', v_lanc);
END $$;
REVOKE ALL ON FUNCTION public.af_familia_mesada_pagar(uuid, uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_mesada_pagar(uuid, uuid, date) TO authenticated;

-- Desfaz um pagamento de mesada (remove também a despesa lançada no caixa).
CREATE OR REPLACE FUNCTION public.af_familia_mesada_estornar(p_group uuid, p_pagamento uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_lanc uuid;
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Somente o administrador do grupo' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.af_familia_mesadas_pagamentos WHERE id = p_pagamento AND group_id = p_group RETURNING lancamento_id INTO v_lanc;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado' USING ERRCODE = 'P0002'; END IF;
  IF v_lanc IS NOT NULL THEN DELETE FROM public.af_familia_lancamentos WHERE id = v_lanc AND group_id = p_group; END IF;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_mesada_estornar(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_mesada_estornar(uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

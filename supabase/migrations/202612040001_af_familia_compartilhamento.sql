-- Almeida Família — compartilhamento autorizado de lançamentos do Almeida Pessoal.
-- O integrante escolhe, um a um, o que compartilha (despesa, receita ou compra em
-- cartão pessoal). A cópia fica no grupo com a origem registrada: o mesmo item
-- nunca entra duas vezes no mesmo grupo. Só o dono do item pessoal compartilha ou
-- remove; o administrador do grupo não lê dados pessoais não compartilhados.
-- Idempotente. Aplicar primeiro no DEV.
BEGIN;

ALTER TABLE public.af_familia_lancamentos
  ADD COLUMN IF NOT EXISTS origem_tipo text,
  ADD COLUMN IF NOT EXISTS origem_id uuid;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_fam_lanc_origem_ck') THEN
    ALTER TABLE public.af_familia_lancamentos ADD CONSTRAINT af_fam_lanc_origem_ck
      CHECK ((origem_tipo IS NULL AND origem_id IS NULL) OR (origem_tipo IN ('receita', 'despesa', 'compra_cartao') AND origem_id IS NOT NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_fam_lanc_origem_uq') THEN
    ALTER TABLE public.af_familia_lancamentos ADD CONSTRAINT af_fam_lanc_origem_uq UNIQUE (group_id, origem_tipo, origem_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.af_familia_compartilhar(p_group uuid, p_tipo text, p_origem uuid, p_ocultar boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_desc text; v_valor numeric; v_data date; v_tipo text; v_cat text := 'outros'; v_id uuid; v_centavos bigint;
BEGIN
  IF v_uid IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_tipo = 'despesa' THEN
    SELECT d.descricao, d.valor, d.data::date INTO v_desc, v_valor, v_data FROM public.despesas d WHERE d.id = p_origem AND d.usuario_id = v_uid;
    v_tipo := 'despesa';
  ELSIF p_tipo = 'receita' THEN
    SELECT r.descricao, r.valor, r.data::date INTO v_desc, v_valor, v_data FROM public.receitas r WHERE r.id = p_origem AND r.usuario_id = v_uid;
    v_tipo := 'receita';
  ELSIF p_tipo = 'compra_cartao' THEN
    SELECT c.descricao, c.valor_total, c.data_compra::date INTO v_desc, v_valor, v_data FROM public.compras_cartao c WHERE c.id = p_origem AND c.usuario_id = v_uid;
    v_tipo := 'despesa'; v_cat := 'cartao';
  ELSE
    RAISE EXCEPTION 'Tipo inválido' USING ERRCODE = '22023';
  END IF;
  IF v_valor IS NULL THEN RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002'; END IF;
  v_centavos := round(v_valor * 100);
  IF v_centavos <= 0 OR v_centavos > 2147483647 THEN RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023'; END IF;
  IF p_ocultar THEN v_desc := CASE WHEN v_tipo = 'receita' THEN 'Receita pessoal compartilhada' ELSE 'Gasto pessoal compartilhado' END; END IF;
  v_desc := left(coalesce(nullif(trim(v_desc), ''), 'Lançamento compartilhado'), 150);

  INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, categoria, situacao, responsavel_id, criado_por, origem_tipo, origem_id)
  VALUES (p_group, v_tipo, v_desc, v_centavos, v_data, v_cat, 'realizado', v_uid, v_uid, p_tipo, p_origem)
  ON CONFLICT ON CONSTRAINT af_fam_lanc_origem_uq DO UPDATE
    SET descricao = EXCLUDED.descricao, valor_centavos = EXCLUDED.valor_centavos, data = EXCLUDED.data, tipo = EXCLUDED.tipo, categoria = EXCLUDED.categoria
    WHERE public.af_familia_lancamentos.criado_por = v_uid
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_compartilhar(uuid, text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_compartilhar(uuid, text, uuid, boolean) TO authenticated;

-- Remove o compartilhamento (somente de quem compartilhou). O item pessoal não é alterado.
CREATE OR REPLACE FUNCTION public.af_familia_descompartilhar(p_group uuid, p_tipo text, p_origem uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.af_familia_lancamentos WHERE group_id = p_group AND origem_tipo = p_tipo AND origem_id = p_origem AND criado_por = auth.uid();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_descompartilhar(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_descompartilhar(uuid, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Almeida Família — compartilhamento com parcelas de cartão e consistência.
-- Aplicar depois de 202612040001. Idempotente.
--  * compra em cartão pessoal vira uma linha por parcela, com o vencimento calculado
--    no app pelas mesmas regras da fatura pessoal; recompartilhar substitui, nunca duplica;
--  * item compartilhado só muda pelo item pessoal (cópia protegida contra edição direta);
--  * alterar ou excluir o item pessoal atualiza ou remove a cópia;
--  * integrante que sai do grupo leva embora o que compartilhou.
BEGIN;

ALTER TABLE public.af_familia_lancamentos ADD COLUMN IF NOT EXISTS origem_oculto boolean NOT NULL DEFAULT false;
ALTER TABLE public.af_familia_lancamentos DROP CONSTRAINT IF EXISTS af_fam_lanc_origem_uq;
CREATE UNIQUE INDEX IF NOT EXISTS af_fam_lanc_origem_uidx
  ON public.af_familia_lancamentos (group_id, origem_tipo, origem_id, (coalesce(parcela, 0))) WHERE origem_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS af_fam_lanc_origem_idx ON public.af_familia_lancamentos (origem_id) WHERE origem_id IS NOT NULL;

-- Edição ou exclusão direta de item compartilhado só pelos caminhos autorizados
-- (funções abaixo, gatilhos do item pessoal, saída de integrante, remoção em cascata).
CREATE OR REPLACE FUNCTION public.af_fam_lanc_origem_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.origem_tipo IS NOT NULL AND pg_trigger_depth() <= 1 AND coalesce(current_setting('af.sync_origem', true), '') <> '1' THEN
    RAISE EXCEPTION 'Item compartilhado do Almeida Pessoal: altere ou remova pelo próprio item pessoal' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS af_fam_lanc_origem_guarda ON public.af_familia_lancamentos;
CREATE TRIGGER af_fam_lanc_origem_guarda BEFORE UPDATE OR DELETE ON public.af_familia_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_fam_lanc_origem_guarda();

DROP FUNCTION IF EXISTS public.af_familia_compartilhar(uuid, text, uuid, boolean);
CREATE OR REPLACE FUNCTION public.af_familia_compartilhar(p_group uuid, p_tipo text, p_origem uuid, p_ocultar boolean DEFAULT false, p_parcelas jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_desc text; v_valor numeric; v_data date; v_tipo text; v_cat text := 'outros'; v_id uuid; v_centavos bigint; v_np int := 1; v_soma bigint; v_e jsonb; v_i int := 0; v_venc date; v_val bigint;
BEGIN
  IF v_uid IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_tipo = 'despesa' THEN
    SELECT d.descricao, d.valor, d.data::date INTO v_desc, v_valor, v_data FROM public.despesas d WHERE d.id = p_origem AND d.usuario_id = v_uid;
    v_tipo := 'despesa';
  ELSIF p_tipo = 'receita' THEN
    SELECT r.descricao, r.valor, r.data::date INTO v_desc, v_valor, v_data FROM public.receitas r WHERE r.id = p_origem AND r.usuario_id = v_uid;
    v_tipo := 'receita';
  ELSIF p_tipo = 'compra_cartao' THEN
    SELECT c.descricao, c.valor_total, c.data_compra::date, greatest(coalesce(c.numero_parcelas, 1), 1) INTO v_desc, v_valor, v_data, v_np FROM public.compras_cartao c WHERE c.id = p_origem AND c.usuario_id = v_uid;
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
  -- Recompartilhar substitui as linhas anteriores do mesmo item: nunca duplica.
  DELETE FROM public.af_familia_lancamentos WHERE group_id = p_group AND origem_tipo = p_tipo AND origem_id = p_origem;

  IF p_tipo = 'compra_cartao' THEN
    IF v_np > 48 THEN RAISE EXCEPTION 'Compras acima de 48 parcelas não podem ser compartilhadas' USING ERRCODE = '22023'; END IF;
    IF p_parcelas IS NULL OR jsonb_typeof(p_parcelas) <> 'array' OR jsonb_array_length(p_parcelas) <> v_np THEN RAISE EXCEPTION 'Parcelas inválidas' USING ERRCODE = '22023'; END IF;
    SELECT coalesce(sum((e ->> 'valor_centavos')::bigint), 0) INTO v_soma FROM jsonb_array_elements(p_parcelas) e;
    IF v_soma <> v_centavos THEN RAISE EXCEPTION 'A soma das parcelas difere do valor da compra' USING ERRCODE = '22023'; END IF;
    FOR v_e IN SELECT e FROM jsonb_array_elements(p_parcelas) WITH ORDINALITY t(e, n) ORDER BY n LOOP
      v_i := v_i + 1;
      v_venc := (v_e ->> 'vencimento')::date; v_val := (v_e ->> 'valor_centavos')::bigint;
      IF v_val <= 0 OR v_venc < v_data - 31 OR v_venc > v_data + 3700 THEN RAISE EXCEPTION 'Parcela inválida' USING ERRCODE = '22023'; END IF;
      INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, vencimento, categoria, situacao, parcela, parcelas, responsavel_id, criado_por, origem_tipo, origem_id, origem_oculto)
      VALUES (p_group, 'despesa', v_desc || CASE WHEN v_np > 1 THEN format(' (%s/%s)', v_i, v_np) ELSE '' END, v_val, v_venc, v_venc, 'cartao', 'previsto',
              CASE WHEN v_np > 1 THEN v_i END, CASE WHEN v_np > 1 THEN v_np END, v_uid, v_uid, p_tipo, p_origem, p_ocultar)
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

-- Remove o compartilhamento (quem compartilhou ou administrador do grupo). O item pessoal não é alterado.
CREATE OR REPLACE FUNCTION public.af_familia_descompartilhar(p_group uuid, p_tipo text, p_origem uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('af.sync_origem', '1', true);
  DELETE FROM public.af_familia_lancamentos
   WHERE group_id = p_group AND origem_tipo = p_tipo AND origem_id = p_origem
     AND (criado_por = auth.uid() OR public.af_familia_papel(p_group) = 'admin');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('af.sync_origem', '', true);
  RETURN v_n > 0;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_descompartilhar(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_descompartilhar(uuid, text, uuid) TO authenticated;

-- Item pessoal alterado ou excluído (inclusive cancelamento ou estorno que o remova):
-- a cópia da família acompanha. Falha aqui nunca bloqueia o Almeida Pessoal.
CREATE OR REPLACE FUNCTION public.af_familia_origem_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_tipo text := TG_ARGV[0]; v_valor numeric; v_data date; v_c bigint;
BEGIN
  BEGIN
    PERFORM set_config('af.sync_origem', '1', true);
    IF TG_OP = 'DELETE' THEN
      DELETE FROM public.af_familia_lancamentos WHERE origem_tipo = v_tipo AND origem_id = OLD.id;
    ELSIF v_tipo = 'compra_cartao' THEN
      IF NEW.valor_total IS DISTINCT FROM OLD.valor_total OR NEW.data_compra IS DISTINCT FROM OLD.data_compra
         OR NEW.numero_parcelas IS DISTINCT FROM OLD.numero_parcelas OR NEW.cartao_id IS DISTINCT FROM OLD.cartao_id THEN
        -- Parcelas e vencimentos mudam: a cópia sai e o integrante compartilha de novo.
        DELETE FROM public.af_familia_lancamentos WHERE origem_tipo = v_tipo AND origem_id = NEW.id;
      ELSE
        UPDATE public.af_familia_lancamentos
           SET descricao = left(NEW.descricao, 140) || CASE WHEN parcelas IS NOT NULL THEN format(' (%s/%s)', parcela, parcelas) ELSE '' END
         WHERE origem_tipo = v_tipo AND origem_id = NEW.id AND NOT origem_oculto;
      END IF;
    ELSE
      v_valor := NEW.valor; v_data := NEW.data::date; v_c := round(v_valor * 100);
      IF v_c <= 0 OR v_c > 2147483647 THEN
        DELETE FROM public.af_familia_lancamentos WHERE origem_tipo = v_tipo AND origem_id = NEW.id;
      ELSE
        UPDATE public.af_familia_lancamentos
           SET descricao = CASE WHEN origem_oculto THEN descricao ELSE left(coalesce(nullif(trim(NEW.descricao), ''), 'Lançamento compartilhado'), 150) END,
               valor_centavos = v_c, data = v_data,
               vencimento = CASE WHEN v_data > current_date THEN v_data END,
               situacao = CASE WHEN v_data > current_date THEN 'previsto' ELSE 'realizado' END
         WHERE origem_tipo = v_tipo AND origem_id = NEW.id;
      END IF;
    END IF;
    PERFORM set_config('af.sync_origem', '', true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('af.sync_origem', '', true);
    RAISE WARNING 'af_familia_origem_sync: %', SQLERRM;
  END;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_origem_sync() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS af_fam_origem_sync_upd ON public.despesas;
CREATE TRIGGER af_fam_origem_sync_upd AFTER UPDATE OF descricao, valor, data ON public.despesas FOR EACH ROW
  WHEN (OLD.descricao IS DISTINCT FROM NEW.descricao OR OLD.valor IS DISTINCT FROM NEW.valor OR OLD.data IS DISTINCT FROM NEW.data)
  EXECUTE FUNCTION public.af_familia_origem_sync('despesa');
DROP TRIGGER IF EXISTS af_fam_origem_sync_del ON public.despesas;
CREATE TRIGGER af_fam_origem_sync_del AFTER DELETE ON public.despesas FOR EACH ROW EXECUTE FUNCTION public.af_familia_origem_sync('despesa');

DROP TRIGGER IF EXISTS af_fam_origem_sync_upd ON public.receitas;
CREATE TRIGGER af_fam_origem_sync_upd AFTER UPDATE OF descricao, valor, data ON public.receitas FOR EACH ROW
  WHEN (OLD.descricao IS DISTINCT FROM NEW.descricao OR OLD.valor IS DISTINCT FROM NEW.valor OR OLD.data IS DISTINCT FROM NEW.data)
  EXECUTE FUNCTION public.af_familia_origem_sync('receita');
DROP TRIGGER IF EXISTS af_fam_origem_sync_del ON public.receitas;
CREATE TRIGGER af_fam_origem_sync_del AFTER DELETE ON public.receitas FOR EACH ROW EXECUTE FUNCTION public.af_familia_origem_sync('receita');

DROP TRIGGER IF EXISTS af_fam_origem_sync_upd ON public.compras_cartao;
CREATE TRIGGER af_fam_origem_sync_upd AFTER UPDATE OF descricao, valor_total, data_compra, numero_parcelas, cartao_id ON public.compras_cartao FOR EACH ROW
  WHEN (OLD.descricao IS DISTINCT FROM NEW.descricao OR OLD.valor_total IS DISTINCT FROM NEW.valor_total OR OLD.data_compra IS DISTINCT FROM NEW.data_compra
        OR OLD.numero_parcelas IS DISTINCT FROM NEW.numero_parcelas OR OLD.cartao_id IS DISTINCT FROM NEW.cartao_id)
  EXECUTE FUNCTION public.af_familia_origem_sync('compra_cartao');
DROP TRIGGER IF EXISTS af_fam_origem_sync_del ON public.compras_cartao;
CREATE TRIGGER af_fam_origem_sync_del AFTER DELETE ON public.compras_cartao FOR EACH ROW EXECUTE FUNCTION public.af_familia_origem_sync('compra_cartao');

-- Integrante removido ou que saiu: o que ele compartilhou deixa o grupo.
CREATE OR REPLACE FUNCTION public.af_familia_membro_saiu() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (NEW.ativo IS NOT TRUE AND OLD.ativo IS TRUE) THEN
    PERFORM set_config('af.sync_origem', '1', true);
    DELETE FROM public.af_familia_lancamentos WHERE group_id = OLD.group_id AND criado_por = OLD.user_id AND origem_tipo IS NOT NULL;
    PERFORM set_config('af.sync_origem', '', true);
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_membro_saiu() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_fam_membro_saiu ON public.family_members;
CREATE TRIGGER af_fam_membro_saiu AFTER UPDATE OF ativo OR DELETE ON public.family_members FOR EACH ROW EXECUTE FUNCTION public.af_familia_membro_saiu();

NOTIFY pgrst, 'reload schema';
COMMIT;

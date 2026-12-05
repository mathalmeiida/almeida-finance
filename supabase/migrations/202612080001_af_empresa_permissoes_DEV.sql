-- ============================================================
-- Almeida Empresas — permissões individuais de colaboradores,
-- papel Gestor apenas para integrantes existentes, dados da empresa
-- e indicador de saldo inicial informado (aceita zero).
--
-- Aplicar SOMENTE no DEV/staging até a validação. Idempotente.
-- Não exclui papéis, linhas ou dados. Não amplia permissões:
--   • titular e admin: acesso total (como antes);
--   • gestor existente: ver, lançar, pagar e relatórios (como antes);
--   • colaborador: só visualizar o financeiro (como antes; o histórico
--     de auditoria continua bloqueado até o administrador liberar).
-- Depende de: 202611280002, 2026-11_af_convites_financeiro_empresa,
--             202612010001, 202612020001 e 202612030002.
-- ============================================================
BEGIN;

-- 1) Dados cadastrais e marcação de saldo informado -----------------------
ALTER TABLE public.af_empresas
  ADD COLUMN IF NOT EXISTS cnpj text,
  ADD COLUMN IF NOT EXISTS segmento text,
  ADD COLUMN IF NOT EXISTS dados_informados_em timestamptz,
  ADD COLUMN IF NOT EXISTS saldo_informado_em timestamptz,
  -- Etapas do card "Configure sua empresa" marcadas como "Não possuo".
  ADD COLUMN IF NOT EXISTS nao_possui text[] NOT NULL DEFAULT '{}';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_empresas_nao_possui_ck') THEN
    ALTER TABLE public.af_empresas ADD CONSTRAINT af_empresas_nao_possui_ck CHECK (nao_possui <@ ARRAY['receitas', 'despesas', 'cartoes', 'pro_labore', 'reserva']::text[]);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_empresas_cnpj_ck') THEN
    ALTER TABLE public.af_empresas ADD CONSTRAINT af_empresas_cnpj_ck CHECK (cnpj IS NULL OR cnpj ~ '^[0-9]{14}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_empresas_segmento_ck') THEN
    ALTER TABLE public.af_empresas ADD CONSTRAINT af_empresas_segmento_ck CHECK (segmento IS NULL OR length(trim(segmento)) BETWEEN 1 AND 60);
  END IF;
END $$;

-- Empresas que já informaram saldo (com data ou registrado na auditoria) ficam marcadas.
UPDATE public.af_empresas e
   SET saldo_informado_em = coalesce(
     (SELECT min(a.criado_em) FROM public.af_empresa_auditoria a
       WHERE a.empresa_id = e.id AND a.lancamento_id IS NULL AND a.depois->>'descricao' = 'Saldo inicial'),
     CASE WHEN e.saldo_inicial_data IS NOT NULL THEN now() END)
 WHERE e.saldo_informado_em IS NULL;

-- 2) Permissões individuais -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.af_empresa_permissoes (
  membro_id uuid PRIMARY KEY REFERENCES public.af_empresa_membros(id) ON DELETE CASCADE,
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  ver_financeiro boolean NOT NULL DEFAULT false,
  lancar boolean NOT NULL DEFAULT false,
  pagar boolean NOT NULL DEFAULT false,
  relatorios boolean NOT NULL DEFAULT false,
  atualizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  -- Lançar, pagar ou ver relatórios exige ver o financeiro.
  CONSTRAINT af_emp_perm_coerente_ck CHECK (ver_financeiro OR NOT (lancar OR pagar OR relatorios))
);
CREATE INDEX IF NOT EXISTS af_emp_perm_empresa ON public.af_empresa_permissoes(empresa_id);
ALTER TABLE public.af_empresa_permissoes ENABLE ROW LEVEL SECURITY;
-- Sem acesso direto: leitura e escrita só pelas funções abaixo.
REVOKE ALL ON public.af_empresa_permissoes FROM PUBLIC, anon, authenticated;

-- Padrão por papel, idêntico ao comportamento anterior à migration.
CREATE OR REPLACE FUNCTION public.af_empresa_permissoes_padrao(p_papel text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_papel IN ('titular', 'admin', 'gestor') THEN '{"ver_financeiro":true,"lancar":true,"pagar":true,"relatorios":true}'::jsonb
    WHEN p_papel = 'colaborador' THEN '{"ver_financeiro":true,"lancar":false,"pagar":false,"relatorios":false}'::jsonb
    ELSE '{"ver_financeiro":false,"lancar":false,"pagar":false,"relatorios":false}'::jsonb
  END
$$;

-- Permissões efetivas do usuário logado na empresa.
CREATE OR REPLACE FUNCTION public.af_empresa_minhas_permissoes(p_empresa uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_membro public.af_empresa_membros%ROWTYPE;
  v_perm public.af_empresa_permissoes%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RETURN public.af_empresa_permissoes_padrao(NULL); END IF;
  SELECT m.* INTO v_membro FROM public.af_empresa_membros m JOIN public.af_empresas e ON e.id = m.empresa_id
   WHERE m.empresa_id = p_empresa AND m.usuario_id = auth.uid() AND m.ativo AND e.ativo AND public.af_acessos_usuario_ativo();
  IF NOT FOUND THEN RETURN public.af_empresa_permissoes_padrao(NULL); END IF;
  IF v_membro.papel IN ('titular', 'admin') THEN RETURN public.af_empresa_permissoes_padrao(v_membro.papel); END IF;
  SELECT * INTO v_perm FROM public.af_empresa_permissoes WHERE membro_id = v_membro.id;
  IF NOT FOUND THEN RETURN public.af_empresa_permissoes_padrao(v_membro.papel); END IF;
  RETURN jsonb_build_object('ver_financeiro', v_perm.ver_financeiro, 'lancar', v_perm.lancar AND v_perm.ver_financeiro,
    'pagar', v_perm.pagar AND v_perm.ver_financeiro, 'relatorios', v_perm.relatorios AND v_perm.ver_financeiro);
END $$;

CREATE OR REPLACE FUNCTION public.af_empresa_pode(p_empresa uuid, p_permissao text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_permissao IN ('ver_financeiro', 'lancar', 'pagar', 'relatorios')
     AND coalesce((public.af_empresa_minhas_permissoes(p_empresa)->>p_permissao)::boolean, false)
$$;

-- Administração das permissões (somente titular e administrador).
CREATE OR REPLACE FUNCTION public.af_empresa_permissoes_acao(
  p_acao text, p_empresa uuid, p_membro uuid DEFAULT NULL, p_permissoes jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_papel text;
  v_alvo public.af_empresa_membros%ROWTYPE;
  v_ver boolean; v_lancar boolean; v_pagar boolean; v_rel boolean;
  v_lista jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.af_acessos_usuario_ativo() THEN RAISE EXCEPTION 'Sessão inválida ou conta desativada' USING ERRCODE = '42501'; END IF;
  v_papel := public.af_empresa_papel_interno(p_empresa);
  IF v_papel IS NULL THEN RAISE EXCEPTION 'Empresa indisponível' USING ERRCODE = '42501'; END IF;

  IF p_acao = 'listar' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'membro_id', m.id, 'usuario_id', m.usuario_id, 'papel', m.papel,
             'personalizado', p.membro_id IS NOT NULL,
             'permissoes', CASE
               WHEN m.papel IN ('titular', 'admin') OR p.membro_id IS NULL THEN public.af_empresa_permissoes_padrao(m.papel)
               ELSE jsonb_build_object('ver_financeiro', p.ver_financeiro, 'lancar', p.lancar, 'pagar', p.pagar, 'relatorios', p.relatorios)
             END) ORDER BY m.criado_em, m.id), '[]'::jsonb)
      INTO v_lista
      FROM public.af_empresa_membros m
      LEFT JOIN public.af_empresa_permissoes p ON p.membro_id = m.id
     WHERE m.empresa_id = p_empresa AND m.ativo
       AND (v_papel IN ('titular', 'admin') OR m.usuario_id = v_uid);
    RETURN jsonb_build_object('membros', v_lista);
  END IF;

  IF p_acao <> 'definir' THEN RAISE EXCEPTION 'Ação desconhecida'; END IF;
  IF v_papel NOT IN ('titular', 'admin') THEN RAISE EXCEPTION 'Ação reservada ao administrador' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.af_empresas WHERE id = p_empresa AND ativo FOR UPDATE;
  SELECT * INTO v_alvo FROM public.af_empresa_membros WHERE id = p_membro AND empresa_id = p_empresa AND ativo FOR UPDATE;
  -- Titular e administradores têm acesso total e não recebem permissões individuais.
  IF NOT FOUND OR v_alvo.usuario_id = v_uid OR v_alvo.papel NOT IN ('gestor', 'colaborador') THEN
    RAISE EXCEPTION 'Não é possível alterar as permissões desse acesso' USING ERRCODE = '42501';
  END IF;
  IF p_permissoes IS NULL OR jsonb_typeof(p_permissoes) <> 'object'
     OR coalesce(jsonb_typeof(p_permissoes->'ver_financeiro'), '') <> 'boolean'
     OR coalesce(jsonb_typeof(p_permissoes->'lancar'), '') <> 'boolean'
     OR coalesce(jsonb_typeof(p_permissoes->'pagar'), '') <> 'boolean'
     OR coalesce(jsonb_typeof(p_permissoes->'relatorios'), '') <> 'boolean' THEN
    RAISE EXCEPTION 'Permissões inválidas' USING ERRCODE = '22023';
  END IF;
  v_ver := (p_permissoes->>'ver_financeiro')::boolean;
  v_lancar := (p_permissoes->>'lancar')::boolean;
  v_pagar := (p_permissoes->>'pagar')::boolean;
  v_rel := (p_permissoes->>'relatorios')::boolean;
  IF NOT v_ver AND (v_lancar OR v_pagar OR v_rel) THEN
    RAISE EXCEPTION 'Para lançar, pagar ou ver relatórios é preciso visualizar o financeiro' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.af_empresa_permissoes (membro_id, empresa_id, ver_financeiro, lancar, pagar, relatorios, atualizado_por, atualizado_em)
  VALUES (v_alvo.id, p_empresa, v_ver, v_lancar, v_pagar, v_rel, v_uid, now())
  ON CONFLICT (membro_id) DO UPDATE SET ver_financeiro = EXCLUDED.ver_financeiro, lancar = EXCLUDED.lancar,
    pagar = EXCLUDED.pagar, relatorios = EXCLUDED.relatorios, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = EXCLUDED.atualizado_em;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'editou', v_uid, jsonb_build_object('descricao', 'Permissões de colaborador', 'membro_id', v_alvo.id,
    'ver_financeiro', v_ver, 'lancar', v_lancar, 'pagar', v_pagar, 'relatorios', v_rel));
  RETURN jsonb_build_object('ok', true);
END $$;

-- 3) Gestor: só para quem já é gestor -------------------------------------
-- Novos convites não podem ser de Gestor. Exceção: a renovação de um convite de
-- Gestor já existente (af_renovar_convite cancela e recria na mesma transação).
CREATE OR REPLACE FUNCTION public.af_emp_convite_sem_gestor() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.papel = 'gestor' AND NOT EXISTS (
       SELECT 1 FROM public.af_empresa_convites c
        WHERE c.empresa_id = NEW.empresa_id AND c.email = NEW.email AND c.papel = 'gestor'
          AND c.status = 'cancelado' AND c.respondido_em = now()) THEN
    RAISE EXCEPTION 'O papel Gestor não está disponível para novos convites. Convide como Colaborador e defina as permissões.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_convite_sem_gestor ON public.af_empresa_convites;
CREATE TRIGGER af_emp_convite_sem_gestor BEFORE INSERT ON public.af_empresa_convites
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_convite_sem_gestor();

-- Integrante ativo não passa a ser Gestor (quem já é continua).
CREATE OR REPLACE FUNCTION public.af_emp_membro_papel_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.papel = 'gestor' AND OLD.papel IS DISTINCT FROM 'gestor' AND OLD.ativo AND NEW.ativo THEN
    RAISE EXCEPTION 'O papel Gestor não está disponível. Use Colaborador e defina as permissões.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_membro_papel_guarda ON public.af_empresa_membros;
CREATE TRIGGER af_emp_membro_papel_guarda BEFORE UPDATE OF papel ON public.af_empresa_membros
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_membro_papel_guarda();

-- Mudança de papel ou retorno à empresa volta as permissões ao padrão do papel,
-- para que permissões antigas não sejam reaproveitadas automaticamente.
CREATE OR REPLACE FUNCTION public.af_emp_membro_permissoes_reset() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_padrao jsonb := public.af_empresa_permissoes_padrao(NEW.papel);
BEGIN
  IF NEW.papel IS DISTINCT FROM OLD.papel OR (NEW.ativo AND NOT OLD.ativo) OR (OLD.ativo AND NOT NEW.ativo) THEN
    UPDATE public.af_empresa_permissoes
       SET ver_financeiro = (v_padrao->>'ver_financeiro')::boolean, lancar = (v_padrao->>'lancar')::boolean,
           pagar = (v_padrao->>'pagar')::boolean, relatorios = (v_padrao->>'relatorios')::boolean,
           atualizado_por = auth.uid(), atualizado_em = now()
     WHERE membro_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS af_emp_membro_permissoes_reset ON public.af_empresa_membros;
CREATE TRIGGER af_emp_membro_permissoes_reset AFTER UPDATE OF papel, ativo ON public.af_empresa_membros
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_membro_permissoes_reset();

-- 4) Políticas e funções passam a usar as permissões efetivas -------------
DROP POLICY IF EXISTS af_empresa_fin_leitura ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_leitura ON public.af_empresa_lancamentos FOR SELECT TO authenticated
  USING (excluido_em IS NULL AND public.af_empresa_pode(empresa_id, 'ver_financeiro'));
DROP POLICY IF EXISTS af_empresa_fin_insercao ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_insercao ON public.af_empresa_lancamentos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_pode(empresa_id, 'lancar'));
DROP POLICY IF EXISTS af_empresa_fin_edicao ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_edicao ON public.af_empresa_lancamentos FOR UPDATE TO authenticated
  USING (excluido_em IS NULL AND public.af_empresa_pode(empresa_id, 'lancar'))
  WITH CHECK (public.af_empresa_pode(empresa_id, 'lancar'));

DROP POLICY IF EXISTS af_emp_mov_leitura ON public.af_empresa_movimentos;
CREATE POLICY af_emp_mov_leitura ON public.af_empresa_movimentos FOR SELECT TO authenticated
  USING (public.af_empresa_pode(empresa_id, 'ver_financeiro'));
DROP POLICY IF EXISTS af_emp_mov_insercao ON public.af_empresa_movimentos;
CREATE POLICY af_emp_mov_insercao ON public.af_empresa_movimentos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_pode(empresa_id, 'pagar'));

DROP POLICY IF EXISTS af_emp_cat_leitura ON public.af_empresa_categorias;
CREATE POLICY af_emp_cat_leitura ON public.af_empresa_categorias FOR SELECT TO authenticated
  USING (public.af_empresa_pode(empresa_id, 'ver_financeiro'));
DROP POLICY IF EXISTS af_emp_cat_insercao ON public.af_empresa_categorias;
CREATE POLICY af_emp_cat_insercao ON public.af_empresa_categorias FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_pode(empresa_id, 'lancar'));

DROP POLICY IF EXISTS af_emp_metas_leitura ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_leitura ON public.af_empresa_metas FOR SELECT TO authenticated
  USING (public.af_empresa_pode(empresa_id, 'ver_financeiro'));
DROP POLICY IF EXISTS af_emp_metas_insercao ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_insercao ON public.af_empresa_metas FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_pode(empresa_id, 'lancar'));
DROP POLICY IF EXISTS af_emp_metas_edicao ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_edicao ON public.af_empresa_metas FOR UPDATE TO authenticated
  USING (public.af_empresa_pode(empresa_id, 'lancar'))
  WITH CHECK (public.af_empresa_pode(empresa_id, 'lancar'));

-- Pagamento parcial: mesma validação de 202612010001, agora pela permissão "pagar".
CREATE OR REPLACE FUNCTION public.af_emp_mov_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l record;
BEGIN
  SELECT id, empresa_id, situacao, valor_centavos, valor_realizado_centavos, excluido_em INTO l
    FROM public.af_empresa_lancamentos WHERE id = NEW.lancamento_id FOR UPDATE;
  IF NOT FOUND OR l.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.af_empresa_pode(l.empresa_id, 'pagar') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF l.situacao <> 'previsto' THEN
    RAISE EXCEPTION 'Somente contas a pagar ou receber aceitam pagamentos parciais' USING ERRCODE = '22023';
  END IF;
  IF NEW.valor_centavos > l.valor_centavos - l.valor_realizado_centavos THEN
    RAISE EXCEPTION 'Valor maior que o saldo em aberto' USING ERRCODE = '22023';
  END IF;
  NEW.empresa_id := l.empresa_id;
  NEW.criado_por := auth.uid();
  NEW.criado_em := now();
  RETURN NEW;
END $$;

-- Histórico de auditoria: permissão "relatorios".
CREATE OR REPLACE FUNCTION public.af_empresa_historico(p_empresa uuid, p_limite integer DEFAULT 100)
RETURNS TABLE (id uuid, lancamento_id uuid, acao text, usuario_nome text, descricao text, valor_centavos bigint, criado_em timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.af_empresa_pode(p_empresa, 'relatorios') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.lancamento_id, a.acao,
         coalesce(nullif(trim(p.nome), ''), 'Usuário')::text,
         coalesce(a.depois->>'descricao', a.antes->>'descricao', l.descricao)::text,
         coalesce((a.depois->>'valor_centavos')::bigint, (a.antes->>'valor_centavos')::bigint),
         a.criado_em
    FROM public.af_empresa_auditoria a
    LEFT JOIN public.perfis p ON p.id = a.usuario_id
    LEFT JOIN public.af_empresa_lancamentos l ON l.id = a.lancamento_id
   WHERE a.empresa_id = p_empresa
   ORDER BY a.criado_em DESC
   LIMIT least(greatest(coalesce(p_limite, 100), 1), 500);
END $$;

-- Configuração: mesmas chaves de antes + dados da empresa, saldo informado e permissões.
CREATE OR REPLACE FUNCTION public.af_empresa_fin_config(p_empresa uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_papel text := public.af_empresa_papel_interno(p_empresa);
  e record;
BEGIN
  IF v_papel IS NULL THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  SELECT nome, saldo_inicial_centavos, saldo_inicial_data, saldo_informado_em, cnpj, segmento, dados_informados_em, nao_possui
    INTO e FROM public.af_empresas WHERE id = p_empresa;
  RETURN jsonb_build_object('papel', v_papel,
    'saldo_inicial_centavos', CASE WHEN public.af_empresa_pode(p_empresa, 'ver_financeiro') THEN e.saldo_inicial_centavos ELSE 0 END,
    'saldo_inicial_data', e.saldo_inicial_data,
    'saldo_informado', e.saldo_informado_em IS NOT NULL OR e.saldo_inicial_data IS NOT NULL,
    'nome', e.nome, 'cnpj', CASE WHEN v_papel IN ('titular', 'admin') THEN e.cnpj END, 'segmento', e.segmento,
    'dados_informados', e.dados_informados_em IS NOT NULL,
    'nao_possui', to_jsonb(e.nao_possui),
    'permissoes', public.af_empresa_minhas_permissoes(p_empresa));
END $$;

-- "Não possuo" de uma etapa da configuração (titular e administrador).
CREATE OR REPLACE FUNCTION public.af_empresa_nao_possui(p_empresa uuid, p_etapa text, p_marcar boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_etapa IS NULL OR p_etapa NOT IN ('receitas', 'despesas', 'cartoes', 'pro_labore', 'reserva') OR p_marcar IS NULL THEN
    RAISE EXCEPTION 'Etapa inválida' USING ERRCODE = '22023';
  END IF;
  UPDATE public.af_empresas
     SET nao_possui = CASE WHEN p_marcar THEN (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(array_append(nao_possui, p_etapa)) x)
                           ELSE array_remove(nao_possui, p_etapa) END
   WHERE id = p_empresa AND ativo;
END $$;

-- Saldo inicial: igual a 202612010001 (zero é aceito) + marca que foi informado.
CREATE OR REPLACE FUNCTION public.af_empresa_definir_saldo_inicial(p_empresa uuid, p_valor bigint, p_data date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_valor IS NULL OR abs(p_valor) > 99999999999 THEN
    RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023';
  END IF;
  UPDATE public.af_empresas SET saldo_inicial_centavos = p_valor, saldo_inicial_data = p_data, saldo_informado_em = now() WHERE id = p_empresa AND ativo;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'editou', auth.uid(), jsonb_build_object('descricao', 'Saldo inicial', 'valor_centavos', p_valor, 'data', p_data));
END $$;

-- Dados da empresa (nome, CNPJ opcional e segmento), somente titular e administrador.
CREATE OR REPLACE FUNCTION public.af_empresa_definir_dados(p_empresa uuid, p_nome text, p_cnpj text DEFAULT NULL, p_segmento text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cnpj text := nullif(regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g'), '');
  v_seg text := nullif(trim(coalesce(p_segmento, '')), '');
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(trim(p_nome)), 0) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Informe o nome da empresa (até 80 caracteres)' USING ERRCODE = '22023'; END IF;
  IF v_cnpj IS NOT NULL AND v_cnpj !~ '^[0-9]{14}$' THEN RAISE EXCEPTION 'CNPJ inválido: informe 14 dígitos' USING ERRCODE = '22023'; END IF;
  IF v_seg IS NOT NULL AND length(v_seg) > 60 THEN RAISE EXCEPTION 'Segmento com até 60 caracteres' USING ERRCODE = '22023'; END IF;
  UPDATE public.af_empresas SET nome = trim(p_nome), cnpj = v_cnpj, segmento = v_seg, dados_informados_em = now() WHERE id = p_empresa AND ativo;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'editou', auth.uid(), jsonb_build_object('descricao', 'Dados da empresa'));
END $$;

REVOKE ALL ON FUNCTION public.af_empresa_permissoes_padrao(text), public.af_emp_convite_sem_gestor(), public.af_emp_membro_papel_guarda(), public.af_emp_membro_permissoes_reset() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.af_empresa_minhas_permissoes(uuid), public.af_empresa_pode(uuid, text), public.af_empresa_permissoes_acao(text, uuid, uuid, jsonb), public.af_empresa_definir_dados(uuid, text, text, text), public.af_empresa_nao_possui(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_empresa_minhas_permissoes(uuid), public.af_empresa_pode(uuid, text), public.af_empresa_permissoes_acao(text, uuid, uuid, jsonb), public.af_empresa_definir_dados(uuid, text, text, text), public.af_empresa_nao_possui(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_empresa_fin_config(uuid), public.af_empresa_definir_saldo_inicial(uuid, bigint, date), public.af_empresa_historico(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- ============================================================
-- ROLLBACK (DEV/staging; preserva todos os dados):
-- BEGIN;
-- DROP TRIGGER IF EXISTS af_emp_convite_sem_gestor ON public.af_empresa_convites;
-- DROP TRIGGER IF EXISTS af_emp_membro_papel_guarda ON public.af_empresa_membros;
-- DROP TRIGGER IF EXISTS af_emp_membro_permissoes_reset ON public.af_empresa_membros;
-- Reaplicar as políticas de 2026-11_af_convites_financeiro_empresa.sql, 202612010001 (lançamentos,
-- movimentos, categorias, af_emp_mov_validar, af_empresa_historico, af_empresa_fin_config,
-- af_empresa_definir_saldo_inicial) e 202612030002 (metas).
-- A tabela af_empresa_permissoes e as colunas novas podem permanecer (sem efeito).
-- COMMIT;
-- ============================================================

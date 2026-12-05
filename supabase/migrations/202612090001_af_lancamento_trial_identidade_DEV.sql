-- ============================================================
-- RELANÇAMENTO — período experimental de 30 dias e identidade dos ambientes
-- Data: 09/12/2026 · Aplicar primeiro em DEV. Produção só com autorização.
-- ============================================================
-- 1. Campanha de lançamento (af_campanhas): novos cadastros confirmados
--    recebem o plano mais completo existente ('empresas', que inclui
--    Individual, Família e Empresas) por N dias. Sem cartão, sem cobrança.
--    • Início e vencimento gravados no servidor (perfis.trial_*).
--    • Vencimento aplicado no servidor (af_trial_expirar, via pg_cron quando
--      disponível e também a cada login por af_trial_meu_status).
--    • Assinaturas, acessos permanentes (plano_override) e contas
--      administrativas nunca são sobrescritos.
--    • Reutilização: guarda só o hash SHA-256 do e-mail normalizado
--      (af_trial_registros), sem e-mail em claro. Contas encerradas no
--      relançamento nunca receberam teste, então recebem os 30 dias.
--    • Ao vencer: volta para 'free'; nenhum dado é apagado.
--    • Desativar a campanha não encerra testes já concedidos.
-- 2. Identidade dos ambientes: foto da família (family_groups.foto_caminho) e
--    logo da empresa (af_empresas.logo_caminho) no bucket privado 'avatares',
--    em pastas próprias (familia/<id>/, empresa/<id>/), sem tocar na foto
--    pessoal (perfis.foto_url, pasta <uid>/). Leitura para integrantes;
--    alteração só para administrador da família ou titular/admin da empresa.
--
-- Idempotente. Rollback: 202612090001_rollback_af_lancamento_trial_identidade.sql
-- ============================================================

BEGIN;

-- ── 1. Colunas e tabelas ────────────────────────────────────────────────────
ALTER TABLE public.perfis
  ADD COLUMN IF NOT EXISTS trial_inicio timestamptz,
  ADD COLUMN IF NOT EXISTS trial_fim timestamptz,
  ADD COLUMN IF NOT EXISTS trial_plano text,
  ADD COLUMN IF NOT EXISTS trial_status text,
  ADD COLUMN IF NOT EXISTS trial_avisos jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'perfis_trial_status_check') THEN
    ALTER TABLE public.perfis ADD CONSTRAINT perfis_trial_status_check
      CHECK (trial_status IS NULL OR trial_status IN ('ativo', 'expirado', 'encerrado', 'convertido'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.af_campanhas (
  id            text PRIMARY KEY,
  ativa         boolean NOT NULL DEFAULT false,
  duracao_dias  integer NOT NULL DEFAULT 30 CHECK (duracao_dias BETWEEN 1 AND 90),
  plano         text NOT NULL DEFAULT 'empresas' CHECK (plano IN ('premium', 'plus', 'empresas')),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid
);
-- Início da campanha: só contas criadas a partir daqui recebem o teste.
-- Contas antigas (inclusive as que serão encerradas e recriadas) não o
-- consomem ao entrar, então recebem os 30 dias no novo cadastro.
ALTER TABLE public.af_campanhas ADD COLUMN IF NOT EXISTS inicio timestamptz NOT NULL DEFAULT now();
INSERT INTO public.af_campanhas (id, ativa, duracao_dias, plano)
VALUES ('lancamento', true, 30, 'empresas') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.af_trial_registros (
  email_hash  text PRIMARY KEY CHECK (char_length(email_hash) = 64),
  campanha    text NOT NULL,
  concedido_em timestamptz NOT NULL DEFAULT now()
);

-- Sem policies: acesso apenas pelas funções abaixo.
ALTER TABLE public.af_campanhas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.af_trial_registros ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.af_campanhas, public.af_trial_registros FROM PUBLIC, anon, authenticated;

-- ── 2. Proteção de plano: libera só as funções de servidor do teste ─────────
-- Onde existir (DEV/staging), a função antiga recebe a exceção para a marca
-- de transação (set_config local) que só as funções SECURITY DEFINER abaixo
-- definem; a API (PostgREST) não expõe set_config nem SQL livre. Em produção
-- ela não existe e não é criada (a proteção de plano lá é
-- zz_af_acessos_proteger_perfil, que já libera execuções do servidor).
DO $do$ BEGIN
  IF to_regprocedure('public.prevenir_escalacao_privilegios()') IS NOT NULL THEN
    EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.prevenir_escalacao_privilegios()
    RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
    BEGIN
      IF coalesce(current_setting('af.servidor_plano', true), '') = '1' THEN RETURN NEW; END IF;
      IF NOT public.e_admin() THEN
        IF OLD.papel IS DISTINCT FROM NEW.papel THEN RAISE EXCEPTION 'Apenas administradores podem alterar o papel do usuário.'; END IF;
        IF OLD.subscription_plan IS DISTINCT FROM NEW.subscription_plan THEN RAISE EXCEPTION 'Apenas administradores podem alterar o plano de assinatura.'; END IF;
        IF OLD.plano_override IS DISTINCT FROM NEW.plano_override THEN RAISE EXCEPTION 'Apenas administradores podem alterar o override de plano.'; END IF;
        IF OLD.ativo IS DISTINCT FROM NEW.ativo THEN RAISE EXCEPTION 'Apenas administradores podem ativar/desativar contas.'; END IF;
      END IF;
      RETURN NEW;
    END; $$;
    $f$;
  END IF;
END $do$;

-- Proteção própria das colunas do período experimental (em todos os ambientes):
-- usuários da API nunca alteram datas, estado ou avisos do teste.
CREATE OR REPLACE FUNCTION public.af_trial_proteger_perfil()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('authenticated', 'anon') THEN
      NEW.trial_inicio := NULL; NEW.trial_fim := NULL; NEW.trial_plano := NULL; NEW.trial_status := NULL; NEW.trial_avisos := '{}'::jsonb;
    END IF;
    RETURN NEW;
  END IF;
  IF current_user IN ('authenticated', 'anon') AND coalesce(current_setting('af.servidor_plano', true), '') <> '1'
     AND (NEW.trial_inicio IS DISTINCT FROM OLD.trial_inicio OR NEW.trial_fim IS DISTINCT FROM OLD.trial_fim
       OR NEW.trial_plano IS DISTINCT FROM OLD.trial_plano OR NEW.trial_status IS DISTINCT FROM OLD.trial_status
       OR NEW.trial_avisos IS DISTINCT FROM OLD.trial_avisos) THEN
    RAISE EXCEPTION 'O período experimental é administrado pelo servidor.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zz_af_trial_proteger_perfil ON public.perfis;
CREATE TRIGGER zz_af_trial_proteger_perfil BEFORE INSERT OR UPDATE ON public.perfis
  FOR EACH ROW EXECUTE FUNCTION public.af_trial_proteger_perfil();

-- ── 3. Concessão, vencimento e consulta ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.af_trial_hash_email(p_email text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT encode(sha256(convert_to('af-trial-v1:' || lower(trim(p_email)), 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.af_trial_conceder_interno(p_uid uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c record; p record; v_email text; v_hash text;
BEGIN
  SELECT * INTO c FROM public.af_campanhas WHERE id = 'lancamento';
  IF NOT FOUND OR c.ativa IS NOT TRUE THEN RETURN 'campanha_inativa'; END IF;
  SELECT * INTO p FROM public.perfis WHERE id = p_uid FOR UPDATE;
  IF NOT FOUND THEN RETURN 'sem_perfil'; END IF;
  IF p.trial_status IS NOT NULL THEN RETURN 'ja_concedido'; END IF;
  -- Produção usa papel 'usuario'; versões antigas, 'user'. Só admin fica de fora.
  IF coalesce(p.papel, '') = 'admin' OR p.ativo IS NOT TRUE OR coalesce(p.plano_override, false)
     OR coalesce(p.subscription_plan, 'free') <> 'free' THEN RETURN 'inelegivel'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = p_uid AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN 'email_nao_confirmado'; END IF;
  IF (SELECT created_at FROM auth.users WHERE id = p_uid) < c.inicio THEN RETURN 'conta_anterior'; END IF;
  v_hash := public.af_trial_hash_email(v_email);
  INSERT INTO public.af_trial_registros (email_hash, campanha) VALUES (v_hash, c.id) ON CONFLICT (email_hash) DO NOTHING;
  IF NOT FOUND THEN RETURN 'reutilizacao'; END IF;
  PERFORM set_config('af.servidor_plano', '1', true);
  UPDATE public.perfis
     SET subscription_plan = c.plano, trial_inicio = now(), trial_fim = now() + make_interval(days => c.duracao_dias),
         trial_plano = c.plano, trial_status = 'ativo', trial_avisos = '{}'::jsonb
   WHERE id = p_uid;
  IF c.plano = 'empresas' THEN
    INSERT INTO public.af_empresa_habilitacoes (usuario_id, ativo) VALUES (p_uid, true)
    ON CONFLICT (usuario_id) DO UPDATE SET ativo = true;
  END IF;
  PERFORM set_config('af.servidor_plano', '', true);
  RETURN 'concedido';
END $$;

-- Vence testes (todos, ou só o de um usuário). Não apaga dados: famílias,
-- empresas e lançamentos permanecem; só o plano volta a 'free'.
CREATE OR REPLACE FUNCTION public.af_trial_expirar(p_uid uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record; n integer := 0;
BEGIN
  PERFORM set_config('af.servidor_plano', '1', true);
  FOR r IN SELECT id, subscription_plan, trial_plano, plano_override FROM public.perfis
            WHERE trial_status = 'ativo' AND trial_fim <= now() AND (p_uid IS NULL OR id = p_uid) FOR UPDATE
  LOOP
    IF r.subscription_plan = r.trial_plano AND NOT coalesce(r.plano_override, false) THEN
      UPDATE public.perfis SET subscription_plan = 'free', trial_status = 'expirado' WHERE id = r.id;
      IF r.trial_plano = 'empresas' THEN
        UPDATE public.af_empresa_habilitacoes SET ativo = false WHERE usuario_id = r.id;
      END IF;
    ELSE
      -- Plano mudou durante o teste (assinatura ou acesso concedido): mantém.
      UPDATE public.perfis SET trial_status = 'convertido' WHERE id = r.id;
    END IF;
    n := n + 1;
  END LOOP;
  PERFORM set_config('af.servidor_plano', '', true);
  RETURN n;
END $$;

-- Situação do próprio usuário (dias restantes calculados pelo relógio do
-- servidor). Também concede o teste se o cadastro foi confirmado depois.
CREATE OR REPLACE FUNCTION public.af_trial_meu_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u uuid := auth.uid(); p record; c record;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  PERFORM public.af_trial_expirar(u);
  PERFORM public.af_trial_conceder_interno(u);
  SELECT trial_inicio, trial_fim, trial_status, trial_plano, subscription_plan, trial_avisos INTO p FROM public.perfis WHERE id = u;
  SELECT ativa INTO c FROM public.af_campanhas WHERE id = 'lancamento';
  RETURN jsonb_build_object(
    'status', p.trial_status, 'inicio', p.trial_inicio, 'fim', p.trial_fim, 'plano', p.trial_plano,
    'plano_atual', p.subscription_plan, 'agora', now(), 'avisos', coalesce(p.trial_avisos, '{}'::jsonb),
    'dias_restantes', CASE WHEN p.trial_status = 'ativo' AND p.trial_fim > now()
                           THEN ceil(extract(epoch FROM (p.trial_fim - now())) / 86400)::int ELSE 0 END,
    'campanha_ativa', coalesce(c.ativa, false));
END $$;

-- Registra que o aviso de 7, 3 ou 1 dia já foi exibido/enviado (sem duplicar).
CREATE OR REPLACE FUNCTION public.af_trial_marcar_aviso(p_marco integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u uuid := auth.uid(); v jsonb;
BEGIN
  IF u IS NULL OR p_marco NOT IN (7, 3, 1) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  SELECT trial_avisos INTO v FROM public.perfis WHERE id = u AND trial_status = 'ativo';
  IF v IS NULL OR v ? p_marco::text THEN RETURN false; END IF;
  PERFORM set_config('af.servidor_plano', '1', true);
  UPDATE public.perfis SET trial_avisos = v || jsonb_build_object(p_marco::text, now()) WHERE id = u;
  PERFORM set_config('af.servidor_plano', '', true);
  RETURN true;
END $$;

-- Gatilhos: concessão ao criar o perfil e ao confirmar o e-mail.
CREATE OR REPLACE FUNCTION public.af_trial_ao_criar_perfil()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN PERFORM public.af_trial_conceder_interno(NEW.id); RETURN NULL; END $$;
DROP TRIGGER IF EXISTS zz_af_trial_ao_criar_perfil ON public.perfis;
CREATE TRIGGER zz_af_trial_ao_criar_perfil AFTER INSERT ON public.perfis
  FOR EACH ROW EXECUTE FUNCTION public.af_trial_ao_criar_perfil();

CREATE OR REPLACE FUNCTION public.af_trial_ao_confirmar_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL THEN
    PERFORM public.af_trial_conceder_interno(NEW.id);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS zz_af_trial_ao_confirmar_email ON auth.users;
CREATE TRIGGER zz_af_trial_ao_confirmar_email AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.af_trial_ao_confirmar_email();

-- ── 4. Administração (somente admin real; validado no banco) ────────────────
CREATE OR REPLACE FUNCTION public.af_admin_trial_prorrogar(p_usuario uuid, p_dias integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p record;
BEGIN
  IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_dias IS NULL OR p_dias NOT BETWEEN 1 AND 90 THEN RAISE EXCEPTION 'Informe de 1 a 90 dias'; END IF;
  SELECT * INTO p FROM public.perfis WHERE id = p_usuario FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado'; END IF;
  IF p.papel = 'admin' OR coalesce(p.plano_override, false) THEN RAISE EXCEPTION 'Conta com acesso administrativo ou permanente'; END IF;
  IF p.trial_status IS NULL OR p.trial_status NOT IN ('ativo', 'expirado', 'encerrado') THEN RAISE EXCEPTION 'Usuário sem período experimental'; END IF;
  IF p.subscription_plan NOT IN ('free', p.trial_plano) THEN RAISE EXCEPTION 'Usuário possui assinatura ativa'; END IF;
  PERFORM set_config('af.servidor_plano', '1', true);
  UPDATE public.perfis
     SET trial_fim = greatest(coalesce(trial_fim, now()), now()) + make_interval(days => p_dias),
         trial_status = 'ativo', subscription_plan = trial_plano
   WHERE id = p_usuario;
  IF p.trial_plano = 'empresas' THEN
    INSERT INTO public.af_empresa_habilitacoes (usuario_id, ativo) VALUES (p_usuario, true)
    ON CONFLICT (usuario_id) DO UPDATE SET ativo = true;
  END IF;
  PERFORM set_config('af.servidor_plano', '', true);
  RETURN jsonb_build_object('fim', (SELECT trial_fim FROM public.perfis WHERE id = p_usuario));
END $$;

CREATE OR REPLACE FUNCTION public.af_admin_trial_encerrar(p_usuario uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p record;
BEGIN
  IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.perfis WHERE id = p_usuario FOR UPDATE;
  IF NOT FOUND OR p.trial_status IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Usuário sem período experimental ativo'; END IF;
  PERFORM set_config('af.servidor_plano', '1', true);
  IF p.subscription_plan = p.trial_plano AND NOT coalesce(p.plano_override, false) THEN
    UPDATE public.perfis SET subscription_plan = 'free', trial_status = 'encerrado', trial_fim = now() WHERE id = p_usuario;
    IF p.trial_plano = 'empresas' THEN UPDATE public.af_empresa_habilitacoes SET ativo = false WHERE usuario_id = p_usuario; END IF;
  ELSE
    UPDATE public.perfis SET trial_status = 'convertido' WHERE id = p_usuario;
  END IF;
  PERFORM set_config('af.servidor_plano', '', true);
END $$;

CREATE OR REPLACE FUNCTION public.af_admin_acesso_permanente(p_usuario uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('af.servidor_plano', '1', true);
  UPDATE public.perfis
     SET subscription_plan = 'empresas', plano_override = true,
         trial_status = CASE WHEN trial_status = 'ativo' THEN 'convertido' ELSE trial_status END
   WHERE id = p_usuario;
  IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado'; END IF;
  INSERT INTO public.af_empresa_habilitacoes (usuario_id, ativo) VALUES (p_usuario, true)
  ON CONFLICT (usuario_id) DO UPDATE SET ativo = true;
  PERFORM set_config('af.servidor_plano', '', true);
END $$;

CREATE OR REPLACE FUNCTION public.af_admin_campanha(p_ativa boolean DEFAULT NULL, p_duracao integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c record;
BEGIN
  IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_duracao IS NOT NULL AND p_duracao NOT BETWEEN 1 AND 90 THEN RAISE EXCEPTION 'Duração de 1 a 90 dias'; END IF;
  IF p_ativa IS NOT NULL OR p_duracao IS NOT NULL THEN
    -- Só afeta novos cadastros: testes já concedidos continuam até o vencimento.
    UPDATE public.af_campanhas SET ativa = coalesce(p_ativa, ativa), duracao_dias = coalesce(p_duracao, duracao_dias),
           atualizado_em = now(), atualizado_por = auth.uid() WHERE id = 'lancamento';
  END IF;
  SELECT * INTO c FROM public.af_campanhas WHERE id = 'lancamento';
  RETURN jsonb_build_object('ativa', c.ativa, 'duracao_dias', c.duracao_dias, 'plano', c.plano,
    'em_teste', (SELECT count(*) FROM public.perfis WHERE trial_status = 'ativo' AND trial_fim > now()),
    'vencendo_7_dias', (SELECT count(*) FROM public.perfis WHERE trial_status = 'ativo' AND trial_fim > now() AND trial_fim <= now() + interval '7 days'));
END $$;

-- Atribuição de plano pelo admin (mesma regra anterior) encerra o teste ativo
-- como convertido, para o vencimento não desfazer o plano atribuído.
CREATE OR REPLACE FUNCTION public.af_admin_atribuir_plano(p_usuario uuid, p_plano text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
 IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
 IF p_plano IS NULL OR p_plano NOT IN ('free', 'premium', 'plus', 'empresas') THEN RAISE EXCEPTION 'Plano inválido'; END IF;
 UPDATE public.perfis SET subscription_plan = p_plano, plano_override = false,
        trial_status = CASE WHEN trial_status = 'ativo' THEN (CASE WHEN p_plano = 'free' THEN 'encerrado' ELSE 'convertido' END) ELSE trial_status END
  WHERE id = p_usuario;
 IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado'; END IF;
 INSERT INTO public.af_empresa_habilitacoes (usuario_id, ativo) VALUES (p_usuario, p_plano = 'empresas')
 ON CONFLICT (usuario_id) DO UPDATE SET ativo = excluded.ativo;
END $$;

-- ── 5. Identidade dos ambientes ─────────────────────────────────────────────
ALTER TABLE public.family_groups ADD COLUMN IF NOT EXISTS foto_caminho text;
ALTER TABLE public.af_empresas ADD COLUMN IF NOT EXISTS logo_caminho text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'family_groups_foto_caminho_check') THEN
    ALTER TABLE public.family_groups ADD CONSTRAINT family_groups_foto_caminho_check
      CHECK (foto_caminho IS NULL OR foto_caminho ~ ('^familia/' || id::text || '/[A-Za-z0-9._-]{1,80}$'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_empresas_logo_caminho_check') THEN
    ALTER TABLE public.af_empresas ADD CONSTRAINT af_empresas_logo_caminho_check
      CHECK (logo_caminho IS NULL OR logo_caminho ~ ('^empresa/' || id::text || '/[A-Za-z0-9._-]{1,80}$'));
  END IF;
END $$;

-- Papel do usuário no ambiente dono da pasta: 'admin' | 'membro' | NULL.
CREATE OR REPLACE FUNCTION public.af_ambiente_papel_pasta(p_caminho text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_tipo text := split_part(p_caminho, '/', 1); v_txt text := split_part(p_caminho, '/', 2); v_id uuid; v text;
BEGIN
  IF auth.uid() IS NULL OR v_txt !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
  v_id := v_txt::uuid;
  IF v_tipo = 'familia' THEN
    SELECT m.papel INTO v FROM public.family_members m JOIN public.family_groups g ON g.id = m.group_id
     WHERE m.group_id = v_id AND m.user_id = auth.uid() AND m.ativo AND g.ativo;
    RETURN CASE WHEN v = 'admin' THEN 'admin' WHEN v IS NOT NULL THEN 'membro' END;
  ELSIF v_tipo = 'empresa' THEN
    SELECT m.papel INTO v FROM public.af_empresa_membros m JOIN public.af_empresas e ON e.id = m.empresa_id
     WHERE m.empresa_id = v_id AND m.usuario_id = auth.uid() AND m.ativo AND e.ativo;
    RETURN CASE WHEN v IN ('titular', 'admin') THEN 'admin' WHEN v IS NOT NULL THEN 'membro' END;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.af_ambiente_papel_pasta(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_ambiente_papel_pasta(text) TO authenticated;

DO $$ BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS af_ambiente_foto_leitura ON storage.objects;
    CREATE POLICY af_ambiente_foto_leitura ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'avatares' AND public.af_ambiente_papel_pasta(name) IS NOT NULL);
    DROP POLICY IF EXISTS af_ambiente_foto_envio ON storage.objects;
    CREATE POLICY af_ambiente_foto_envio ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'avatares' AND public.af_ambiente_papel_pasta(name) = 'admin');
    DROP POLICY IF EXISTS af_ambiente_foto_exclusao ON storage.objects;
    CREATE POLICY af_ambiente_foto_exclusao ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'avatares' AND public.af_ambiente_papel_pasta(name) = 'admin');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.af_ambiente_identidade(p_tipo text, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_papel text := public.af_ambiente_papel_pasta(p_tipo || '/' || p_id::text || '/x'); v_nome text; v_foto text;
BEGIN
  IF v_papel IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_tipo = 'familia' THEN SELECT nome, foto_caminho INTO v_nome, v_foto FROM public.family_groups WHERE id = p_id;
  ELSE SELECT nome, logo_caminho INTO v_nome, v_foto FROM public.af_empresas WHERE id = p_id; END IF;
  RETURN jsonb_build_object('nome', v_nome, 'foto', v_foto, 'pode_editar', v_papel = 'admin');
END $$;

-- Define (ou remove, com p_caminho NULL) a foto. Devolve o caminho anterior
-- para o app apagar o arquivo antigo.
CREATE OR REPLACE FUNCTION public.af_ambiente_definir_foto(p_tipo text, p_id uuid, p_caminho text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_anterior text;
BEGIN
  IF p_tipo NOT IN ('familia', 'empresa') THEN RAISE EXCEPTION 'Ambiente inválido'; END IF;
  IF coalesce(public.af_ambiente_papel_pasta(p_tipo || '/' || p_id::text || '/x'), '') <> 'admin' THEN
    RAISE EXCEPTION 'Somente o administrador do ambiente pode alterar a imagem' USING ERRCODE = '42501';
  END IF;
  IF p_caminho IS NOT NULL AND p_caminho !~ ('^' || p_tipo || '/' || p_id::text || '/[A-Za-z0-9._-]{1,80}$') THEN
    RAISE EXCEPTION 'Caminho de imagem inválido';
  END IF;
  IF p_tipo = 'familia' THEN
    SELECT foto_caminho INTO v_anterior FROM public.family_groups WHERE id = p_id FOR UPDATE;
    UPDATE public.family_groups SET foto_caminho = p_caminho WHERE id = p_id;
  ELSE
    SELECT logo_caminho INTO v_anterior FROM public.af_empresas WHERE id = p_id FOR UPDATE;
    UPDATE public.af_empresas SET logo_caminho = p_caminho WHERE id = p_id;
  END IF;
  RETURN v_anterior;
END $$;

-- ── 6. Permissões das funções ───────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.af_trial_hash_email(text), public.af_trial_conceder_interno(uuid), public.af_trial_expirar(uuid),
  public.af_trial_ao_criar_perfil(), public.af_trial_ao_confirmar_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.af_trial_meu_status(), public.af_trial_marcar_aviso(integer),
  public.af_admin_trial_prorrogar(uuid, integer), public.af_admin_trial_encerrar(uuid), public.af_admin_acesso_permanente(uuid),
  public.af_admin_campanha(boolean, integer), public.af_admin_atribuir_plano(uuid, text),
  public.af_ambiente_identidade(text, uuid), public.af_ambiente_definir_foto(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_trial_meu_status(), public.af_trial_marcar_aviso(integer),
  public.af_admin_trial_prorrogar(uuid, integer), public.af_admin_trial_encerrar(uuid), public.af_admin_acesso_permanente(uuid),
  public.af_admin_campanha(boolean, integer), public.af_admin_atribuir_plano(uuid, text),
  public.af_ambiente_identidade(text, uuid), public.af_ambiente_definir_foto(text, uuid, text) TO authenticated;

-- ── 6b. Push de vencimento do teste (7, 3 e 1 dia) ─────────────────────────
-- Chamada só pela Edge Function push-notificacoes (service_role). Reserva o
-- marco em trial_avisos (chave push_N) antes de devolver: nunca envia duas
-- vezes o mesmo aviso. Só aparelhos ativos com notificações do app ligadas.
CREATE OR REPLACE FUNCTION public.af_trial_avisos_reservar()
RETURNS TABLE (uid uuid, sub_id uuid, marco integer, primeiro_nome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p record; v_marco integer; v_dias integer;
BEGIN
  PERFORM set_config('af.servidor_plano', '1', true);
  FOR p IN SELECT id, nome, trial_fim, trial_avisos FROM public.perfis
            WHERE trial_status = 'ativo' AND trial_fim > now() AND trial_fim <= now() + interval '7 days' AND ativo IS TRUE
            FOR UPDATE SKIP LOCKED
  LOOP
    v_dias := ceil(extract(epoch FROM (p.trial_fim - now())) / 86400)::int;
    v_marco := CASE WHEN v_dias <= 1 THEN 1 WHEN v_dias <= 3 THEN 3 ELSE 7 END;
    IF coalesce(p.trial_avisos, '{}'::jsonb) ? ('push_' || v_marco) THEN CONTINUE; END IF;
    UPDATE public.perfis SET trial_avisos = coalesce(trial_avisos, '{}'::jsonb) || jsonb_build_object('push_' || v_marco, now()) WHERE id = p.id;
    RETURN QUERY SELECT p.id, s.id, v_marco, split_part(coalesce(p.nome, ''), ' ', 1)
      FROM public.push_subscriptions s WHERE s.usuario_id = p.id AND s.ativo IS TRUE AND s.af_diario IS TRUE;
  END LOOP;
  PERFORM set_config('af.servidor_plano', '', true);
END $$;
REVOKE ALL ON FUNCTION public.af_trial_avisos_reservar() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.af_trial_avisos_reservar() TO service_role;
  END IF;
END $$;

-- ── 6c. Mini CRM: último e próximo contato do interessado ───────────────────
-- Atualização continua restrita ao admin (policy "Interesses: atualizar").
DO $$ BEGIN
  IF to_regclass('public.consultoria_interesses') IS NOT NULL THEN
    ALTER TABLE public.consultoria_interesses
      ADD COLUMN IF NOT EXISTS ultimo_contato_em timestamptz,
      ADD COLUMN IF NOT EXISTS proximo_contato date;
  END IF;
END $$;

-- ── 6d. Histórico das importações de posições de investimento ───────────────
-- Uma linha por investimento atualizado/cadastrado a partir de uma posição
-- consolidada, ligada a public.importacoes do mesmo usuário. Permite desfazer
-- depois, somente sem conflito (valor atual ainda igual ao importado).
DO $$ BEGIN
  IF to_regclass('public.importacoes') IS NOT NULL THEN
    CREATE TABLE IF NOT EXISTS public.af_importacao_posicoes (
      id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      importacao_id   uuid NOT NULL,
      usuario_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      investimento_id uuid NOT NULL,
      acao            text NOT NULL CHECK (acao IN ('atualizado', 'criado')),
      valor_anterior  numeric(14,2),
      valor_novo      numeric(14,2) NOT NULL CHECK (valor_novo >= 0),
      desfeito_em     timestamptz,
      criado_em       timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT af_importacao_posicoes_imp_fk FOREIGN KEY (importacao_id, usuario_id)
        REFERENCES public.importacoes (id, usuario_id) ON DELETE CASCADE
    );
    ALTER TABLE public.af_importacao_posicoes ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS af_imp_pos_select ON public.af_importacao_posicoes;
    CREATE POLICY af_imp_pos_select ON public.af_importacao_posicoes FOR SELECT TO authenticated USING (usuario_id = auth.uid());
    DROP POLICY IF EXISTS af_imp_pos_insert ON public.af_importacao_posicoes;
    CREATE POLICY af_imp_pos_insert ON public.af_importacao_posicoes FOR INSERT TO authenticated
      WITH CHECK (usuario_id = auth.uid() AND EXISTS (SELECT 1 FROM public.investimentos i WHERE i.id = investimento_id AND i.usuario_id = auth.uid()));
    DROP POLICY IF EXISTS af_imp_pos_update ON public.af_importacao_posicoes;
    CREATE POLICY af_imp_pos_update ON public.af_importacao_posicoes FOR UPDATE TO authenticated
      USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());
    REVOKE ALL ON TABLE public.af_importacao_posicoes FROM PUBLIC, anon, authenticated;
    GRANT SELECT, INSERT ON TABLE public.af_importacao_posicoes TO authenticated;
    GRANT UPDATE (desfeito_em) ON TABLE public.af_importacao_posicoes TO authenticated;
    CREATE INDEX IF NOT EXISTS af_imp_pos_importacao_idx ON public.af_importacao_posicoes (importacao_id);
  END IF;
END $$;

-- Desfaz uma importação de posições (SECURITY INVOKER: a RLS de investimentos
-- vale). Restaura o valor anterior só quando o valor atual ainda é o importado
-- e não fica abaixo da reserva vinculada; remove investimentos criados só se
-- não tiverem movimentações. O restante é devolvido como conflito.
CREATE OR REPLACE FUNCTION public.af_importacao_posicoes_desfazer(p_importacao uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r record; v_inv record; v_ok integer := 0; v_conflitos jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  FOR r IN SELECT * FROM public.af_importacao_posicoes
            WHERE importacao_id = p_importacao AND usuario_id = auth.uid() AND desfeito_em IS NULL FOR UPDATE
  LOOP
    SELECT id, nome, valor_atual, reserva_valor INTO v_inv FROM public.investimentos WHERE id = r.investimento_id AND usuario_id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN
      v_conflitos := v_conflitos || jsonb_build_object('investimento_id', r.investimento_id, 'motivo', 'Investimento não encontrado');
    ELSIF v_inv.valor_atual <> r.valor_novo THEN
      v_conflitos := v_conflitos || jsonb_build_object('nome', v_inv.nome, 'motivo', 'Valor alterado depois da importação');
    ELSIF r.acao = 'atualizado' THEN
      IF coalesce(v_inv.reserva_valor, 0) > coalesce(r.valor_anterior, 0) THEN
        v_conflitos := v_conflitos || jsonb_build_object('nome', v_inv.nome, 'motivo', 'Reserva vinculada maior que o valor anterior');
        CONTINUE;
      END IF;
      UPDATE public.investimentos SET valor_atual = coalesce(r.valor_anterior, 0) WHERE id = v_inv.id AND usuario_id = auth.uid();
      UPDATE public.af_importacao_posicoes SET desfeito_em = now() WHERE id = r.id;
      v_ok := v_ok + 1;
    ELSE
      IF EXISTS (SELECT 1 FROM public.investimentos_movimentacoes m WHERE m.investimento_id = v_inv.id) THEN
        v_conflitos := v_conflitos || jsonb_build_object('nome', v_inv.nome, 'motivo', 'Investimento já tem movimentações');
        CONTINUE;
      END IF;
      DELETE FROM public.investimentos WHERE id = v_inv.id AND usuario_id = auth.uid();
      UPDATE public.af_importacao_posicoes SET desfeito_em = now() WHERE id = r.id;
      v_ok := v_ok + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('desfeitos', v_ok, 'conflitos', v_conflitos);
END $$;
REVOKE ALL ON FUNCTION public.af_importacao_posicoes_desfazer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_importacao_posicoes_desfazer(uuid) TO authenticated;

-- ── 7. Vencimento automático no servidor (pg_cron, quando instalado) ────────
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-trial-expirar';
    PERFORM cron.schedule('af-trial-expirar', '*/30 * * * *', 'SELECT public.af_trial_expirar()');
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- VALIDAÇÃO (DEV)
-- SELECT id, ativa, duracao_dias, plano FROM public.af_campanhas;
-- SELECT count(*) FILTER (WHERE trial_status = 'ativo') FROM public.perfis;
-- SELECT jobname, schedule FROM cron.job WHERE jobname = 'af-trial-expirar';
-- ============================================================

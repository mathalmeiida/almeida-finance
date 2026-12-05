-- ROLLBACK de 202612090001_af_lancamento_trial_identidade_DEV.sql
-- Remove funções, gatilhos, políticas e o agendamento. Preserva as colunas e
-- tabelas novas (datas do teste, hashes e caminhos das imagens) para não
-- perder histórico; descomente o bloco final só se quiser apagá-las.
-- Testes ativos NÃO são revertidos automaticamente: conferir antes com
--   SELECT id, subscription_plan, trial_fim FROM public.perfis WHERE trial_status = 'ativo';
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-trial-expirar';
  END IF;
END $$;
DROP TRIGGER IF EXISTS zz_af_trial_ao_criar_perfil ON public.perfis;
DROP TRIGGER IF EXISTS zz_af_trial_ao_confirmar_email ON auth.users;
DO $$ BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS af_ambiente_foto_leitura ON storage.objects;
    DROP POLICY IF EXISTS af_ambiente_foto_envio ON storage.objects;
    DROP POLICY IF EXISTS af_ambiente_foto_exclusao ON storage.objects;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.af_trial_ao_criar_perfil();
DROP FUNCTION IF EXISTS public.af_trial_ao_confirmar_email();
DROP FUNCTION IF EXISTS public.af_trial_meu_status();
DROP FUNCTION IF EXISTS public.af_trial_marcar_aviso(integer);
DROP FUNCTION IF EXISTS public.af_trial_expirar(uuid);
DROP FUNCTION IF EXISTS public.af_trial_conceder_interno(uuid);
DROP FUNCTION IF EXISTS public.af_trial_hash_email(text);
DROP FUNCTION IF EXISTS public.af_admin_trial_prorrogar(uuid, integer);
DROP FUNCTION IF EXISTS public.af_admin_trial_encerrar(uuid);
DROP FUNCTION IF EXISTS public.af_admin_acesso_permanente(uuid);
DROP FUNCTION IF EXISTS public.af_admin_campanha(boolean, integer);
DROP FUNCTION IF EXISTS public.af_ambiente_identidade(text, uuid);
DROP FUNCTION IF EXISTS public.af_ambiente_definir_foto(text, uuid, text);
DROP FUNCTION IF EXISTS public.af_ambiente_papel_pasta(text);
DROP FUNCTION IF EXISTS public.af_trial_avisos_reservar();
DROP FUNCTION IF EXISTS public.af_importacao_posicoes_desfazer(uuid);
-- Histórico de posições e colunas do CRM são preservados (ver bloco opcional).

DROP TRIGGER IF EXISTS zz_af_trial_proteger_perfil ON public.perfis;
DROP FUNCTION IF EXISTS public.af_trial_proteger_perfil();

-- Versões anteriores restauradas (prevenir_escalacao_privilegios só onde existir).
DO $do$ BEGIN
  IF to_regprocedure('public.prevenir_escalacao_privilegios()') IS NOT NULL THEN
    EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.prevenir_escalacao_privilegios()
    RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
    BEGIN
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
CREATE OR REPLACE FUNCTION public.af_admin_atribuir_plano(p_usuario uuid, p_plano text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
 IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
 IF p_plano IS NULL OR p_plano NOT IN ('free', 'premium', 'plus', 'empresas') THEN RAISE EXCEPTION 'Plano inválido'; END IF;
 UPDATE public.perfis SET subscription_plan = p_plano, plano_override = false WHERE id = p_usuario;
 IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado'; END IF;
 INSERT INTO public.af_empresa_habilitacoes (usuario_id, ativo) VALUES (p_usuario, p_plano = 'empresas')
 ON CONFLICT (usuario_id) DO UPDATE SET ativo = excluded.ativo;
END $$;
REVOKE ALL ON FUNCTION public.af_admin_atribuir_plano(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_admin_atribuir_plano(uuid, text) TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';

-- Remoção completa (opcional, apaga dados do período experimental):
-- ALTER TABLE public.perfis DROP CONSTRAINT IF EXISTS perfis_trial_status_check,
--   DROP COLUMN IF EXISTS trial_inicio, DROP COLUMN IF EXISTS trial_fim, DROP COLUMN IF EXISTS trial_plano,
--   DROP COLUMN IF EXISTS trial_status, DROP COLUMN IF EXISTS trial_avisos;
-- ALTER TABLE public.family_groups DROP CONSTRAINT IF EXISTS family_groups_foto_caminho_check, DROP COLUMN IF EXISTS foto_caminho;
-- ALTER TABLE public.af_empresas DROP CONSTRAINT IF EXISTS af_empresas_logo_caminho_check, DROP COLUMN IF EXISTS logo_caminho;
-- DROP TABLE IF EXISTS public.af_trial_registros; DROP TABLE IF EXISTS public.af_campanhas;
-- DROP TABLE IF EXISTS public.af_importacao_posicoes;
-- ALTER TABLE public.consultoria_interesses DROP COLUMN IF EXISTS ultimo_contato_em, DROP COLUMN IF EXISTS proximo_contato;

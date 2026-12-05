-- Almeida Empresas — agendamento da notificação diária (a cada 15 minutos).
-- Chama a Edge Function push-empresas; quem recebe é decidido por
-- af_push_empresa_reservar (v4). Sem segredos neste arquivo: a URL fica no
-- Vault como af_push_empresas_url e o segredo é o mesmo af_push_cron_secret
-- do push pessoal. Sem esses segredos a função não faz nada.
-- Requer pg_cron e pg_net. Não altera o job do push pessoal. Idempotente.
-- Rollback: SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-push-empresas';
--           DROP FUNCTION IF EXISTS public.af_push_empresas_disparar();
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.af_push_empresas_disparar() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_url text; v_segredo text; v_id bigint;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'af_push_empresas_url' LIMIT 1;
  SELECT decrypted_secret INTO v_segredo FROM vault.decrypted_secrets WHERE name = 'af_push_cron_secret' LIMIT 1;
  IF v_url IS NULL OR v_segredo IS NULL OR length(v_segredo) < 32 OR v_url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/push-empresas$' THEN
    RETURN NULL;
  END IF;
  SELECT net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-af-cron', v_segredo), body := '{}'::jsonb, timeout_milliseconds := 55000) INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.af_push_empresas_disparar() FROM PUBLIC, anon, authenticated;

DO $$ BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-push-empresas';
  PERFORM cron.schedule('af-push-empresas', '*/15 * * * *', 'SELECT public.af_push_empresas_disparar()');
END $$;
COMMIT;

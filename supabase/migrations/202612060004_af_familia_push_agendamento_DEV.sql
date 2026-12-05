-- Almeida Família — agendamento do envio de avisos da família (a cada 5 minutos).
-- Mesmo padrão de 202612030004: URL e segredo no Supabase Vault (af_push_familia_url e
-- af_push_cron_secret). Sem os segredos, não faz nada. Requer pg_cron e pg_net.
-- Aplicar depois de 202612060003 e de 202612030004. Idempotente. Somente DEV.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.af_familia_push_disparar() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_url text; v_segredo text; v_id bigint;
BEGIN
  -- Só chama a função quando há avisos pendentes.
  IF NOT EXISTS (SELECT 1 FROM public.af_familia_notif_fila WHERE status = 'pendente') THEN RETURN NULL; END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'af_push_familia_url' LIMIT 1;
  SELECT decrypted_secret INTO v_segredo FROM vault.decrypted_secrets WHERE name = 'af_push_cron_secret' LIMIT 1;
  IF v_url IS NULL OR v_segredo IS NULL OR length(v_segredo) < 32 OR v_url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/push-familia$' THEN
    RETURN NULL;
  END IF;
  SELECT net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-af-cron', v_segredo),
    body := '{}'::jsonb, timeout_milliseconds := 55000) INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_push_disparar() FROM PUBLIC, anon, authenticated;

DO $$ BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-push-familia';
  PERFORM cron.schedule('af-push-familia', '*/5 * * * *', 'SELECT public.af_familia_push_disparar()');
END $$;
COMMIT;

-- ALMEIDA CONSULTORIA — envio push das notificações (lembretes, confirmações).
-- A cada 5 minutos o banco chama a Edge Function push-consultoria, que usa
-- af_cons_push_reservar (202612070101). Sem segredos aqui: URL e segredo ficam
-- no Vault (af_cons_push_url e o já existente af_push_cron_secret). Sem eles a
-- função não faz nada. Sem pg_cron/pg_net o agendamento é apenas ignorado.
-- Idempotente; não altera o job af-push-notificacoes do push diário.
BEGIN;

CREATE OR REPLACE FUNCTION public.af_cons_push_disparar() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_url text; v_segredo text; v_id bigint;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL OR to_regnamespace('net') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1' INTO v_url USING 'af_cons_push_url';
  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1' INTO v_segredo USING 'af_push_cron_secret';
  IF v_url IS NULL OR v_segredo IS NULL OR length(v_segredo) < 32
     OR v_url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/push-consultoria$' THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 55000)'
    INTO v_id
    USING v_url, jsonb_build_object('Content-Type', 'application/json', 'x-af-cron', v_segredo), '{}'::jsonb;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.af_cons_push_disparar() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $c$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-consultoria-push'$c$;
    EXECUTE $c$SELECT cron.schedule('af-consultoria-push', '*/5 * * * *', 'SELECT public.af_cons_push_disparar()')$c$;
  ELSE
    RAISE NOTICE 'pg_cron ausente: agendamento do push da consultoria não criado';
  END IF;
END $$;

COMMIT;

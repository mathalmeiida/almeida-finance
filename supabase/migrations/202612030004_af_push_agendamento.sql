-- Agendamento das notificações: a cada 15 minutos o banco chama a Edge
-- Function push-notificacoes. Quem decide quem recebe é af_push_reservar
-- (horário e fuso de cada usuário, uma vez por turno e data local).
-- Sem segredos neste arquivo: a URL e o segredo ficam no Supabase Vault
-- (nomes af_push_url e af_push_cron_secret). Crie-os sem duplicar: use
-- vault.update_secret quando o nome já existir e vault.create_secret só
-- quando não existir (bloco pronto em supabase/dev/LEIA-ME_DEV.md).
-- Sem esses segredos a função não faz nada (não falha o agendamento).
-- Requer as extensões pg_cron e pg_net (Database → Extensions). Idempotente.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.af_push_disparar() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_url text; v_segredo text; v_id bigint;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'af_push_url' LIMIT 1;
  SELECT decrypted_secret INTO v_segredo FROM vault.decrypted_secrets WHERE name = 'af_push_cron_secret' LIMIT 1;
  IF v_url IS NULL OR v_segredo IS NULL OR length(v_segredo) < 32 OR v_url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/push-notificacoes$' THEN
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-af-cron', v_segredo),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  ) INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.af_push_disparar() FROM PUBLIC, anon, authenticated;

-- Um único agendamento: remove o job manual anterior (af-push-diario, a cada
-- 5 min, filtrando 08h/21h) e recria este. O rollback recria o anterior.
DO $$ BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('af-push-notificacoes', 'af-push-diario');
  PERFORM cron.schedule('af-push-notificacoes', '*/15 * * * *', 'SELECT public.af_push_disparar()');
END $$;
COMMIT;

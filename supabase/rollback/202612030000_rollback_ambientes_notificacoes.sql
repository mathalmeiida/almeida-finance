-- ROLLBACK das migrations 202612030001..0004 (ambientes e notificações).
-- Não apaga dados: as tabelas novas e as colunas novas de family_groups são
-- mantidas, apenas deixam de ser usadas. Desfaz o que muda comportamento:
--   1) remove o agendamento a cada 15 minutos;
--   2) restaura af_push_reservar original (08h e 21h, horário de Brasília,
--      formato lido pela versão anterior da Edge Function).
-- Depois deste SQL, publique a versão anterior da Edge Function
-- (commit 7e7f416: git checkout 7e7f416 -- supabase/functions/push-notificacoes).
-- e a versão anterior do site na Vercel (Promote do deploy anterior).
BEGIN;
DO $$ BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-push-notificacoes';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.af_push_disparar();
DROP FUNCTION IF EXISTS public.af_push_dados_financeiros(uuid);
-- Recria o job manual anterior (08h e 21h de Brasília), lendo o segredo do Vault.
DO $$ BEGIN
  IF to_regclass('cron.job') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'af-push-diario') THEN
    PERFORM cron.schedule('af-push-diario', '*/5 * * * *', $cmd$
 SELECT net.http_post(url:=(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='af_push_url'),headers:=jsonb_build_object('Content-Type','application/json','x-af-cron',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='af_push_cron_secret')),body:='{}'::jsonb,timeout_milliseconds:=60000) WHERE extract(hour FROM now() AT TIME ZONE 'America/Sao_Paulo') IN (8,21);
$cmd$);
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.af_push_reservar();
CREATE FUNCTION public.af_push_reservar() RETURNS TABLE(uid uuid, sub_id uuid, sub jsonb, dia date, periodo text) LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d date := (now() AT TIME ZONE 'America/Sao_Paulo')::date; h integer := extract(hour FROM now() AT TIME ZONE 'America/Sao_Paulo'); turno text;
BEGIN
 IF h=8 THEN turno:='manha'; ELSIF h=21 THEN turno:='noite'; ELSE RETURN; END IF;
 DELETE FROM public.af_push_diario_log l WHERE l.dia < d-30;
 RETURN QUERY WITH candidatos AS (
 SELECT DISTINCT ON(s.usuario_id) s.usuario_id,s.id,s.subscription FROM public.push_subscriptions s JOIN public.perfis p ON p.id=s.usuario_id
 WHERE s.ativo AND s.af_diario AND p.ativo IS TRUE AND s.plataforma IN ('ios','android') AND NOT EXISTS(SELECT 1 FROM public.af_push_diario_log l WHERE l.usuario_id=s.usuario_id AND l.dia=d AND l.periodo=turno)
 ORDER BY s.usuario_id,s.atualizado_em DESC NULLS LAST,s.id LIMIT 50
 ), reservas AS (
 INSERT INTO public.af_push_diario_log(usuario_id,dia,periodo,subscription_id) SELECT c.usuario_id,d,turno,c.id FROM candidatos c ON CONFLICT ON CONSTRAINT af_push_diario_log_pkey DO NOTHING RETURNING usuario_id,subscription_id
 ) SELECT c.usuario_id,c.id,c.subscription,d,turno FROM candidatos c JOIN reservas r ON r.usuario_id=c.usuario_id AND r.subscription_id=c.id;
END $$;
REVOKE ALL ON FUNCTION public.af_push_reservar() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.af_push_reservar() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;

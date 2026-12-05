-- ROLLBACK DESTRUTIVO — SOMENTE DEV. NUNCA executar em staging ou produção.
-- Em ambientes com clientes use 202612070100_rollback_af_consultoria_preserva_dados.sql.
-- Remove 202612070102_af_consultoria_push.sql e 202612070101_af_consultoria_central.sql
-- e volta a agenda ao modelo de 2026-10_consultoria_e_agenda (somente admin).
--
-- ATENÇÃO: apaga as tabelas novas e os dados delas (planos financeiros,
-- objetivos, notas internas, notificações, disponibilidade e bloqueios).
-- Faça backup antes:  pg_dump -t 'public.planos_financeiros' -t 'public.plano_objetivos'
--   -t 'public.consultoria_notas' -t 'public.consultoria_notificacoes'
--   -t 'public.consultoria_disponibilidade' -t 'public.consultoria_bloqueios'
-- As colunas novas de agendamentos são mantidas (não quebram o código antigo).
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $c$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-consultoria-push'$c$;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.af_cons_push_disparar();

DROP TRIGGER IF EXISTS trg_af_cons_notificar_agendamento ON public.agendamentos;
DROP TRIGGER IF EXISTS trg_af_cons_validar_agendamento ON public.agendamentos;

DROP TABLE IF EXISTS public.consultoria_notificacoes;
DROP TABLE IF EXISTS public.plano_objetivos;
DROP TABLE IF EXISTS public.planos_financeiros;
DROP TABLE IF EXISTS public.consultoria_notas;
DROP TABLE IF EXISTS public.consultoria_bloqueios;
DROP TABLE IF EXISTS public.consultoria_disponibilidade;

DROP FUNCTION IF EXISTS public.af_cons_push_reservar(integer);
DROP FUNCTION IF EXISTS public.af_cons_notificar_agendamento();
DROP FUNCTION IF EXISTS public.af_cons_notificar_plano();
DROP FUNCTION IF EXISTS public.af_cons_notificar_tarefa();
DROP FUNCTION IF EXISTS public.af_cons_notificar_admins(text, text, text, uuid, uuid);
DROP FUNCTION IF EXISTS public.af_cons_notificacoes_marcar_lidas(uuid[]);
DROP FUNCTION IF EXISTS public.af_cons_objetivo_atualizar(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.af_cons_publicar_plano(uuid);
DROP FUNCTION IF EXISTS public.af_cons_tocar_atualizado();
DROP FUNCTION IF EXISTS public.af_cons_reagendar(uuid, date, time);
DROP FUNCTION IF EXISTS public.af_cons_cancelar(uuid, text);
DROP FUNCTION IF EXISTS public.af_cons_agendar(text, date, time, text);
DROP FUNCTION IF EXISTS public.af_cons_horarios_livres(date, date, integer);
DROP FUNCTION IF EXISTS public.af_cons_validar_agendamento();
DROP FUNCTION IF EXISTS public.af_cons_quando(date, time);

DROP POLICY IF EXISTS "Agenda: cliente vê os próprios" ON public.agendamentos;

-- Status do modelo antigo: agendado | concluido | cancelado.
ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_status_check;
UPDATE public.agendamentos SET status = 'agendado' WHERE status IN ('pendente','confirmado','em_andamento');
UPDATE public.agendamentos SET status = 'cancelado' WHERE status = 'reagendado';
ALTER TABLE public.agendamentos ALTER COLUMN status SET DEFAULT 'agendado';
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_status_check CHECK (status IN ('agendado','concluido','cancelado'));
ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_sala_https_check;
ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_objetivo_check;
DROP FUNCTION IF EXISTS public.af_cons_inicio(date, time);

COMMIT;
NOTIFY pgrst, 'reload schema';

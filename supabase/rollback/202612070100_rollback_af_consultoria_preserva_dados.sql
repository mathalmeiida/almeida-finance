-- ROLLBACK NÃO DESTRUTIVO de 202612070102 e 202612070101 (uso em staging/produção).
-- Desliga a Consultoria nova sem apagar nenhum registro de cliente:
--   • para o push (job af-consultoria-push) e a geração de notificações;
--   • retira do cliente as ações por RPC (agendar, cancelar, reagendar,
--     concluir tarefa, marcar avisos, consultar horários);
--   • MANTÉM tabelas, colunas, policies de leitura, status dos agendamentos,
--     planos, objetivos, notas, notificações, disponibilidade e bloqueios;
--   • MANTÉM a validação de conflito de horário (protege a agenda do consultor).
-- O consultor (admin) continua lendo e editando tudo pelas policies existentes.
-- Para reativar: reaplicar 202612070101, 0102, 0103 e 0104, nessa ordem
-- (idempotentes; os GRANTs, gatilhos e o horário de silêncio voltam). Para remoção definitiva (só DEV, com backup):
-- 202612070101_rollback_af_consultoria_DESTRUTIVO_DEV.sql.
-- Idempotente: pode rodar mais de uma vez.
BEGIN;

-- 1. Push: sem job e sem fila.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $c$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-consultoria-push'$c$;
  END IF;
END $$;
DO $$
BEGIN
  IF to_regprocedure('public.af_cons_push_disparar()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.af_cons_push_disparar() FROM PUBLIC, anon, authenticated, service_role;
  END IF;
  IF to_regprocedure('public.af_cons_push_reservar(integer)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.af_cons_push_reservar(integer) FROM PUBLIC, anon, authenticated, service_role;
  END IF;
END $$;

-- 2. Notificações: param de ser geradas (as existentes ficam guardadas e legíveis).
DO $$
BEGIN
  IF to_regclass('public.agendamentos') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_af_cons_notificar_agendamento ON public.agendamentos;
  END IF;
  IF to_regclass('public.planos_financeiros') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_af_cons_notificar_plano ON public.planos_financeiros;
  END IF;
  IF to_regclass('public.plano_objetivos') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_af_cons_notificar_tarefa ON public.plano_objetivos;
  END IF;
END $$;

-- 3. Ações do cliente por RPC: suspensas (as funções continuam existindo).
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.af_cons_horarios_livres(date, date, integer)',
    'public.af_cons_agendar(text, date, time, text)',
    'public.af_cons_cancelar(uuid, text)',
    'public.af_cons_reagendar(uuid, date, time)',
    'public.af_cons_publicar_plano(uuid)',
    'public.af_cons_objetivo_atualizar(uuid, boolean, text)',
    'public.af_cons_notificacoes_marcar_lidas(uuid[])'
  ] LOOP
    IF to_regprocedure(f) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    END IF;
  END LOOP;
END $$;

-- 4. Front anterior: volta a aceitar o status legado 'agendado' (nenhuma linha é
--    regravada). Ao reativar, 202612070101 converte 'agendado' em 'confirmado'
--    e restaura a CHECK estrita.
DO $$
BEGIN
  IF to_regclass('public.agendamentos') IS NOT NULL THEN
    ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_status_check;
    ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_status_check CHECK (status IN
      ('agendado','pendente','confirmado','em_andamento','concluido','cancelado','reagendado'));
  END IF;
END $$;

COMMIT;
NOTIFY pgrst, 'reload schema';

-- Conferência (somente leitura):
-- SELECT count(*) FROM public.agendamentos;           -- inalterado
-- SELECT count(*) FROM public.planos_financeiros;     -- inalterado
-- SELECT count(*) FROM public.consultoria_notificacoes;
-- SELECT has_function_privilege('authenticated', 'public.af_cons_agendar(text,date,time,text)', 'EXECUTE'); -- false

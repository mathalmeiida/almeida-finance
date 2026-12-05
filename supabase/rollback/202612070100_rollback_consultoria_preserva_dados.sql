-- ROLLBACK NÃO DESTRUTIVO de 202612070102 e 202612070101 (Almeida Consultoria).
-- Alternativa a supabase/rollback/202612070101_rollback_af_consultoria.sql (branch da
-- Consultoria), que apaga planos financeiros, objetivos, notas, notificações, disponibilidade
-- e bloqueios, e regrava o status dos agendamentos (reagendado → cancelado, sem volta).
--
-- Este arquivo NÃO apaga linha nenhuma e NÃO altera status gravado:
--   • desliga o envio push (cron e função de disparo) e cancela pushes ainda não enviados;
--   • remove os gatilhos novos em agendamentos/planos/objetivos (o código anterior volta a
--     gravar agendamentos sem a validação nova);
--   • amplia o CHECK de status para aceitar os valores antigos E os novos, com padrão
--     'agendado' (o código anterior grava 'agendado'; o histórico novo continua válido);
--   • retira das APIs as RPCs novas do cliente (revoga EXECUTE; as funções ficam no banco);
--   • mantém tabelas, colunas, políticas de leitura e dados.
-- Reaplicar 202612070101/0102 depois deste arquivo restaura tudo (são idempotentes).
-- Somente com backup prévio. Não aplicar em produção sem autorização.
BEGIN;

-- 1) Push
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $c$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-consultoria-push'$c$;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.af_cons_push_disparar();
DO $$ BEGIN
  IF to_regclass('public.consultoria_notificacoes') IS NOT NULL THEN
    -- Marca como "tratado" para o push não disparar tudo de uma vez se for reativado.
    UPDATE public.consultoria_notificacoes SET push_enviado_em = now() WHERE push_enviado_em IS NULL;
  END IF;
END $$;

-- 2) Gatilhos novos (comportamento), sem tocar dados
DROP TRIGGER IF EXISTS trg_af_cons_validar_agendamento ON public.agendamentos;
DROP TRIGGER IF EXISTS trg_af_cons_notificar_agendamento ON public.agendamentos;
DO $$ BEGIN
  IF to_regclass('public.planos_financeiros') IS NOT NULL THEN DROP TRIGGER IF EXISTS trg_af_cons_notificar_plano ON public.planos_financeiros; END IF;
  IF to_regclass('public.plano_objetivos') IS NOT NULL THEN DROP TRIGGER IF EXISTS trg_af_cons_notificar_tarefa ON public.plano_objetivos; END IF;
END $$;

-- 3) Status: aceita o conjunto antigo e o novo; nada é regravado.
ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_status_check;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_status_check CHECK (status IN
  ('agendado', 'pendente', 'confirmado', 'em_andamento', 'concluido', 'cancelado', 'reagendado'));
ALTER TABLE public.agendamentos ALTER COLUMN status SET DEFAULT 'agendado';

-- 4) RPCs novas fora da API (funções preservadas para reativação)
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.af_cons_horarios_livres(date, date, integer)', 'public.af_cons_agendar(text, date, time, text)',
    'public.af_cons_cancelar(uuid, text)', 'public.af_cons_reagendar(uuid, date, time)',
    'public.af_cons_publicar_plano(uuid)', 'public.af_cons_objetivo_atualizar(uuid, boolean, text)',
    'public.af_cons_notificacoes_marcar_lidas(uuid[])', 'public.af_cons_push_reservar(integer)'
  ] LOOP
    IF to_regprocedure(f) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    END IF;
  END LOOP;
END $$;

COMMIT;
NOTIFY pgrst, 'reload schema';

-- Depois: publicar o front anterior e remover a função push-consultoria
-- (supabase functions delete push-consultoria). Tabelas e dados continuam no banco.

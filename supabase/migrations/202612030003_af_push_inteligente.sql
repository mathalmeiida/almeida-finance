-- Notificações inteligentes: horários e fuso por usuário, desativação por
-- turno, limite do dia calculado pelo app (mesma lógica da Home) e
-- deduplicação por (usuário, data LOCAL, turno). Idempotente. Aplicar no DEV.
-- Requer agendar a função push-notificacoes a cada 15 minutos.
BEGIN;

CREATE TABLE IF NOT EXISTS public.af_notificacao_preferencias (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  manha_ativa boolean NOT NULL DEFAULT true,
  noite_ativa boolean NOT NULL DEFAULT true,
  horario_manha time NOT NULL DEFAULT '08:00',
  horario_noite time NOT NULL DEFAULT '20:00',
  fuso text NOT NULL DEFAULT 'America/Sao_Paulo',
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  -- Janelas sem sobreposição e sem virar a meia-noite (janela de envio de 1 h).
  CONSTRAINT af_notif_manha_ck CHECK (horario_manha BETWEEN '04:00' AND '12:00'),
  CONSTRAINT af_notif_noite_ck CHECK (horario_noite BETWEEN '16:00' AND '22:45')
);
CREATE OR REPLACE FUNCTION public.af_notif_validar() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = NEW.fuso) THEN
    RAISE EXCEPTION 'Fuso horário inválido' USING ERRCODE = '22023';
  END IF;
  NEW.atualizado_em := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.af_notif_validar() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_notif_validar ON public.af_notificacao_preferencias;
CREATE TRIGGER af_notif_validar BEFORE INSERT OR UPDATE ON public.af_notificacao_preferencias
  FOR EACH ROW EXECUTE FUNCTION public.af_notif_validar();
ALTER TABLE public.af_notificacao_preferencias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_notificacao_preferencias FROM anon, authenticated;
GRANT SELECT, DELETE ON public.af_notificacao_preferencias TO authenticated;
GRANT INSERT (usuario_id, manha_ativa, noite_ativa, horario_manha, horario_noite, fuso) ON public.af_notificacao_preferencias TO authenticated;
-- usuario_id no UPDATE: exigido pelo upsert do PostgREST; a policy impede trocar de dono.
GRANT UPDATE (usuario_id, manha_ativa, noite_ativa, horario_manha, horario_noite, fuso) ON public.af_notificacao_preferencias TO authenticated;
GRANT ALL ON public.af_notificacao_preferencias TO service_role;
DROP POLICY IF EXISTS af_notif_dono ON public.af_notificacao_preferencias;
CREATE POLICY af_notif_dono ON public.af_notificacao_preferencias FOR ALL TO authenticated
  USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());

-- Limite do dia calculado pela Home (fonte única). A notificação só usa o
-- valor quando ele foi calculado para a data local de hoje.
CREATE TABLE IF NOT EXISTS public.af_push_limite_diario (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  dia date NOT NULL,
  limite_centavos bigint NOT NULL CHECK (limite_centavos >= 0 AND limite_centavos <= 100000000000),
  estado text NOT NULL CHECK (estado IN ('positivo', 'zerado', 'negativo')),
  calculado_em timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public.af_push_limite_carimbo() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.calculado_em := now(); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.af_push_limite_carimbo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_push_limite_carimbo ON public.af_push_limite_diario;
CREATE TRIGGER af_push_limite_carimbo BEFORE INSERT OR UPDATE ON public.af_push_limite_diario
  FOR EACH ROW EXECUTE FUNCTION public.af_push_limite_carimbo();
ALTER TABLE public.af_push_limite_diario ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_push_limite_diario FROM anon, authenticated;
GRANT SELECT ON public.af_push_limite_diario TO authenticated;
GRANT INSERT (usuario_id, dia, limite_centavos, estado) ON public.af_push_limite_diario TO authenticated;
GRANT UPDATE (usuario_id, dia, limite_centavos, estado) ON public.af_push_limite_diario TO authenticated;
GRANT ALL ON public.af_push_limite_diario TO service_role;
DROP POLICY IF EXISTS af_push_limite_dono ON public.af_push_limite_diario;
CREATE POLICY af_push_limite_dono ON public.af_push_limite_diario FOR ALL TO authenticated
  USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());

-- Reserva atômica: no máximo um envio por usuário/turno/data local.
DROP FUNCTION IF EXISTS public.af_push_reservar();
CREATE FUNCTION public.af_push_reservar()
RETURNS TABLE(uid uuid, sub_id uuid, sub jsonb, dia date, periodo text, primeiro_nome text, limite_centavos bigint, estado text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.af_push_diario_log l WHERE l.dia < (now() AT TIME ZONE 'UTC')::date - 30;
  RETURN QUERY
  WITH base AS (
    SELECT DISTINCT ON (s.usuario_id) s.usuario_id, s.id AS sid, s.subscription,
      coalesce(pr.fuso, 'America/Sao_Paulo') AS fuso,
      coalesce(pr.manha_ativa, true) AS ma, coalesce(pr.noite_ativa, true) AS na,
      coalesce(pr.horario_manha, time '08:00') AS hm, coalesce(pr.horario_noite, time '20:00') AS hn,
      p.nome
    FROM public.push_subscriptions s
    JOIN public.perfis p ON p.id = s.usuario_id
    LEFT JOIN public.af_notificacao_preferencias pr ON pr.usuario_id = s.usuario_id
    WHERE s.ativo AND s.af_diario AND p.ativo IS TRUE AND s.plataforma IN ('ios', 'android')
    ORDER BY s.usuario_id, s.atualizado_em DESC NULLS LAST, s.id
  ), locais AS (
    SELECT b.*, (now() AT TIME ZONE b.fuso) AS agora_local FROM base b
  ), turnos AS (
    SELECT x.*, x.agora_local::date AS dia_local,
      CASE
        WHEN x.ma AND x.agora_local::time >= x.hm AND x.agora_local::time < x.hm + interval '1 hour' THEN 'manha'
        WHEN x.na AND x.agora_local::time >= x.hn AND x.agora_local::time < x.hn + interval '1 hour' THEN 'noite'
      END AS turno
    FROM locais x
  ), candidatos AS (
    SELECT t.* FROM turnos t
    WHERE t.turno IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.af_push_diario_log l WHERE l.usuario_id = t.usuario_id AND l.dia = t.dia_local AND l.periodo = t.turno)
    LIMIT 200
  ), reservas AS (
    INSERT INTO public.af_push_diario_log (usuario_id, dia, periodo, subscription_id)
    SELECT c.usuario_id, c.dia_local, c.turno, c.sid FROM candidatos c
    ON CONFLICT ON CONSTRAINT af_push_diario_log_pkey DO NOTHING
    RETURNING usuario_id, af_push_diario_log.dia, af_push_diario_log.periodo
  )
  SELECT c.usuario_id, c.sid, c.subscription, c.dia_local, c.turno,
    nullif(split_part(trim(coalesce(c.nome, '')), ' ', 1), ''),
    CASE WHEN c.turno = 'manha' THEN lim.limite_centavos END,
    CASE WHEN c.turno = 'manha' THEN lim.estado END
  FROM candidatos c
  JOIN reservas r ON r.usuario_id = c.usuario_id AND r.dia = c.dia_local AND r.periodo = c.turno
  LEFT JOIN public.af_push_limite_diario lim ON lim.usuario_id = c.usuario_id AND lim.dia = c.dia_local;
END $$;
REVOKE ALL ON FUNCTION public.af_push_reservar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_push_reservar() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- ALMEIDA CONSULTORIA — push respeita fuso e horário de silêncio do usuário (C5).
-- Usa as preferências que o usuário já configura no app:
--   • fuso: af_notificacao_preferencias.fuso (padrão America/Sao_Paulo);
--   • silêncio: af_familia_notif_preferencias.silencio_inicio/fim (padrão 22:00–07:00).
-- Durante o silêncio o push é ADIADO (não descartado) e enviado quando o silêncio
-- termina, até 12 h após a liberação. Exceções sensíveis ao horário que o próprio
-- usuário marcou: 'lembrete_15min' e 'sala_aberta' não são adiados, mas só valem
-- por 30 minutos. O aviso continua sempre visível dentro do app.
-- Só redefine af_cons_push_reservar (202612070101). Idempotente.
-- Rollback: supabase/rollback/202612070104_rollback_af_consultoria_push_preferencias.sql
BEGIN;

DO $$ BEGIN
  IF to_regclass('public.consultoria_notificacoes') IS NULL THEN
    RAISE EXCEPTION 'Pré-requisito ausente: 202612070101_af_consultoria_central.sql';
  END IF;
END $$;

-- Hora local do usuário dentro da janela de silêncio?
CREATE OR REPLACE FUNCTION public.af_cons_em_silencio(p_usuario uuid, p_agora timestamptz DEFAULT now())
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_fuso text := 'America/Sao_Paulo'; v_ini time := '22:00'; v_fim time := '07:00'; v_hora time;
BEGIN
  IF to_regclass('public.af_notificacao_preferencias') IS NOT NULL THEN
    EXECUTE 'SELECT fuso FROM public.af_notificacao_preferencias WHERE usuario_id = $1' INTO v_fuso USING p_usuario;
    v_fuso := coalesce(v_fuso, 'America/Sao_Paulo');
  END IF;
  IF to_regclass('public.af_familia_notif_preferencias') IS NOT NULL THEN
    EXECUTE 'SELECT silencio_inicio, silencio_fim FROM public.af_familia_notif_preferencias WHERE usuario_id = $1'
      INTO v_ini, v_fim USING p_usuario;
    v_ini := coalesce(v_ini, time '22:00'); v_fim := coalesce(v_fim, time '07:00');
  END IF;
  v_hora := (p_agora AT TIME ZONE v_fuso)::time;
  IF v_ini = v_fim THEN RETURN false; END IF;
  IF v_ini > v_fim THEN RETURN v_hora >= v_ini OR v_hora < v_fim; END IF;
  RETURN v_hora >= v_ini AND v_hora < v_fim;
EXCEPTION WHEN invalid_parameter_value THEN
  v_hora := (p_agora AT TIME ZONE 'America/Sao_Paulo')::time;
  RETURN v_hora >= time '22:00' OR v_hora < time '07:00';
END $$;
REVOKE ALL ON FUNCTION public.af_cons_em_silencio(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.af_cons_push_reservar(p_limite integer DEFAULT 200)
RETURNS TABLE (notificacao_id uuid, usuario_id uuid, titulo text, mensagem text, rota text, tipo text)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.consultoria_notificacoes n SET push_enviado_em = now()
   WHERE n.id IN (SELECT x.id FROM public.consultoria_notificacoes x
                   WHERE x.push_enviado_em IS NULL AND x.enviar_em <= now()
                     AND CASE WHEN x.tipo IN ('lembrete_15min', 'sala_aberta')
                              THEN x.enviar_em > now() - interval '30 minutes'
                              ELSE x.enviar_em > now() - interval '12 hours'
                                   AND NOT public.af_cons_em_silencio(x.usuario_id) END
                   ORDER BY x.enviar_em LIMIT least(greatest(coalesce(p_limite, 200), 1), 500)
                   FOR UPDATE SKIP LOCKED)
  RETURNING n.id, n.usuario_id, n.titulo, n.mensagem, n.rota, n.tipo
$$;
REVOKE ALL ON FUNCTION public.af_cons_push_reservar(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_push_reservar(integer) TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';

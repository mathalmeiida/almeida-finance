-- Rollback não destrutivo de 202612070104: volta af_cons_push_reservar à versão de
-- 202612070101 (sem silêncio) e remove a função auxiliar. Nenhum dado é alterado.
BEGIN;
CREATE OR REPLACE FUNCTION public.af_cons_push_reservar(p_limite integer DEFAULT 200)
RETURNS TABLE (notificacao_id uuid, usuario_id uuid, titulo text, mensagem text, rota text, tipo text)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.consultoria_notificacoes n SET push_enviado_em = now()
   WHERE n.id IN (SELECT x.id FROM public.consultoria_notificacoes x
                   WHERE x.push_enviado_em IS NULL AND x.enviar_em <= now() AND x.enviar_em > now() - interval '6 hours'
                   ORDER BY x.enviar_em LIMIT least(greatest(coalesce(p_limite, 200), 1), 500)
                   FOR UPDATE SKIP LOCKED)
  RETURNING n.id, n.usuario_id, n.titulo, n.mensagem, n.rota, n.tipo
$$;
REVOKE ALL ON FUNCTION public.af_cons_push_reservar(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_push_reservar(integer) TO service_role;
DROP FUNCTION IF EXISTS public.af_cons_em_silencio(uuid, timestamptz);
COMMIT;
NOTIFY pgrst, 'reload schema';

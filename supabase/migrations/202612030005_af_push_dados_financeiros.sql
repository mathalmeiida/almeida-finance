-- Leitura dos dados financeiros de UM usuário para a notificação da manhã.
-- O papel service_role não tem SELECT nas tabelas financeiras (endurecimento
-- anterior); em vez de conceder acesso amplo, esta função entrega somente as
-- linhas do usuário pedido, apenas para o service_role (Edge Function).
-- Somente leitura. Idempotente.
BEGIN;
CREATE OR REPLACE FUNCTION public.af_push_dados_financeiros(p_usuario uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    -- Só as chaves de interesse que existirem na tabela (ambientes antigos podem não ter todas).
    'perfil', (SELECT jsonb_object_agg(e.key, e.value)
        FROM public.perfis p, LATERAL jsonb_each(to_jsonb(p)) e
        WHERE p.id = p_usuario AND p.ativo IS TRUE
          AND e.key IN ('saldo_base', 'saldo_base_data', 'saldo_base_atualizado_em', 'reserva_percentual', 'modo_limite', 'limite_diario')),
    'receitas',          coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.receitas t WHERE t.usuario_id = p_usuario), '[]'::jsonb),
    'despesas',          coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.despesas t WHERE t.usuario_id = p_usuario), '[]'::jsonb),
    'parcelamentos',     coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.parcelamentos t WHERE t.usuario_id = p_usuario), '[]'::jsonb),
    'cartoes',           coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.cartoes t WHERE t.usuario_id = p_usuario), '[]'::jsonb),
    'comprasCartao',     coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.compras_cartao t WHERE t.usuario_id = p_usuario), '[]'::jsonb),
    'faturasInformadas', coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM public.faturas_cartao t WHERE t.usuario_id = p_usuario), '[]'::jsonb)
  )
$$;
REVOKE ALL ON FUNCTION public.af_push_dados_financeiros(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_push_dados_financeiros(uuid) TO service_role;
COMMIT;

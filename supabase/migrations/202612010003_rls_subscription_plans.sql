-- ============================================================
-- Auditoria 2026-12: subscription_plans sem RLS
--
-- A tabela subscription_plans (20261119000001_familia_whatsapp_base.sql) nunca
-- teve ROW LEVEL SECURITY. No Supabase, tabelas do schema public recebem
-- privilégios padrão para anon/authenticated; sem RLS, qualquer pessoa com a
-- chave pública poderia alterar preços e liberar recursos pagos
-- (familia_grupos, consultoria_acesso, whatsapp_msgs_mes) via PostgREST.
--
-- Correção: RLS ligada, leitura liberada (catálogo de planos não é secreto e
-- a tela de planos/recursos precisa dele) e escrita fechada para o cliente.
-- Alterações de plano continuam por migrations/RPCs administrativas
-- (SECURITY DEFINER), que não dependem destes privilégios.
--
-- Idempotente. Aplicar primeiro em DEV.
-- ============================================================

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscription_plans_leitura" ON public.subscription_plans;
CREATE POLICY "subscription_plans_leitura"
  ON public.subscription_plans
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.subscription_plans FROM anon, authenticated;
GRANT SELECT ON public.subscription_plans TO anon, authenticated;

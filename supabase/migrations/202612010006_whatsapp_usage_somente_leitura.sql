-- ============================================================
-- Auditoria 2026-12 (fase 2): contadores de uso do WhatsApp graváveis pelo cliente
--
-- A policy "Sistema atualiza uso" (FOR ALL, user_id = auth.uid()) deixava cada
-- usuário zerar ou alterar os próprios contadores de mensagens do mês e, com
-- isso, burlar o limite do plano. O cliente do app só LÊ esta tabela
-- (src/hooks/useWhatsAppUsage.js); a escrita deve ser feita pelo backend
-- (service_role, que ignora RLS).
--
-- Correção: remove a policy de escrita e revoga INSERT/UPDATE/DELETE do cliente.
-- Mantém a leitura do próprio uso ("Usuário vê próprio uso").
--
-- Idempotente. Aplicar primeiro em DEV.
-- ============================================================

DROP POLICY IF EXISTS "Sistema atualiza uso" ON public.whatsapp_usage;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.whatsapp_usage FROM anon, authenticated;
GRANT SELECT ON public.whatsapp_usage TO authenticated;

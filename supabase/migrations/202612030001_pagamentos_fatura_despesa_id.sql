-- ============================================================
-- Reparo 360°: coluna despesa_id ausente em pagamentos_fatura
--
-- 2026-01_sistema_pagamento_faturas.sql cria pagamentos_fatura SEM despesa_id.
-- 2026-10_sistema_pagamentos_final.sql usa CREATE TABLE IF NOT EXISTS (não
-- altera a tabela já existente), mas a trigger atualizar_fatura_apos_pagamento
-- grava despesa_id ao criar a despesa do pagamento e lê OLD.despesa_id ao
-- estornar. Em um banco montado pelas migrations nessa ordem, TODO pagamento
-- de fatura falha com: column "despesa_id" of relation "pagamentos_fatura"
-- does not exist.
--
-- Encontrado por supabase/tests/auditoria-migrations.mjs (PGlite).
--
-- Correção: adiciona a coluna (mesma definição da 2026-10) se faltar.
-- Não apaga nem altera dados. Pagamentos antigos ficam com despesa_id NULL;
-- o app continua identificando a despesa deles pela descrição gerada.
--
-- Idempotente. Aplicar primeiro em DEV.
-- ============================================================

ALTER TABLE public.pagamentos_fatura
  ADD COLUMN IF NOT EXISTS despesa_id UUID REFERENCES public.despesas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pagamentos_fatura_despesa
  ON public.pagamentos_fatura (despesa_id)
  WHERE despesa_id IS NOT NULL;

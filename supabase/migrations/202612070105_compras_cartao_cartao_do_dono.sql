-- SEGURANÇA (Individual): compra no cartão só no cartão do PRÓPRIO usuário.
-- Na produção a única regra de escrita de compras_cartao é "Usuário gerencia apenas
-- as próprias compras de cartão" (FOR ALL, usuario_id = auth.uid()): um usuário pode
-- gravar a própria compra apontando para o cartao_id de outra pessoa (comprovado no
-- staging, cópia da estrutura da produção). Substitui 2026-11_compras_cartao_cartao_do_dono,
-- que não pode ser aplicada na produção: ela só cria a leitura do dono quando não existe
-- nenhuma policy de SELECT, e as do consultor existem — o dono perderia a leitura.
-- Mantém usuario_ativo() e as policies do consultor. Não altera dados. Idempotente.
-- Rollback: supabase/rollback/202612070105_rollback_compras_cartao_cartao_do_dono.sql
BEGIN;
ALTER TABLE public.compras_cartao ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF to_regprocedure('public.usuario_ativo()') IS NULL THEN
    RAISE EXCEPTION 'Pré-requisito ausente: public.usuario_ativo()';
  END IF;
END $$;

DROP POLICY IF EXISTS "Usuário gerencia apenas as próprias compras de cartão" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: ver (dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: apagar (dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: inserir (dono + cartão do dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: atualizar (dono + cartão do dono)" ON public.compras_cartao;

CREATE POLICY "Compras cartão: ver (dono)" ON public.compras_cartao FOR SELECT
  USING (auth.uid() = usuario_id AND public.usuario_ativo());
CREATE POLICY "Compras cartão: apagar (dono)" ON public.compras_cartao FOR DELETE
  USING (auth.uid() = usuario_id AND public.usuario_ativo());
CREATE POLICY "Compras cartão: inserir (dono + cartão do dono)" ON public.compras_cartao FOR INSERT
  WITH CHECK (auth.uid() = usuario_id AND public.usuario_ativo()
    AND EXISTS (SELECT 1 FROM public.cartoes c WHERE c.id = cartao_id AND c.usuario_id = auth.uid()));
CREATE POLICY "Compras cartão: atualizar (dono + cartão do dono)" ON public.compras_cartao FOR UPDATE
  USING (auth.uid() = usuario_id AND public.usuario_ativo())
  WITH CHECK (auth.uid() = usuario_id AND public.usuario_ativo()
    AND EXISTS (SELECT 1 FROM public.cartoes c WHERE c.id = cartao_id AND c.usuario_id = auth.uid()));
COMMIT;
NOTIFY pgrst, 'reload schema';

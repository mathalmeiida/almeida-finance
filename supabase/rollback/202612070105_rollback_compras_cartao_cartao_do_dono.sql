-- Rollback de 202612070105: volta à policy única anterior da produção. Não altera dados.
BEGIN;
DROP POLICY IF EXISTS "Compras cartão: ver (dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: apagar (dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: inserir (dono + cartão do dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Compras cartão: atualizar (dono + cartão do dono)" ON public.compras_cartao;
DROP POLICY IF EXISTS "Usuário gerencia apenas as próprias compras de cartão" ON public.compras_cartao;
CREATE POLICY "Usuário gerencia apenas as próprias compras de cartão" ON public.compras_cartao FOR ALL
  USING (auth.uid() = usuario_id AND public.usuario_ativo())
  WITH CHECK (auth.uid() = usuario_id AND public.usuario_ativo());
COMMIT;
NOTIFY pgrst, 'reload schema';

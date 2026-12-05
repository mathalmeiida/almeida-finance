# Almeida Família — problemas encontrados fora do módulo

Encontrados durante a finalização do Almeida Família (branch `feature/almeida-familia`). Nada abaixo foi alterado pelo agente da Família.

| Responsável | Problema | Evidência |
|---|---|---|
| Arquitetura / motores | Cópia do motor na Edge Function diverge de `src/lib` (`motorFinanceiro.js`, `calcularParcelas.js`, `faturaCartao.js`, `calendarioBancario.js`). Há alterações não commitadas em `src/lib/motorFinanceiro.js` e `src/lib/calendarioBancario.js` na worktree `posso-comprar`. | `node tests/motor-financeiro.test.mjs` (falha "cópia da Edge Function idêntica") |
| Consultoria | `MeuPlanoFinanceiro.jsx` tem link para `/dashboard`, rota inexistente. | `node tests/ferramentas/verificar-rotas.mjs` |
| Consultoria | `calcular_progresso_objetivo(uuid)` em `202612040006_plano_financeiro.sql`: SECURITY DEFINER sem checagem de usuário e sem REVOKE de PUBLIC/anon. | `node tests/rls-estatico.test.mjs` |
| Auditoria | `criar_categoria_telefonia_para_usuarios()` em `20250604000002_categoria_telefonia.sql` (não versionado): SECURITY DEFINER sem `search_path`, sem checagem e sem REVOKE. As migrations `20250604*` referenciam a tabela `usuarios`, que não existe. | `node tests/rls-estatico.test.mjs`, `node supabase/tests/simular-migrations.mjs` |
| Auditoria | `202612040005_consultoria_agendamentos_v2.sql` e `202612040006_plano_financeiro.sql` falham na simulação: "missing FROM-clause entry for table old". | `node supabase/tests/simular-migrations.mjs` |
| Notificações (push) | `supabase/functions/push-notificacoes/*` tem alterações não commitadas de outro agente. O push da Família usa uma função separada (`push-familia`) para não mexer nelas. | `git status` |
| Ambiente | O CLI está vinculado a `gxfcfpdwyjqcrfssxgbi`, mas a conta logada não lista esse projeto. `almeida-finance-staging` está INACTIVE. O usuário de teste `teste-validacao-dev@example.com` não consegue entrar ("E-mail ou senha incorretos"). | `npx supabase projects list`, `tests/e2e/familia-home-dev.spec.js` |

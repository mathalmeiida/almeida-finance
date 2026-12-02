# Migrations obsoletas

Estas quatro variantes de `public.zerar_dados_financeiros()` foram substituídas por
`../2026-11_rpc_zerar_dados_financeiros_FINAL_LIMPO.sql`, que é a versão vigente.

Comparação feita na auditoria 2026-12 (corpo da função sem comentários):

| Arquivo | Diferença em relação à vigente |
|---------|--------------------------------|
| `2026-11_rpc_zerar_dados_financeiros.sql` | `DELETE` direto em `metas_investimentos` (quebra se a tabela não existe) e `UPDATE perfis SET atualizado_em` (a coluna não aparece em `schema.sql` nem nas migrations, então a função falha). |
| `..._CORRECAO.sql` e `..._CORRECAO_V2.sql` | Checam `metas_investimentos` por `information_schema` (equivalente), mas ainda gravam `atualizado_em`. |
| `..._CORRECAO_FINAL.sql` | Igual à vigente, exceto `atualizado_em` e mensagens com acento. |

Todas apagam exatamente as mesmas 17 tabelas, na mesma ordem. Pela ordem alfabética dos nomes,
`FINAL_LIMPO` era a última a ser aplicada, então ela já prevalecia em qualquer ambiente que aplicou todas em ordem.
Foram movidas (não apagadas) para não perder o histórico; o simulador e o CLI só leem `migrations/*.sql`, não esta pasta.
**Não aplique estes arquivos.** Se algum ambiente aplicou só uma delas, aplique a vigente.

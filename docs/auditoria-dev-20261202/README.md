# Consolidação segura — Almeida Finance — 02/12/2026

Este pacote é documentação para a branch `auditoria/consolidacao-dev`, não é uma cadeia executável de migrations. Copie a pasta `docs/auditoria-dev-20261202` para a raiz do projeto. Não copie para `supabase/migrations`. Não execute SQL, db push, merge ou deploy. Os 10 arquivos preservam o histórico DEV, não representam um patch de produção validado.

## Conciliação

| Histórico DEV | Arquivo local relacionado | Decisão antes de publicar |
|---|---|---|
| investimentos_base_dev_reparo | 2026-10_investimentos.sql | Comparar objetos existentes, constraints compostas, grants e reserva_modo; não recriar tabelas existentes. |
| investimentos_rpc_v4_dev_corrigida | 2026-10_investimentos_rpc.sql | Preservar assinatura e semântica esperada pelo frontend; versão local SECURITY DEFINER difere da DEV INVOKER. Revisar retorno, movimentações legadas, escrita direta, concorrência e grants. |
| metas_investimentos_dev_reparo | 2026-10_metas_investimentos.sql | Conciliar funções privadas, triggers, políticas e constraints sem duplicar; testar alocação concorrente. |
| receitas_frequencias_dias_do_mes_dev | 202612030002_receitas_frequencias_dias_do_mes.sql | Preservar CHECK de dias específicos obrigatórios, array unidimensional e ausência de NULL; script local remove CHECKs que mencionam frequencia. |
| seguranca_pagamentos_fatura_dev_reparo | 202612010002_seguranca_pagamentos_fatura.sql | Preservar validação de valor, identidade imutável, estorno, limite e search_path. |
| protege_exclusao_pagamentos_dev | 202612010005_protege_exclusao_pagamentos.sql | Conciliar trigger único e grants; validar cascata e zerar dados. |
| perfis_campos_financeiros_dev | 2026-10_reserva_configurada.sql; 2026-10_comece_por_aqui_dispensado.sql; 2026-11_limite_diario.sql | Preservar dados e defaults existentes; conferir campos reserva_atual e meta_reserva. |
| perfis_personalizacao_dev | 2026-10_cor_tema*.sql; 2026-11_atalhos_home.sql; 2026-11_perfil_foto_avatar.sql | Não executar temas antigos após modos; preservar preferências, validar CHECK de JSON objeto e tamanho 4096 bytes ausente no histórico DEV; criar bucket pela API e testar isolamento. |
| encerrar_minha_conta_dev | AuthContext.jsx | Integrar RPC; testar logout e acesso de sessões anteriores. |
| seguranca_contas_ativas_dev | políticas e RPCs de todos os módulos | Revisar dependências e funções SECURITY DEFINER; testar acesso revogado, compartilhamento e perfil desativado. |

## Estrutura local
60 SQL na raiz; quatro SQL em _obsoletas. Prefixo duplicado 202611280001 (af_acessos_familia e af_ficha_correcao). Há scripts de teste na pasta executável (TESTE_RLS, TESTE_RPC_CORRECAO e 2026-10_metas_investimentos_TESTES). Não renomear migrations já aplicadas sem conferir histórico de cada ambiente. A ordenação dos scripts legados não equivale a uma sequência CLI validada.

## Bloqueios de release
- Comparar schema e histórico PROD em leitura, mediante autorização específica; nenhum acesso PROD nesta etapa.
- Resolver SMTP e criar bucket privado avatares (5 MB, JPEG/PNG/WebP).
- Validar atalhos e aparência, retorno das RPCs e proteção de investimentos contra escrita direta.
- Revisar reset financeiro e cascatas, funções privilegiadas restantes e alertas do Security Advisor.
- Executar build, testes unitários, Playwright, concorrência real e PWA em DEV; verificar integração do encerramento.
- Preparar migrations incrementais específicas para PROD, testar em cópia compatível, backup e plano de rollback; autorização antes de qualquer publicação.

## Git
Após copiar somente a pasta docs, executar `git status --short` e `git diff --stat`. Não adicionar ZIPs, lista temporária, .env ou alterações locais não revisadas. Nenhum commit ou push foi feito por este pacote.

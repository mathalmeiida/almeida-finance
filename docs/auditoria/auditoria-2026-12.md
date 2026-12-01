# Auditoria Almeida Finance – dezembro/2026

Branch: `audit/almeida-finance-2026-12` (a partir de `main`, commit `a3acb18`).
Esta auditoria foi feita em um sandbox **sem acesso à internet** (nem npm, nem Supabase, nem Vercel). Por isso:

- `npm ci` falha (HTTP 403 do registry): **não foi possível rodar `vite build`, Playwright/E2E, nem os testes que dependem de `sharp` ou `@electric-sql/pglite`.**
- Não houve acesso a DEV nem a PROD do Supabase: **nenhuma migration foi aplicada e nenhuma política RLS foi testada contra um banco real.**
- Foi possível: ler todo o código, checar sintaxe e imports dos 193 arquivos de `src/` (TypeScript compiler, 0 erros), rodar os testes `node tests/*.test.mjs` que não precisam de dependências, e analisar as migrations estaticamente.

Nada neste documento é declarado "aprovado" sem a evidência indicada.

**Continuação:** `docs/auditoria/fase-2-offline.md` (correções adicionais, RLS, credenciais, divergências entre módulos) e `docs/auditoria/checklist-finalizacao.md` (o que falta testar no computador).

## 1. Problemas encontrados e corrigidos

| # | Gravidade | Problema | Correção | Evidência |
|---|-----------|----------|----------|-----------|
| 1 | **Crítica** | `aplicar-rls-agora.mjs` tinha uma chave **service_role** do projeto Supabase `gxfcfpdwyjqcrfssxgbi` (DEV) escrita no código. O arquivo foi para o GitHub no commit `545feab`. A chave ignora toda a RLS e expira só em 2034. O script nem usava a chave. | Chave removida do arquivo. **A chave continua no histórico do Git e precisa ser rotacionada no painel do Supabase** (ver seção 4). | `git grep` por JWT: só restam chaves `anon`/publishable (públicas por definição). |
| 2 | **Alta** | `buscar_historico_pagamentos`, `buscar_resumo_fatura`, `estornar_pagamento` e `validar_pagamento_fatura` eram `SECURITY DEFINER`, sem checar o dono e executáveis por `PUBLIC`/anon. Qualquer pessoa com a chave pública podia listar pagamentos e cartões de outros usuários (`buscar_historico_pagamentos(NULL, NULL, 1000)`) e estornar pagamento alheio. | Migration `202612010002`: funções viram `SECURITY INVOKER` (a RLS filtra pelo dono), `search_path` fixo, `REVOKE` de anon. | Análise estática da migration original. **Não executada em banco.** |
| 3 | **Alta** | A policy de INSERT em `pagamentos_fatura` só conferia `usuario_id`. Com um `fatura_id` alheio, o trigger `SECURITY DEFINER` atualizava a fatura de outro usuário. Só o cliente impedia pagar mais que o saldo da fatura (duplo clique/concorrência). | Mesma migration: trigger `BEFORE` que exige fatura do próprio usuário e recusa soma de pagamentos maior que `valor_total`, com `FOR UPDATE` na fatura. | Análise estática. **Não executada.** |
| 4 | **Alta** | `subscription_plans` sem RLS. Com os privilégios padrão do Supabase, qualquer pessoa poderia alterar preços e liberar Família/Consultoria/WhatsApp. | Migration `202612010003`: RLS ligada, só `SELECT`, escrita revogada. | Análise estática. **Não executada.** |
| 5 | Média | `validar_insert_perfil` aceitava o plano informado no INSERT (`COALESCE`). Usuário comum podia se atribuir `plus`. | Migration `202612010004`: usuário logado não-admin sempre entra como `free`. Trigger de signup e service_role não mudam. | Análise estática. **Não executada.** |
| 6 | Média | Dashboard (calendário e "próximos 7 dias"): cartão com vencimento dia 29–31 aparecia no mês seguinte (ou não aparecia) em meses curtos. | `dataNoMes()` ajusta ao último dia do mês. | `tests/datas-auditoria.test.mjs` (5 fusos). |
| 7 | Média | `rangeDoMes`, `FiltroPeriodo` ("Últimos 3/6 meses"), `useParcelamentos` (próximo vencimento) e calendário usavam `toISOString()` (UTC): dia errado à noite no Brasil (21h–24h) e sempre errado em fusos a leste de UTC. `setMonth(-3)` também estourava em dia 31. | `isoLocal()` e `dataNoMes()` em `utils.js`. | `tests/datas-auditoria.test.mjs`: reproduzido o erro no fuso `Asia/Tokyo` (`fim` do mês voltava 1 dia), corrigido nos 5 fusos. |
| 8 | Média | "Posso comprar?" dividia o saldo por "dias restantes no mês" (hora do aparelho), enquanto a Home divide até a próxima receita (hora de Brasília). O "limite por dia" mudava de uma tela para a outra. | `diasPlanejamento()` único em `utils.js`, usado pelas duas telas. | `tests/dias-planejamento.test.mjs` (virada de ano, bissexto, receita futura/passada). **Muda o número exibido em "Posso comprar?"** quando há receita futura cadastrada. |
| 9 | Média | `traduzirErro`: `codigo >= 500` tratava códigos SQLSTATE numéricos (ex.: `'23503'`) como erro de servidor. Mensagens próprias das regras do banco (em português) eram trocadas por texto genérico. | Usa só status HTTP real; passa adiante as mensagens `RAISE EXCEPTION` do banco; trata chave estrangeira. `usePagamentosFatura` agora usa `traduzirErro` (antes mostrava `"Erro ao registrar pagamento: <texto do Postgres>"`). | `tests/erros-amigaveis.test.mjs`. |
| 10 | Média | Rota legada `/onboarding-novo` gravava saldo e renda na tabela inexistente `usuarios` e ignorava o erro (dados perdidos sem aviso). | Rota redireciona para `/`. O onboarding vigente (6 etapas) continua sendo exibido automaticamente. O arquivo `OnboardingNovo.jsx` segue no repositório sem uso. | Rota alterada; `check` de imports sem erros. |
| 11 | Baixa | `vercel.json` sem cabeçalhos de segurança. | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`. Não encontrei `iframe` no app. | `tests/vercel-cache.test.mjs` continua passando. **Não verificado em deploy.** |
| 12 | Baixa | `PossoComprar2.jsx` importava um export inexistente; dois `.bak` em `src/`; 7 arquivos vazios/lixo na raiz (`$null`, `'`, `50`…). | Removidos. | Checagem de imports: 0 problemas. |
| 13 | Baixa | Textos com jargão: "fluxo de caixa", "saldo devedor", "amortização", "liquidez". | Trocados por "entradas e saídas", "quanto falta pagar", "pagamento antecipado", "quando posso resgatar". Telas de Empresas (abas de "Fluxo de caixa") não foram alteradas porque os testes E2E dependem do nome. | Diff de texto. **Sem teste visual.** |
| 14 | Baixa | Teste `pdf-parser-bradesco` exigia que todas as transações fossem para revisão; a regra foi alterada de propósito em commits anteriores. | Teste atualizado para a regra atual. | `node tests/pdf-parser-bradesco.test.mjs`: passa. |

## 2. Testes executados

Rodados com `node tests/<arquivo>.test.mjs` (sem dependências externas):

- **Passam (36 de 40 arquivos `tests/*.test.mjs`):** todos os da cadeia `test:unit` exceto `icones`, mais `calculos-*`, `conciliacao`, `deteccao-automatica`, `importacao-*`, `limite-diario-manual`, `onboarding-*`, `pdf-parser-bradesco`, etc. Novos: `datas-auditoria`, `erros-amigaveis`, `dias-planejamento`, `fatura-virada-ano` (já incluídos em `npm run test:unit`).
- **Falham e não foram corrigidos (4):**
  - `icones.test.mjs`: precisa de `sharp` (não instalável aqui).
  - `onboarding-componente.test.mjs`: testa texto de `OnboardingSimples.jsx`, que não é mais usado (o app usa `OnboardingNovo6Etapas`).
  - `investimentos-page.test.mjs` e `investimentos-robustez.test.mjs`: procuram trechos de texto no código com expressões regulares frágeis. Conferi no código que o gráfico de distribuição já protege lista vazia (`Investimentos.jsx`, linhas 794 e 828). São testes desatualizados, fora de `test:unit`; sugiro apagá-los ou reescrevê-los.
- **Não executados:** `vite build`, `test:migrations` (precisa de `pglite`), E2E Playwright, qualquer teste contra Supabase.

## 3. Resultado por módulo

Não atribuí notas de 0 a 10. Sem rodar o app, o build e o banco, qualquer nota seria um palpite. O que tenho de evidência:

| Módulo | Evidência obtida | Lacuna |
|--------|------------------|--------|
| Cartões, faturas, parcelas | Motor `faturaCartao.js` usa centavos inteiros; testes de virada de ano, fechamento em mês curto, 3x R$ 100 (33,33/33,33/33,34) e 12x R$ 1.000,01 passam. | Regra de "compra no dia do fechamento" (hoje fica na fatura do mês) precisa de validação de negócio. |
| Pagamento de fatura | Cliente já bloqueava clique duplo (`pagamentoEmCurso`). Banco agora bloqueia pagamento acima do saldo (migration não aplicada). | Rodar em DEV. |
| Home / "Quanto posso gastar" | Fórmula única de dias; testes passam. | Não vi a tela renderizada. |
| Receitas recorrentes | Mensal ajusta dia 31 em mês curto (li o código; `tests/receitas.test.mjs` passa, mas não tem caso de dia 31). Frequência "dias específicos" **pula** o dia 31 em meses de 30 dias: pode ser surpresa para quem recebe "dia 31". Não mudei porque é regra de negócio. | Decisão do produto. |
| Importação | Testes de PDF/CSV/OFX passam. | OCR (`tesseract.js`) e PDF real não testados aqui. |
| RLS / planos / convites | Revisão estática de 59 migrations: das 51 tabelas encontradas, 49 têm RLS. As outras duas são `subscription_plans` (corrigida na migration 202612010003) e um falso positivo da busca. Funções definer novas usam `search_path`. Convites expiram em 7 dias por trigger. | Nenhum teste contra banco. |
| Biometria | Usa passkey validada no servidor com `userVerification: required`; não guarda senha no aparelho. | Não testado em iPhone/Android. |
| Mobile / PWA | CSS tem `viewport-fit=cover`, safe-area, inputs a 16px (sem zoom no iOS), `inputMode="numeric"` nos campos de valor. | **Não testado em dispositivo físico nem em viewport emulado.** |
| Jornada do primeiro uso (12 passos) | **Não executada.** Exige app rodando e Supabase. | Rodar `e2e/` em DEV. |
| Situações extremas (sessão expirada, rede lenta, centenas de lançamentos) | Mensagens de erro agora corretas para sessão expirada, sem conexão e regras do banco. | Comportamento real não testado. |

## 4. O que você precisa fazer

1. **Rotacionar a chave service_role do projeto `gxfcfpdwyjqcrfssxgbi`** (Supabase → Project Settings → API). Fazer isso também para qualquer outro projeto que tenha usado a mesma chave. Reescrever o histórico do Git é opcional; a rotação é obrigatória.
2. Aplicar em **DEV**, nesta ordem, e rodar `supabase/tests/auditoria_2026_12_verificacao.sql` (todas as linhas devem dar `ok = true`):
   - `202612010002_seguranca_pagamentos_fatura.sql`
   - `202612010003_rls_subscription_plans.sql`
   - `202612010004_perfis_insert_plano_free.sql`
3. Em DEV, testar à mão: pagar fatura parcial, total e acima do saldo (deve recusar); duplo clique em "Pagar"; estornar pagamento; abrir a tela de planos.
4. Com a internet liberada: `npm ci && npm run test:unit && npm run build && npm run test:migrations && npm run test:e2e`.
5. Só depois, aplicar em PROD (`ievccupeijzuzhomphwn`) com backup. **Nada foi publicado.**

## 5. Problemas remanescentes (não corrigidos)

- Falta Content-Security-Policy. Exige testar OCR (WASM/worker), Supabase e fontes em um deploy de preview antes de ativar.
- Trigger `atualizar_fatura_apos_pagamento` não trata `DELETE` de pagamento: apagar a linha deixa `valor_pago_acumulado` e a despesa gerada desatualizados. O fluxo normal usa estorno (UPDATE), então só afeta acesso direto. Correção exige teste em banco.
- Cinco variantes da migration `rpc_zerar_dados_financeiros` (`_CORRECAO`, `_V2`, `_FINAL_LIMPO`…): não está claro qual é a vigente. Consolidar após comparar com o schema de DEV/PROD.
- Migrations com `CREATE TRIGGER` sem `DROP TRIGGER IF EXISTS` não são reaplicáveis (`2026-11_af_convites_financeiro_empresa.sql`).
- `Dashboard.jsx` tem 3.400 linhas e o calendário do mês está duplicado (versão mobile e desktop). Funciona, mas qualquer correção precisa ser feita duas vezes.
- Scripts de teste na raiz do repositório têm e-mails/senhas de usuários de teste de DEV escritos no código (ex.: `Teste123!@#`). Não são dados de clientes, mas convém mover para variáveis de ambiente.
- Código sem uso: `OnboardingNovo.jsx`, `OnboardingSimples.jsx`, `DiagnosticoAuth.jsx`, `TesteTokens.jsx`, `useWhatsAppUsage.js`, `whatsappWebhook.js`, `ConciliacaoPrevia.jsx`, `useSubscriptionPlans.js`. Remover depois de confirmar com você.
- Regras de negócio para você decidir: compra no dia do fechamento; "dias específicos" que ignoram o dia 31; arredondamento do limite diário.

## 6. Arquivos alterados

`aplicar-rls-agora.mjs`, `vercel.json`, `package.json`, `src/lib/utils.js`, `src/lib/errosAmigaveis.js`, `src/App.jsx`, `src/pages/{Dashboard,Despesas,Investimentos,PossoCComprar,Projecao}.jsx`, `src/components/{FiltroPeriodo,CalendarioFinanceiroHome,ParcelamentosShared,SimuladorAmortizacao}.jsx`, `src/hooks/{useParcelamentos,usePagamentosFatura}.js`, 3 migrations novas, 1 verificação SQL, 4 testes novos, `tests/pdf-parser-bradesco.test.mjs`. Removidos: `src/pages/PossoComprar2.jsx`, 2 arquivos `.bak`, 7 arquivos acidentais da raiz.

# Auditoria geral 360° — Almeida Finance

Branch: `reparo/geral-360` (a partir de `main` em `a3acb18`, com o PR #5 mesclado).
Ponto de restauração: tag `restauracao-pre-reparo-360` em `a3acb18`.
Produção **não** foi alterada nesta auditoria.

## 1. Como ler este relatório

- **Testado**: existe teste automatizado que eu executei e que passou, com valores esperados calculados à mão.
- **Simulado**: testado em PGlite (PostgreSQL em memória), não no Supabase real.
- **Sondado**: conferido no Supabase real só pela existência de tabela/coluna (consulta `limit 0`, sem ler linhas).
- **NÃO VALIDADO**: não houve teste efetivo. Nenhuma nota é dada nesses casos.

Não testei telas em navegador, celular, iPhone, PWA instalado nem com contas reais de cada plano. Tudo o que depende disso está marcado como NÃO VALIDADO.

## 1.1 Resultados executados (confirmados pelo responsável no terminal)

| Verificação | Resultado |
|-------------|-----------|
| `node tests\ferramentas\rodar-todos.mjs` | 36 arquivos, **1.091 verificações PASS**, 0 arquivos com falha |
| `node supabase\tests\auditoria-migrations.mjs` | Aprovada; 1 item NÃO VALIDADO (INSERT em `perfis`, depende de migration que o PGlite não executa) |
| `npm run build` | Aprovado em 9,02 s |
| Aviso do bundle | `pdf-*.js` com 501,84 kB (ver seção 9) |
| Aba Problems do editor | 4 avisos (ver seção 9) |

## 2. Erros encontrados e corrigidos

### Cálculos financeiros

| # | Erro | Efeito para o usuário | Correção | Commit |
|---|------|----------------------|----------|--------|
| 1 | Recorrentes cadastradas em meses anteriores não entravam no mês atual (o banco guarda uma linha com a data da 1ª ocorrência) | Salário ou aluguel antigo sumia do **saldo disponível**, da receita/despesa do mês, da **previsão até o fim do mês** e da próxima receita usada no **limite diário** (Home e Posso Comprar?) | `src/lib/ocorrencias.js` expande cada recorrente em ocorrências com data; usado em `useProjecao` | `687285d` |
| 2 | Recorrente paga antecipadamente sumia de todos os meses da previsão | Previsão otimista nos meses seguintes | Só a ocorrência do mês do `pago_em` é baixada (`horizonteFinanceiro.js`) | `687285d` |
| 3 | Projeção de 12 meses ignorava lançamentos pontuais futuros | IPVA, matrícula, bônus etc. já cadastrados para meses à frente não apareciam | `somaPontuaisNoMes` em `ocorrencias.js`, usada em `useProjecao` | pendente (seção 6) |
| 4 | Calendário usava só as receitas do mês visível e começava o saldo em zero | Valores diferentes da Home para o mesmo dia | Mesma fonte e mesmo saldo inicial da Home | `687285d` |
| 5 | Custo de Vida: parcelamentos sem cartão (financiamento, empréstimo, consórcio) fora da conta; pagamento de fatura contado como despesa; sem renda, pago/pendente e essenciais | Custo errado; fatura somada duas vezes | Cálculo puro em `src/lib/custoDeVida.js`, em centavos | `a3acb18`, `bc2397c` |
| 6 | Custo de Vida não atualizava quando outra tela gravava | Valores antigos até recarregar a página | `src/lib/eventosDados.js`: todos os hooks de gravação avisam; o Custo de Vida relê só o que mudou | `bc2397c` |
| 7 | Reserva de Emergência lia campos inexistentes (`despesas.data_vencimento`, `resumoMes.reservaAtual/receitaMes/compromissosMes`) | Sempre mostrava "Sem reserva de emergência" | Usa o Custo de Vida, `perfis.reserva_atual` (o mesmo da Home) e a sobra do mês; caso sem despesas tratado | `f80b54e` |
| 8 | Análise do Posso Comprar? lia `resumoMes.reservaAtual` (não existe) | Reserva sempre R$ 0 na análise | Reserva vem do perfil | `f80b54e` |
| 9 | Card "Minhas metas" da Home lia `valor_alvo` (coluna da meta da família) | Sempre 0% | `valor_desejado` + regra única `progressoMeta` | `f80b54e` |
| 10 | Limite disponível do cartão e progresso de metas calculados separadamente em cada tela | Risco de divergência e de erro de centavos | `src/lib/regrasFinanceiras.js` (centavos inteiros) | `d0277ba` |
| 11 | % da renda comprometida arredondada para 1 casa | 48,75% virava 48,8% | 2 casas, aritmética inteira | `bc2397c` |

### Banco de dados

| # | Erro | Efeito | Correção | Situação |
|---|------|--------|----------|----------|
| 12 | `pagamentos_fatura.despesa_id` ausente quando a tabela vem da migration 2026-01; a trigger grava essa coluna | **Todo** pagamento de fatura falhava | `202612030001_pagamentos_fatura_despesa_id.sql` | Simulado ✔ |
| 13 | `2026-10_metas_investimentos.sql` comparava `name[] = text[]` (operador inexistente) | Migration abortava sempre; vínculo meta↔investimento nunca existiu | Corrigida no próprio arquivo (`::text`) | Simulado ✔ |
| 14 | `receitas.frequencia` aceita 6 valores; o app oferece 9. `dias_do_mes` não existe em nenhuma migration | Salvar receita "a cada 10/20 dias" ou "dias específicos" falha | `202612030002_receitas_frequencias_dias_do_mes.sql` | **NÃO VALIDADO** (escrita sem execução; ver seção 6) |

### Rotas e navegação

| # | Erro | Correção | Commit |
|---|------|----------|--------|
| 15 | Custo de Vida: "Voltar" ia para `/dashboard` (não existe) | `/` | `2f47941` |
| 16 | Home: atalho ia para `/custo-vida` (não existe) | `/custo-de-vida` | `b00e8d2` |

Novo verificador `tests/ferramentas/verificar-rotas.mjs`: 49 rotas, nenhum link quebrado.

### Linguagem e interface (sem alteração de layout)

- "Horizonte financeiro" → "Previsão do seu dinheiro"; "fluxo de caixa" → "entradas e saídas dia a dia".
- Custo de Vida: "Pendente" → "Falta pagar"; "Saldo após custo" → "Sobra depois das despesas"; "Renda comprometida" → "Parte da renda já comprometida"; aviso quando algum dado não carrega.
- Reserva de Emergência: mensagens sem alarmismo (sem "URGENTEMENTE" e sem "totalmente desprotegido").
- Calendário: removida a barra de troca de mês duplicada.
- Importação: só na Central de Importação, em Investimentos e em Cartões.

### Ferramentas de teste

- `tests/ferramentas/rodar-todos.mjs`: roda cada arquivo de teste isolado e soma os resultados. Funciona no Windows sem depender de `&&` nem de `%ERRORLEVEL%`.
- `tests/campos-resumo.test.mjs`: impede telas de lerem campos que `useProjecao` não devolve.
- `tests/ferramentas/sondar-esquema.mjs`: confere tabelas e colunas no Supabase real, só com leitura.

### Higiene

- `.gitignore` passa a ignorar `*.bak` e `*.OLD`.
- Imports sem uso removidos de `Calendario.jsx` e `ReservaEmergenciaPage.jsx`.

## 3. Situação real dos bancos (sondagem somente leitura)

**Produção (`ievccupeijzuzhomphwn`)**, itens ausentes:

| Ausente | Efeito hoje em produção | Migration |
|---------|------------------------|-----------|
| `perfis.preferencias` | Erro 400 ao ocultar valores (erro já visto no console) | `20250128000000_perfis_preferencias.sql` |
| `compras_cartao.competencia_fatura`, `credito_fatura` | Erro 400 na importação de faturas | `202611270001_competencia_importacao_fatura.sql` |
| tabela `pagamentos_fatura`; `faturas_cartao.valor_pago_acumulado` (e colunas irmãs) | **Pagamento de fatura não funciona em produção**; erro 404 nas telas que leem pagamentos | `2026-10_sistema_pagamentos_final.sql` → `202612010002` → `202612010005` → `202612030001` |
| tabela `metas_investimentos` | Vínculo meta↔investimento indisponível | `2026-10_metas_investimentos.sql` (corrigida) |
| tabela `whatsapp_usage` | Contador do WhatsApp indisponível | parte de `20261119000001` (**investigar antes**: essa migration não roda inteira num banco novo) |
| `receitas.dias_do_mes` | Não foi possível sondar em produção; nenhuma migration cria essa coluna | `202612030002` |

**DEV (`gxfcfpdwyjqcrfssxgbi`)**: faltam `investimentos`, `metas_investimentos` e `receitas.dias_do_mes`. **O DEV está atrás da produção** e precisa receber as migrations antes de servir de base de teste.

As outras tabelas responderam "sem permissão para a chave pública". Isso é esperado com RLS ligada e confirma só que elas existem.

## 4. Permissões de `perfis`

Na simulação, um usuário autenticado não conseguiu inserir o próprio perfil ("permission denied"). A migration que define essa regra (`20261119000002_perfis_security_fix.sql`) não roda no PGlite, então a simulação não decide a questão. Para confirmar no banco real, rode `supabase/tests/reparo_360_verificacao.sql` (somente leitura) no DEV e na produção. O script mostra os privilégios de `authenticated` e `anon` em `perfis`, a trigger de criação de perfil, a RLS das tabelas financeiras e tudo o que falta.

## 5. Notas por módulo

Notas só onde houve teste efetivo. "Cálculo" vale para as funções puras testadas; funcionamento, facilidade e layout **não foram testados em tela**.

| Módulo | Cálculos | Funcionamento | Facilidade | Layout | Desempenho | Evidência |
|--------|----------|---------------|------------|--------|------------|-----------|
| Saldo disponível | 8 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `saldo-disponivel`, `ocorrencias`, `cenarios-financeiros` |
| Custo de Vida | 9 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `custo-de-vida` (75 verificações) |
| Faturas e limite do cartão | 8 | 2 em produção (tabela ausente) | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `fatura-cartao`, `fatura-virada-ano`, simulação de pagamentos (30) |
| Parcelamentos | 8 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `cenarios-financeiros`, `financiamento` |
| Projeção 12 meses / Calendário | 7 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `ocorrencias`, `cenarios-financeiros` |
| Reserva de Emergência | 8 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `cenarios-financeiros` (reserva) |
| Metas | 8 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `cenarios-financeiros` (metas) |
| Posso Comprar? | 7 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `analise-compra`, `dias-planejamento` |
| Simulação E SE | 7 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `cenarios` (28) |
| Saúde Financeira | 7 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `saude-financeira` (25) |
| Importação | 8 | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | `importacao` (91), `importacao-pdf` (28) |
| Investimentos | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | sem teste de rentabilidade |
| Rotas | — | 9 (estático) | — | — | — | `verificar-rotas` |
| Segurança (RLS) | — | 7 (estático + simulado) | — | — | — | `rls-estatico`, simulação |
| Login, biometria, onboarding, família, empresas, consultoria, planos, admin, WhatsApp, notificações | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | NÃO VALIDADO | só testes de lógica existentes |

Por que nenhuma nota passa de 9: os testes cobrem as funções de cálculo, mas não o caminho completo da tela até o banco.

## 6. Comandos para você executar (CMD, na pasta do projeto)

```bat
cd /d "C:\Users\MATHEUS\Desktop\App Financas\posso-comprar"

rem 1) Testes (cada arquivo isolado; resumo no fim)
node tests\ferramentas\rodar-todos.mjs

rem 2) Simulação das migrations (PGlite, sem banco real)
node supabase\tests\auditoria-migrations.mjs
node supabase\tests\simular-migrations.mjs

rem 3) Build de produção
npm run build

rem 4) Tirar do Git os .bak/.OLD já versionados (os arquivos continuam no disco)
git rm --cached src/pages/Onboarding_backup.jsx.bak supabase/migrations/20261119000001_familia_whatsapp_base.sql.OLD

rem 5) Commit desta rodada (só os arquivos do reparo; Cartoes.jsx e
rem    OnboardingNovo6Etapas.jsx têm alterações suas e ficam de fora)
git add .gitignore AUDITORIA_GERAL_ALMEIDA_FINANCE.md src/hooks/useProjecao.js src/lib/ocorrencias.js src/pages/Calendario.jsx src/pages/ReservaEmergenciaPage.jsx tests/ocorrencias.test.mjs supabase/migrations/202612030002_receitas_frequencias_dias_do_mes.sql supabase/tests/reparo_360_verificacao.sql tests/ferramentas/sondar-esquema.mjs
git commit -m "fix(projecao): lancamentos pontuais futuros na projecao de 12 meses; migration de frequencias de receita; relatorio da auditoria"

rem 6) Enviar a branch e abrir o PR (não mescla nada em main)
git push -u origin reparo/geral-360

rem 7) Preview na Vercel (SEM --prod: não altera almeida-finance.vercel.app)
npx vercel deploy --yes
```

Se o passo 1 ou 3 falhar, cole a saída aqui que eu corrijo.

## 7. Antes de publicar em produção (precisa da sua autorização)

1. Rodar `supabase/tests/reparo_360_verificacao.sql` no DEV e na produção e me enviar o resultado.
2. Atualizar o DEV com as migrations que faltam e testar lá: cadastrar, pagar total e parcialmente uma fatura, estornar, criar receita "dias específicos".
3. Na produção, aplicar nesta ordem, uma por vez e conferindo cada uma:
   `20250128000000_perfis_preferencias.sql` → `202611270001_competencia_importacao_fatura.sql` → `2026-10_sistema_pagamentos_final.sql` → `202612010002_seguranca_pagamentos_fatura.sql` → `202612010005_protege_exclusao_pagamentos.sql` → `202612030001_pagamentos_fatura_despesa_id.sql` → `2026-10_metas_investimentos.sql` → `202612030002_receitas_frequencias_dias_do_mes.sql` → `202612010003` e `202612010004`.
   `202612010006` (whatsapp_usage) só depois de investigar por que a tabela não existe em produção.
4. Testar o Preview no celular e no computador.
5. Rotacionar a chave `service_role` do DEV que está no histórico do Git (commit `545feab`, apontado no PR #5).

**Rollback:** o código volta com `git revert` dos commits da branch, ou republicando o deploy anterior na Vercel (Deployments → deploy anterior → Promote). As migrations deste reparo só adicionam colunas e constraints e não apagam dados. Para desfazer `202612030002`, basta remover a constraint nova e recriar a antiga; a coluna `dias_do_mes` pode ficar.

## 9. Fase 2 — auditoria visual e funcional real

### Situação

Executar Playwright exige terminal (servidor local + navegador). A ferramenta de terminal do agente falha, então **os scripts foram preparados e precisam ser executados pelo responsável**. Até lá, layout, responsividade e fluxos ponta a ponta continuam **NÃO VALIDADOS**.

### Bloqueios encontrados antes de rodar

1. **As contas de teste existentes apontam para PRODUÇÃO.** `.env.test.local` usa `ievccupeijzuzhomphwn` e `BASE_URL=https://almeida-finance.vercel.app`. Rodar os testes antigos (`npm run test:e2e`) com esse arquivo grava em produção. A configuração nova (`playwright.auditoria.config.js`) **recusa** produção: só roda em `localhost` com `.env.development.local` apontando para o DEV.
2. **O DEV está atrás da produção.** Faltam `investimentos`, `metas_investimentos` e `receitas.dias_do_mes`. Antes da auditoria visual é preciso aplicar no DEV as migrations da seção 7. Sem elas, Investimentos e Metas vão mostrar erro, e isso seria um problema do DEV, não da tela.
3. **É preciso uma conta de teste no DEV** (cadastro em `http://localhost:5173/cadastro` com o servidor local ligado ao DEV).

### O que os scripts fazem

- `tests/auditoria-e2e/visual.spec.mjs`: lê todas as rotas de `src/App.jsx`. Visita cada rota em 8 larguras (320, 375, 390, 430, 768, 1024, 1440 e 1920 px) no tema claro e em 390/1440 px no escuro. Para cada tela salva screenshot e mede rolagem horizontal, elementos fora da tela, texto cortado, botões menores que 32 px, tela "Algo deu errado" e erros de console. Só lê, não grava nada. Saída em `auditoria-visual/<antes|depois>/`.
- `tests/auditoria-e2e/funcional.spec.mjs`: em Receitas, cadastra R$ 1.234,56, confere o total, recarrega a página, edita para R$ 2.000,00, navega e volta, exclui e confere que o total voltou ao valor inicial. A conferência é pela diferença, então funciona em conta com outros lançamentos, e tudo é apagado no fim. Também abre as telas de cálculo e procura `NaN`, `undefined`, `Infinity` e a tela de erro.

Com os screenshots em mãos, eu os leio diretamente, aponto os problemas visuais e corrijo. Depois a rodada "depois" serve de comparação.

### Bundle PDF (501,84 kB)

Investigado, e **não afeta o carregamento inicial**:
- `src/lib/importacaoArquivos.js` carrega `pdfjs-dist` com `await import(...)` dentro de `lerPDF`, ou seja, só quando o usuário escolhe um PDF para importar. O mesmo vale para `xlsx` (planilhas) e `tesseract.js` (imagens).
- O `index.html` publicado pré-carrega só `vendor-react`, `vendor-router`, `vendor-supabase` e `vendor-icons`. O chunk `pdf-*.js` não aparece ali.
- O aviso do Vite vem do tamanho do próprio pdf.js (versão `legacy`). Trocar para a versão moderna diminuiria o arquivo, mas deixaria de funcionar em iPhones com iOS mais antigo. Mantive a versão `legacy` e **não aumentei o limite do aviso**.

### Avisos da aba Problems

Não tenho acesso à aba Problems. Fiz duas coisas:
- Removi imports sem uso em `Calendario.jsx` e `ReservaEmergenciaPage.jsx`.
- Criei `.vscode/settings.json` para o VS Code não marcar `@tailwind`/`@apply` como "Unknown at rule" em `src/index.css`. Esse é o aviso mais comum neste tipo de projeto, e as regras são válidas.

Se os 4 avisos continuarem, preciso do texto exato de cada um para corrigir a causa.

## 8. Pendências

- Layout, responsividade (320 a 1920 px), modo claro/escuro, safe area do iPhone e PWA: **NÃO VALIDADO**, porque não houve navegador disponível. Ficaram só ajustes de texto e a remoção de controle duplicado.
- Teste ponta a ponta com contas de cada plano, consultoria, família e empresas: **NÃO VALIDADO**.
- Rentabilidade de investimentos: sem teste.
- Os 4 avisos da aba Problems: removi imports sem uso nos arquivos que editei. Se os avisos continuarem, me envie o texto de cada um.
- Faturas vencidas e não pagas no mês atual saem da previsão a partir do vencimento. É uma escolha de projeto para não descontar em dobro de quem atualiza o saldo manualmente após pagar. Mantive o comportamento e registro aqui para a sua decisão.

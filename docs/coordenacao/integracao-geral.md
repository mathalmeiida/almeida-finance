# Plano de integração — Almeida Finance

Branch deste plano: `integracao/plano` (worktree `posso-comprar-integracao`, base `main` = `3021c8c`).
Regras até a consolidação: nenhum merge na `main`, nenhuma migration aplicada, nenhum projeto Supabase reativado, produção intocada.

## Situação das frentes

| Frente | Branch / worktree | Situação | Último commit |
|---|---|---|---|
| Almeida Família | `feature/almeida-familia` / `posso-comprar` | **Congelada. Primeira frente disponível para integração.** | `10e39ed` |
| Almeida Empresas | `feature/almeida-empresas` / `posso-comprar-empresas` | Em andamento: 2 commits + `202612070003` e `push-empresas` não commitados | `79669ea` |
| Consultoria | `feature/almeida-consultoria` / `posso-comprar-consultoria` | Em andamento: 3 commits (`202612070101`, `202612070102`, `push-consultoria`, `public/sw.js`, move `202612040005/0006` para `_obsoletas`) | `f806e84` |
| Comercial | `feature/comercial-monetizacao` | Sem alterações | `3021c8c` |
| Auditoria individual / corretiva | `auditoria/individual-qualidade`, `auditoria/corretiva-paginas` | Sem alterações | `3021c8c` |
| Sem dono | worktree `posso-comprar` (não commitado) | Ver "Alterações órfãs" | — |

## 1. Almeida Família (`feature/almeida-familia`)

Commits, na ordem: `4ed090f`, `cf3d5dd`, `c906b0b`, `2b64cd9`, `aacc31c` e `10e39ed`. Base `3021c8c`.
Pendências registradas pela frente: `docs/coordenacao/familia-pendencias-outros-agentes.md` (na branch da Família).

Evidências da frente (locais, não verificadas em Supabase real):
- `npm run test:familia`: 142/142 no PostgreSQL local (PGlite), incluindo rollback e reaplicação.
- Build da branch limpa aprovado (`git archive` sem as alterações não commitadas).
- `git merge-tree main feature/almeida-familia`: **sem conflitos**.

### 1.1 Migrations (ordem de aplicação)

| # | Arquivo | Cria / altera | Depende de |
|---|---|---|---|
| 1 | `202612050001_af_familia_modelo_financeiro_DEV.sql` | `family_groups.modelo_financeiro` (NOT NULL, default `separadas`; grupos com saldo viram `parcial`); **redefine `af_familia_fin_config`**; nova `af_familia_modelo_definir` (só admin) | `202611280001` (`af_familia_papel`), `202612030001` (`saldo_inicial_data`) |
| 2 | `202612050002_af_familia_renda_autorizada_DEV.sql` | tabela `af_familia_rendas` (sem acesso direto); RPCs de renda; **gatilho em `family_members`** | `202611280001` |
| 3 | `202612060001_af_familia_acertos_DEV.sql` | tabela `af_familia_acertos`; RPCs de acerto total/parcial/desfazer (grupo bloqueado com `FOR UPDATE`) | `202611280003` (divisões) |
| 4 | `202612060002_af_familia_compras_mesadas_DEV.sql` | `af_familia_compras`, `af_familia_mesadas`, `af_familia_mesadas_pagamentos`; mesada lança despesa em `af_familia_lancamentos` | `202612030001`, nº 1 (lê `modelo_financeiro`) |
| 5 | `202612060003_af_familia_notificacoes_DEV.sql` | `af_familia_notif_preferencias`, `af_familia_notif_fila`; **gatilhos em `af_familia_lancamentos`, `family_expense_splits`, `family_goal_contributions`** e nas tabelas novas; reserva com `SKIP LOCKED` (service_role) | nº 3 e 4, `202611270003` (`push_subscriptions`), `202612030003` (`af_notificacao_preferencias.fuso`), base `20261119000001` (`family_goals`) |
| 6 | `202612060004_af_familia_push_agendamento_DEV.sql` | `af_familia_push_disparar`; cron `af-push-familia` a cada 5 min | nº 5, extensões `pg_cron` e `pg_net`, Vault |

A cadeia anterior da Família (`202612030001`, `202612040001`, `0002` e `0003`) é **pré-requisito e não é substituída**. A sincronização Pessoal → Família foi testada de novo depois das migrations novas.

Rollback: `supabase/rollback/202612060000_rollback_familia_DEV.sql`. Remove agendamento, gatilhos e RPCs novas, cancela avisos pendentes e restaura `af_familia_fin_config` de `202612030001`. **Preserva dados.** A remoção definitiva das tabelas está comentada no fim do arquivo. Depois do SQL: `supabase functions delete push-familia` e publicar o front da `main`.

### 1.2 Função `push-familia`
- Segredos (os mesmos de `push-notificacoes`): `AF_PUSH_CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`.
- Vault: criar `af_push_familia_url` = `https://<ref>.supabase.co/functions/v1/push-familia`. `af_push_cron_secret` já existe.
- Publicar com `--no-verify-jwt` (não há `config.toml`), igual a `push-notificacoes`. A autenticação é o cabeçalho `x-af-cron`, comparado em tempo constante.
- Envia só para FCM, Mozilla e Apple. Em 404/410 desativa a inscrição. Cada aviso é concluído (até 3 tentativas). O formato do aviso é o mesmo lido por `public/sw.js`.

### 1.3 Riscos
- **R0 — BLOQUEIO: o service worker descarta os avisos da Família.** `public/sw.js` (na `main`) ignora todo push cuja `tag` não seja `af-diario-manha` ou `af-diario-noite`. A `push-familia` envia `tag: af-familia-<tipo>` e `url: /familia/inicio`. Hoje o aviso chega ao aparelho e **não é exibido**. A Consultoria (`f806e84`) já alterou o mesmo trecho para aceitar `af-consultoria-*`, e Empresas deve precisar do mesmo. Correção única, feita pela Arquitetura na integração, sem descongelar a Família:
  - aceitar `^af-familia-(despesas|acertos|compras|mesadas|metas)$`;
  - em `notificationclick`, abrir `/familia/inicio?origem=notificacao` e garantir que o app abra no ambiente Família;
  - validar junto com `af-consultoria-*` e o padrão de Empresas.
- **R1 — `af_familia_fin_config` redefinida.** Qualquer migration futura que a recrie precisa manter `modelo_financeiro`. Sem o campo, o front cai no modelo padrão.
- **R2 — Gatilhos em tabelas compartilhadas** (`family_members`, `family_expense_splits`, `family_goal_contributions`, `af_familia_lancamentos`). Capturam exceções e nunca bloqueiam a operação original. Revisar se outra frente mexer nessas tabelas.
- **R3 — Concorrência só testada localmente** (uma conexão). O teste real está em `supabase/tests/familia-concorrencia-staging.mjs`.
- **R4 — Volume de push.** Agora são 4 remetentes para a mesma `push_subscriptions` (diário, Família, Empresas e Consultoria), sem limite global por usuário. Cada um deduplica só o que é seu.
- **R5 — Sufixo `_DEV` no nome das migrations da Família.** Nenhuma outra frente usa esse sufixo. Decidir antes do staging se renomeia; elas ainda não foram aplicadas em lugar nenhum, então renomear agora não quebra histórico.
- **R6 — Nomes de migration incompatíveis com `supabase db push` na `main`.** Versões repetidas: `202611280001`, `202612030001` e `202612030002` aparecem duas vezes cada. Há prefixos não numéricos (`2026-10_*`, `2026-11_*`) e arquivos de teste na pasta (`TESTE_RLS.sql`, `TESTE_RPC_CORRECAO.sql`). Não é da Família, mas impede aplicar pela CLI. O histórico do projeto aplica migrations manualmente (SQL Editor ou psql). **Homologação: aplicar manualmente, na ordem deste plano, registrando cada arquivo.**
- **R7 — Não existe `supabase/config.toml`.** `push-familia` precisa ser publicada com `supabase functions deploy push-familia --no-verify-jwt --project-ref <staging>`.

## 2. Conflitos entre frentes

| Área | Situação | Ação |
|---|---|---|
| `package.json` | **Conflito textual** Família × Empresas (linhas vizinhas em `scripts`; `git merge-tree`). | Resolver mantendo as duas: `test:familia` + `empresa-inteligencia` em `test:unit`, `empresas-completo` em `test:migrations` e `test:e2e:empresas`. |
| Motores financeiros | A Família **não altera** motores. Só importa `empresaFinanceiro.js` e `financasCompartilhadas.js`, que as branches de Empresas e Consultoria também não alteram hoje. | Quem alterar esses dois arquivos roda `npm run test:familia`. |
| `motorFinanceiro.js` / `calendarioBancario.js` | Alterações órfãs na worktree `posso-comprar`. A cópia da Edge Function `push-notificacoes` diverge (`tests/motor-financeiro.test.mjs` falha). | Arquitetura define dono; depois `npm run sync:motor` e commit junto com `push-notificacoes`. |
| Dashboard | A Família não altera. Alteração órfã (81 linhas) na worktree `posso-comprar`. | Definir dono. |
| `CardConfiguracaoInicial.jsx` | A Família só o usa (`ambiente="familia"`); a branch compila com a versão do HEAD. Alteração órfã de 323 linhas na worktree `posso-comprar` muda o card em todas as Homes. | Definir dono. Se integrar, reexecutar o E2E da Família. |
| `EmpresaHome.jsx` | Alterado na branch Empresas **e** com 2 linhas órfãs na worktree `posso-comprar`. | Incorporar as 2 linhas na branch Empresas ou descartar, por decisão do dono. |
| Notificações push | Nomes distintos: crons `af-push-notificacoes`, `af-push-familia`, `af-push-empresas` e `af-consultoria-push`; URLs `af_push_url`, `af_push_familia_url`, `af_push_empresas_url` e `af_cons_push_url`. Todos usam o mesmo `af_push_cron_secret`, as mesmas chaves VAPID e a mesma `push_subscriptions`. `push-notificacoes` tem alterações órfãs. | Sem colisão de nomes. Trocar VAPID ou o formato de `subscription` afeta as 4 funções. Avaliar R4. |
| `public/sw.js` | **Ponto único dos 4 pushes.** A Consultoria (`f806e84`) alterou o filtro de `tag` e as rotas do clique. A Família e Empresas dependem do mesmo trecho (R0). | Arquitetura consolida um único filtro e uma única lista de rotas depois do merge da Consultoria. |
| `package.json` × Consultoria | `git merge-tree feature/almeida-consultoria feature/almeida-familia`: sem conflitos. | — |
| Tabelas compartilhadas | `push_subscriptions` e `perfis`: lidas por Família, Empresas e Consultoria, sem alteração de estrutura pela Família. `family_*`: só a Família. | — |
| RLS e RPCs | A Família só usa `af_familia_papel`; Empresas usa `af_empresa_*`; Consultoria usa `af_cons_*`. Nenhum nome repetido entre frentes. Auditoria estática sem achados na Família. Achados em `202612040006` e `20250604*` (ver Pendências). | — |
| Migrations | Versões sem colisão entre frentes: Família `2026120500xx`/`2026120600xx`, Empresas `2026120700xx`, Consultoria `20261207010x`. A Consultoria move `202612040005`/`0006` para `_obsoletas`. | Confirmar com a Consultoria antes de aplicar qualquer frente em staging (são migrations da `main`). |
| Rotas (`App.jsx`) | A Família não altera rotas. A rota `/familia/planejamento` foi removida antes do freeze (nunca chegou à `main`). `MeuPlanoFinanceiro.jsx` linka `/dashboard`, que não existe (`verificar-rotas` falha). Está sendo alterado pela Consultoria. | Consultoria corrige o link. |
| `vite.config.js` | A Família não altera. Alteração órfã: `worker.format: 'es'` e `optimizeDeps.exclude: ['pdfjs-dist']`, provavelmente da importação de PDF. | Definir dono; testar build e importação de PDF. |

### Alterações órfãs (worktree `posso-comprar`, sem branch)
`CardConfiguracaoInicial.jsx`, `Dashboard.jsx`, `Configuracoes.jsx`, `Beneficios.jsx`, `EmpresaHome.jsx`, `useDespesas.js`, `useReceitas.js`, `motorFinanceiro.js`, `calendarioBancario.js`, `push-notificacoes/*`, `vite.config.js`. Não versionados: `src/hooks/useAniversario.js`, `src/lib/ajusteDiaUtil.js` e as migrations `20250604*` (referenciam a tabela `usuarios`, que não existe; achados de RLS).
**Não entram na integração enquanto não tiverem dono e branch próprios.** Não descartar: a worktree é a mesma da Família congelada.

Também ficam fora da integração: `_tmp_*`, `build-*.log`, `migrations_atuais.zip`, `FamiliaHome_backup.jsx`, `src/pages/build.log`, `x[0])`, `tests/e2e/validacao-final-dev.zip` e `supabase/.temp/*`.

## 3. Estratégia de homologação (staging)

Pré-condições, todas manuais e fora desta frente:
1. Confirmar o ambiente: `almeida-finance-staging` (`wpmpfecbwygcieesydjx`) está INACTIVE; o CLI está vinculado ao DEV `gxfcfpdwyjqcrfssxgbi`, que a conta logada não lista.
2. Reativar o staging (decisão do responsável).
3. Fazer backup do staging (`supabase db dump` do schema e dos dados).
4. Levantar no staging quais migrations da `main` já foram aplicadas (por objeto, já que não há histórico pela CLI; ver R6) e confirmar a movimentação da Consultoria.

Ordem proposta:
1. `main` em staging, com o estado atual de migrations verificado.
2. **Família:** branch de integração `integracao/familia` a partir da `main`, com merge de `feature/almeida-familia`. Aplicar as migrations 1 a 6 na ordem; publicar `push-familia`; criar o segredo `af_push_familia_url`.
3. Corrigir R0 em `public/sw.js` antes do teste de push. Os demais testes não dependem disso.
4. Testes da Família no staging:
   - `npx playwright test tests/e2e/familia-home-dev.spec.js` (variáveis `BASE_URL`, `AF_E2E_SUPABASE_URL`, `AF_E2E_EMAIL` e `AF_E2E_SENHA`).
   - `node supabase/tests/familia-concorrencia-staging.mjs`: dois usuários reais num grupo de teste; `AF_STG_SERVICE_ROLE_KEY` habilita o teste de push.
   - Push num celular real: Android e iOS com PWA instalado.
   - Revisão visual nos temas claro, escuro e automático, no celular e no computador.
5. Empresas e Consultoria entram, uma de cada vez, só depois de congeladas. Resolver o conflito de `package.json` e rodar de novo `npm run test:familia`, `test:unit`, `test:migrations` e o build.
6. Consolidação final da versão só com todas as frentes homologadas.

Critério de saída de cada frente: build limpo, testes locais verdes, testes no staging verdes, rollback testado no staging, nenhuma regressão no Pessoal (`test:unit`).

## 4. Pendências gerais (fora das frentes)
- `tests/motor-financeiro.test.mjs`: cópia do motor divergente (alterações órfãs).
- `tests/ferramentas/verificar-rotas.mjs`: link `/dashboard` em `MeuPlanoFinanceiro.jsx`.
- `tests/rls-estatico.test.mjs`: `calcular_progresso_objetivo` (`202612040006`) e `criar_categoria_telefonia_para_usuarios` (`20250604000002`).
- Usuário de teste do DEV (`teste-validacao-dev@example.com`) com login recusado.

## Registro
- Família registrada como primeira frente disponível. Congelada em `10e39ed`. Aguardando as demais frentes para a consolidação.

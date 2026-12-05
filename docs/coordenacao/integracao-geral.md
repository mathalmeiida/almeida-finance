# Plano de integração — Almeida Finance

Branch deste plano: `integracao/plano` (worktree `posso-comprar-integracao`, base `main` = `3021c8c`).
Regras até a consolidação: nenhum merge na `main`, nenhuma migration aplicada, nenhum projeto Supabase reativado, produção intocada.

## Situação das frentes

| Frente | Branch / worktree | Situação | Último commit |
|---|---|---|---|
| Almeida Família | `feature/almeida-familia` / `posso-comprar` | **Congelada. Primeira frente disponível para integração.** | `10e39ed` |
| Almeida Consultoria | `feature/almeida-consultoria` / `posso-comprar-consultoria` | **Congelada. Segunda frente disponível para integração.** Árvore limpa. | `34e6d49` |
| Almeida Empresas | `feature/almeida-empresas` / `posso-comprar-empresas` | Em andamento: 2 commits + `202612070003` e `push-empresas` não commitados | `79669ea` |
| Comercial | `feature/comercial-monetizacao` | Sem alterações | `3021c8c` |
| Auditoria individual / corretiva | `auditoria/individual-qualidade`, `auditoria/corretiva-paginas` | Sem alterações | `3021c8c` |
| Sem dono | worktree `posso-comprar` (não commitado) | Ver "Alterações órfãs" | — |

**Aguardar a conclusão das demais frentes antes da integração geral.**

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
- **R0 — BLOQUEIO: o service worker descarta os avisos da Família.** `public/sw.js` (na `main`) ignora todo push cuja `tag` não seja `af-diario-manha` ou `af-diario-noite`. A `push-familia` envia `tag: af-familia-<tipo>` e `url: /familia/inicio`. Hoje o aviso chega ao aparelho e **não é exibido**. A Consultoria (`b32a36a`) já alterou o mesmo trecho para aceitar `af-consultoria-*`, e Empresas deve precisar do mesmo. Correção única, feita pela Arquitetura na integração, sem descongelar a Família:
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

## 2. Almeida Consultoria (`feature/almeida-consultoria`)

Commits, na ordem: `1a404e6`, `b32a36a`, `7f9341e`, `f806e84` e `34e6d49`. Base `3021c8c`.
`34e6d49` foi criado no registro do freeze: só acrescenta o rollback que preserva dados e o teste dele (nenhuma funcionalidade nova).

| Commit | Conteúdo |
|---|---|
| `1a404e6` | Migrations `202612070101` e `202612070102`, rollback e simulação PGlite. Move `202612040005` e `202612040006` para `supabase/migrations/_obsoletas/`. |
| `b32a36a` | `criar-sala-video` (identidade pelo JWT, janela do atendimento), nova `push-consultoria`, tags e rotas da Consultoria em `public/sw.js`. |
| `7f9341e` | `src/lib/consultoria.js`, `src/lib/progressoPlano.js`, hooks via RPC, `tests/consultoria.test.mjs`. |
| `f806e84` | Telas: Central do Cliente, Meu Plano, diagnóstico, histórico, avisos, agenda do consultor e editor de planos. Uma linha em `src/pages/Admin.jsx`. |
| `34e6d49` | `supabase/rollback/202612070100_rollback_af_consultoria_preserva_dados.sql`; o rollback anterior virou `..._DESTRUTIVO_DEV.sql`. |

Evidências da frente (locais, não verificadas em Supabase real):
- `node supabase/tests/consultoria-central.mjs`: **119/119** no PGlite (as 103 relatadas no freeze + 16 do rollback que preserva dados). Cobre aplicação, reaplicação, permissões por papel, conflito de horário, bloqueios, limite de 2 agendamentos ativos, lembretes, push, legado, rollback seguro com reativação e rollback destrutivo.
- `node tests/consultoria.test.mjs`: 39/39.
- `node tests/ferramentas/verificar-rotas.mjs`: 57 rotas, nenhum link quebrado (resolve o link `/dashboard` de `MeuPlanoFinanceiro.jsx`).
- `npm run test:rls:estatico`: 59 tabelas, todas com RLS.
- `test:unit`: tudo verde exceto `campos-resumo` em `FamiliaHome.jsx`, que já falha na base `3021c8c` e foi corrigido pela Família.
- `ambientes-notificacoes.mjs` e `compras-cartao-producao.mjs`: aprovados. `simular-migrations.mjs` falha em migrations antigas que a Consultoria não altera (mesma falha na base).
- Build (`vite build`) aprovado em `f806e84` **antes** do último ajuste de uma linha em `AdminAgenda.jsx` (`rotaEditarPlano`). Refazer.
- `git merge-tree`: Consultoria × Família **sem conflitos**; Consultoria × Empresas (`79669ea`, só o que está commitado) **sem conflitos**.

### 2.1 Migrations obsoletas
`202612040005_consultoria_agendamentos_v2.sql` e `202612040006_plano_financeiro.sql` estão em `_obsoletas/`. Nunca puderam ser aplicadas: usam `OLD` dentro de policies (o PostgreSQL recusa e a transação inteira volta) e referenciam colunas inexistentes (`investimentos.finalidade`, `metas.progresso`). Leitura no DEV (`gxfcfpdwyjqcrfssxgbi`, só SELECT): `consultoria_disponibilidade`, `consultoria_bloqueios`, `planos_financeiros` e `plano_objetivos` não existem e `agendamentos` não tem `objetivo`. **Antes do staging, confirmar o mesmo no staging e em produção** (pré-checagem 2.3).

### 2.2 Migrations (ordem de aplicação)

| # | Arquivo | Cria / altera | Depende de |
|---|---|---|---|
| 1 | `202612070101_af_consultoria_central.sql` | Novas colunas em `agendamentos` (objetivo, duração, sala, resumo, próximos passos, cancelamento); status `pendente/confirmado/em_andamento/concluido/cancelado/reagendado` (converte o legado `agendado` → `confirmado`); `consultoria_disponibilidade`, `consultoria_bloqueios`, `consultoria_notas`, `planos_financeiros`, `plano_objetivos`, `consultoria_notificacoes`; gatilho de conflito de horário; RPCs `af_cons_*`; gatilhos de notificação; fila `af_cons_push_reservar` (só service_role) | `2026-10_admin_core.sql` (`e_admin()`, `perfis.papel`, `perfis.ativo`), `2026-10_consultoria_e_agenda.sql` (`agendamentos`, `consultoria_interesses`, policy "Agenda: admin gerencia tudo"), `2026-10_consultoria_acessos.sql` (`consultor_autorizado`, redefinida em `202611270002` e `202611280001`), schema base (`perfis.nome`). Aborta com mensagem clara se faltar algum. |
| 2 | `202612070102_af_consultoria_push.sql` | `af_cons_push_disparar`; cron `af-consultoria-push` a cada 5 min | nº 1; `pg_cron` e `pg_net` (sem eles só emite NOTICE); Vault `af_cons_push_url` e `af_push_cron_secret` |

Não altera tabelas de outras frentes. Lê `perfis` e `consultoria_interesses`; a função `push-consultoria` lê `push_subscriptions` (`202611270003`).

### 2.3 Pré-checagem no staging (somente leitura, antes de aplicar)
```sql
SELECT to_regclass('public.planos_financeiros'), to_regclass('public.plano_objetivos'),
       to_regclass('public.consultoria_disponibilidade'), to_regclass('public.consultoria_bloqueios'); -- todos NULL
SELECT status, count(*) FROM public.agendamentos GROUP BY 1;                -- só agendado/concluido/cancelado
SELECT max(length(observacoes)) FROM public.agendamentos;                   -- ≤ 1000, senão a CHECK nova aborta
SELECT count(*) FROM pg_proc WHERE proname IN ('e_admin','consultor_autorizado');  -- 2
```

### 2.4 Rollback
- **Staging e produção: `supabase/rollback/202612070100_rollback_af_consultoria_preserva_dados.sql`.** Não apaga nenhuma linha. Para o job de push, bloqueia a fila, remove os gatilhos de notificação e retira do cliente as RPCs (agendar, cancelar, reagendar, concluir tarefa, marcar avisos, consultar horários). Mantém tabelas, colunas, status, planos, notas, notificações, a leitura do histórico e do plano pelo cliente e a validação de conflito de horário. O consultor continua operando pela policy de admin. **Reativação:** reaplicar `202612070101` e `202612070102` (idempotentes; testado). Depois do SQL: `supabase functions delete push-consultoria` (opcional) e publicar o front anterior.
- **Somente DEV, com backup:** `202612070101_rollback_af_consultoria_DESTRUTIVO_DEV.sql` apaga as tabelas novas e converte os status para o modelo antigo.
- Limitação: com a Consultoria suspensa, o cliente que tenta agendar vê "Você não tem permissão para fazer isso" (mensagem genérica).

### 2.5 Edge Functions, Daily, segredos e Vault
`criar-sala-video` (publicar **com** verificação de JWT, sem `--no-verify-jwt`):
- Usuário identificado por `auth.getUser(jwt)`; o corpo só aceita `agendamentoId` (UUID validado).
- Só consultor (`perfis.papel = 'admin'`) cria a sala; o cliente recebe token só se for o dono do agendamento, com status `confirmado`/`em_andamento`, depois que a sala foi aberta e dentro da janela (consultor 30 min antes, cliente 15 min antes, até 1 h após o fim). Conta desativada é recusada.
- Sala Daily privada, 2 participantes, gravação desligada, `exp` e `eject_at_room_exp`; só o consultor é `is_owner`. A `DAILY_API_KEY` nunca vai ao navegador. Erros genéricos, sem detalhes internos.
- Segredos: `DAILY_API_KEY` (obrigatório), `AF_APP_ORIGINS` (recomendado; sem ele o CORS fica `*`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- Daily: criar conta/domínio, gerar a API key. O banco só aceita URL `https://<dominio>.daily.co/<sala>`; o front só abre iframe `https://*.daily.co`.

`push-consultoria` (publicar com `--no-verify-jwt`, igual às outras funções de push):
- Autenticação pelo cabeçalho `x-af-cron` em tempo constante. Mesmos segredos do push diário: `AF_PUSH_CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Vault: criar `af_cons_push_url` = `https://<ref>.supabase.co/functions/v1/push-consultoria`; `af_push_cron_secret` já existe.
- Envia para todas as inscrições ativas do usuário, só FCM/Mozilla/Apple; em 404/410 desativa a inscrição. Payload: `tag: af-consultoria-<tipo>`, `url` em `/consultoria/agendar`, `/planos/meu` ou `/admin/agenda`.

### 2.6 Riscos e achados da Consultoria
- **C1 — Visão do consultor subestima investimentos.** `investimentos` e `metas_investimentos` não têm policy `consultor_autorizado` (as policies de `2026-10_consultoria_acessos` e `202611280001` não incluem essas tabelas). No modo consultoria, objetivos "Patrimônio investido", a parte vinculada de metas e o indicador "Capacidade de economizar" aparecem zerados. A visão do próprio cliente está correta. Decidir: policy nova de leitura (fora do freeze) ou aceitar.
- **C2 — Concorrência real não testada.** O gatilho bloqueia por data (`pg_advisory_xact_lock`) e revalida sobreposição em READ COMMITTED; o teste local usa uma conexão. Testar no staging dois clientes reservando o mesmo horário ao mesmo tempo, e cliente × consultor.
- **C3 — Fuso fixo.** SQL usa `America/Sao_Paulo`; a função de vídeo usa `-03:00` fixo. Consistente enquanto o Brasil não tiver horário de verão.
- **C4 — Sala após cancelamento.** Um token já emitido vale até o `exp` (fim previsto + 1 h) mesmo se a consultoria for cancelada. Recomenda-se apagar a sala no cancelamento (futuro).
- **C5 — Push "no máximo uma vez".** A fila marca `push_enviado_em` antes do envio; falha não é reenviada (o aviso continua no app). Não respeita `af_notificacao_preferencias` (a Família respeita). Somar ao R4.
- **C6 — Ordem de publicação.** A migration proíbe o status `agendado`. Aplicar a migration e publicar o front da Consultoria juntos; o front da `main` filtra só `agendado` em "Próximas consultorias".
- **C7 — Sem restrição comercial.** Qualquer usuário autenticado pode agendar (limite de 2 ativos por cliente). Decidir com a frente Comercial.
- **C8 — Desempenho da Central do Cliente.** A aba Início monta Custo de Vida e Saúde Financeira (dois usos de `useCustoDeVida`), metas e investimentos. Medir no staging.
- **C9 — Clique no push.** `sw.js` abre `/consultoria/agendar?origem=notificacao`; não foi confirmado se o `AmbienteContext` mantém o ambiente Pessoal quando o último ambiente era Família/Empresas.
- **C10 — Testes novos fora do `package.json`.** A Consultoria não altera `package.json`. Na resolução do conflito Família × Empresas, incluir `node tests/consultoria.test.mjs` em `test:unit` e `node supabase/tests/consultoria-central.mjs` em `test:migrations`.
- **C11 — Notas internas.** Visíveis a qualquer usuário com `papel = 'admin'` (modelo de um consultor).

### 2.7 Integração com outras áreas
- **Saúde Financeira e Custo de Vida:** o diagnóstico usa `useSaudeFinanceira` e `useCustoDeVida` sem alterá-los; o progresso do plano usa `custoMesAtual.renda`, `.total` e `.categorias[].id/total`, `perfis.reserva_atual`/`meta_reserva`, `metas`, `metas_investimentos` e `investimentos`. Nenhuma frente commitou mudança nesses arquivos; as alterações órfãs em `useDespesas.js`, `useReceitas.js` e `motorFinanceiro.js` podem mudar os números exibidos — reexecutar `tests/consultoria.test.mjs` e conferir a Central se forem integradas.
- **Planos financeiros:** não há dados antigos a migrar (as tabelas nunca existiram). Tipos aceitos: `reserva`, `meta`, `investimento`, `renda_mes`, `gastos_mes`, `gasto_categoria` (ids de `CATEGORIAS_CUSTO` de `src/lib/custoDeVida.js`) e `tarefa`. Mudar os ids de categoria do Custo de Vida quebra objetivos já publicados.
- **`Admin.jsx`:** uma linha (filtro de status em "Próximas consultorias", aceita o legado `agendado`). Família e Empresas não alteram o arquivo.
- **`public/sw.js`:** ver R0; a Consultoria é a única frente que já alterou o arquivo.
- **`App.jsx` e `Dashboard.jsx`:** não alterados. O `CardMeuPlano` da Home só aparece com plano publicado.

### 2.8 Testes pendentes da Consultoria
1. Build final depois de `rotaEditarPlano`: `npx vite build` na worktree da Consultoria.
2. TypeScript/verificação de código: `npm run verificar:codigo` (não gerou saída por falha do terminal).
3. E2E com cliente e consultor reais no staging: agendar, confirmar, reagendar (cliente e consultor), cancelar, concluir com resumo, histórico, publicar plano, concluir tarefa.
4. Videochamada real: Android, iOS (Safari e PWA) e desktop; permissão negada de câmera; sala aberta antes/depois da janela; cliente tentando entrar em consultoria de outro.
5. Notificações: avisos no app e push real (confirmação, lembretes 24 h e 15 min, sala aberta, cancelamento, novo plano); clique abrindo a rota certa (C9).
6. Concorrência real (C2).
7. Responsividade (360 px, tablet, desktop) e temas claro, escuro, preto e automático — só verificados pelo código.
8. Modo consultoria (consultor vendo a Central do cliente autorizado) e C1.
9. Rollback que preserva dados aplicado e revertido no staging.

## 3. Conflitos entre frentes

| Área | Situação | Ação |
|---|---|---|
| `package.json` | **Conflito textual** Família × Empresas (linhas vizinhas em `scripts`; `git merge-tree`). A Consultoria não altera. | Resolver mantendo as duas: `test:familia` + `empresa-inteligencia` em `test:unit`, `empresas-completo` em `test:migrations` e `test:e2e:empresas`. Incluir os testes da Consultoria (C10). |
| Motores financeiros | A Família **não altera** motores. Só importa `empresaFinanceiro.js` e `financasCompartilhadas.js`, que as branches de Empresas e Consultoria também não alteram hoje. A Consultoria só lê `custoDeVida.js` e `saudeFinanceira.js`. | Quem alterar esses arquivos roda `npm run test:familia` e `node tests/consultoria.test.mjs`. |
| `motorFinanceiro.js` / `calendarioBancario.js` | Alterações órfãs na worktree `posso-comprar`. A cópia da Edge Function `push-notificacoes` diverge (`tests/motor-financeiro.test.mjs` falha). | Arquitetura define dono; depois `npm run sync:motor` e commit junto com `push-notificacoes`. |
| Dashboard | Nenhuma frente altera. Alteração órfã (81 linhas) na worktree `posso-comprar`. O `CardMeuPlano` (Consultoria) já está na `main` e continua no mesmo lugar. | Definir dono. |
| `CardConfiguracaoInicial.jsx` | A Família só o usa (`ambiente="familia"`); a branch compila com a versão do HEAD. Alteração órfã de 323 linhas na worktree `posso-comprar` muda o card em todas as Homes. | Definir dono. Se integrar, reexecutar o E2E da Família. |
| `EmpresaHome.jsx` | Alterado na branch Empresas **e** com 2 linhas órfãs na worktree `posso-comprar`. | Incorporar as 2 linhas na branch Empresas ou descartar, por decisão do dono. |
| Notificações push | Nomes distintos: crons `af-push-notificacoes`, `af-push-familia`, `af-push-empresas` e `af-consultoria-push`; URLs `af_push_url`, `af_push_familia_url`, `af_push_empresas_url` e `af_cons_push_url`. Todos usam o mesmo `af_push_cron_secret`, as mesmas chaves VAPID e a mesma `push_subscriptions`. `push-notificacoes` tem alterações órfãs. | Sem colisão de nomes. Trocar VAPID ou o formato de `subscription` afeta as 4 funções. Avaliar R4 e C5. |
| `public/sw.js` | **Ponto único dos 4 pushes.** A Consultoria (`b32a36a`) alterou o filtro de `tag` (aceita `^af-consultoria-[a-z0-9_]{1,40}$`) e as rotas do clique (`/consultoria/agendar`, `/planos/meu`, `/admin/agenda`). A Família e Empresas dependem do mesmo trecho (R0). | Arquitetura consolida um único filtro e uma única lista de rotas depois do merge da Consultoria. |
| `src/pages/Admin.jsx` | Só a Consultoria altera (1 linha). | — |
| `git merge-tree` com a Consultoria | × Família: sem conflitos. × Empresas (`79669ea`): sem conflitos. Refazer com Empresas depois do freeze dela. | — |
| Tabelas compartilhadas | `push_subscriptions` e `perfis`: lidas por Família, Empresas e Consultoria, sem alteração de estrutura. `family_*`: só a Família. `agendamentos`, `consultoria_*`, `planos_financeiros`, `plano_objetivos`: só a Consultoria. | — |
| RLS e RPCs | A Família só usa `af_familia_papel`; Empresas usa `af_empresa_*`; Consultoria usa `af_cons_*`. Nenhum nome repetido entre frentes. `calcular_progresso_objetivo` saiu com `202612040006` para `_obsoletas`. Achados em `20250604*` (ver Pendências). | — |
| Migrations | Versões sem colisão entre frentes: Família `2026120500xx`/`2026120600xx`, Empresas `2026120700xx`, Consultoria `20261207010x`. A Consultoria move `202612040005`/`0006` para `_obsoletas` (nunca aplicáveis). | Pré-checagem 2.3 no staging. |
| Rotas (`App.jsx`) | Nenhuma frente altera rotas. O link `/dashboard` de `MeuPlanoFinanceiro.jsx` foi corrigido na Consultoria (`verificar-rotas` verde na branch). | — |
| `vite.config.js` | Nenhuma frente altera. Alteração órfã: `worker.format: 'es'` e `optimizeDeps.exclude: ['pdfjs-dist']`, provavelmente da importação de PDF. | Definir dono; testar build e importação de PDF. |

### Alterações órfãs (worktree `posso-comprar`, sem branch)
`CardConfiguracaoInicial.jsx`, `Dashboard.jsx`, `Configuracoes.jsx`, `Beneficios.jsx`, `EmpresaHome.jsx`, `useDespesas.js`, `useReceitas.js`, `motorFinanceiro.js`, `calendarioBancario.js`, `push-notificacoes/*`, `vite.config.js`. Não versionados: `src/hooks/useAniversario.js`, `src/lib/ajusteDiaUtil.js` e as migrations `20250604*` (referenciam a tabela `usuarios`, que não existe; achados de RLS).
**Não entram na integração enquanto não tiverem dono e branch próprios.** Não descartar: a worktree é a mesma da Família congelada.

Também ficam fora da integração: `_tmp_*`, `build-*.log`, `migrations_atuais.zip`, `FamiliaHome_backup.jsx`, `src/pages/build.log`, `x[0])`, `tests/e2e/validacao-final-dev.zip` e `supabase/.temp/*`. Na worktree da Consultoria: `scripts/_tmp_*.mjs`, `test-results/` e a junção `node_modules` (ignorados pelo `.gitignore`).

## 4. Estratégia de homologação (staging)

Pré-condições, todas manuais e fora desta frente:
1. Confirmar o ambiente: `almeida-finance-staging` (`wpmpfecbwygcieesydjx`) está INACTIVE; o CLI está vinculado ao DEV `gxfcfpdwyjqcrfssxgbi`, que a conta logada não lista.
2. Reativar o staging (decisão do responsável).
3. Fazer backup do staging (`supabase db dump` do schema e dos dados).
4. Levantar no staging quais migrations da `main` já foram aplicadas (por objeto, já que não há histórico pela CLI; ver R6) e rodar a pré-checagem 2.3 da Consultoria.

Ordem proposta:
1. `main` em staging, com o estado atual de migrations verificado.
2. **Família:** branch de integração `integracao/familia` a partir da `main`, com merge de `feature/almeida-familia`. Aplicar as migrations 1 a 6 na ordem; publicar `push-familia`; criar o segredo `af_push_familia_url`.
3. Corrigir R0 em `public/sw.js` antes do teste de push. Os demais testes não dependem disso.
4. Testes da Família no staging:
   - `npx playwright test tests/e2e/familia-home-dev.spec.js` (variáveis `BASE_URL`, `AF_E2E_SUPABASE_URL`, `AF_E2E_EMAIL` e `AF_E2E_SENHA`).
   - `node supabase/tests/familia-concorrencia-staging.mjs`: dois usuários reais num grupo de teste; `AF_STG_SERVICE_ROLE_KEY` habilita o teste de push.
   - Push num celular real: Android e iOS com PWA instalado.
   - Revisão visual nos temas claro, escuro e automático, no celular e no computador.
5. **Consultoria:** merge de `feature/almeida-consultoria` na branch de integração (sem conflitos previstos). Consolidar `public/sw.js` (R0). Aplicar `202612070101` e `202612070102` manualmente; configurar `DAILY_API_KEY`, `AF_APP_ORIGINS` e o Vault `af_cons_push_url`; publicar `criar-sala-video` (com JWT) e `push-consultoria` (`--no-verify-jwt`); publicar o front junto (C6). Cadastrar a disponibilidade do consultor. Executar os testes 2.8 e o rollback seguro com reativação.
6. Empresas entra só depois de congelada. Resolver o conflito de `package.json` (incluindo C10) e rodar de novo `npm run test:familia`, `test:unit`, `test:migrations`, os testes da Consultoria e o build.
7. Consolidação final da versão só com todas as frentes homologadas.

Critério de saída de cada frente: build limpo, testes locais verdes, testes no staging verdes, rollback testado no staging, nenhuma regressão no Pessoal (`test:unit`).

## 5. Pendências gerais (fora das frentes)
- `tests/motor-financeiro.test.mjs`: cópia do motor divergente (alterações órfãs).
- `tests/rls-estatico.test.mjs`: `criar_categoria_telefonia_para_usuarios` (`20250604000002`, órfã). O achado `calcular_progresso_objetivo` sai da `main` com a Consultoria.
- `supabase/tests/simular-migrations.mjs`: falha em `2026-11_atalhos_home`, `2026-11_onboarding_perfil`, `2026-11_importacoes` e `2026-11_compras_cartao_cartao_do_dono` (dependências fora da simulação; já falha na base).
- Usuário de teste do DEV (`teste-validacao-dev@example.com`) com login recusado.

## Registro
- Família registrada como primeira frente disponível. Congelada em `10e39ed`.
- Consultoria registrada como segunda frente disponível. Congelada em `34e6d49` (freeze declarado em `f806e84`; `34e6d49` só acrescenta o rollback que preserva dados).
- Aguardando as demais frentes (Empresas, Comercial, Auditorias) para a consolidação.

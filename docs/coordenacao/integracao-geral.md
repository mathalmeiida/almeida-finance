# Plano de integração — Almeida Finance

Branch deste plano e das correções de integração: `integracao/plano` (worktree `posso-comprar-integracao`, base `main` = `3021c8c`).
Regras até a consolidação: nenhum merge na `main`, nenhuma migration aplicada remotamente, staging não reativado, produção intocada, worktrees dos outros agentes intocadas.

Legenda usada em todo o documento:
- **[C]** problema comprovado (lido no código ou reproduzido em teste local);
- **[R]** risco potencial;
- **[P]** verificação pendente (depende de ambiente real ou de decisão).

## 1. Situação das frentes

| Frente | Branch | Situação | Último commit | Evidência da frente |
|---|---|---|---|---|
| Almeida Família | `feature/almeida-familia` | **Congelada** | `10e39ed` | 142/142 banco local, build limpo, rollback e reaplicação testados |
| Almeida Consultoria | `feature/almeida-consultoria` | **Congelada** (freeze declarado em `f806e84`; `34e6d49` só acrescenta o rollback que preserva dados) | `34e6d49` | 119/119 banco local (103 + 16 do rollback seguro), 39 unitários, 57 rotas |
| Almeida Empresas | `feature/almeida-empresas` | Em andamento: `79669ea` + `202612070003` e `push-empresas` não commitados | `79669ea` | — |
| Comercial | `feature/comercial-monetizacao` | Sem alterações | `3021c8c` | — |
| Auditoria individual / corretiva | `auditoria/individual-qualidade`, `auditoria/corretiva-paginas` | Sem alterações | `3021c8c` | — |
| **Integração** | `integracao/plano` | Correções isoladas desta frente (seção 9) | ver `git log` | testes da seção 9 |
| Sem dono | worktree `posso-comprar` (não commitado) | Seção 6 | — | — |

Commits da Família: `4ed090f`, `cf3d5dd`, `c906b0b`, `2b64cd9`, `aacc31c`, `10e39ed`.
Commits da Consultoria: `1a404e6`, `b32a36a`, `7f9341e`, `f806e84`, `34e6d49`.

**Escopo da versão candidata (decisão do usuário, 05/12):** `integracao/geral` contém só Família (`10e39ed`), Consultoria (`34e6d49`), Identidade Visual (`85b5be9`) e as correções de `integracao/plano`. O merge anterior de Empresas foi retirado (preservado em `backup/integracao-geral-com-empresas-863624b`). A pasta `recuperacao/` (órfãos) ficou só em `integracao/plano`.

## 2. Almeida Consultoria (`feature/almeida-consultoria`)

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
- **Verificação independente da Integração:** `node supabase/tests/rollback-consultoria-preserva.mjs` (em `integracao/plano`, lê os arquivos da branch da Consultoria via `git show`): **22/22**, idempotente, nenhuma linha perdida, `reagendado` preservado, reativação ok. Ver achado C12.

### 2.1 Migrations obsoletas
`202612040005_consultoria_agendamentos_v2.sql` e `202612040006_plano_financeiro.sql` estão em `_obsoletas/`. Nunca puderam ser aplicadas: usam `OLD` dentro de policies (o PostgreSQL recusa e a transação inteira volta) e referenciam colunas inexistentes (`investimentos.finalidade`, `metas.progresso`). Leitura no DEV (`gxfcfpdwyjqcrfssxgbi`, só SELECT): `consultoria_disponibilidade`, `consultoria_bloqueios`, `planos_financeiros` e `plano_objetivos` não existem e `agendamentos` não tem `objetivo`. **[P] Antes do staging, confirmar o mesmo no staging e em produção** (pré-checagem 2.3).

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
- **C1 — Visão do consultor subestima investimentos.** `investimentos` e `metas_investimentos` não têm policy `consultor_autorizado` (as policies de `2026-10_consultoria_acessos` e `202611280001` não incluem essas tabelas). No modo consultoria, objetivos "Patrimônio investido", a parte vinculada de metas e o indicador "Capacidade de economizar" aparecem zerados. A visão do próprio cliente está correta. **Resolvido em `integracao/geral`:** `202612070103` cria só a policy de leitura `af_pro_leitura_autorizada` em `investimentos`, `investimentos_movimentacoes` e `metas_investimentos` (rollback `supabase/rollback/202612070103_*`; `consultoria-complementares.mjs`).
- **C2 — Concorrência real não testada.** O gatilho bloqueia por data (`pg_advisory_xact_lock`) e revalida sobreposição em READ COMMITTED; o teste local usa uma conexão. Testar no staging dois clientes reservando o mesmo horário ao mesmo tempo, e cliente × consultor.
- **C3 — Fuso fixo.** SQL usa `America/Sao_Paulo`; a função de vídeo usa `-03:00` fixo. Consistente enquanto o Brasil não tiver horário de verão.
- **C4 — Sala após cancelamento.** Um token já emitido vale até o `exp` (fim previsto + 1 h) mesmo se a consultoria for cancelada. Recomenda-se apagar a sala no cancelamento (futuro).
- **C5 — Push "no máximo uma vez".** A fila marca `push_enviado_em` antes do envio; falha não é reenviada (o aviso continua no app). **[C]** Não respeita horário de silêncio nem `af_notificacao_preferencias` (a Família respeita). **Resolvido em `integracao/geral`:** `202612070104` usa o fuso de `af_notificacao_preferencias` e o silêncio de `af_familia_notif_preferencias` (padrão 22h–07h); adia o push (até 12 h) em vez de descartar; `lembrete_15min` e `sala_aberta` não são adiados e valem 30 min. Teste: `consultoria-complementares.mjs` (61/61).
- **C6 — Ordem de publicação.** A migration proíbe o status `agendado`. Aplicar a migration e publicar o front da Consultoria juntos; o front da `main` filtra só `agendado` em "Próximas consultorias".
- **C7 — Sem restrição comercial.** Qualquer usuário autenticado pode agendar (limite de 2 ativos por cliente). Decidir com a frente Comercial.
- **C8 — Desempenho da Central do Cliente.** A aba Início monta Custo de Vida e Saúde Financeira (dois usos de `useCustoDeVida`), metas e investimentos. Medir no staging.
- **C9 — Clique no push.** **Resolvido pela v9 do service worker** (seção 3): `/consultoria/agendar?origem=notificacao`. `ambienteDaRota` devolve `null` para rotas da Consultoria, então o ambiente atual é mantido, e `?origem` impede a restauração automática de outro ambiente. **[P]** Confirmar no aparelho.
- **C10 — Testes novos fora do `package.json`.** A Consultoria não altera `package.json`. Na resolução do conflito Família × Empresas, incluir `node tests/consultoria.test.mjs` em `test:unit` e `node supabase/tests/consultoria-central.mjs` em `test:migrations`.
- **C11 — Notas internas.** Visíveis a qualquer usuário com `papel = 'admin'` (modelo de um consultor).
- **C12 — [C] Voltar o front com a CHECK nova.** Depois do rollback que preserva dados, a CHECK de status continua sem `agendado`; o front da `main` grava `agendado` e é recusado ("violates check constraint agendamentos_status_check", reproduzido em `rollback-consultoria-preserva.mjs`). Se o plano de volta incluir o front anterior, acrescentar ao rollback a ampliação da CHECK (aceitar também `agendado`, sem regravar linhas). **Resolvido em `integracao/geral`:** o rollback seguro passa a aceitar também `agendado` (sem regravar linhas); a reativação converte para `confirmado`. `rollback-consultoria-preserva.mjs integracao/geral`: 24/24.

### 2.7 Integração com outras áreas
- **Saúde Financeira e Custo de Vida:** o diagnóstico usa `useSaudeFinanceira` e `useCustoDeVida` sem alterá-los; o progresso do plano usa `custoMesAtual.renda`, `.total` e `.categorias[].id/total`, `perfis.reserva_atual`/`meta_reserva`, `metas`, `metas_investimentos` e `investimentos`. Nenhuma frente commitou mudança nesses arquivos; as alterações órfãs em `useDespesas.js`, `useReceitas.js` e `motorFinanceiro.js` podem mudar os números exibidos — reexecutar `tests/consultoria.test.mjs` e conferir a Central se forem integradas.
- **Planos financeiros:** não há dados antigos a migrar (as tabelas nunca existiram). Tipos aceitos: `reserva`, `meta`, `investimento`, `renda_mes`, `gastos_mes`, `gasto_categoria` (ids de `CATEGORIAS_CUSTO` de `src/lib/custoDeVida.js`) e `tarefa`. Mudar os ids de categoria do Custo de Vida quebra objetivos já publicados.
- **`Admin.jsx`:** uma linha (filtro de status em "Próximas consultorias", aceita o legado `agendado`). Família e Empresas não alteram o arquivo.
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

### 2.9 Família × Consultoria

`git merge-tree` entre as duas branches: **sem conflitos**. Com a `main`, as duas entram sem conflito.

| Ponto | Situação |
|---|---|
| Arquivos em comum | Só `public/sw.js`, que a Família não altera e a Consultoria altera. O conflito real está no comportamento (seção 3), não no texto. |
| Migrations | Sem objetos em comum. Família `2026120500xx`/`2026120600xx`; Consultoria `202612070101`/`0102`. Uma não depende da outra. |
| Tabelas compartilhadas | Ambas leem `perfis` e `push_subscriptions` (Família na fila de avisos, Consultoria nas notificações), sem alterar a estrutura. |
| Segredos e cron | Mesmo `af_push_cron_secret` e mesmas chaves VAPID. Jobs (`af-push-familia`, `af-consultoria-push`) e URLs do Vault (`af_push_familia_url`, `af_cons_push_url`) distintos. |
| Rotas | A Família não altera rotas. A Consultoria altera telas em `/consultoria/agendar`, `/planos/meu` e `/admin/agenda`. |
| Rollback | Os dois módulos têm rollback que preserva dados (seção 5). O destrutivo da Consultoria ficou restrito a DEV (`..._DESTRUTIVO_DEV.sql`, `34e6d49`). |
| **[C]** Push da Consultoria sem silêncio nem preferências | `af_cons_push_reservar` envia tudo o que foi liberado nas últimas 6 h, sem horário de silêncio nem preferência por tipo (C5). A Família e o push diário respeitam os dois. |
| **[R]** `202612040005`/`0006` movidas para `_obsoletas` | A Consultoria diz que nunca puderam ser aplicadas (a simulação local confirma o erro "missing FROM-clause entry for table old"). **[P]** Confirmar no staging e em produção que `planos_financeiros` não existe antes de `202612070101`. Se existir com outra estrutura, o `CREATE TABLE IF NOT EXISTS` não ajusta as colunas. |

## 3. Service Worker unificado (correção preparada em `integracao/plano`)

**[C] Bloqueio na `main`:** `public/sw.js` só exibe `af-diario-manha` e `af-diario-noite`. Avisos da Família (`af-familia-*`) e de Empresas (`af-empresa-<id>`) chegam ao aparelho e são descartados. A versão da Consultoria aceita só `af-consultoria-*` a mais.

**Solução:** `public/sw.js` (v9) na branch `integracao/plano`. É um superconjunto da versão da Consultoria e deve substituí-la na integração (conflito textual esperado, resolver ficando com a v9).

| Módulo | Tag aceita | Rotas aceitas no clique | Ambiente ao abrir |
|---|---|---|---|
| Pessoal | `af-diario-manha`, `af-diario-noite` | `/registrar` ou `/?origem=notificacao` (comportamento anterior preservado) | Pessoal |
| Família | `af-familia-(despesas\|acertos\|compras\|mesadas\|metas)` | `/familia/inicio` | Família (`ambienteDaRota`) |
| Empresas | `af-empresa-<id>` | `/empresas`, `/empresas/financeiro` (só `aba`, `status` e `tipo` com valores `[a-z_]`) | Empresas |
| Consultoria | `af-consultoria-<tipo>` | `/consultoria/agendar`, `/planos/meu`, `/admin/agenda` | Mantém o atual |
| Comercial (reservado) | `af-comercial-(assinatura\|plano\|aviso)` | `/planos`, `/planos/meu` | Mantém o atual |

Regras da v9:
- Tag desconhecida ou payload que não é JSON: descartado.
- Título até 80 caracteres e texto até 180, sem marcação HTML.
- A mesma tag substitui o aviso anterior (`renotify: false`).
- Nunca abre URL externa, protocolo-relativo, `javascript:` ou rota de outro módulo.
- Sempre acrescenta `?origem=notificacao`, que impede o Layout de restaurar outro ambiente.
- Abas de outro site são ignoradas.
- Avisos antigos já na bandeja continuam abrindo o Pessoal.

Validação (`node tests/sw-notificacoes.test.mjs`): **26/26**. Cobre os payloads reais de `push-notificacoes`, Família, Empresas e Consultoria; tags inválidas; limites de texto; destinos; URL maliciosa; clique com e sem aba aberta; "Dispensar"; existência das rotas em `App.jsx`; regra de ambiente.

O que o service worker **não** garante. Precisa ficar no servidor de cada função:

| Requisito | Pessoal | Família | Empresas | Consultoria |
|---|---|---|---|---|
| Horário de silêncio | janelas manhã/noite | sim (fuso do usuário) | **[P]** não verificado (não commitado) | **[C]** não |
| Preferência individual | sim | por tipo | **[P]** `af_empresa_notif_pref` | **[C]** não |
| Sem envio duplicado | `af_push_diario_log` | fila única + `SKIP LOCKED` | `af_push_empresa_log` por dia | `push_enviado_em` + `SKIP LOCKED` |
| Valores na tela bloqueada | **[R]** mostra o limite do dia; o patch órfão (seção 6) acrescenta saldos de VR/VA | não | **[P]** | **[R]** data e hora da consulta |

Outros achados:
- **[C]** Sem sessão, o destino se perde. `RotaPrivada` leva ao login e `RotaPublica` devolve para `/ambientes` (`conviteDestino.js` só guarda convites). O efeito é pequeno porque o PWA mantém a sessão. Correção sugerida para o dono do login: guardar a rota de origem quando `origem=notificacao`.
- **[R]** Família com mais de um grupo: o aviso não informa o grupo e o app abre o último grupo usado.
- **[R]** Volume: 4 remetentes (Pessoal, Família, Empresas e Consultoria), sem limite total por usuário.

## 4. Migrations

Ferramenta: `node tests/ferramentas/manifesto-migrations.mjs main feature/almeida-familia feature/almeida-consultoria feature/almeida-empresas [--markdown]`. Só leitura (`git show`).

Resultado em 05/12 (86 arquivos):

| Achado | Detalhe |
|---|---|
| **[C]** Versões repetidas | `202611280001` (`af_acessos_familia` e `af_ficha_correcao`), `202612030001` (`af_familia_financeiro` e `pagamentos_fatura_despesa_id`), `202612030002` (`af_empresa_metas` e `receitas_frequencias_dias_do_mes`) |
| **[C]** Incompatíveis com o Supabase CLI | 37 arquivos `2026-01_*`, `2026-10_*` e `2026-11_*` (versão não numérica: o CLI ignora) |
| **[C]** Testes dentro de `migrations/` | `TESTE_RLS.sql`, `TESTE_RPC_CORRECAO.sql`, `2026-10_metas_investimentos_TESTES.sql` |
| **[C]** Ordem por nome errada | `2026-01_sistema_pagamento_faturas` e `2026-10_faturas_cartao_pagamento` usam objetos de `2026-10_faturas_cartao_total`. `2026-11_af_convites_financeiro_empresa` usa `20261119000001`, `202611280001` e `202611280002`, que vêm depois em ordem de nome. |
| **[C]** Datas incoerentes nos órfãos | `20250604*` (junho de **2025**) viriam antes de tudo pelo CLI, mas dependem de tabelas de 2026. `20250604000002` e `0003` referenciam a tabela `usuarios`, que não existe. |
| Obsoletas | `_obsoletas/` (5 arquivos na `main` e, na Consultoria, `202612040005`/`0006`) |

Conclusão: **[C]** o repositório não é aplicável por `supabase db push`. O histórico do projeto aplica manualmente (SQL Editor ou psql). **[P]** Verificar se existe `supabase_migrations.schema_migrations` no staging e em produção antes de qualquer uso do CLI.

### 4.1 Manifesto de execução (homologação, aplicação manual)
Executar só o que ainda não estiver no ambiente (levantamento da seção 8.1). Cada bloco termina com `NOTIFY pgrst, 'reload schema'`.

1. **Base da `main`, já esperada no staging.** Ordem por nome, com três exceções:
   - `2026-10_faturas_cartao_total` antes de `2026-01_sistema_pagamento_faturas` e de `2026-10_faturas_cartao_pagamento`;
   - `2026-11_af_convites_financeiro_empresa` depois de `202611280002_af_acessos_empresas`;
   - não executar `TESTE_*`, `*_TESTES`, `_obsoletas/*`, `202612040005` nem `202612040006`.
2. **Família:** `202612050001` → `202612050002` → `202612060001` → `202612060002` → `202612060003` → `202612060004`.
3. **Consultoria:** `202612070101` → `202612070102` → `202612070103` → `202612070104` (a reativação depois do rollback seguro reaplica as quatro, nessa ordem). Pré-requisitos (`0103` exige também `consultor_autorizado` de `202611280001`): `e_admin()`, `2026-10_consultoria_e_agenda` e `2026-10_consultoria_acessos`.
4. **Segurança do Individual:** `202612070105_compras_cartao_cartao_do_dono` (compra só no cartão do próprio usuário; comprovado no staging que a policy da produção aceitava `cartao_id` alheio). Substitui `2026-11_compras_cartao_cartao_do_dono`, que **não** deve ser aplicada na produção (removeria a leitura do dono).
   **Publicado na produção em 05/12** (blocos 2–4 + `0105` + `0106`, nesta ordem, e `20250128000000_perfis_preferencias`, que faltava na produção e causava 400 na Home). Backup prévio validado (51 tabelas, 256 linhas, contagens conferidas); nenhuma linha perdida.
   Depois: `202612070106_pagamentos_fatura` (as quatro migrations já existentes de pagamento de fatura, sem alterações, numa transação única: a tabela não existia na produção e o app já a consultava). Rollback: `supabase/rollback/202612070106_*` (mantém dados).
5. **Empresas** (quando congelada): `202612070001` → `202612070002` → `202612070003`.
6. **Fora da integração** até haver dono: `20250604000001` a `0005` (seção 6).

Os blocos 2, 3 e 4 não dependem um do outro (manifesto sem dependências cruzadas). A ordem acima segue a de integração das branches.

### 4.2 Normalização futura (não executar agora)
- Não renomear arquivos possivelmente já aplicados em ambientes remotos (prefixos `2026-*` e `2025*`), nem alterar histórico remoto.
- Daqui em diante: só `YYYYMMDDHHMMSS_nome.sql` com versão única. O manifesto acusa repetição; vale incluí-lo no CI.
- Testes SQL vão para `supabase/tests/sql/`. Mover os 3 arquivos é seguro, porque nunca são aplicados.
- Adoção do CLI (decisão futura, com autorização):
  1. Depois da homologação, gerar uma linha de base (`supabase db dump`) do staging homologado.
  2. Guardar os arquivos legados em `supabase/legado/`, sem apagar.
  3. Registrar a linha de base como aplicada com `supabase migration repair`, só depois de confirmar o estado real de cada ambiente.
- O sufixo `_DEV` da Família pode ser retirado antes do primeiro uso no staging, porque ainda não foi aplicada em lugar nenhum. É opcional.

## 5. Rollback e recuperação

| Módulo | Arquivo | Destrutivo? | Situação |
|---|---|---|---|
| Ambientes e notificações (`main`) | `202612030000_rollback_ambientes_notificacoes.sql` | Não (só limpa log de push com mais de 30 dias) | **[P]** não testado nesta frente |
| Família | `202612060000_rollback_familia_DEV.sql` | Não | Testado localmente (rollback e reaplicação) |
| Empresas | `202612070001_rollback_af_empresa_v3.sql`, `202612070002_rollback_af_empresa_v4.sql` | Não, pela leitura (sem `DROP TABLE` nem `DELETE`) | **[P]** testes da frente |
| **Consultoria (staging e produção)** | `202612070100_rollback_af_consultoria_preserva_dados.sql` (`34e6d49`) | **Não** | Frente: 16 verificações. Integração (verificação independente): `node supabase/tests/rollback-consultoria-preserva.mjs` **22/22**. Achado C12. |
| Consultoria (somente DEV) | `202612070101_rollback_af_consultoria_DESTRUTIVO_DEV.sql` | **[C] Sim** (`DROP TABLE` em 6 tabelas, `reagendado → cancelado`) | Só com backup e autorização explícita |

A verificação independente comprova:
- nenhuma linha apagada (agendamentos, planos, objetivos, notas, notificações, disponibilidade);
- `reagendado` continua `reagendado`;
- o arquivo é idempotente;
- gatilhos de notificação removidos; fila do push e RPCs do cliente sem permissão;
- o cliente segue isolado e o consultor continua gravando;
- reaplicar `0101`/`0102` restaura tudo.

**[C] C12:** o front da `main` (status `agendado`) é recusado pela CHECK, que continua em vigor. Uma primeira alternativa preparada pela Integração, que ampliava a CHECK, foi **retirada** para não duplicar o rollback da frente. A ampliação fica como sugestão para a Consultoria.

Reversão de código sem perda de dados:
1. Desligar o cron e os gatilhos (rollback não destrutivo).
2. Publicar o front anterior (Promote na Vercel).
3. Remover a Edge Function nova.
4. Não executar `DROP TABLE` sem backup.

Riscos e pendências:
- **[R]** O front da `main` usa `planos_financeiros` com a estrutura de `202612040006`, que nunca foi aplicada. Depois de `0101`, voltar o front pode exibir erro nas telas de plano, mas sem perda de dados.
- **[P]** Validar essa volta de front no staging.

Backup (antes de qualquer bloco):
1. `supabase db dump --schema public` e um dump de dados das tabelas tocadas pelo bloco.
2. Exportar o Vault (nomes, não valores) e a lista de jobs do `cron`.
3. Anotar a versão do front publicada.

## 6. Alterações sem responsável (worktree `posso-comprar`)

Nada foi descartado, restaurado ou movido. Uma **cópia** foi guardada em `integracao/plano`: `recuperacao/worktree-posso-comprar-2026-12-05/`. São 6 patches por assunto, os arquivos não versionados e `CONTEUDO.txt`; a cópia foi verificada contra padrões de segredo. **Os 6 patches aplicam limpos sobre a `main`** (`git apply --check`).

| Grupo | Arquivos | Finalidade | Responsável provável | Achados |
|---|---|---|---|---|
| 1 Dias úteis | `calendarioBancario.js`, `motorFinanceiro.js`, `useDespesas.js`, `useReceitas.js`, `ajusteDiaUtil.js`, migration `20250604000004` | Ajustar contas previstas para o próximo dia útil; limite por dias úteis | Pessoal / motores | **[C]** `motorFinanceiro.js` usa `require()` num módulo ES: o modo "dias úteis" cai sempre no modo corrido, sem aviso. **[C]** A cópia do motor na Edge Function diverge (`motor-financeiro.test.mjs`). **[R]** O ajuste só acontece no navegador: Home e push da manhã passam a calcular diferente. **[P]** As colunas `status`, `data_original` e `ajustado_manualmente` existem? |
| 2 Benefícios VR/VA | `Beneficios.jsx` (cor), `push-notificacoes/{index,limite,mensagem}` | Cor do cartão e saldos VR/VA no push da manhã | Pessoal / push | **[R]** Mais valores na tela bloqueada. **[R]** `service_role` sem `SELECT` nas tabelas financeiras (ver `202612030005`): a consulta pode voltar vazia sem erro. **[R]** Uma consulta por benefício (N+1). |
| 3 Aniversário | `Configuracoes.jsx`, `useAniversario.js`, migration `20250604000003` | Data de nascimento e aviso de aniversário | Pessoal | **[C]** A migration referencia `usuarios(id)`, que não existe. **[P]** Quem envia o aviso de aniversário? Não há remetente. |
| 4 Configuração inicial por ambiente | `CardConfiguracaoInicial.jsx`, `EmpresaHome.jsx` (`grupoId`) | Card de configuração por ambiente (Pessoal, Família, Empresas) | Sessões anteriores da frente Família (fora do escopo congelado) | **[R]** `EmpresaHome.jsx` também é alterado pela branch Empresas (conflito). |
| 5 Dashboard | `Dashboard.jsx` | Mistura dos grupos 2 (cards VR/VA) e 4 (remove `ExperienciaMobile` duplicado, `ambiente="pessoal"`) | Pessoal | Separar por assunto ao aplicar |
| 6 Vite | `vite.config.js` | `worker.format: 'es'` e `optimizeDeps.exclude: ['pdfjs-dist']` (importação de PDF) | Importação | **[P]** Build e importação de PDF |
| Migrations soltas | `20250604000001` (cores), `0002` (telefonia), `0005` (vazia, só comentário) | — | Pessoal | **[C]** `0002` referencia `usuarios`; a auditoria de RLS acusa `SECURITY DEFINER` sem `search_path`. |
| Estado local | `supabase/.temp/*` | **[C]** CLI vinculado ao DEV `gxfcfpdwyjqcrfssxgbi`, da organização `wtzcqckbnwqxfdwixotb`. A conta logada no CLI é de outra organização (`vpzrzntidoylqftzacwp`), o que explica o DEV não aparecer. | Ambiente | Nunca commitar |

Estratégia de recuperação, sem duplicar trabalho:
1. A Arquitetura confirma o dono de cada grupo.
2. O dono cria uma branch própria a partir da `main` e aplica **só o seu patch** (`git apply recuperacao/.../N-*.patch`), corrigindo os achados [C] antes do commit.
3. O grupo 4 conflita com Empresas em `EmpresaHome.jsx`: aplicar depois do merge de Empresas.
4. O grupo 5 é dividido entre os donos dos grupos 2 e 4.
5. Migrations adotadas recebem versão nova `2026120x...` (não `2025`) e são corrigidas para `perfis`/`auth.users`. A versão `2025*` nunca foi versionada, então isso não altera histórico.
6. Só depois de cada grupo estar commitado em sua branch, a worktree `posso-comprar` pode ser limpa, por decisão do usuário.

## 7. Conflitos por área (todas as frentes)

| Área | Situação | Ação |
|---|---|---|
| `package.json` | **[C]** Conflito textual Família × Empresas (linhas vizinhas em `scripts`). Família × Consultoria: sem conflito. | Manter todas as linhas |
| `public/sw.js` | **[C]** Bloqueio da seção 3. A Consultoria altera; a integração substitui pela v9. | Merge da Consultoria e depois v9 |
| Motores financeiros | A Família não altera. **[C]** Divergência do motor causada pelos órfãos do grupo 1. | Dono do grupo 1 + `npm run sync:motor` |
| Dashboard / `CardConfiguracaoInicial.jsx` | Só órfãos (grupos 4 e 5). Nenhuma branch altera. | Seção 6 |
| `EmpresaHome.jsx` | Branch Empresas + órfão do grupo 4 | Grupo 4 depois de Empresas |
| Tabelas compartilhadas | Gatilhos da Família em `family_members`, `family_expense_splits` e `family_goal_contributions`. `push_subscriptions` e `perfis` são lidas por 4 módulos. | **[R]** Rever se outra frente alterar |
| RLS e RPCs | Sem nomes repetidos entre frentes. A auditoria estática acusa só `202612040006` (agora obsoleta) e `20250604000002` (órfã). | — |
| RPC redefinida | `af_familia_fin_config` (Família `202612050001`) | Manter `modelo_financeiro` |
| Rotas | **[C]** Link `/dashboard` em `MeuPlanoFinanceiro.jsx` na `main` (`verificar-rotas` falha). Em `f806e84` o link não existe mais: corrigido ao integrar a Consultoria. | — |
| `vite.config.js` | Só órfão (grupo 6) | Seção 6 |
| `src/pages/Admin.jsx` | Só a Consultoria altera (1 linha) | — |
| Tabelas só de uma frente | `family_*` e `af_familia_*`: Família. `agendamentos`, `consultoria_*`, `planos_financeiros`, `plano_objetivos`: Consultoria. `af_empresa_*`: Empresas. | — |
| `package.json` × Consultoria | A Consultoria não altera; incluir os testes dela ao resolver Família × Empresas (C10) | — |
| Arquivos locais fora da integração | Worktree `posso-comprar`: `_tmp_*`, `build-*.log`, `migrations_atuais.zip`, `FamiliaHome_backup.jsx`, `src/pages/build.log`, `x[0])`, `tests/e2e/validacao-final-dev.zip`, `supabase/.temp/*`. Worktree da Consultoria: `scripts/_tmp_*.mjs`, `test-results/` e a junção `node_modules` (ignorados). | Não versionar |

Pendências gerais fora das frentes:
- `supabase/tests/simular-migrations.mjs` falha em `2026-11_atalhos_home`, `2026-11_onboarding_perfil`, `2026-11_importacoes` e `2026-11_compras_cartao_cartao_do_dono` (dependências fora da simulação; já falha na base).
- O usuário de teste do DEV (`teste-validacao-dev@example.com`) tem o login recusado.

## 8. Homologação

### 8.1 Pré-condições (manuais, fora desta frente)
1. Confirmar qual projeto é o ambiente de testes. O staging `wpmpfecbwygcieesydjx` está INACTIVE; o DEV `gxfcfpdwyjqcrfssxgbi` pertence a outra organização.
2. Reativar ou dar acesso, por decisão do responsável.
3. Fazer o backup da seção 5.
4. Levantar o que já está aplicado no ambiente, por objeto: tabelas e funções de cada bloco da seção 4.1.
5. Publicar as Edge Functions com `--no-verify-jwt` (não há `config.toml`).
6. Segredos no Vault: `af_push_url`, `af_push_familia_url`, `af_cons_push_url`, `af_push_empresas_url` e `af_push_cron_secret`.
7. Usuários de teste: admin, dois integrantes de família, um cliente e um consultor.

### 8.2 Ordem de integração das branches
Para cada etapa: criar `integracao/<frente>`, aplicar o bloco de migrations, rodar os testes e registrar aqui.

1. `integracao/plano` (v9 do service worker, rollback não destrutivo, manifesto). Não depende de banco.
2. `feature/almeida-familia` (bloco 2).
3. `feature/almeida-consultoria` (bloco 3), sem conflitos previstos. Na resolução de `public/sw.js`, ficar com a v9.
   - Rodar a pré-checagem 2.3.
   - Configurar `DAILY_API_KEY`, `AF_APP_ORIGINS` e o Vault `af_cons_push_url`.
   - Publicar `criar-sala-video` (com JWT) e `push-consultoria` (`--no-verify-jwt`), com o front junto (C6).
   - Cadastrar a disponibilidade do consultor.
   - Executar os testes 2.8 e o rollback seguro com reativação.
4. `feature/almeida-empresas`, quando congelada (bloco 4). Resolver `package.json`.
5. Grupos órfãos já com dono (seção 6).
6. Comercial e auditorias, se houver alterações.
7. Consolidação final.

### 8.3 Testes por etapa

| Tipo | Comando ou ação | Critério |
|---|---|---|
| Regressão | `npm run test:unit`, `npm run build` | Sem falha nova em relação à linha de base. Em `integracao/plano`, 05/12: build ok, `sem-segredos` ok. Falham `verificar-rotas` (link `/dashboard`, resolvido pela Consultoria) e `rls-estatico` (`202612040006`, resolvido ao movê-la para `_obsoletas`). `motor-financeiro` falha só na worktree com órfãos. |
| Migrations locais | `npm run test:migrations`, `npm run test:familia`, `node supabase/tests/consultoria-central.mjs`, `node supabase/tests/empresas-completo.mjs` | 100% |
| Rollback | `node supabase/tests/rollback-consultoria-preserva.mjs`; `node supabase/tests/consultoria-central.mjs`; rollback da Família dentro de `test:familia`; no staging, cada rollback seguido de reaplicação | Nenhuma linha perdida |
| Integração | `npx playwright test tests/e2e/familia-home-dev.spec.js` (com as variáveis `AF_E2E_*`), E2E da Consultoria e de Empresas; alternar Pessoal, Família, Empresas e Pessoal preservando foto e preferências | Sem erro de página; ambiente correto |
| Concorrência | `node supabase/tests/familia-concorrencia-staging.mjs`; dois clientes agendando o mesmo horário (Consultoria) | Nunca duplica pagamento, quitação, mesada ou horário |
| Segurança | Usuário fora do grupo, ex-integrante e anônimo em cada RPC nova; `node tests/rls-estatico.test.mjs`; `node tests/sem-segredos.test.mjs` | Acesso negado em 100% dos casos |
| Notificações | `node tests/sw-notificacoes.test.mjs`. No celular (Android, e iOS com PWA instalado): um aviso de cada módulo, toque, ambiente certo, tela bloqueada, mesma tag não duplica, horário de silêncio (Pessoal e Família) | Matriz da seção 3 verde |
| Financeiro | Cenários controlados: divisão de R$ 100,00 por 3, pagamento parcial, mesada, contas a pagar da conta da família, compartilhamento Pessoal→Família com edição e exclusão | Centavo a centavo |

### 8.4 Critérios de aprovação de cada frente
Todos obrigatórios:
- build limpo;
- testes locais e no staging verdes;
- rollback não destrutivo testado no staging, com reaplicação;
- nenhuma regressão no Pessoal;
- nenhum item [C] aberto que seja da própria frente.

### 8.5 Checklist de lançamento (produção, somente com autorização)
- [ ] Todas as frentes aprovadas no staging, na ordem 8.2.
- [ ] Backup de produção (dump de schema e dados) e versão do front anotada.
- [ ] Levantamento do que já existe em produção, por objeto.
- [ ] Janela de manutenção comunicada.
- [ ] Blocos de migration da seção 4.1, um por vez, com conferência depois de cada um.
- [ ] Edge Functions publicadas e segredos no Vault.
- [ ] Front publicado; service worker v9 ativo (`[SW] v9 ativado`).
- [ ] Fumaça: login, Home de cada ambiente, um push de cada módulo.
- [ ] Monitorar 24 h: logs das Edge Functions, `cron.job_run_details`, filas de push.
- [ ] Rollback não destrutivo pronto para cada bloco.

## 9. Correções preparadas nesta branch (`integracao/plano`)

| Arquivo | O quê | Teste |
|---|---|---|
| `public/sw.js` | Service worker unificado v9 | `node tests/sw-notificacoes.test.mjs` (26/26) |
| `supabase/tests/rollback-consultoria-preserva.mjs` | Verificação independente do rollback que preserva dados da Consultoria (lê os arquivos da branch dela via `git show`) | 22/22 + achado C12 |
| `tests/ferramentas/manifesto-migrations.mjs` | Manifesto: classificação, repetições, compatibilidade com o CLI, ordem | Saída da seção 4 |
| `recuperacao/worktree-posso-comprar-2026-12-05/` | Cópia dos órfãos (seção 6) | `git apply --check` nos 6 patches |

Nada desta branch altera arquivos das frentes. Na integração, a v9 substitui o `public/sw.js` da Consultoria (superconjunto do comportamento dela).

## Registro
- Família registrada como primeira frente disponível. Congelada em `10e39ed`.
- Consultoria registrada como segunda frente disponível. Congelada em `34e6d49` (freeze declarado em `f806e84`; `34e6d49` só acrescenta o rollback que preserva dados).
- 05/12: Integração preparou o service worker v9, o manifesto de migrations, a verificação independente do rollback da Consultoria e a cópia dos órfãos. O conteúdo de `a39adba` (registro da Consultoria) foi reincorporado depois de uma reescrita deste documento.
- 05/12: versão candidata em `integracao/geral` com as três frentes. Build ok; unitários, rotas (57), service worker (26), RLS estático (66 tabelas), sem segredos (899 arquivos), verificação de código (245), Família no banco (142), Consultoria no banco (119), rollback da Consultoria (24), ambientes/notificações e compras de cartão aprovados. Empresas, Comercial e Auditorias ficam para a próxima versão.
- 05/12: branch enviada ao GitHub; Preview da Vercel em `https://almeida-finance-git-integracao-geral-almeida-finance.vercel.app` (protegido pelo login da Vercel). Variáveis `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` criadas só para Preview da branch `integracao/geral`, apontando para o DEV `gxfcfpdwyjqcrfssxgbi`; as de produção continuam restritas a Production. Para usar o staging, trocar as duas por `https://wpmpfecbwygcieesydjx.supabase.co` e a chave publicável dele e refazer o deploy. Correções C1 (`202612070103`) e C5 (`202612070104`) incluídas.
- 05/12: staging `wpmpfecbwygcieesydjx` reativado (plano gratuito; `vamijvgbuuggvsvusdgc` pausado com backup). Schema do staging igualado ao da produção (estrutura, funções, policies, gatilhos e privilégios, sem dados de usuários). As onze migrations (seção 4.1, blocos 2–4) aplicadas, reaplicadas, revertidas pelos rollbacks seguros (nenhuma linha perdida em 21 tabelas) e reativadas. Edge Functions `push-familia`, `push-consultoria`, `push-notificacoes` (sem JWT, segredo do cron) e `criar-sala-video` (com JWT) publicadas; VAPID e segredo do cron exclusivos do staging; Vault com as quatro URLs; `pg_cron` executando os três jobs com HTTP 200. Preview apontado só para o staging (bundle sem a URL da produção). Videochamada: responde `nao_configurado` até existir `DAILY_API_KEY`. Testes reais com contas demo: Família 59, Consultoria 48, Individual e push 30.

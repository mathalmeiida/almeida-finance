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
| Almeida Consultoria | `feature/almeida-consultoria` | **Congelada** | `f806e84` | 103 verificações de banco, 39 unitários, 57 rotas |
| Almeida Empresas | `feature/almeida-empresas` | Em andamento: `79669ea` + `202612070003` e `push-empresas` não commitados | `79669ea` | — |
| Comercial | `feature/comercial-monetizacao` | Sem alterações | `3021c8c` | — |
| Auditoria individual / corretiva | `auditoria/individual-qualidade`, `auditoria/corretiva-paginas` | Sem alterações | `3021c8c` | — |
| **Integração** | `integracao/plano` | Correções isoladas desta frente (seção 9) | ver `git log` | testes da seção 9 |
| Sem dono | worktree `posso-comprar` (não commitado) | Seção 6 | — | — |

Commits da Família: `4ed090f`, `cf3d5dd`, `c906b0b`, `2b64cd9`, `aacc31c`, `10e39ed`.
Commits da Consultoria: `1a404e6`, `b32a36a`, `7f9341e`, `f806e84`.

## 2. Família × Consultoria

`git merge-tree` entre as duas branches: **sem conflitos**. Com a `main`, as duas entram sem conflito.

| Ponto | Situação |
|---|---|
| Arquivos em comum | Só `public/sw.js`, que a Família não altera e a Consultoria altera. O conflito real está no comportamento (seção 3), não no texto. |
| Migrations | Sem objetos em comum. Família `2026120500xx`/`2026120600xx`; Consultoria `202612070101`/`0102`. Uma não depende da outra. |
| Tabelas compartilhadas | Ambas leem `perfis` e `push_subscriptions` (Família na fila de avisos, Consultoria nas notificações), sem alterar a estrutura. |
| Segredos e cron | Mesmo `af_push_cron_secret` e mesmas chaves VAPID. Jobs (`af-push-familia`, `af-consultoria-push`) e URLs do Vault (`af_push_familia_url`, `af_cons_push_url`) distintos. |
| Rotas | A Família não altera rotas. A Consultoria altera telas em `/consultoria/agendar`, `/planos/meu` e `/admin/agenda`. |
| **[C]** Rollback destrutivo da Consultoria | `supabase/rollback/202612070101_rollback_af_consultoria.sql` executa `DROP TABLE` em `planos_financeiros`, `plano_objetivos`, `consultoria_notas`, `consultoria_notificacoes`, `consultoria_disponibilidade` e `consultoria_bloqueios`, e regrava `reagendado → cancelado` (sem volta). Alternativa não destrutiva na seção 5. |
| **[C]** Push da Consultoria sem silêncio nem preferências | `af_cons_push_reservar` envia tudo o que foi liberado nas últimas 6 h, sem horário de silêncio nem preferência por tipo. A Família e o push diário respeitam os dois. |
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
3. **Consultoria:** `202612070101` → `202612070102`. Pré-requisitos: `e_admin()`, `2026-10_consultoria_e_agenda` e `2026-10_consultoria_acessos`.
4. **Empresas** (quando congelada): `202612070001` → `202612070002` → `202612070003`.
5. **Fora da integração** até haver dono: `20250604000001` a `0005` (seção 6).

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
| Consultoria (original) | `202612070101_rollback_af_consultoria.sql` | **[C] Sim** | Usar só com backup e autorização explícita |
| **Consultoria (alternativa)** | `integracao/plano`: `supabase/rollback/202612070100_rollback_consultoria_preserva_dados.sql` | **Não** | `node supabase/tests/rollback-consultoria-preserva.mjs`: **22/22** |

O que a alternativa da Consultoria faz:
- desliga o cron e o disparo do push, e marca os pendentes como tratados;
- remove os 4 gatilhos novos;
- amplia o `CHECK` de status para os valores antigos e os novos, com padrão `agendado`, sem regravar nada;
- revoga o `EXECUTE` das RPCs novas;
- **mantém agendamentos, planos, objetivos, notas, notificações e disponibilidade.**

O teste comprova que nenhuma linha é apagada, que `reagendado` continua `reagendado`, que o código anterior volta a gravar, que o cliente segue isolado e que reaplicar `0101`/`0102` restaura tudo.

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
3. `feature/almeida-consultoria` (bloco 3). Na resolução de `public/sw.js`, ficar com a v9.
4. `feature/almeida-empresas`, quando congelada (bloco 4). Resolver `package.json`.
5. Grupos órfãos já com dono (seção 6).
6. Comercial e auditorias, se houver alterações.
7. Consolidação final.

### 8.3 Testes por etapa

| Tipo | Comando ou ação | Critério |
|---|---|---|
| Regressão | `npm run test:unit`, `npm run build` | Sem falha nova em relação à linha de base. Em `integracao/plano`, 05/12: build ok, `sem-segredos` ok. Falham `verificar-rotas` (link `/dashboard`, resolvido pela Consultoria) e `rls-estatico` (`202612040006`, resolvido ao movê-la para `_obsoletas`). `motor-financeiro` falha só na worktree com órfãos. |
| Migrations locais | `npm run test:migrations`, `npm run test:familia`, `node supabase/tests/consultoria-central.mjs`, `node supabase/tests/empresas-completo.mjs` | 100% |
| Rollback | `node supabase/tests/rollback-consultoria-preserva.mjs`; rollback da Família dentro de `test:familia`; no staging, cada rollback seguido de reaplicação | Nenhuma linha perdida |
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
| `supabase/rollback/202612070100_rollback_consultoria_preserva_dados.sql` | Rollback não destrutivo da Consultoria | `node supabase/tests/rollback-consultoria-preserva.mjs` (22/22, lê as migrations da branch da Consultoria) |
| `tests/ferramentas/manifesto-migrations.mjs` | Manifesto: classificação, repetições, compatibilidade com o CLI, ordem | Saída da seção 4 |
| `recuperacao/worktree-posso-comprar-2026-12-05/` | Cópia dos órfãos (seção 6) | `git apply --check` nos 6 patches |

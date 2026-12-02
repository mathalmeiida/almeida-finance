# Auditoria Almeida Finance – fase 2 (offline)

Continuação de `auditoria-2026-12.md`, na mesma branch (`audit/almeida-finance-2026-12`) e no mesmo PR.
O sandbox continua **sem npm, Supabase e Vercel**. Tudo abaixo foi verificado lendo código e rodando
`node tests/*.test.mjs`. **Nenhuma migration foi executada e nenhuma tela foi aberta em navegador.**

## 1. As cinco versões de `zerar_dados_financeiros()`

Comparei o corpo das cinco funções sem comentários. Todas apagam as mesmas 17 tabelas, na mesma ordem.
Pela ordem alfabética dos arquivos, `..._FINAL_LIMPO.sql` é a última aplicada e é a vigente.

| Arquivo | Problema |
|---------|----------|
| `2026-11_rpc_zerar_dados_financeiros.sql` | `DELETE` direto em `metas_investimentos` (quebra se a tabela não existe) e `UPDATE perfis SET atualizado_em` (a coluna não aparece em `schema.sql` nem nas migrations). |
| `..._CORRECAO.sql`, `..._CORRECAO_V2.sql` | Corrigem `metas_investimentos`, mas mantêm `atualizado_em`. |
| `..._CORRECAO_FINAL.sql` | Igual à vigente, mas ainda grava `atualizado_em`. |
| **`..._FINAL_LIMPO.sql`** | Vigente: `to_regclass()` para `metas_investimentos`, sem `atualizado_em`. |

As quatro antigas foram movidas com `git mv` para `supabase/migrations/_obsoletas/` (com `LEIA-ME.md`).
O simulador e o CLI só leem `migrations/*.sql`, então não as aplicam. O cliente (`useZerarDados`) agora mostra
"Não foi possível apagar seus dados. Nada foi alterado." com a causa traduzida.
Dados que a função **não** apaga, de propósito: perfil (nome, e-mail), família, empresas, push, feedbacks, WhatsApp.

## 2. Consistência das faturas contra exclusão de pagamentos

Migration `202612010005_protege_exclusao_pagamentos.sql`: um `DELETE` direto de pagamento **ativo** passa a ser
recusado com a mensagem "Use Estornar pagamento". Exclusões em cascata continuam permitidas (zerar dados,
excluir cartão, excluir conta), porque nesse momento a fatura ou o usuário já não existe. Pagamento estornado pode ser apagado.
O ponto que **precisa de teste em banco**: a detecção de cascata. Está coberta em
`supabase/tests/auditoria-migrations.mjs` (PGlite), **escrito mas não executado**.
A consulta 10 de `supabase/tests/auditoria_catalogo_dev.sql` lista faturas cujo `valor_pago_acumulado` difere da soma real
(use em DEV/PROD para achar inconsistências já existentes).

## 3. Revisão de RLS e SECURITY DEFINER

Novo analisador estático: `node supabase/tests/analisar-rls-estatico.mjs` (também `--json` e `--policies`).
Resultado final sobre `schema.sql` + 57 migrations (sem as de teste): 50 tabelas criadas, todas com RLS ligada, 38 funções `SECURITY DEFINER`,
**0 achados de gravidade alta ou média** (teste `tests/rls-estatico.test.mjs`). Achados corrigidos nesta fase:

| Achado | Correção |
|--------|----------|
| `whatsapp_usage`: policy `FOR ALL` deixava o usuário zerar o próprio contador de mensagens e burlar o limite do plano. | Migration `202612010006`: sem policy de escrita e sem `INSERT/UPDATE/DELETE` para o cliente. O app só lê. |
| `registrar/excluir_movimentacao_investimento`: `REVOKE` só de `PUBLIC`. No Supabase, `anon` recebe `EXECUTE` por privilégio padrão. | Migration `202612010005`: `REVOKE ... FROM PUBLIC, anon`. As funções já checavam `auth.uid()`. |
| Policies antigas de família (`FOR ALL` por membro) pareciam permissivas. | Falso positivo: `202611280001` e `202611280003` apagam todas as policies dessas tabelas num loop e recriam estritas. O analisador agora entende esse loop. |

Itens que **continuam fora do alcance desta auditoria** (informativos):
- `af_empresa*` e `push_envios_log` têm RLS ligada e nenhuma policy: só funções `SECURITY DEFINER` acessam. Coerente com o desenho, mas só dá para confirmar em DEV.
- `e_admin()` e `tem_acesso_premium()` são executáveis por `anon` porque são usadas dentro de policies. Só devolvem um booleano do próprio chamador.
- **Cinco tabelas usadas pelo app sem migration versionada** (`beneficios_cestas_13`, `beneficios_limites_diarios`, `metas_economia_mensal`, `subcategorias`, e a legada `contas`). Não consegui auditar a RLS delas. A consulta 12 de `auditoria_catalogo_dev.sql` mostra o estado real; exporte o DDL (`supabase db dump --schema public`) e versione.
- `perfis`: a policy de UPDATE não tem `WITH CHECK` próprio; o trigger `prevenir_escalacao_privilegios` impede mudar papel, plano e `ativo`. Conferir a consulta 8 (colunas graváveis).

## 4. Credenciais no código e no histórico

Varredura em **todas as 455 commits de todas as refs** (sem imprimir valores):

| Tipo | Resultado |
|------|-----------|
| JWT `service_role` | 1 chave real (projeto `gxfcfpdwyjqcrfssxgbi`, commit `545feab`). **Continua válida até 2034. Rotacione.** |
| JWT `anon` / `sb_publishable_*` | Presentes em vários scripts; são públicas por definição. |
| Chave privada PEM, `sb_secret_`, tokens GitHub/OpenAI/AWS/Slack/Meta, VAPID privada | Nenhum. |
| URL de banco com senha | Só placeholders (`[SENHA]`, `SUA_SENHA`). |
| Arquivos `.env*`, `.pem`, `.key`, `service-account` | Nenhum versionado, em nenhum commit. |
| Senhas de usuários de teste de DEV | Fixas em ~20 scripts (ex.: `Teste123!@#`). Não são clientes, mas troque ao rotacionar. |

Novo `tests/sem-segredos.test.mjs` (entra em `test:unit`): falha se qualquer arquivo versionado tiver JWT com `role` diferente de `anon`,
`sb_secret_`, chave privada, token do GitHub ou URL de banco com senha. Validei que ele detecta uma `service_role` falsa.
A senha mínima do cadastro é 6 caracteres (padrão do Supabase). Recomendo 8 ou mais; é decisão de produto.

## 5. Divergências financeiras e módulos quebrados

Procurei sistematicamente por propriedades `snake_case` e tabelas usadas no código que não existem nas migrations,
e por `const { x } = useHook()` onde o hook não devolve `x`. Isso revelou módulos que liam **colunas inexistentes**
e mostravam zero, `NaN` ou nada:

| Módulo | Defeito encontrado | Correção |
|--------|-------------------|----------|
| **Fechamento mensal** (`/fechamento`, no menu) | Lia `data_recebimento`, `data_vencimento`, `valor_investido`: mostrava sempre R$ 0. A lista de 12 meses repetia/pulava meses nos dias 29–31. | Usa o motor do **Custo de vida** (`calcularCustoMes`) e `aportesNoMes`: os números batem entre as duas telas. Lógica em `src/lib/fechamentoMensal.js`. |
| **Alertas** (`/alertas`, no menu) | Campos inexistentes (`pago`, `fatura_atual`, `nome_cartao`, `valor_alvo`...). Quase nunca disparava. Alertava "contas vencidas", conceito que o app não tem (despesa com data passada já conta como paga). | Regras reescritas em `src/lib/alertasFinanceiros.js` com campos reais; removi "vencidas" e "receita não recebida". Limite do cartão usa `limiteComprometido`, igual à tela Cartões. |
| **Saúde financeira** | Lia `resumoMes.receitaMes/compromissosMes`, `numero_total_parcelas`: qualquer parcelamento virava `NaN` e disparava "endividamento alto". | `src/lib/saudeFinanceira.js` com dados do Custo de vida e `valorRestante`. **Mudança de regra a aprovar:** o indicador "Contas em dia" saiu (não é mensurável) e a nota passou a ser proporcional aos 80 pontos medidos. |
| **Planejador de dívidas** | `NaN` nos totais; "economia estimada" era só a diferença entre prazos; "avalanche" e "bola de neve" ordenavam igual. | `src/lib/planejadorDividas.js`: campos reais, em centavos; removi a economia inventada; "maior juros primeiro" usa `taxa_mensal` quando existe. O extra só encurta o prazo (não há modelo de juros). |
| **Exportar dados** | Colunas inexistentes e tabela `contas`: a exportação **sempre falhava**. CSV sem escape de quebra de linha e vulnerável a injeção de fórmula (`=`, `+`, `-`, `@`). | `src/lib/exportarDados.js`: consultas reais (recorrentes entram sempre), CSV com BOM, aspas, CRLF e proteção de fórmula. |
| **Posso comprar? (análise detalhada)** | Recalculava com campos inexistentes: saldo 0 e "disponível" negativo (somava todas as parcelas de todos os parcelamentos). `useProjecao` não exportava `receitasFuturasMes`. | `src/lib/analiseCompra.js` usa os números da Home (saldo + entradas − compromissos = previsão do fim do mês). Rótulos trocados de "30 dias" para "até o fim do mês". |
| **Foto de perfil na Home** | `recarregarPerfil` não era declarado em `Dashboard`: `ReferenceError` ao trocar a foto, e a Home não atualizava. | Declarado no `useAuth()`. |

Divergências **ainda abertas** (decisão de negócio ou teste em app rodando):
- "Posso comprar?" usa `sobraPrevista` (orçamento do mês) quando a fonte não é "saldo" e `saldoDisponivelAgora` quando é: são bases diferentes.
- `utils.calcularLimiteDiario` é uma terceira versão da conta do limite diário, sem uso. Remover quando o time confirmar.
- Frequência "dias específicos" de receita pula o dia 31 nos meses de 30 dias.
- A tela Despesas soma `d.valor` das linhas do mês; confirmar com dados reais que recorrentes semanais/diárias entram como `valor × ocorrências`, como no motor.

## 6. Simplicidade e acessibilidade (somente o que foi possível sem navegador)

- Mensagens de erro: 27 pontos nos hooks mostravam `err.message` cru (inglês/Postgres). Agora passam por `traduzirErro`, que também preserva mensagens do próprio app em português ("E-mail inválido"), ignora maiúsculas e minúsculas e não confunde código SQL com HTTP 500.
- 17 botões só com ícone ganharam `aria-label` (fechar, excluir, editar, voltar, mostrar/ocultar valores...). Restam botões com ícone dentro de expressões condicionais; ver checklist.
- Textos: "Indexador" → "Como rende (índice)", "Taxa contratada" → "Taxa combinada", "Patrimônio e reserva" → "Dinheiro investido e reserva", botão "OK" → "Aplicar", jargões de dívida e fluxo de caixa (fase 1).
- **Não revisei layout, espaçamento, contraste, tamanho de toque, teclado virtual, temas nem a jornada de 12 passos**: isso exige o app rodando. Está no checklist.

## 7. Testes

Novos arquivos em `tests/` (todos rodam com `node`, sem dependências): `fechamento-mensal`, `alertas-financeiros`, `analise-compra`,
`planejador-dividas`, `saude-financeira`, `exportar-dados`, `sem-segredos`, `rls-estatico`, e casos novos em `erros-amigaveis`.
Cada um tem também um guarda que falha se o código voltar a usar o campo inexistente.

Testes antigos corrigidos **sem afrouxar** (validei por mutação: quebrei o código de propósito e o teste falhou; depois restaurei):
- `investimentos-page`: removi a regex que "provava" JSX válido (não prova); corrigi a checagem do hook para olhar o componente certo.
- `investimentos-robustez`: a proteção do gráfico agora é procurada **antes** do `conic-gradient`, que é onde ela está.
- `onboarding-componente`: reescrito para o fluxo real (`App.jsx` + `OnboardingNovo6Etapas`); o antigo testava `OnboardingSimples.jsx`, que ninguém usa.
- `pdf-parser-bradesco`: ajustado na fase 1 à regra de revisão vigente.

Resultado: **47 de 48** arquivos `tests/*.test.mjs` passam. O que falha é `icones.test.mjs`, porque precisa de `sharp` (não instalável aqui).
`tests/ferramentas/verificar-codigo.mjs` (requer `typescript`) confere sintaxe, imports/exports e identificadores indefinidos em 196 arquivos: **0 problemas**.
Ele achou, durante o trabalho, um erro que eu mesmo introduzi (`msgMin` indefinido) e o `recarregarPerfil` do Dashboard.
`supabase/tests/auditoria-migrations.mjs` (PGlite) foi escrito e **nunca executado**.

## 8. Migrations novas desta auditoria (aplicar em DEV, nesta ordem)

1. `202612010002_seguranca_pagamentos_fatura.sql`
2. `202612010003_rls_subscription_plans.sql`
3. `202612010004_perfis_insert_plano_free.sql`
4. `202612010005_protege_exclusao_pagamentos.sql`
5. `202612010006_whatsapp_usage_somente_leitura.sql`

Todas idempotentes. Verificação: `supabase/tests/auditoria_2026_12_verificacao.sql` (cada linha deve dar `ok = true`) e
`supabase/tests/auditoria_catalogo_dev.sql` (somente leitura; as consultas 1, 2, 3, 5, 10 e 11 devem voltar vazias).
**Nenhuma foi executada.** Rollback de cada uma está descrito no `docs/auditoria/checklist-finalizacao.md`.

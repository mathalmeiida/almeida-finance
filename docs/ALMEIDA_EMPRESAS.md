# Almeida Empresas — estado atual

Branch `feature/almeida-empresas`, worktree `posso-comprar-empresas`, base `origin/main` (3021c8c).
Não altera arquivos do Almeida Família nem a produção. Nenhuma migration foi aplicada em banco real.

## Home (sem gráficos)

- Card vinho: saldo em caixa, "Pode gastar hoje" (mesma regra da Home pessoal, com "Como calculamos"),
  faturamento do mês, a receber e a pagar.
- "Comece por aqui" com os 4 primeiros passos da empresa.
- Cards inteligentes por urgência (`empresaInteligencia.js → alertasEmpresa`), com ação em cada card.
- Card de saúde financeira (nota 0–100), calendário financeiro, próximos compromissos com Pagar/Receber.
- Grade de gestão: fluxo, cartões, pró-labore, investimentos, DRE, projeção, metas, E se...?, equipe
  e os módulos abaixo.

## Módulos (`/empresas?modulo=...`, arquivo `src/pages/EmpresaModulos.jsx`)

| Módulo | O que faz |
|---|---|
| `contatos` | Clientes e fornecedores (CPF/CNPJ validados, telefone, e-mail), histórico financeiro de cada um, cadastro em lote dos nomes já usados nos lançamentos |
| `orcamentos` | Itens, desconto, validade; total calculado no servidor; copiar/WhatsApp; aprovar/recusar; conversão em 1–24 contas a receber, uma única vez |
| `cobrancas` | A receber por faixa de atraso e por cliente, registro de cobrança com promessa de pagamento, mensagem pronta no WhatsApp, receber direto |
| `precos` | Preço de venda (markup), margem de contribuição e de lucro, ponto de equilíbrio com sugestão a partir dos lançamentos |
| `fechamento` | Números do mês, pendências, fechar (titular/admin) e reabrir com motivo (titular) |
| `contador` | Planilha .xlsx com 6 abas (resumo/DRE, movimentações, estornos, em aberto, cadastro, documentos) ou CSV por aba |
| `documentos` | Upload para pasta privada da empresa (PDF, imagem, XML, CSV até 10 MB), link temporário de 60 s |
| `notificacoes` | Ativar push no aparelho e preferências do aviso diário da empresa |
| `saude` | 6 indicadores explicados: contas de 30 dias, fôlego, margem, inadimplência, atrasos, tendência |

Lançamentos: cliente/fornecedor (liga ao cadastro pelo nome), recorrência mensal, parcelamento,
exclusão de série, máscara de moeda. A URL aceita `novo=1&tipo=&situacao=&data=&categoria=&contraparte=`.

## Integração com o Almeida Pessoal

Ao pagar um pró-labore, "Este pró-labore é meu" chama `af_empresa_prolabore_para_pessoal`, que cria
UMA receita por pagamento (repetir não duplica) e a remove se o pagamento for estornado. Sem a v4,
o app grava a receita direto (RLS do Pessoal).

## Banco (arquivos prontos, NÃO aplicados)

1. `202612070001_af_empresa_v3.sql` — cliente/fornecedor, séries, reserva de caixa.
2. `202612070002_af_empresa_v4.sql` — contatos, orçamentos, cobranças, fechamento mensal (trava
   lançamentos, pagamentos e estornos no mês fechado), documentos (bucket privado + metadados),
   pró-labore → Pessoal, preferências e reserva do push empresarial.
3. `202612070003_af_push_empresas_agendamento.sql` — job a cada 15 min chamando `push-empresas`.
   Requer no Vault `af_push_empresas_url` (e reutiliza `af_push_cron_secret`).

Rollbacks em `supabase/rollback/` (mantêm os dados). Edge Function nova: `supabase/functions/push-empresas`.
O app detecta o que falta no banco e mostra "Disponível após a atualização do banco".

## Testes

`node tests/ferramentas/rodar-empresas.mjs [codigo unit banco build e2e]` grava `_verificacao-empresas.log`.

- Banco isolado (PGlite): `supabase/tests/empresas-completo.mjs` e `supabase/tests/empresas-v4.mjs`.
- Unitários: `tests/empresa-inteligencia.test.mjs`, `tests/empresa-gestao.test.mjs`.
- Navegador (Supabase simulado, porta 5183): `npm run test:e2e:empresas`.

Falhas que já existem em `origin/main` e não são do Empresas: `verificar-codigo` (VideoConsultoria),
`verificar-rotas` (/dashboard), `rls-estatico` (calcular_progresso_objetivo), `campos-resumo` (FamiliaHome).

## Feature Freeze (iniciado em 05/12/2026)

A partir deste ponto a branch `feature/almeida-empresas` só recebe:
- correções de defeitos encontrados na homologação;
- ajustes de texto, acessibilidade e responsividade sem mudar o layout;
- correções de segurança.

Fora do freeze: novas funcionalidades, redesign, gráficos, novas tabelas ou colunas,
mudanças em arquivos da Família ou da Consultoria. Toda correção deve vir com teste
(PGlite, unitário ou Playwright) e manter `rodar-empresas.mjs codigo unit banco build e2e`
no mesmo estado do freeze (só as 4 falhas herdadas de `origin/main`).

Resultado registrado no freeze: unitários 9/9 grupos de Empresas OK; banco isolado
(empresas-completo, empresas-v4, ambientes-notificacoes) OK; `vite build` OK; navegador 45/45.

Conflitos possíveis no merge com a branch da Família: `src/components/Layout.jsx`
(só a função `navEmpresas`), `package.json` (scripts `test:unit`, `test:migrations`,
`test:e2e:empresas`) e `src/lib/empresaFinanceiro.js`/`financasCompartilhadas.js`, que a
Família também importa (não alterados nesta branch).

## Homologação no Supabase DEV (pendente)

1. Combinar uma janela sem migrations do agente do Almeida Família.
2. Aplicar v3, v4 e o agendamento, nessa ordem; publicar `push-empresas`; criar `af_push_empresas_url`.
3. Testar com contas reais: titular, admin, gestor, colaborador e uma segunda empresa (isolamento).
4. Conferir concorrência real: dois pagamentos simultâneos na mesma conta (o PGlite não tem conexões paralelas).
5. Upload real no Storage e abertura por link assinado; push real em Android e iPhone.

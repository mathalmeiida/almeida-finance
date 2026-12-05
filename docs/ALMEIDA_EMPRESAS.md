# Almeida Empresas — estado atual

Branch `feature/almeida-empresas`, worktree `posso-comprar-empresas`, base `origin/main` (3021c8c).
Não altera arquivos do Almeida Família nem a produção.

## O que a Home mostra (sem gráficos)

- **Card vinho**: saldo em caixa e "Pode gastar hoje" (mesma regra da Home pessoal:
  saldo − contas a pagar até a próxima entrada − reserva %, ÷ dias). Botão "Como calculamos"
  mostra a conta passo a passo. Também mostra faturamento do mês, a receber e a pagar.
- **Comece por aqui**: 4 passos da empresa (caixa, venda, despesa, conta). Some quando completo.
  Substitui no Empresas o card de configuração do Pessoal, que verificava dados PESSOAIS.
- **Cards inteligentes** (`src/lib/empresaInteligencia.js → alertasEmpresa`), por urgência:
  contas atrasadas, recebimentos atrasados (com o nome do cliente), dia em que o caixa fica
  negativo, contas que vencem hoje, próximos 7 dias, fôlego do caixa em meses, vendas ±20% vs.
  mesmo período do mês anterior, mês no prejuízo, gasto concentrado em uma categoria, meta de
  faturamento. Cada card tem uma ação (abre contas filtradas, calendário ou a seção certa).
  "Ocultar valores" também mascara os valores dentro dos textos.
- **Calendário financeiro** (mesmo componente da Home pessoal). "Adicionar movimentação" abre o
  formulário já com a data e o tipo.
- **Próximos compromissos** com botão Pagar/Receber (total ou parcial).
- Gestão: fluxo de caixa, cartões, pró-labore, investimentos, DRE, projeção, metas, E se...?, equipe.

## Lançamentos e contas

- Cliente/fornecedor em cada lançamento (com sugestões dos já usados) e pesquisa por ele.
- Conta a pagar/receber **recorrente** (mesmo valor por N meses) ou **parcelada** (valor dividido
  sem perder centavos), criada em um único INSERT. Prévia antes de salvar.
- Excluir "só esta" ou "esta e as próximas" de uma série; parcelas com pagamento ficam.
- Campos de valor com a máscara de moeda do app (`InputMoeda`).
- CSV com cliente/fornecedor e parcela; neutraliza fórmulas.
- A URL aceita `novo=1&tipo=&situacao=&data=&categoria=` e `aba=&status=&tipo=`.

## Integração financeira

- **Pró-labore → Almeida Pessoal**: ao pagar uma conta de pró-labore, opção "Este pró-labore é
  meu" cria a receita na tabela `receitas` do próprio usuário (RLS do Pessoal) e invalida o cache.
  Se essa segunda gravação falhar, o pagamento da empresa continua registrado e o aviso explica.
- DRE: resgate de investimento não conta como faturamento.

## Banco — migration `202612070001_af_empresa_v3.sql` (NÃO aplicada)

- `af_empresas.reserva_pct` (0–100, padrão 20) e RPC `af_empresa_definir_reserva` (titular/admin).
- `af_empresa_lancamentos`: `contraparte`, `serie_id`, `parcela`, `parcelas` com CHECKs.
- Série imutável após criada (trigger `af_emp_lanc_guarda`).
- RPC `af_empresa_excluir_serie` (titular/admin; trava a série; pula parcelas com pagamento).
- `af_empresa_fin_config` passa a devolver `reserva_pct`.
- Rollback: `supabase/rollback/202612070001_rollback_af_empresa_v3.sql` (mantém dados).
- O app funciona sem a v3: detecta a coluna ausente e esconde cliente, séries e reserva.

**Aplicação no DEV**: não foi feita, porque o DEV (gxfcfpdwyjqcrfssxgbi) é compartilhado com o
agente do Almeida Família. Aplicar só quando ninguém estiver migrando o mesmo banco.

## Testes

| Comando | O que valida |
|---|---|
| `node supabase/tests/empresas-completo.mjs` | Cadeia real de migrations do Empresas em PGlite (memória): acessos, RLS por papel, isolamento entre empresas, pagamentos, estornos, séries, reserva, idempotência, rollback |
| `node tests/empresa-inteligencia.test.mjs` | Cards inteligentes, DRE, pode gastar hoje, séries, CSV, pró-labore |
| `npm run test:e2e:empresas` | Interface com Supabase simulado (porta 5183, chave fictícia) |
| `node tests/ferramentas/rodar-empresas.mjs [codigo unit banco build e2e]` | Roda tudo e grava `_verificacao-empresas.log` |

Falhas que já existem na base `origin/main` e não são do Empresas: `verificar-codigo`
(VideoConsultoria → videoDaily), `verificar-rotas` (/dashboard em MeuPlanoFinanceiro),
`rls-estatico` (calcular_progresso_objetivo), `campos-resumo` (FamiliaHome).

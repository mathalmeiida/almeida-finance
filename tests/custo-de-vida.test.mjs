// Custo de Vida: testes do cálculo (src/lib/custoDeVida.js) e da atualização
// automática entre telas (src/lib/eventosDados.js).
// Os valores esperados foram calculados à mão (ver comentários), não a partir
// da implementação. "Hoje" é fixo para o resultado não depender do relógio.
import { readFileSync } from 'fs'
import { prepararCustoDeVida, mediaPeriodo, chaveMes } from '../src/lib/custoDeVida.js'
import { avisarDadosAlterados, ouvirDadosAlterados } from '../src/lib/eventosDados.js'

let falhas = 0
function ok(nome, cond, detalhe = '') {
  if (!cond) falhas++
  console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${detalhe ? ` (${detalhe})` : ''}`)
}
const igual = (nome, obtido, esperado) =>
  ok(nome, Math.abs(Number(obtido) - esperado) < 0.005, `obtido ${obtido}, esperado ${esperado}`)
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

const HOJE = '2027-03-10'
const cat = nome => ({ categorias: { nome } })

// ── Cenário obrigatório ─────────────────────────────────────────────────────
// Renda 8.000; aluguel 1.500; energia 200; internet 100; supermercado 600;
// fatura do cartão 1.000 (compras distintas das despesas); financiamento 500.
// Custo = 1500 + 200 + 100 + 600 + 1000 + 500 = 3.900
// Saldo = 8000 − 3900 = 4.100        Renda comprometida = 3900/8000 = 48,75%
function cenarioBase() {
  return {
    receitas: [
      { id: 'r-sal', descricao: 'Salário', valor: 8000, data: '2027-01-05', recorrente: true, frequencia: 'mensal' },
    ],
    despesas: [
      { id: 'd-alug', descricao: 'Aluguel', valor: 1500, data: '2027-01-05', recorrente: true, frequencia: 'mensal', ...cat('Moradia') },
      { id: 'd-luz', descricao: 'Conta de energia', valor: 200, data: '2027-01-15', recorrente: true, frequencia: 'mensal', ...cat('Moradia') },
      { id: 'd-net', descricao: 'Internet fibra', valor: 100, data: '2027-01-20', recorrente: true, frequencia: 'mensal', ...cat('Moradia') },
      { id: 'd-merc', descricao: 'Supermercado', valor: 600, data: '2027-03-08', frequencia: 'nao_repete', ...cat('Alimentação') },
    ],
    // Fecha dia 25, vence dia 5 do mês seguinte. Compras até 25/03 = competência março.
    cartoes: [{ id: 'c1', nome: 'Nubank', limite_total: 5000, dia_fechamento: 25, dia_vencimento: 5 }],
    compras: [
      { id: 'k1', cartao_id: 'c1', descricao: 'Restaurante', valor_total: 300, numero_parcelas: 1, data_compra: '2027-03-02' },
      { id: 'k2', cartao_id: 'c1', descricao: 'Farmácia', valor_total: 250, numero_parcelas: 1, data_compra: '2027-03-05' },
      { id: 'k3', cartao_id: 'c1', descricao: 'Cinema', valor_total: 450, numero_parcelas: 1, data_compra: '2027-03-12', ...cat('Lazer') },
    ],
    faturas: [],
    // 60 × 500 = 30.000, 1ª parcela 15/06/2026 → março/2027 é a 10ª parcela.
    parcelamentos: [
      { id: 'p-fin', descricao: 'Financiamento do carro', tipo: 'financiamento', valor_total: 30000, numero_parcelas: 60, primeira_parcela: '2026-06-15' },
    ],
  }
}
const calcular = (dados, ano = 2027, mes = 3, hoje = HOJE) =>
  prepararCustoDeVida(dados, { hoje }).calcularMes(ano, mes)

console.log('# Cenário obrigatório (março/2027)')
let m = calcular(cenarioBase())
igual('custo de vida = 3.900', m.total, 3900)
igual('renda = 8.000', m.renda, 8000)
igual('saldo após despesas = 4.100', m.saldoAposCusto, 4100)
igual('renda comprometida = 48,75%', m.percentualRenda, 48.75)
// Até 10/03 venceram: aluguel (05/03) 1.500 + supermercado (08/03) 600 = 2.100.
// Pendentes: energia 200 + internet 100 + financiamento 500 + fatura 1.000 = 1.800.
igual('pago até hoje = 2.100', m.pago, 2100)
igual('pendente = 1.800', m.pendente, 1800)
igual('pago + pendente = total', m.pago + m.pendente, 3900)
// Essenciais: 1500+200+100+600+500 + restaurante 300 + farmácia 250 = 3.450; cinema (lazer) 450.
igual('essenciais = 3.450', m.essenciais, 3450)
igual('não essenciais = 450', m.naoEssenciais, 450)

console.log('\n# Pagamento da fatura (custo não muda; só pago/pendente)')
// A trigger do banco cria uma despesa para cada pagamento (vínculo despesa_id).
function comPagamento(valorPago) {
  const d = cenarioBase()
  d.faturas = [{ id: 'f1', cartao_id: 'c1', ano_mes: '2027-03', valor_total: 1000,
    valor_pago_acumulado: valorPago, pago: valorPago >= 1000 }]
  d.despesas.push({ id: 'd-pgto', descricao: 'Quitei o cartão', valor: valorPago, data: '2027-03-10', frequencia: 'nao_repete' })
  d.idsDespesaPagamentoFatura = ['d-pgto']
  return d
}
m = calcular(comPagamento(1000))
igual('fatura paga integralmente: custo continua 3.900', m.total, 3900)
igual('fatura paga: pago = 2.100 + 1.000 = 3.100', m.pago, 3100)
igual('fatura paga: pendente = 800', m.pendente, 800)
igual('fatura paga: renda comprometida continua 48,75%', m.percentualRenda, 48.75)
m = calcular(comPagamento(400))
igual('pagamento parcial de 400: custo continua 3.900', m.total, 3900)
igual('pagamento parcial: pago = 2.500', m.pago, 2500)
igual('pagamento parcial: pendente = 1.400', m.pendente, 1400)
{
  // Sem o vínculo (ex.: lista de pagamentos não carregou), a descrição gerada
  // pela trigger ainda identifica o pagamento.
  const d = cenarioBase()
  d.despesas.push({ id: 'd-pg2', descricao: 'Pagamento fatura 2027-03 - Nubank', valor: 1000, data: '2027-03-10' })
  igual('pagamento de fatura pela descrição não soma', calcular(d).total, 3900)
}

console.log('\n# Faturas abertas, fechadas e informadas')
{
  const d = cenarioBase()
  // 25/03 = dia do fechamento → ainda março. 27/03 → abril (fatura aberta).
  d.compras.push({ id: 'k4', cartao_id: 'c1', descricao: 'Padaria', valor_total: 40, numero_parcelas: 1, data_compra: '2027-03-25' })
  d.compras.push({ id: 'k5', cartao_id: 'c1', descricao: 'Presente', valor_total: 120, numero_parcelas: 1, data_compra: '2027-03-27' })
  igual('compra no dia do fechamento entra em março (3.940)', calcular(d).total, 3940)
  // Abril: aluguel 1500 + energia 200 + internet 100 + financiamento 500 + presente 120 = 2.420
  igual('compra após o fechamento vai para abril (2.420)', calcular(d, 2027, 4).total, 2420)
}
{
  // Total informado maior que as compras: a diferença aparece como "não detalhada".
  const d = cenarioBase()
  d.faturas = [{ id: 'f1', cartao_id: 'c1', ano_mes: '2027-03', valor_total: 1300, valor_pago_acumulado: 0, pago: false }]
  m = calcular(d)
  igual('fatura informada 1.300 substitui as compras (custo 4.200)', m.total, 4200)
  const naoDetalhada = m.categorias.flatMap(c => c.itens).find(i => /não detalhada/.test(i.descricao))
  igual('parte não detalhada = 300', naoDetalhada?.valor, 300)
}
{
  // Fatura antiga marcada como paga sem histórico de pagamentos.
  const d = cenarioBase()
  d.faturas = [{ id: 'f1', cartao_id: 'c1', ano_mes: '2027-03', valor_total: 1000, valor_pago_acumulado: 0, pago: true }]
  m = calcular(d)
  igual('fatura marcada como paga: custo 3.900', m.total, 3900)
  igual('fatura marcada como paga: pendente 800', m.pendente, 800)
}

console.log('\n# Parcelamentos com e sem cartão')
{
  const d = cenarioBase()
  // 600 em 6x no cartão, 1ª parcela em março: 100 na fatura, nunca como avulsa.
  d.parcelamentos.push({ id: 'p-tv', cartao_id: 'c1', descricao: 'Televisão', valor_total: 600, numero_parcelas: 6, primeira_parcela: '2027-03-01' })
  igual('parcela no cartão entra uma vez (3.900 + 100)', calcular(d).total, 4000)
  igual('parcela no cartão em agosto (6ª): 1500+200+100+500+100', calcular(d, 2027, 8).total, 2400)
  igual('parcela no cartão em setembro: acabou', calcular(d, 2027, 9).total, 2300)
}
{
  // Compra parcelada direto no cartão: 900 em 3x a partir de 02/03.
  const d = cenarioBase()
  d.compras.push({ id: 'k6', cartao_id: 'c1', descricao: 'Celular', valor_total: 900, numero_parcelas: 3, data_compra: '2027-03-03' })
  igual('compra 3x: março 3.900 + 300', calcular(d).total, 4200)
  igual('compra 3x: maio (3ª) 2.300 + 300', calcular(d, 2027, 5).total, 2600)
  igual('compra 3x: junho sem parcela', calcular(d, 2027, 6).total, 2300)
}

console.log('\n# Financiamentos, empréstimos e consórcios')
{
  const d = { despesas: [], receitas: [], cartoes: [], compras: [], faturas: [], parcelamentos: [
    { id: 'e1', descricao: 'Empréstimo pessoal', tipo: 'emprestimo', valor_total: 2400, numero_parcelas: 12, primeira_parcela: '2027-01-10' },
    { id: 'e2', descricao: 'Consórcio apartamento', tipo: 'consorcio', valor_total: 96000, numero_parcelas: 80, primeira_parcela: '2026-11-10' },
    { id: 'e3', descricao: 'Financiamento', tipo: 'financiamento', valor_total: 6000, numero_parcelas: 10, primeira_parcela: '2026-08-10' },
  ] }
  m = calcular(d)
  // 2400/12 = 200; 96000/80 = 1200; 6000/10 = 600 → 2.000, tudo em "Dívidas".
  igual('empréstimo + consórcio + financiamento = 2.000', m.total, 2000)
  igual('todos em Dívidas e empréstimos', m.categorias.find(c => c.id === 'dividas').total, 2000)
  // Financiamento: ago/2026 a mai/2027. Em junho/2027 só restam 200 + 1200.
  igual('financiamento termina após a 10ª parcela', calcular(d, 2027, 6).total, 1400)
  d.parcelamentos[0].quitado_em = '2027-03-01'
  igual('empréstimo quitado em março sai do mês', calcular(d).total, 1800)
}

console.log('\n# Despesas do mês atual, futuras e recorrentes')
{
  const d = cenarioBase()
  d.despesas.push({ id: 'd-dent', descricao: 'Dentista', valor: 350, data: '2027-04-10', frequencia: 'nao_repete' })
  d.despesas.push({ id: 'd-curso', descricao: 'Curso de inglês', valor: 300, data: '2027-01-12', recorrente: true, frequencia: 'por_meses', recorrencia_meses: 3 })
  // Março: 3900 + curso 300 (3º mês) = 4.200. Abril: 2300 + dentista 350 = 2.650 (curso acabou).
  igual('março inclui o curso (3º mês)', calcular(d).total, 4200)
  igual('abril: dentista entra e o curso acaba', calcular(d, 2027, 4).total, 2650)
  ok('despesa futura não aparece em março', !calcular(d).categorias.flatMap(c => c.itens).some(i => i.descricao === 'Dentista'))
  // Dezembro/2026: antes do início das recorrentes; só o financiamento (500).
  igual('antes do início das recorrentes: só o financiamento', calcular(d, 2026, 12).total, 500)
  const abril = calcular(d, 2027, 4)
  ok('mês futuro marcado como projetado', abril.projetado === true)
  igual('mês futuro: nada pago ainda', abril.pago, 0)
}
{
  // Recorrente com data dia 31 em fevereiro (não bissexto) e em 2028 (bissexto).
  const d = { receitas: [], cartoes: [], compras: [], faturas: [], parcelamentos: [], despesas: [
    { id: 'x', descricao: 'Academia', valor: 120, data: '2027-01-31', recorrente: true, frequencia: 'mensal' },
    { id: 'y', descricao: 'Café', valor: 10, data: '2028-02-01', recorrente: true, frequencia: 'diaria' },
  ] }
  const fev27 = calcular(d, 2027, 2)
  ok('dia 31 em fevereiro/2027 vira 28/02', fev27.categorias.flatMap(c => c.itens)[0]?.data === '2027-02-28')
  igual('diária em fevereiro/2028 (29 dias) = 290 + 120', calcular(d, 2028, 2, '2028-02-10').total, 410)
  ok('dia 31 em fevereiro/2028 vira 29/02',
    calcular(d, 2028, 2, '2028-02-10').categorias.flatMap(c => c.itens).some(i => i.data === '2028-02-29'))
}
{
  // Antecipação: ocorrência paga antes do vencimento conta como paga.
  const d = cenarioBase()
  d.despesas.find(x => x.id === 'd-luz').pago_em = '2027-03-08'
  igual('energia paga antecipadamente: pago 2.300', calcular(d).pago, 2300)
  igual('antecipação não muda o total', calcular(d).total, 3900)
  igual('pago_em de março não marca abril como pago', calcular(d, 2027, 4).pago, 0)
}

console.log('\n# Receitas recorrentes e pontuais')
{
  const d = cenarioBase()
  d.receitas.push({ id: 'r-free', descricao: 'Freelance', valor: 500, data: '2027-03-20', frequencia: 'nao_repete' })
  igual('março: 8.000 + 500', calcular(d).renda, 8500)
  igual('abril: só o salário recorrente', calcular(d, 2027, 4).renda, 8000)
  igual('dezembro/2026: salário ainda não começou', calcular(d, 2026, 12).renda, 0)
  ok('sem renda: percentual não é calculado', calcular(d, 2026, 12).percentualRenda === null)
}

console.log('\n# Edição e exclusão')
{
  const d = cenarioBase()
  d.despesas.find(x => x.id === 'd-alug').valor = 1800
  igual('aluguel editado para 1.800: 4.200', calcular(d).total, 4200)
  d.despesas = d.despesas.filter(x => x.id !== 'd-merc')
  igual('supermercado excluído: 3.600', calcular(d).total, 3600)
  d.compras = d.compras.filter(x => x.id !== 'k3')
  igual('compra de cartão excluída: 3.150', calcular(d).total, 3150)
}

console.log('\n# Duplicidade e lançamentos que não são custo de vida')
{
  const d = cenarioBase()
  d.despesas.push({ ...d.despesas[3] })               // supermercado repetido (mesmo id)
  d.compras.push({ ...d.compras[0] })                  // compra repetida (mesmo id)
  d.despesas.push({ id: 't1', descricao: 'Transferência entre contas', valor: 2000, data: '2027-03-04' })
  d.despesas.push({ id: 't2', descricao: 'Tesouro Selic', valor: 700, data: '2027-03-04', ...cat('Investimentos') })
  d.despesas.push({ id: 't3', descricao: 'Aporte', valor: 300, data: '2027-03-04', tipo: 'aporte' })
  d.despesas.push({ id: 't4', descricao: 'Cancelada', valor: 900, data: '2027-03-04', status: 'cancelado' })
  igual('repetições, transferências, aportes e canceladas ignorados', calcular(d).total, 3900)
}
{
  igual('valor zero não entra', calcular({ despesas: [{ id: 'z', descricao: 'x', valor: 0, data: '2027-03-01' }] }).total, 0)
  ok('sem dados: temDados = false', calcular({}).temDados === false)
  let lancou = false
  try { prepararCustoDeVida({}, { hoje: '10/03/2027' }) } catch { lancou = true }
  ok('data de hoje inválida é rejeitada', lancou)
}

console.log('\n# Alteração do mês selecionado e histórico')
{
  const motor = prepararCustoDeVida(cenarioBase(), { hoje: HOJE })
  const mar = motor.calcularMes(2027, 3), abr = motor.calcularMes(2027, 4)
  ok('meses diferentes, resultados independentes', mar.total === 3900 && abr.total === 2300, `${mar.total} / ${abr.total}`)
  ok('virada de ano: janeiro/2028', motor.calcularMes(2028, 1).total === 2300)
  ok('chave do mês atual', motor.chaveAtual === chaveMes(2027, 3))
  // Média de jan e fev/2027: jan = 1500+200+100+500 = 2300; fev = 2300 → 2.300.
  const media = mediaPeriodo(motor.calcularMes, 2027, 3, motor.chaveAtual, 2)
  igual('média dos 2 meses anteriores = 2.300', media?.media, 2300)
  // Selecionar um mês futuro não usa meses futuros como histórico.
  const mediaFut = mediaPeriodo(motor.calcularMes, 2027, 9, motor.chaveAtual, 2)
  igual('média a partir de mês futuro usa o mês atual como base', mediaFut?.media, 2300)
}

console.log('\n# Atualização automática entre telas')
{
  const recebidos = []
  const parar = ouvirDadosAlterados(o => recebidos.push(o))
  const pararFalho = ouvirDadosAlterados(() => { throw new Error('ouvinte com erro') })
  const erroOriginal = console.error
  console.error = () => {}
  avisarDadosAlterados('despesas')
  avisarDadosAlterados('pagamentos_fatura')
  console.error = erroOriginal
  ok('ouvinte recebe as origens na ordem', recebidos.join(',') === 'despesas,pagamentos_fatura')
  parar(); pararFalho()
  avisarDadosAlterados('receitas')
  ok('após cancelar, não recebe mais', recebidos.length === 2)

  // Cada escrita avisa as outras telas; o Custo de Vida escuta e relê.
  const hooks = {
    'src/hooks/useDespesas.js': 1, 'src/hooks/useReceitas.js': 3, 'src/hooks/useCartoes.js': 3,
    'src/hooks/useComprasCartao.js': 3, 'src/hooks/useFaturasCartao.js': 3,
    'src/hooks/useParcelamentos.js': 5, 'src/hooks/usePagamentosFatura.js': 2,
    'src/lib/importacaoGravar.js': 1,
  }
  for (const [arquivo, minimo] of Object.entries(hooks)) {
    const n = (src(arquivo).match(/avisarDadosAlterados\(/g) || []).length
    ok(`${arquivo} avisa após gravar (${minimo}+)`, n >= minimo, `${n} chamadas`)
  }
  const despesasSrc = src('src/hooks/useDespesas.js')
  ok('useDespesas: toda escrita passa por sincronizar, que avisa',
    /async function sincronizar\(\)[\s\S]{0,300}avisarDadosAlterados\('despesas'\)/.test(despesasSrc))
  const hookSrc = src('src/hooks/useCustoDeVida.js')
  ok('useCustoDeVida escuta os avisos', hookSrc.includes('ouvirDadosAlterados('))
  ok('pagamento de fatura relê pagamentos, faturas e despesas',
    /pagamentos_fatura:\s*\[\s*'pagamentos',\s*'faturas',\s*'despesas'\s*\]/.test(hookSrc))
  ok('useCustoDeVida usa o cálculo testado', hookSrc.includes("from '../lib/custoDeVida.js'"))
}

if (falhas) {
  console.log(`\n${falhas} FALHA(S)`)
  process.exit(1)
}
console.log('\nOK — todos os testes passaram')

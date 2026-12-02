// Ocorrências de receitas/despesas recorrentes (src/lib/ocorrencias.js).
// Regressão do reparo 360°: um salário ou aluguel recorrente cadastrado em
// meses anteriores sumia do saldo disponível, dos totais do mês e da previsão
// até o fim do mês, porque o banco guarda UMA linha com a data da 1ª ocorrência.
// Valores esperados calculados à mão.
import { ocorrenciasNoPeriodo, ocorrenciasDasListas, inicioFimDoMes, somaPontuaisNoMes } from '../src/lib/ocorrencias.js'
import { calcularSaldoDisponivel } from '../src/lib/saldoDisponivel.js'
import { valorReceitaRecorrenteNoMes, diasDeReceitaNoMes } from '../src/lib/recorrenciaReceita.js'
import { valorDespesaRecorrenteNoMes } from '../src/lib/recorrenciaDespesa.js'
import { gerarHorizonte } from '../src/lib/horizonteFinanceiro.js'

let falhas = 0
function ok(nome, cond, detalhe = '') {
  if (!cond) falhas++
  console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${detalhe ? ` (${detalhe})` : ''}`)
}
const igual = (nome, obtido, esperado) =>
  ok(nome, Math.abs(Number(obtido) - esperado) < 0.005, `obtido ${obtido}, esperado ${esperado}`)
const soma = l => l.reduce((a, x) => a + Number(x.valor), 0)

const salario = { id: 's', descricao: 'Salário', valor: 8000, data: '2027-01-05', recorrente: true, frequencia: 'mensal' }
const aluguel = { id: 'a', descricao: 'Aluguel', valor: 1500, data: '2027-01-08', recorrente: true, frequencia: 'mensal' }
const luz = { id: 'l', descricao: 'Luz', valor: 200, data: '2027-01-20', recorrente: true, frequencia: 'mensal' }
const mercado = { id: 'm', descricao: 'Mercado', valor: 600, data: '2027-03-06', frequencia: 'nao_repete' }

console.log('# Expansão por mês')
{
  const { inicio, fim } = inicioFimDoMes(2027, 3)
  const oc = ocorrenciasNoPeriodo(salario, 'receita', inicio, fim)
  ok('salário de janeiro aparece em março (1 ocorrência)', oc.length === 1 && oc[0].data === '2027-03-05', JSON.stringify(oc.map(o => o.data)))
  ok('id da ocorrência não colide com a linha', oc[0].id === 's@2027-03-05')
  ok('antes do início: nada', ocorrenciasNoPeriodo(salario, 'receita', '2026-12-01', '2026-12-31').length === 0)
  ok('pontual fora do mês: nada', ocorrenciasNoPeriodo(mercado, 'despesa', '2027-04-01', '2027-04-30').length === 0)
  ok('pontual no mês: a própria linha', ocorrenciasNoPeriodo(mercado, 'despesa', inicio, fim)[0] === mercado)
}
{
  // A soma das ocorrências bate com o valor mensal oficial em todas as frequências.
  const casos = [
    ['receita semanal', { id: 1, valor: 100, data: '2027-01-04', frequencia: 'semanal' }, 'receita'],
    ['receita quinzenal', { id: 2, valor: 500, data: '2027-01-05', frequencia: 'quinzenal' }, 'receita'],
    ['receita a cada 10 dias', { id: 3, valor: 50, data: '2027-01-03', frequencia: 'a_cada_10_dias' }, 'receita'],
    ['receita dias específicos 5 e 20', { id: 4, valor: 900, data: '2027-01-01', frequencia: 'dias_especificos', dias_do_mes: [5, 20] }, 'receita'],
    ['receita a cada 3 meses', { id: 5, valor: 900, data: '2027-01-15', frequencia: 'por_meses', recorrencia_meses: 3 }, 'receita'],
    ['receita mensal com 2 ocorrências', { id: 6, valor: 300, data: '2027-02-10', frequencia: 'mensal', ocorrencias: 2 }, 'receita'],
    ['despesa semanal', { id: 7, valor: 40, data: '2027-01-06', frequencia: 'semanal' }, 'despesa'],
    ['despesa diária', { id: 8, valor: 10, data: '2027-01-01', frequencia: 'diaria' }, 'despesa'],
    ['despesa por 3 meses', { id: 9, valor: 120, data: '2027-01-31', frequencia: 'por_meses', recorrencia_meses: 3 }, 'despesa'],
  ]
  for (const [nome, item, tipo] of casos) {
    for (const [ano, mes] of [[2027, 1], [2027, 2], [2027, 3], [2027, 4]]) {
      const { inicio, fim } = inicioFimDoMes(ano, mes)
      const oficial = tipo === 'receita' ? valorReceitaRecorrenteNoMes(item, ano, mes) : valorDespesaRecorrenteNoMes(item, ano, mes)
      const expandido = soma(ocorrenciasNoPeriodo(item, tipo, inicio, fim))
      ok(`${nome} ${mes}/${ano}: soma das ocorrências = valor do mês`, Math.abs(oficial - expandido) < 0.005, `${expandido} / ${oficial}`)
    }
  }
}
{
  // Dias específicos 30 e 31 em fevereiro: não ocorrem (mesma regra do cálculo mensal).
  ok('dias 30/31 não existem em fevereiro', diasDeReceitaNoMes({ valor: 1, data: '2027-01-01', frequencia: 'dias_especificos', dias_do_mes: [30, 31] }, 2027, 2).length === 0)
  ok('mensal dia 31 em fevereiro cai no dia 28', ocorrenciasNoPeriodo({ id: 1, valor: 1, data: '2027-01-31', frequencia: 'mensal' }, 'despesa', '2027-02-01', '2027-02-28')[0]?.data === '2027-02-28')
}

console.log('\n# Saldo disponível com recorrentes (erro corrigido)')
{
  // Saldo informado em 01/03: 2.000. Hoje 10/03.
  // Entre 01/03 e 10/03: salário 05/03 (+8.000), mercado 06/03 (−600), aluguel 08/03 (−1.500).
  // Luz vence 20/03 (futuro). Esperado: 2000 + 8000 − 600 − 1500 = 7.900.
  const marco = '2027-03-01', hoje = '2027-03-10'
  const receitasMes = []                      // nenhuma linha DATADA em março
  const despesasMes = [mercado]               // só o mercado tem data em março
  const recorrentesR = [salario], recorrentesD = [aluguel, luz]
  const antes = calcularSaldoDisponivel({
    saldoBase: 2000, marco, hoje, receitas: [receitasMes], despesas: [despesasMes],
  }).saldo
  igual('antes da correção (só linhas datadas no mês): 1.400', antes, 1400)
  const depois = calcularSaldoDisponivel({
    saldoBase: 2000, marco, hoje,
    receitas: ocorrenciasDasListas([recorrentesR, receitasMes], 'receita', marco, hoje),
    despesas: ocorrenciasDasListas([recorrentesD, despesasMes], 'despesa', marco, hoje, { porPagamento: true }),
  }).saldo
  igual('com as ocorrências: 7.900', depois, 7900)

  // A mesma linha em duas listas (recorrentes e mês) conta uma vez.
  const aluguelMarco = { ...aluguel, id: 'a2', data: '2027-03-08' }
  const dup = calcularSaldoDisponivel({
    saldoBase: 2000, marco, hoje,
    despesas: ocorrenciasDasListas([[aluguelMarco], [aluguelMarco]], 'despesa', marco, hoje, { porPagamento: true }),
  }).saldo
  igual('recorrente iniciada no mês, em duas listas: conta uma vez', dup, 500)

  // Ocorrência no próprio dia do marco: o saldo informado já a inclui (regra
  // do marco), então não é descontada de novo.
  const noMarco = calcularSaldoDisponivel({
    saldoBase: 2000, marco: '2027-03-08', hoje,
    despesas: ocorrenciasDasListas([[aluguel]], 'despesa', '2027-03-08', hoje, { porPagamento: true }),
  }).saldo
  igual('ocorrência no dia do marco não é descontada de novo', noMarco, 2000)

  // Recorrente paga antes do vencimento: a ocorrência de março sai na data do pagamento.
  const luzPaga = { ...luz, pago_em: '2027-03-09' }
  const pago = calcularSaldoDisponivel({
    saldoBase: 2000, marco, hoje,
    despesas: ocorrenciasDasListas([[luzPaga]], 'despesa', marco, hoje, { porPagamento: true }),
  }).saldo
  igual('luz de 20/03 paga em 09/03: sai do saldo', pago, 1800)
  // A ocorrência de abril da mesma recorrente não herda o pago_em de março.
  const abril = ocorrenciasNoPeriodo(luzPaga, 'despesa', '2027-04-01', '2027-04-30')
  ok('ocorrência de abril não herda o pagamento de março', abril.length === 1 && !abril[0].pago_em)
}

console.log('\n# Totais do mês e previsão até o fim do mês')
{
  const { inicio, fim } = inicioFimDoMes(2027, 3)
  const recM = ocorrenciasDasListas([[salario], []], 'receita', inicio, fim)
  const desM = ocorrenciasDasListas([[aluguel, luz], [mercado]], 'despesa', inicio, fim)
  igual('receitas do mês = 8.000', soma(recM), 8000)
  igual('despesas do mês = 1.500 + 200 + 600 = 2.300', soma(desM), 2300)
  const hoje = '2027-03-03'
  igual('receitas futuras após 03/03 = 8.000 (salário 05/03)', soma(recM.filter(r => r.data > hoje)), 8000)
  igual('despesas futuras após 03/03 = 2.300', soma(desM.filter(d => d.data > hoje && !d.pago_em)), 2300)
  const proxima = recM.filter(r => r.data > hoje).sort((a, b) => a.data.localeCompare(b.data))[0]
  ok('próxima receita = 05/03 (antes não era encontrada)', proxima?.data === '2027-03-05')
}

console.log('\n# Previsão diária coerente com o saldo')
{
  // O fluxo diário não lança de novo o que já passou (o saldo já contém).
  // Saldo hoje (10/03) = 7.900; até o fim de março falta só a luz (200) → 7.700.
  const [mar] = gerarHorizonte({
    saldoInicial: 7900, dataReferencia: '2027-03-10', meses: 1,
    receitas: [salario], despesas: [mercado], recorrentes: [aluguel, luz],
  })
  igual('fim de março = 7.900 − 200 = 7.700', mar.saldoFinal, 7700)
  const [, abr] = gerarHorizonte({
    saldoInicial: 7900, dataReferencia: '2027-03-10', meses: 2,
    receitas: [salario], despesas: [mercado], recorrentes: [aluguel, luz],
  })
  igual('fim de abril = 7.700 + 8.000 − 1.500 − 200 = 14.000', abr.saldoFinal, 14000)

  // Luz de março paga antecipadamente em 09/03: some de março, volta em abril.
  const meses = gerarHorizonte({
    saldoInicial: 7700, dataReferencia: '2027-03-10', meses: 2,
    receitas: [salario], despesas: [mercado], recorrentes: [aluguel, { ...luz, pago_em: '2027-03-09' }],
  })
  igual('luz paga em março não sai de novo em março (7.700)', meses[0].saldoFinal, 7700)
  igual('abril cobra a luz normalmente: 7.700 + 8.000 − 1.500 − 200', meses[1].saldoFinal, 14000)
}

console.log('\n# Lançamentos pontuais de meses futuros na projeção de 12 meses')
{
  // Antes, a projeção dos meses futuros só somava recorrentes: um IPVA de
  // 1.800 cadastrado para abril, ou um bônus de 3.000 em maio, não apareciam.
  const despesas = [
    mercado,                                                             // março
    { id: 'ipva', valor: 1800, data: '2027-04-15', frequencia: 'nao_repete' },
    { id: 'ipva', valor: 1800, data: '2027-04-15', frequencia: 'nao_repete' }, // repetida
    aluguel,                                                             // recorrente: fica de fora
  ]
  const receitas = [salario, { id: 'bonus', valor: 3000, data: '2027-05-10' }]
  igual('abril: despesa pontual 1.800 (repetição conta uma vez; recorrente fora)', somaPontuaisNoMes(despesas, 'despesa', 2027, 4), 1800)
  igual('maio: receita pontual 3.000 (salário recorrente fora)', somaPontuaisNoMes(receitas, 'receita', 2027, 5), 3000)
  igual('junho: nada pontual', somaPontuaisNoMes(despesas, 'despesa', 2027, 6), 0)
  igual('centavos sem erro de arredondamento', somaPontuaisNoMes([
    { id: 1, valor: 0.1, data: '2027-04-01' }, { id: 2, valor: 0.2, data: '2027-04-02' },
  ], 'despesa', 2027, 4), 0.3)
}

if (falhas) {
  console.log(`\n${falhas} FALHA(S)`)
  process.exit(1)
}
console.log('\nOK — todos os testes passaram')

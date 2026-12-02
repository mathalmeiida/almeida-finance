// Cenários financeiros da auditoria 360°, com resultados calculados à mão.
// Cada cenário usa a função de produção que a tela usa (fonte única).
import { calcularSaldoDisponivel } from '../src/lib/saldoDisponivel.js'
import { calcularParcelas } from '../src/lib/calcularParcelas.js'
import {
  valorFaturaCartaoNoMes, limiteComprometido, valorFaturaPendente,
  competenciaPrimeiraParcela, totalFaturaPendente,
} from '../src/lib/faturaCartao.js'
import { prepararCustoDeVida } from '../src/lib/custoDeVida.js'
import { gerarHorizonte } from '../src/lib/horizonteFinanceiro.js'
import { limiteDisponivel, limiteExcedido, progressoMeta, situacaoReserva } from '../src/lib/regrasFinanceiras.js'
import { valorDespesaRecorrenteNoMes } from '../src/lib/recorrenciaDespesa.js'

let falhas = 0
function ok(nome, cond, detalhe = '') {
  if (!cond) falhas++
  console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${detalhe ? ` (${detalhe})` : ''}`)
}
const igual = (nome, obtido, esperado) =>
  ok(nome, Math.abs(Number(obtido) - esperado) < 0.005, `obtido ${obtido}, esperado ${esperado}`)
const saldo = (o) => calcularSaldoDisponivel(o).saldo

console.log('# 1. Saldo')
igual('5.000 + 3.000 recebidos − 2.000 pagos = 6.000', saldo({
  saldoBase: 5000, marco: '2027-03-01', hoje: '2027-03-10',
  receitas: [{ id: 'r', data: '2027-03-05', valor: 3000 }],
  despesas: [{ id: 'd', data: '2027-03-06', valor: 2000 }],
}), 6000)

console.log('\n# 2. Parcelamento 1.200 em 12x sem juros')
{
  const { base, ultima } = calcularParcelas(1200, 12)
  igual('parcela = 100', base, 100)
  igual('última = 100', ultima, 100)
  const compra = [{ id: 'k', valor_total: 1200, numero_parcelas: 12, data_compra: '2027-01-10' }]
  const meses = Array.from({ length: 12 }, (_, i) => valorFaturaCartaoNoMes(compra, 20, 2027, i + 1))
  ok('jan a dez/2027: 12 × 100', meses.every(v => v === 100), meses.join(','))
  igual('dez/2026 (antes): 0', valorFaturaCartaoNoMes(compra, 20, 2026, 12), 0)
  igual('jan/2028 (depois): 0', valorFaturaCartaoNoMes(compra, 20, 2028, 1), 0)
  igual('soma das parcelas = 1.200', meses.reduce((a, b) => a + b, 0), 1200)
}

console.log('\n# 3. Limite do cartão')
igual('5.000 − 1.500 = 3.500', limiteDisponivel(5000, 1500), 3500)
{
  const compras = [{ id: 'k', cartao_id: 'c', valor_total: 1500, numero_parcelas: 1, data_compra: '2027-03-02' }]
  const usado = limiteComprometido(compras, 25, new Date(2027, 2, 10, 12), { cartaoId: 'c' })
  igual('compra de 1.500 compromete 1.500', usado, 1500)
  igual('disponível com a regra da tela = 3.500', limiteDisponivel(5000, usado), 3500)
  igual('limite estourado: disponível nunca negativo', limiteDisponivel(5000, 5200), 0)
  igual('limite estourado: excedente = 200', limiteExcedido(5000, 5200), 200)
}

console.log('\n# 4. Pagamento parcial de fatura')
{
  const fatura = { id: 'f', cartao_id: 'c', ano_mes: '2027-03', valor_total: 1000, valor_pago_acumulado: 400, pago: false }
  igual('fatura 1.000, pago 400 → pendente 600', valorFaturaPendente(1000, fatura), 600)
  // A trigger cria UMA despesa de 400 para o pagamento. Mesmo que ela apareça
  // em duas listas (mês atual e anteriores), o saldo só cai 400.
  const pagamento = { id: 'd-pg', data: '2027-03-10', valor: 400 }
  igual('saldo cai 400 uma única vez', saldo({
    saldoBase: 5000, marco: '2027-03-01', hoje: '2027-03-10',
    marcoAtualizadoEm: '2027-03-01T08:00:00Z',
    despesas: [[pagamento], [pagamento]],
  }), 4600)
  // As compras do cartão não são despesas: não reduzem o saldo antes do pagamento.
  igual('compras no cartão não mexem no saldo', saldo({
    saldoBase: 5000, marco: '2027-03-01', hoje: '2027-03-10', despesas: [],
  }), 5000)
  const compras = [{ id: 'k', cartao_id: 'c', valor_total: 1000, numero_parcelas: 1, data_compra: '2027-03-02' }]
  igual('projeção usa só o restante da fatura (600)',
    totalFaturaPendente(compras, [], [fatura], 'c', 25, 2027, 3), 600)
}

console.log('\n# 5. Custo de Vida')
{
  const m = prepararCustoDeVida({ despesas: [
    { id: 1, descricao: 'Aluguel', valor: 1500, data: '2027-03-05' },
    { id: 2, descricao: 'Energia', valor: 200, data: '2027-03-10' },
    { id: 3, descricao: 'Internet', valor: 100, data: '2027-03-15' },
    { id: 4, descricao: 'Mercado do mês', valor: 800, data: '2027-03-02', categorias: { nome: 'Alimentação' } },
  ] }, { hoje: '2027-03-10' }).calcularMes(2027, 3)
  igual('1.500 + 200 + 100 + 800 = 2.600', m.total, 2600)
  igual('todas essenciais', m.essenciais, 2600)
}

console.log('\n# 6. Projeção')
{
  const dados = {
    saldoInicial: 5000, dataReferencia: '2027-03-10', meses: 1,
    receitas: [{ id: 'r', descricao: 'Receita futura', data: '2027-03-20', valor: 4000 }],
    despesas: [{ id: 'd', descricao: 'Despesa futura', data: '2027-03-25', valor: 3000 }],
  }
  const [mes] = gerarHorizonte(dados)
  igual('saldo projetado no fim do mês = 6.000', mes.saldoFinal, 6000)
  igual('dia 19 (antes da receita) continua 5.000', mes.dias[18].saldo, 5000)
  igual('saldo atual não muda com lançamentos futuros', saldo({
    saldoBase: 5000, marco: '2027-03-01', hoje: '2027-03-10',
    receitas: dados.receitas, despesas: dados.despesas,
  }), 5000)
}

console.log('\n# Reserva de emergência')
{
  // Custo 2.600/mês, guardado 5.200, sobra 1.300/mês.
  // Cobre 2 meses; mínimo 3 meses = 7.800 (falta 2.600 → 2 meses);
  // ideal 6 meses = 15.600 (falta 10.400 → 8 meses); 5.200/15.600 = 33,33%.
  const r = situacaoReserva({ reservaAtual: 5200, custoMensal: 2600, sobraMensal: 1300 })
  igual('cobre 2 meses', r.mesesCobertos, 2)
  igual('meta mínima 7.800', r.metaMinima, 7800)
  igual('meta ideal 15.600', r.metaIdeal, 15600)
  igual('falta para o mínimo 2.600', r.faltaMinimo, 2600)
  igual('meses até o mínimo = 2', r.mesesParaMinimo, 2)
  igual('meses até o ideal = 8', r.mesesParaIdeal, 8)
  igual('progresso da meta ideal 33,33%', Math.round(r.percentualIdeal * 100) / 100, 33.33)
  const sem = situacaoReserva({ reservaAtual: 1000, custoMensal: 0, sobraMensal: 0 })
  ok('sem custo cadastrado: cobertura 0 e sem prazo', sem.mesesCobertos === 0 && sem.mesesParaMinimo === null)
  ok('sobra negativa: sem prazo estimado', situacaoReserva({ reservaAtual: 0, custoMensal: 1000, sobraMensal: -200 }).mesesParaIdeal === null)
}

console.log('\n# 7. Metas')
{
  const p = progressoMeta(2500, 10000)
  igual('progresso = 25%', p.percentual, 25)
  igual('restante = 7.500', p.restante, 7500)
  ok('não concluída', p.concluida === false)
  igual('acima do objetivo: limitado a 100%', progressoMeta(12000, 10000).percentual, 100)
  igual('objetivo zero: 0%, sem divisão por zero', progressoMeta(100, 0).percentual, 0)
}

console.log('\n# Casos de borda')
ok('sem saldo informado: não configurado', calcularSaldoDisponivel({ saldoBase: null, hoje: '2027-03-10' }).configurado === false)
igual('saldo negativo: 100 − 300 = −200', saldo({
  saldoBase: 100, marco: '2027-03-01', hoje: '2027-03-10',
  despesas: [{ id: 'd', data: '2027-03-05', valor: 300 }],
}), -200)
{
  const m = prepararCustoDeVida({ despesas: [{ id: 1, descricao: 'Aluguel', valor: 1500, data: '2027-03-05' }] },
    { hoje: '2027-03-10' }).calcularMes(2027, 3)
  ok('sem receitas: % da renda não calculado', m.percentualRenda === null)
  igual('sem receitas: saldo após custo = −1.500', m.saldoAposCusto, -1500)
}
// Virada de mês e de ano pela regra de fechamento.
const comp = (d, f) => { const c = competenciaPrimeiraParcela(d, f); return `${c.ano}-${c.mes}` }
ok('fecha 30: compra 31/01 vai para fevereiro', comp('2027-01-31', 30) === '2027-2')
ok('fecha 30 em fevereiro/2027 (28 dias): 28/02 fica em fevereiro', comp('2027-02-28', 30) === '2027-2')
ok('fecha 30 em fevereiro/2027: 01/03 vai para março', comp('2027-03-01', 30) === '2027-3')
ok('virada de ano: 21/12 com fechamento 20 vai para janeiro', comp('2027-12-21', 20) === '2028-1')
ok('bissexto: fecha 31, compra 29/02/2028 fica em fevereiro', comp('2028-02-29', 31) === '2028-2')
igual('despesa diária em fevereiro/2028 = 29 dias', valorDespesaRecorrenteNoMes({ valor: 10, data: '2028-02-01', frequencia: 'diaria' }, 2028, 2), 290)
igual('despesa diária em fevereiro/2027 = 28 dias', valorDespesaRecorrenteNoMes({ valor: 10, data: '2027-02-01', frequencia: 'diaria' }, 2027, 2), 280)
{
  // Arredondamento: 1.000 em 3x = 333,33 + 333,33 + 333,34 (soma exata).
  const { base, ultima } = calcularParcelas(1000, 3)
  igual('1.000 / 3: parcela 333,33', base, 333.33)
  igual('1.000 / 3: última 333,34', ultima, 333.34)
  igual('soma exata = 1.000', base * 2 + ultima, 1000)
}
{
  // Pagamento antecipado: desconta na data do pagamento e não é projetado de novo.
  const conta = { id: 'd', descricao: 'Conta', data: '2027-03-25', pago_em: '2027-03-08', valor: 300 }
  igual('antecipada em 08/03: saldo 5.000 − 300', saldo({
    saldoBase: 5000, marco: '2027-03-01', hoje: '2027-03-10', despesas: [conta],
  }), 4700)
  const [mes] = gerarHorizonte({ saldoInicial: 4700, dataReferencia: '2027-03-10', meses: 1, despesas: [conta] })
  igual('antecipada não sai de novo na projeção', mes.saldoFinal, 4700)
}
{
  // Fatura vencida e não paga: o valor pendente continua registrado.
  const fatura = { cartao_id: 'c', ano_mes: '2027-02', valor_total: 800, valor_pago_acumulado: 0, pago: false }
  igual('fatura vencida não paga continua pendente', valorFaturaPendente(800, fatura), 800)
  igual('fatura paga sem histórico: pendente 0', valorFaturaPendente(800, { ...fatura, pago: true }), 0)
  igual('pagamento maior que a fatura: pendente 0', valorFaturaPendente(800, { ...fatura, valor_pago_acumulado: 900 }), 0)
}
igual('receita futura não entra no saldo atual', saldo({
  saldoBase: 1000, marco: '2027-03-01', hoje: '2027-03-10',
  receitas: [{ id: 'r', data: '2027-03-11', valor: 500 }],
}), 1000)
igual('valores zerados: limite 0 − 0', limiteDisponivel(0, 0), 0)
igual('valor inválido não vira NaN', limiteDisponivel('abc', 100), 0)
igual('lançamento duplicado (mesmo id) conta uma vez', saldo({
  saldoBase: 1000, marco: '2027-03-01', hoje: '2027-03-10',
  despesas: [{ id: 'x', data: '2027-03-05', valor: 100 }, { id: 'x', data: '2027-03-05', valor: 100 }],
}), 900)

if (falhas) {
  console.log(`\n${falhas} FALHA(S)`)
  process.exit(1)
}
console.log('\nOK — todos os testes passaram')

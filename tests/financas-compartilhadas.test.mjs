// Regras puras dos ambientes Família e Empresas e texto das notificações.
import { limiteHojeCompartilhado, horizonteCompartilhado, custoDeVida, simularCompra, simularCenario, demonstrativoResultados, gerarParcelas, totalCategoria, diasAteProximaEntrada } from '../src/lib/financasCompartilhadas.js'
import { fluxoCaixa, rotuloCategoria, categoriasDisponiveis } from '../src/lib/empresaFinanceiro.js'
import { diasPlanejamento } from '../src/lib/utils.js'
import { montarNotificacao } from '../supabase/functions/push-notificacoes/mensagem.js'
import { estadoLimite } from '../src/lib/limiteNotificacao.js'

let falhas = 0
const assert = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' ' + det}`) }
const L = (o) => ({ id: Math.random().toString(36).slice(2), situacao: 'realizado', categoria: 'outros', valor_realizado_centavos: 0, ...o })
const hoje = '2026-12-10'

// ── Limite diário: mesma regra de dias da Home pessoal ──
assert('dias = diasPlanejamento (sem receita)', diasAteProximaEntrada(hoje, null) === diasPlanejamento(new Date(2026, 11, 10, 12), null))
assert('dias = diasPlanejamento (com receita)', diasAteProximaEntrada(hoje, '2026-12-15') === 5)
{
  const lancamentos = [
    L({ tipo: 'receita', valor_centavos: 500000, data: '2026-12-01' }),
    L({ tipo: 'despesa', valor_centavos: 100000, data: '2026-12-05' }),
    L({ tipo: 'despesa', situacao: 'previsto', valor_centavos: 60000, data: '2026-12-01', vencimento: '2026-12-12' }),
    L({ tipo: 'despesa', situacao: 'previsto', valor_centavos: 90000, data: '2026-12-01', vencimento: '2026-12-20' }),
    L({ tipo: 'receita', situacao: 'previsto', valor_centavos: 300000, data: '2026-12-01', vencimento: '2026-12-15' }),
    L({ tipo: 'despesa', valor_centavos: 2000, data: hoje }),
  ]
  const r = limiteHojeCompartilhado({ lancamentos, saldoInicial: 0, saldoInicialData: '2026-12-01', reservaPct: 20, hoje })
  // saldo = 5000 − 1000 − 20 = 3980; compromissos até 15/12 (excl.) = 600 → seguro 3380; reserva 676 → livre 2704; 5 dias → 540,80
  assert('saldo de hoje', r.saldo === 398000, r.saldo)
  assert('não antecipa a receita do dia 15 e só conta contas antes dela', r.compromissos === 60000, r.compromissos)
  assert('reserva sobre o saldo seguro', r.reserva === 67600, r.reserva)
  assert('limite por dia até a próxima entrada', r.dias === 5 && r.limite === 54080, `${r.dias} ${r.limite}`)
  assert('disponível hoje desconta o gasto de hoje', r.disponivelHoje === 52080, r.disponivelHoje)
  assert('sem projeção negativa', r.projecaoNegativa === false)
}
{
  const lancamentos = [L({ tipo: 'despesa', situacao: 'previsto', valor_centavos: 500000, data: '2026-12-01', vencimento: '2026-12-08' })]
  const r = limiteHojeCompartilhado({ lancamentos, saldoInicial: 100000, saldoInicialData: '2026-12-01', hoje })
  assert('conta atrasada zera o limite e sinaliza projeção negativa', r.limite === 0 && r.projecaoNegativa === true)
}

// ── Calendário: formato do CalendarioFinanceiroHome, em reais ──
{
  const lancamentos = [
    L({ tipo: 'receita', valor_centavos: 100000, data: '2026-12-01' }),
    L({ tipo: 'despesa', situacao: 'previsto', valor_centavos: 30000, data: '2026-12-01', vencimento: '2026-12-20', descricao: 'Luz' }),
    L({ tipo: 'despesa', situacao: 'previsto', valor_centavos: 10000, data: '2026-12-01', vencimento: '2026-12-02', descricao: 'Atrasada' }),
  ]
  const h = horizonteCompartilhado({ lancamentos, saldoInicial: 0, saldoInicialData: '2026-12-01', hoje, meses: 2 })
  const dez = h[0]
  assert('12 meses → 2 pedidos', h.length === 2 && dez.ano === 2026 && dez.mes === 12 && dez.dias.length === 31)
  assert('atrasada entra hoje', dez.dias[9].saidas === 100 && dez.dias[9].eventos[0].descricao === 'Atrasada')
  assert('saldo do dia 20 já desconta a conta', dez.dias[19].saldo === 600 && dez.dias[19].saidas === 300, dez.dias[19].saldo)
  assert('saldo final do mês', dez.saldoFinal === 600)
  assert('realizado passado não é repetido', dez.dias[0].entradas === 0)
}

// ── Custo de vida ──
{
  const lancamentos = [
    L({ tipo: 'despesa', categoria: 'mercado', valor_centavos: 90000, data: '2026-11-03' }),
    L({ tipo: 'despesa', categoria: 'mercado', valor_centavos: 110000, data: '2026-10-03' }),
    L({ tipo: 'despesa', categoria: 'moradia', valor_centavos: 200000, data: '2026-11-05' }),
    L({ tipo: 'despesa', categoria: 'investimentos', valor_centavos: 999999, data: '2026-11-05' }),
    L({ tipo: 'despesa', categoria: 'mercado', valor_centavos: 50000, data: '2026-12-02' }),
  ]
  const c = custoDeVida({ lancamentos, hoje })
  assert('média por meses com dados, sem mês atual e sem investimentos', c.mesesComDados === 2 && c.mediaMensal === 200000, JSON.stringify(c))
  assert('custo de vida vazio sem histórico', custoDeVida({ lancamentos: [], hoje }).mediaMensal === 0)
}

// ── Posso comprar / E se ──
{
  const fluxo = [{ mes: '2026-12', saldoProjetado: 100000, entradasRealizadas: 0, entradasPrevistas: 0 }, { mes: '2027-01', saldoProjetado: 120000, entradasRealizadas: 50000, entradasPrevistas: 0 }]
  const a = simularCompra({ fluxo, valorCentavos: 60000, parcelas: 1, reservaCentavos: 20000 })
  assert('à vista cabe acima da reserva', a.pode && a.piorSaldo === 40000)
  const b = simularCompra({ fluxo, valorCentavos: 90000, parcelas: 1, reservaCentavos: 20000 })
  assert('consome reserva → atenção', b.status === 'atencao')
  const c = simularCompra({ fluxo, valorCentavos: 100001, parcelas: 2, reservaCentavos: 0 })
  assert('parcelado distribui centavos sem perda', c.parcela === 50000 && c.meses[1].saldoDepois === 120000 - 100001)
  assert('compra sem valor não simula', simularCompra({ fluxo, valorCentavos: 0 }) === null)
  const e = simularCenario({ fluxo, receitaExtra: 10000, despesaExtra: 2500, variacaoReceitaPct: 10 })
  assert('E se acumula mês a mês', e[0].simulado === 107500 && e[1].simulado === 120000 + 15000 + 5000, JSON.stringify(e))
}

// ── DRE ──
{
  const lancamentos = [
    L({ tipo: 'receita', categoria: 'vendas', valor_centavos: 1000000, data: '2026-12-02' }),
    L({ tipo: 'despesa', categoria: 'impostos', valor_centavos: 100000, data: '2026-12-03' }),
    L({ tipo: 'despesa', categoria: 'fornecedores', valor_centavos: 300000, data: '2026-12-03' }),
    L({ tipo: 'despesa', categoria: 'marketing', valor_centavos: 100000, data: '2026-12-03' }),
    L({ tipo: 'despesa', categoria: 'pro_labore', valor_centavos: 200000, data: '2026-12-04' }),
    L({ tipo: 'despesa', categoria: 'investimentos', valor_centavos: 500000, data: '2026-12-04' }),
    L({ tipo: 'despesa', categoria: 'marketing', situacao: 'previsto', valor_centavos: 999, data: '2026-12-04', vencimento: '2026-12-30' }),
  ]
  const d = demonstrativoResultados({ lancamentos, mes: '2026-12' })
  assert('DRE: receita líquida e lucro bruto', d.receitaLiquida === 900000 && d.lucroBruto === 600000)
  assert('DRE: resultado sem investimentos e sem contas em aberto', d.resultado === 300000 && d.despesasOperacionais === 100000, JSON.stringify(d))
  assert('DRE: margem líquida', d.margemLiquida === 30)
  assert('DRE sem receita: margem indefinida', demonstrativoResultados({ lancamentos: [], mes: '2026-12' }).margemLiquida === null)
  assert('total por categoria', totalCategoria({ lancamentos, categorias: ['pro_labore'], mes: '2026-12' }) === 200000)
}

// ── Parcelamento ──
{
  const p = gerarParcelas({ descricao: 'Geladeira', valorCentavos: 100000, parcelas: 3, primeiroVencimento: '2026-01-31', categoria: 'parcelamento' })
  assert('3 parcelas somam o total', p.length === 3 && p.reduce((s, x) => s + x.valor_centavos, 0) === 100000)
  assert('vencimento no fim de mês curto', p[1].vencimento === '2026-02-28' && p[2].vencimento === '2026-03-31', p.map(x => x.vencimento).join())
  assert('descrição numerada', p[2].descricao === 'Geladeira (3/3)')
}

// ── Categorias ──
assert('categorias de empresa incluem pró-labore e cartão', categoriasDisponiveis('despesa').some(c => c.id === 'pro_labore') && categoriasDisponiveis('despesa').some(c => c.id === 'cartao'))
assert('rótulos de família', rotuloCategoria('mercado') === 'Mercado' && rotuloCategoria('folha') === 'Folha de pagamento')
assert('fluxo de caixa continua igual', fluxoCaixa({ lancamentos: [], hoje }).length === 12)

// ── Notificações ──
{
  const m = montarNotificacao({ periodo: 'manha', primeiroNome: 'Matheus Almeida', limiteCentavos: 12345, estado: 'positivo' })
  assert('manhã: título com primeiro nome', m.title === 'Bom dia, Matheus! ☀️')
  assert('manhã: valor em reais', m.body === 'Você pode gastar R$ 123,45 hoje.', m.body)
  assert('manhã: abre a Home', m.url === '/' && m.tag === 'af-diario-manha')
  assert('manhã: limite zerado', montarNotificacao({ periodo: 'manha', primeiroNome: 'Ana', limiteCentavos: 0, estado: 'zerado' }).body === 'Seu limite disponível hoje é R$ 0,00. Priorize a economia.')
  assert('manhã: projeção negativa', montarNotificacao({ periodo: 'manha', primeiroNome: 'Ana', limiteCentavos: 5000, estado: 'negativo' }).body === 'Atenção aos próximos compromissos. Evite novos gastos hoje.')
  const sem = montarNotificacao({ periodo: 'manha', primeiroNome: 'Ana', limiteCentavos: null, estado: null })
  assert('manhã sem cálculo válido: nenhum valor', !/R\$|\d/.test(sem.body), sem.body)
  assert('manhã com valor inválido: nenhum valor', !/R\$/.test(montarNotificacao({ periodo: 'manha', limiteCentavos: -5, estado: 'positivo' }).body))
  const n = montarNotificacao({ periodo: 'noite', primeiroNome: 'Ana' })
  assert('noite: título e texto', n.title === 'Boa noite, Ana! 🌙' && n.body === 'Já registrou seus gastos de hoje? Atualize suas finanças e planeje melhor o amanhã.')
  assert('noite: abre o registro de despesas', n.url === '/registrar' && n.tag === 'af-diario-noite')
  assert('sem nome: saudação neutra', montarNotificacao({ periodo: 'noite' }).title === 'Boa noite! 🌙')
  assert('estado do limite', estadoLimite({ limite: 10, previsaoNegativa: false }) === 'positivo' && estadoLimite({ limite: 0 }) === 'zerado' && estadoLimite({ limite: 10, previsaoNegativa: true }) === 'negativo')
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — financas compartilhadas e notificações')
if (falhas) process.exit(1)

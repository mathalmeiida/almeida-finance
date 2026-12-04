// Regras puras dos ambientes Almeida Família e Almeida Empresas (sem React nem
// Supabase). Valores em centavos. Reaproveita o motor de caixa do Almeida
// Empresas (src/lib/empresaFinanceiro.js) e a mesma regra de dias do limite
// diário da Home pessoal (diasPlanejamento em src/lib/utils.js).
import { resumoEmpresa, fluxoCaixa, emAberto, eventosRealizados, hojeLocal, rotuloCategoria } from './empresaFinanceiro.js'
import { diasPlanejamento } from './utils.js'

const num = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0)
const mesDe = iso => String(iso || '').slice(0, 7)

// Mesma regra de src/lib/utils.js → diasPlanejamento: conta hoje e exclui o dia
// da próxima receita; sem receita futura, vai até o último dia do mês.
export function diasAteProximaEntrada(hoje, dataProximaReceita = null) {
  const [a, m, d] = hoje.split('-').map(Number)
  return diasPlanejamento(new Date(a, m - 1, d, 12), dataProximaReceita)
}

// "Quanto podemos gastar hoje?" — mesma lógica da Home pessoal:
// saldo de hoje − contas a pagar até a próxima entrada (não antecipa receitas
// futuras), menos a reserva percentual, dividido pelos dias até a próxima entrada.
export function limiteHojeCompartilhado({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, reservaPct = 20, hoje = hojeLocal() } = {}) {
  const { saldo } = resumoEmpresa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje })
  const abertos = lancamentos.filter(l => emAberto(l) > 0 && l.vencimento)
  const proxima = abertos.filter(l => l.tipo === 'receita' && l.vencimento > hoje).sort((x, y) => x.vencimento.localeCompare(y.vencimento))[0]
  const dataProximaReceita = proxima?.vencimento || null
  const [a, m] = hoje.split('-').map(Number)
  const limiteData = dataProximaReceita || `${hoje.slice(0, 7)}-${String(new Date(a, m, 0).getDate() + 1).padStart(2, '0')}`
  // Atrasadas também contam: são compromissos ainda não pagos.
  const compromissos = abertos.filter(l => l.tipo === 'despesa' && l.vencimento < limiteData).reduce((s, l) => s + emAberto(l), 0)
  const saldoSeguro = Math.max(0, saldo - compromissos)
  const pct = Math.min(100, Math.max(0, Number(reservaPct) || 0))
  const reserva = Math.round(saldoSeguro * pct / 100)
  const livre = saldoSeguro - reserva
  const dias = diasAteProximaEntrada(hoje, dataProximaReceita)
  const limite = dias > 0 ? Math.floor(livre / dias) : 0
  const gastosHoje = eventosRealizados(lancamentos, movimentos).filter(e => e.tipo === 'despesa' && e.data === hoje).reduce((s, e) => s + e.valor, 0)
  const fluxo = fluxoCaixa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje, meses: 1 })[0]
  const projecaoNegativa = (fluxo?.saldoProjetado ?? saldo) < 0 || saldo - compromissos < 0
  return { saldo, compromissos, saldoSeguro, reserva, dias, limite, gastosHoje, disponivelHoje: Math.max(0, limite - gastosHoje), dataProximaReceita, projecaoNegativa }
}

// Converte o fluxo do ambiente no formato do CalendarioFinanceiroHome
// ({ ano, mes, dias: [{ dia, entradas, saidas, saldo, eventos }] }), em reais.
// Mesma convenção da Home: o saldo de hoje já inclui o que foi realizado até
// hoje; dias futuros recebem lançamentos realizados futuros e contas em aberto
// (atrasadas entram hoje).
export function horizonteCompartilhado({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, hoje = hojeLocal(), meses = 12, foraCaixa = [] } = {}) {
  let saldo = resumoEmpresa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje }).saldo
  const porData = new Map()
  const add = (k, tipo, valor, descricao, categoria) => {
    if (!(valor > 0)) return
    const lista = porData.get(k) || []
    lista.push({ tipo: tipo === 'receita' ? 'entrada' : 'saida', valor, descricao, categoria })
    porData.set(k, lista)
  }
  // Realizados até hoje já estão no saldo; só os de datas futuras entram.
  for (const e of eventosRealizados(lancamentos, movimentos)) if (e.data > hoje) add(e.data, e.tipo, e.valor, rotuloCategoria(e.categoria), e.categoria)
  // Contas em aberto: no vencimento; atrasadas ou de hoje entram hoje.
  for (const l of lancamentos) {
    const v = emAberto(l)
    if (v > 0 && l.vencimento) add(l.vencimento <= hoje ? hoje : l.vencimento, l.tipo, v, l.descricao, l.categoria)
  }
  const [ha, hm, hd] = hoje.split('-').map(Number)
  const resultado = []
  for (let i = 0; i < meses; i++) {
    const ref = new Date(ha, hm - 1 + i, 1)
    const ano = ref.getFullYear(), mes = ref.getMonth() + 1
    const total = new Date(ano, mes, 0).getDate()
    const dias = []
    let entradasMes = 0, saidasMes = 0
    const saldoIni = saldo
    for (let dia = 1; dia <= total; dia++) {
      const k = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
      const evs = (porData.get(k) || []).map(e => ({ ...e, valor: e.valor / 100 }))
      const entradas = evs.filter(e => e.tipo === 'entrada').reduce((s, e) => s + e.valor, 0)
      const saidas = evs.filter(e => e.tipo === 'saida').reduce((s, e) => s + e.valor, 0)
      if (k >= hoje) saldo += Math.round((entradas - saidas) * 100)
      entradasMes += entradas; saidasMes += saidas
      dias.push({ dia, entradas, saidas, saldo: saldo / 100, temEvento: evs.length > 0, eventos: evs, ehHoje: i === 0 && dia === hd })
    }
    resultado.push({ ano, mes, ehMesAtual: i === 0, saldoInicial: saldoIni / 100, entradas: entradasMes, saidas: saidasMes, saldoFinal: saldo / 100, dias })
  }
  // Itens pagos por integrantes (fora do caixa): aparecem no dia, sem alterar entradas, saídas nem saldo.
  for (const f of foraCaixa) {
    const mesRef = resultado.find(r => `${r.ano}-${String(r.mes).padStart(2, '0')}` === String(f.data).slice(0, 7))
    const dia = mesRef?.dias[Number(String(f.data).slice(8, 10)) - 1]
    if (!dia || !(f.valor_centavos > 0)) continue
    dia.eventos = [...dia.eventos, { tipo: f.tipo === 'receita' ? 'entrada' : 'saida', valor: f.valor_centavos / 100, descricao: f.descricao, categoria: 'compartilhado', foraCaixa: true }]
    dia.temEvento = true
  }
  return resultado
}

// Custo de vida: média mensal das despesas realizadas nos últimos N meses
// fechados (mês atual excluído para não subestimar), por categoria.
export function custoDeVida({ lancamentos = [], movimentos = [], hoje = hojeLocal(), meses = 3, ignorar = ['investimentos'] } = {}) {
  const [a, m] = hoje.split('-').map(Number)
  const chaves = Array.from({ length: meses }, (_, i) => { const d = new Date(a, m - 2 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const ev = eventosRealizados(lancamentos, movimentos).filter(e => e.tipo === 'despesa' && chaves.includes(mesDe(e.data)) && !ignorar.includes(e.categoria))
  const mesesComDados = new Set(ev.map(e => mesDe(e.data))).size
  if (!mesesComDados) return { mediaMensal: 0, mesesComDados: 0, categorias: [] }
  const mapa = new Map()
  for (const e of ev) mapa.set(e.categoria, (mapa.get(e.categoria) || 0) + e.valor)
  const categorias = [...mapa.entries()].map(([categoria, total]) => ({ categoria, nome: rotuloCategoria(categoria), media: Math.round(total / mesesComDados) })).sort((x, y) => y.media - x.media)
  return { mediaMensal: categorias.reduce((s, c) => s + c.media, 0), mesesComDados, categorias }
}

// "Posso comprar?": aplica a compra (à vista ou parcelada, 1ª parcela no mês
// atual) sobre o saldo projetado de cada mês e verifica se fica acima da reserva.
export function simularCompra({ fluxo = [], valorCentavos = 0, parcelas = 1, reservaCentavos = 0 } = {}) {
  const total = num(valorCentavos), n = Math.max(1, Math.min(48, Math.floor(Number(parcelas) || 1)))
  if (total <= 0 || !fluxo.length) return null
  const base = Math.floor(total / n), resto = total - base * n
  let acumulado = 0, piorSaldo = Infinity, mesCritico = null
  const meses = fluxo.map((f, i) => {
    if (i < n) acumulado += base + (i === 0 ? resto : 0)
    const saldo = f.saldoProjetado - acumulado
    if (saldo < piorSaldo) { piorSaldo = saldo; mesCritico = f.mes }
    return { mes: f.mes, saldoAntes: f.saldoProjetado, saldoDepois: saldo }
  })
  const pode = piorSaldo >= num(reservaCentavos)
  return { pode, parcela: base, parcelas: n, piorSaldo, mesCritico, meses, status: pode ? 'pode' : piorSaldo >= 0 ? 'atencao' : 'nao' }
}

// Simulação "E se...?": aplica variações mensais recorrentes sobre o fluxo.
export function simularCenario({ fluxo = [], receitaExtra = 0, despesaExtra = 0, variacaoReceitaPct = 0 } = {}) {
  let delta = 0
  return fluxo.map(f => {
    const receitasMes = f.entradasRealizadas + f.entradasPrevistas
    delta += num(receitaExtra) - num(despesaExtra) + Math.round(receitasMes * (Number(variacaoReceitaPct) || 0) / 100)
    return { mes: f.mes, original: f.saldoProjetado, simulado: f.saldoProjetado + delta }
  })
}

// Demonstrativo de resultados (DRE gerencial simplificado) do Almeida Empresas.
// Investimentos não entram no resultado (são aplicação de caixa).
export const GRUPOS_DRE = {
  impostos: ['impostos'],
  custos: ['fornecedores', 'operacionais'],
  proLabore: ['pro_labore'],
  naoOperacional: ['investimentos'],
}
export function demonstrativoResultados({ lancamentos = [], movimentos = [], mes } = {}) {
  const ev = eventosRealizados(lancamentos, movimentos).filter(e => mesDe(e.data) === mes)
  const soma = f => ev.reduce((s, e) => s + (f(e) ? e.valor : 0), 0)
  const em = lista => e => lista.includes(e.categoria)
  const receitaBruta = soma(e => e.tipo === 'receita')
  const impostos = soma(e => e.tipo === 'despesa' && em(GRUPOS_DRE.impostos)(e))
  const receitaLiquida = receitaBruta - impostos
  const custos = soma(e => e.tipo === 'despesa' && em(GRUPOS_DRE.custos)(e))
  const lucroBruto = receitaLiquida - custos
  const proLabore = soma(e => e.tipo === 'despesa' && em(GRUPOS_DRE.proLabore)(e))
  const investimentos = soma(e => e.tipo === 'despesa' && em(GRUPOS_DRE.naoOperacional)(e))
  const despesasOperacionais = soma(e => e.tipo === 'despesa') - impostos - custos - proLabore - investimentos
  const resultado = lucroBruto - despesasOperacionais - proLabore
  const margemLiquida = receitaBruta > 0 ? Math.round((resultado / receitaBruta) * 1000) / 10 : null
  return { mes, receitaBruta, impostos, receitaLiquida, custos, lucroBruto, despesasOperacionais, proLabore, resultado, margemLiquida, investimentos }
}

// Totais por categoria em um período (realizados) — usado nos cards de
// pró-labore, investimentos e cartões.
export function totalCategoria({ lancamentos = [], movimentos = [], categorias = [], mes = null, tipo = 'despesa' } = {}) {
  return eventosRealizados(lancamentos, movimentos).filter(e => e.tipo === tipo && categorias.includes(e.categoria) && (!mes || mesDe(e.data) === mes)).reduce((s, e) => s + e.valor, 0)
}
export function abertosCategoria(lancamentos = [], categorias = []) {
  return lancamentos.filter(l => emAberto(l) > 0 && categorias.includes(l.categoria)).sort((x, y) => String(x.vencimento).localeCompare(String(y.vencimento)))
}

// Parcelamento: gera N contas a pagar mensais (centavos distribuídos sem perda).
export function gerarParcelas({ descricao, valorCentavos, parcelas, primeiroVencimento, categoria }) {
  const n = Math.max(2, Math.min(48, Math.floor(Number(parcelas) || 2)))
  const total = num(valorCentavos)
  const base = Math.floor(total / n), resto = total - base * n
  const [a, m, d] = primeiroVencimento.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => {
    const ultimo = new Date(a, m - 1 + i + 1, 0).getDate()
    const ref = new Date(a, m - 1 + i, Math.min(d, ultimo))
    const venc = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`
    return { tipo: 'despesa', situacao: 'previsto', descricao: `${String(descricao).trim().slice(0, 150)} (${i + 1}/${n})`, valor_centavos: base + (i === 0 ? resto : 0), data: primeiroVencimento, vencimento: venc, categoria, parcela: i + 1, parcelas: n }
  })
}

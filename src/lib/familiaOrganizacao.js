// Almeida Família — regras puras de divisão proporcional, acertos, mesadas,
// fechamento do mês e avisos. Valores sempre em centavos inteiros: nenhuma
// operação cria ou perde centavos.
import { eventosRealizados, rotuloCategoria, mesAnterior, emAberto } from './empresaFinanceiro.js'

export const MODELOS_FINANCEIROS = {
  separadas: { id: 'separadas', nome: 'Contas separadas', descricao: 'Cada um cuida das próprias contas. A família só registra o que é dividido.', temCaixa: false },
  parcial: { id: 'parcial', nome: 'Parte compartilhada', descricao: 'Uma conta da família paga as despesas da casa. O resto fica com cada um.', temCaixa: true },
  tudo: { id: 'tudo', nome: 'Tudo compartilhado', descricao: 'Toda a renda e todas as despesas passam pela conta da família.', temCaixa: true },
}
export const modeloDe = id => MODELOS_FINANCEIROS[id] || MODELOS_FINANCEIROS.separadas

// Divide um valor proporcionalmente às rendas autorizadas (maiores restos).
// Empates no resto favorecem a ordem recebida. A soma é sempre exatamente o total.
export function dividirProporcional(totalCentavos, rendas = []) {
  const total = Math.round(Number(totalCentavos))
  const validas = rendas.filter(r => r?.user_id && Number(r.renda_centavos) > 0)
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('Valor inválido')
  if (!validas.length) throw new Error('Nenhuma renda autorizada para dividir')
  if (new Set(validas.map(r => r.user_id)).size !== validas.length) throw new Error('Integrante repetido')
  const soma = validas.reduce((s, r) => s + Number(r.renda_centavos), 0)
  const partes = validas.map((r, i) => { const exato = total * Number(r.renda_centavos) / soma; return { i, user_id: r.user_id, base: Math.floor(exato), resto: exato - Math.floor(exato) } })
  let falta = total - partes.reduce((s, p) => s + p.base, 0)
  for (const p of [...partes].sort((a, b) => b.resto - a.resto || a.i - b.i)) { if (falta <= 0) break; p.base++; falta-- }
  return partes.map(p => ({ user_id: p.user_id, valor_devido: p.base }))
}

// Saldo líquido entre cada par de integrantes, considerando só partes pendentes.
// É exatamente o que af_familia_quitar_acerto quita: todas as partes entre as duas pessoas.
// Pagamentos parciais em aberto (af_familia_acertos tipo 'parcial', não consolidados) abatem o saldo.
export function acertosPorPar(divisoes = [], historico = []) {
  const pares = new Map()
  for (const d of divisoes) {
    for (const p of d.family_split_participants || []) {
      if (p.pago || !p.participant_id || !d.paid_by || p.participant_id === d.paid_by) continue
      const [x, y] = [p.participant_id, d.paid_by].sort()
      const k = `${x}|${y}`
      const atual = pares.get(k) || { a: x, b: y, liquido: 0, partes: 0 }
      // liquido > 0: a deve para b
      atual.liquido += (p.participant_id === x ? 1 : -1) * (Number(p.valor_devido) || 0)
      atual.partes++
      pares.set(k, atual)
    }
  }
  for (const h of historico) {
    if (h.tipo !== 'parcial' || h.consolidado || !h.de_id || !h.para_id) continue
    const [x, y] = [h.de_id, h.para_id].sort()
    const k = `${x}|${y}`
    const atual = pares.get(k) || { a: x, b: y, liquido: 0, partes: 0, pago: 0 }
    atual.liquido += (h.de_id === x ? -1 : 1) * (Number(h.valor_centavos) || 0)
    atual.pago = (atual.pago || 0) + (Number(h.valor_centavos) || 0)
    pares.set(k, atual)
  }
  return [...pares.values()].map(({ a, b, liquido, partes, pago = 0 }) => liquido >= 0
    ? { de: a, para: b, valor: liquido, partes, pagoParcial: pago }
    : { de: b, para: a, valor: -liquido, partes, pagoParcial: pago })
    .sort((x, y) => y.valor - x.valor)
}
// Planejamento (Etapa 5): quanto cada integrante coloca por mês na conta da família para
// cobrir o custo de vida. Proporcional à renda quando todos autorizaram; senão, partes iguais.
export function contribuicaoSugerida(totalCentavos, membros = [], rendas = []) {
  const total = Math.max(0, Math.round(Number(totalCentavos) || 0))
  const ids = membros.map(m => m.user_id).filter(Boolean)
  if (!total || !ids.length) return { modo: 'igual', partes: [] }
  const autorizadas = rendas.filter(r => r.autorizada && Number(r.renda_centavos) > 0)
  if (ids.length > 1 && ids.every(id => autorizadas.some(r => r.user_id === id))) {
    return { modo: 'renda', partes: dividirProporcional(total, ids.map(id => autorizadas.find(r => r.user_id === id))) }
  }
  const base = Math.floor(total / ids.length), resto = total % ids.length
  return { modo: 'igual', partes: ids.map((user_id, i) => ({ user_id, valor_devido: base + (i < resto ? 1 : 0) })) }
}
export const meusAcertos = (acertos, uid) => acertos.filter(a => a.de === uid || a.para === uid)

// Mesma regra de public.af_familia_mesada_periodo.
export function periodoMesada(frequencia, iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  if (frequencia === 'semanal') {
    const dt = new Date(Date.UTC(a, m - 1, d))
    const dia = dt.getUTCDay() || 7
    dt.setUTCDate(dt.getUTCDate() + 4 - dia)
    const anoIso = dt.getUTCFullYear()
    const semana = Math.ceil(((dt - Date.UTC(anoIso, 0, 1)) / 86400000 + 1) / 7)
    return `${anoIso}-W${String(semana).padStart(2, '0')}`
  }
  const mes = `${a}-${String(m).padStart(2, '0')}`
  return frequencia === 'quinzenal' ? `${mes}-${d <= 15 ? 1 : 2}` : mes
}
export const mesadaPaga = (mesada, pagamentos = [], hoje) => pagamentos.some(p => p.mesada_id === mesada.id && p.periodo === periodoMesada(mesada.frequencia, hoje))

const mesDe = iso => String(iso || '').slice(0, 7)

// Fechamento do mês: o caixa da família e o que os integrantes pagaram do próprio bolso
// aparecem separados; nada é contado duas vezes.
export function fechamentoMes({ caixa = [], compartilhados = [], divisoes = [], mes, membros = [] } = {}) {
  const resumo = lista => {
    const ev = eventosRealizados(lista, []).filter(e => mesDe(e.data) === mes)
    const receitas = ev.filter(e => e.tipo === 'receita').reduce((s, e) => s + e.valor, 0)
    const despesas = ev.filter(e => e.tipo === 'despesa').reduce((s, e) => s + e.valor, 0)
    return { receitas, despesas, ev }
  }
  const atual = resumo(caixa), anterior = (() => { const m = mesAnterior(mes); const ev = eventosRealizados(caixa, []).filter(e => mesDe(e.data) === m); return ev.filter(e => e.tipo === 'despesa').reduce((s, e) => s + e.valor, 0) })()
  const cats = new Map()
  for (const e of atual.ev) if (e.tipo === 'despesa') cats.set(e.categoria, (cats.get(e.categoria) || 0) + e.valor)
  // Compartilhados: data efetiva (vencimento da parcela ou data do item). Previstos também entram no mês.
  const doMes = compartilhados.filter(l => l.tipo === 'despesa' && mesDe(l.data) === mes)
  const pagoPorIntegrante = doMes.reduce((s, l) => s + (Number(l.valor_centavos) || 0), 0)
  const divMes = divisoes.filter(d => mesDe(d.criado_em) === mes)
  const totalDividido = divMes.reduce((s, d) => s + (Number(d.valor_total) || 0), 0)
  const pendente = divMes.reduce((s, d) => s + (d.family_split_participants || []).filter(p => !p.pago && p.participant_id !== d.paid_by).reduce((a, p) => a + (Number(p.valor_devido) || 0), 0), 0)
  const porIntegrante = membros.map(m => {
    const pagou = doMes.filter(l => l.criado_por === m.user_id).reduce((s, l) => s + l.valor_centavos, 0) + divMes.filter(d => d.paid_by === m.user_id).reduce((s, d) => s + d.valor_total, 0)
    const parte = divMes.reduce((s, d) => s + (d.family_split_participants || []).filter(p => p.participant_id === m.user_id).reduce((a, p) => a + p.valor_devido, 0), 0)
    return { user_id: m.user_id, nome: m.user?.nome_completo || 'Integrante', pagou, parte }
  }).filter(x => x.pagou || x.parte)
  return {
    mes, receitasCaixa: atual.receitas, despesasCaixa: atual.despesas, resultadoCaixa: atual.receitas - atual.despesas,
    despesasAnterior: anterior, variacaoDespesas: atual.despesas - anterior,
    pagoPorIntegrante, totalDividido, pendenteDivisoes: pendente,
    topCategorias: [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([categoria, total]) => ({ categoria, nome: rotuloCategoria(categoria), total })),
    porIntegrante,
    vazio: !atual.ev.length && !doMes.length && !divMes.length,
  }
}

// Avisos da família (mostrados na Home, em linguagem simples). Mais urgentes primeiro.
const brl = c => ((Number(c) || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export function avisosFamilia({ hoje, uid, caixa = [], compartilhados = [], acertos = [], compras = [], mesadas = [], pagamentosMesada = [], metas = [], limite = null, nomes = {}, moeda = brl } = {}) {
  const lista = []
  const nome = id => nomes[id] || 'outra pessoa'
  const vencidas = caixa.filter(l => l.tipo === 'despesa' && emAberto(l) > 0 && l.vencimento && l.vencimento < hoje)
  if (vencidas.length) lista.push({ id: 'vencidas', nivel: 'alto', texto: `${vencidas.length} conta(s) da família vencida(s) e ainda não paga(s).` })
  const hojeVence = caixa.filter(l => l.tipo === 'despesa' && emAberto(l) > 0 && l.vencimento === hoje)
  if (hojeVence.length) lista.push({ id: 'hoje', nivel: 'medio', texto: `${hojeVence.length} conta(s) da família vence(m) hoje.` })
  if (limite?.projecaoNegativa) lista.push({ id: 'negativo', nivel: 'alto', texto: 'O dinheiro da família não cobre as próximas contas. Evitem novos gastos.' })
  const parcelas = compartilhados.filter(l => l.situacao === 'previsto' && l.data < hoje)
  if (parcelas.length) lista.push({ id: 'parcelas', nivel: 'medio', texto: `${parcelas.length} item(ns) pago(s) por integrantes ainda sem pagamento confirmado.` })
  for (const a of acertos) {
    if (!(a.valor > 0)) continue
    if (a.de === uid) lista.push({ id: `deve-${a.para}`, nivel: 'medio', texto: `Você deve ${moeda(a.valor)} para ${nome(a.para)}.` })
    else if (a.para === uid) lista.push({ id: `recebe-${a.de}`, nivel: 'baixo', texto: `${nome(a.de)} deve ${moeda(a.valor)} para você.` })
  }
  const pendentesMesada = mesadas.filter(m => m.ativa && !mesadaPaga(m, pagamentosMesada, hoje))
  if (pendentesMesada.length) lista.push({ id: 'mesadas', nivel: 'baixo', texto: `${pendentesMesada.length} mesada(s) ainda não paga(s) neste período.` })
  const faltando = compras.filter(c => !c.comprado)
  if (faltando.length) lista.push({ id: 'compras', nivel: 'baixo', texto: `${faltando.length} item(ns) na lista de compras.` })
  for (const m of metas) if (!m.concluida && m.data_alvo && m.data_alvo >= hoje && m.data_alvo <= somarDias(hoje, 30)) lista.push({ id: `meta-${m.id}`, nivel: 'baixo', texto: `A meta "${m.nome}" termina em menos de 30 dias e está em ${Math.round(m.progresso || 0)}%.` })
  const ordem = { alto: 0, medio: 1, baixo: 2 }
  return lista.sort((x, y) => ordem[x.nivel] - ordem[y.nivel])
}
function somarDias(iso, n) { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d + n).toLocaleDateString('sv-SE') }

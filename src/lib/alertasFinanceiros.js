// Regras dos alertas financeiros: funções puras (sem hooks, sem rede).
// Usam apenas campos que existem no banco/hook de dados:
//   metas: nome, valor_desejado, valor_atual, prazo, criado_em
//   parcelamentos (enriquecidos por useParcelamentos): descricao, ativo, parcelasRestantes
//   despesas: data, pago_em (pago_em = antecipada; despesa com data passada já é considerada paga)
// O hook useAlertasFinanceiros só reúne os dados e chama gerarAlertas.

const ORDEM = { critico: 0, atencao: 1, info: 2, sucesso: 3 }
const DIA_MS = 86400000

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const diaUTC = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`)

export function diasEntre(deISO, ateISO) {
  const a = diaUTC(deISO); const b = diaUTC(ateISO)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  return Math.round((b - a) / DIA_MS)
}

export function mesesDeReserva(reservaAtual, custoMensal) {
  const reserva = num(reservaAtual); const custo = num(custoMensal)
  if (!(custo > 0)) return null
  return reserva / custo
}

// Meta em risco: já passou de 25% do prazo e o progresso está abaixo de metade do tempo decorrido.
export function metaEmRisco(meta, hojeISO) {
  const alvo = num(meta?.valor_desejado)
  if (!(alvo > 0) || !meta?.prazo) return false
  if (num(meta.valor_atual) >= alvo) return false
  const inicio = String(meta.criado_em || '').slice(0, 10)
  const total = diasEntre(inicio, meta.prazo)
  const passados = diasEntre(inicio, hojeISO)
  if (total === null || passados === null || total <= 0) return false
  if (passados >= total) return true // prazo vencido e meta não atingida
  const pctTempo = (passados / total) * 100
  const pctProgresso = (num(meta.valor_atual) / alvo) * 100
  return pctTempo > 25 && pctProgresso < pctTempo * 0.5
}

export function gerarAlertas({
  hojeISO,
  reservaAtual = 0,
  custoBaseReserva = null,  // despesas essenciais do mês (mesma base do card de Metas)
  custoMes = null,          // { total, temDados }
  mediaCusto = null,        // { media } dos meses anteriores com dados
  metas = [],
  parcelamentos = [],
  cartoesUso = [],          // [{ id, nome, limite, comprometido }]
  contasProximas = [],      // [{ descricao, data, valor }] nos próximos 7 dias, ainda não pagas
} = {}) {
  const r = []

  if (contasProximas.length > 0) {
    r.push({
      id: 'contas-proximas', tipo: 'atencao', icone: '⏰', cor: '#f59e0b',
      titulo: contasProximas.length === 1 ? '1 conta vence nos próximos 7 dias' : `${contasProximas.length} contas vencem nos próximos 7 dias`,
      descricao: 'Separe o dinheiro para não atrasar.',
      acao: { texto: 'Ver despesas', link: '/despesas' },
    })
  }

  for (const c of cartoesUso) {
    const limite = num(c.limite)
    if (!(limite > 0)) continue
    const pct = Math.round((num(c.comprometido) / limite) * 100)
    if (pct > 80) {
      r.push({
        id: `cartao-limite-${c.id}`, tipo: pct >= 100 ? 'critico' : 'atencao', icone: '💳', cor: pct >= 100 ? '#ef4444' : '#f59e0b',
        titulo: `${c.nome}: ${pct}% do limite em uso`,
        descricao: 'Evite novas compras neste cartão até a fatura baixar.',
        acao: { texto: 'Ver cartões', link: '/cartoes' },
      })
    }
  }

  // Reserva de emergência: só avisa quando dá para medir. A base é a mesma do card
  // de Metas (despesas essenciais) quando informada; senão, o custo total do mês.
  const baseReserva = custoBaseReserva != null ? num(custoBaseReserva) : (custoMes?.temDados ? custoMes.total : 0)
  const meses = mesesDeReserva(reservaAtual, baseReserva)
  if (meses !== null) {
    if (num(reservaAtual) <= 0) {
      r.push({
        id: 'sem-reserva', tipo: 'atencao', icone: '⚠', cor: '#f59e0b',
        titulo: 'Você ainda não tem reserva de emergência',
        descricao: 'Comece guardando um pouco todo mês para imprevistos.',
        acao: { texto: 'Informar reserva', link: '/metas#reserva-emergencia' },
      })
    } else if (meses < 1) {
      r.push({
        id: 'reserva-baixa', tipo: 'atencao', icone: '🛡', cor: '#f59e0b',
        titulo: 'Sua reserva cobre menos de 1 mês de gastos',
        descricao: `Hoje ela cobre cerca de ${meses.toFixed(1).replace('.', ',')} mês. O ideal é de 3 a 6 meses.`,
        acao: { texto: 'Ver reserva', link: '/metas#reserva-emergencia' },
      })
    }
  }

  const media = num(mediaCusto?.media)
  if (custoMes?.temDados && media > 0 && num(custoMes.total) > media * 1.2) {
    const pct = Math.round(((num(custoMes.total) - media) / media) * 100)
    r.push({
      id: 'gastos-acima-media', tipo: 'info', icone: '📊', cor: '#3b82f6',
      titulo: `Seus gastos do mês estão ${pct}% acima da média`,
      descricao: 'Compare com os meses anteriores para ver onde pesou.',
      acao: { texto: 'Ver custo de vida', link: '/custo-de-vida' },
    })
  }

  for (const m of metas.filter(x => metaEmRisco(x, hojeISO)).slice(0, 2)) {
    r.push({
      id: `meta-risco-${m.id}`, tipo: 'info', icone: '🎯', cor: '#3b82f6',
      titulo: `A meta "${m.nome}" está atrasada`,
      descricao: 'O valor guardado está abaixo do esperado para o prazo.',
      acao: { texto: 'Ver metas', link: '/metas' },
    })
  }

  for (const p of parcelamentos.filter(x => x.ativo && x.parcelasRestantes > 0 && x.parcelasRestantes <= 3).slice(0, 2)) {
    r.push({
      id: `parcelamento-fim-${p.id}`, tipo: 'sucesso', icone: '🎉', cor: '#10b981',
      titulo: `${p.descricao}: ${p.parcelasRestantes === 1 ? 'falta 1 parcela' : `faltam ${p.parcelasRestantes} parcelas`}`,
      descricao: 'Você está quase quitando.',
      acao: { texto: 'Ver despesas', link: '/despesas' },
    })
  }

  return r.sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo])
}

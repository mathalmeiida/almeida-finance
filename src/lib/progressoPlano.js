// Progresso dos objetivos do Plano Financeiro (funções puras, testadas em
// tests/consultoria.test.mjs). Usa as MESMAS fontes das outras telas:
// reserva = perfis.reserva_atual (Home), renda e gastos do mês = motor do
// Custo de vida, metas = tabela metas + investimentos vinculados.

export const TIPOS_OBJETIVO = {
  reserva:         { label: 'Reserva de emergência',      sentido: 'acumular', precisaAlvo: false, precisaVinculo: false },
  meta:            { label: 'Meta do aplicativo',          sentido: 'acumular', precisaAlvo: false, precisaVinculo: true },
  investimento:    { label: 'Patrimônio investido',        sentido: 'acumular', precisaAlvo: true,  precisaVinculo: false },
  renda_mes:       { label: 'Renda do mês',                sentido: 'acumular', precisaAlvo: true,  precisaVinculo: false },
  gastos_mes:      { label: 'Limite de gastos do mês',     sentido: 'limite',   precisaAlvo: true,  precisaVinculo: false },
  gasto_categoria: { label: 'Limite de gasto por categoria', sentido: 'limite', precisaAlvo: true,  precisaVinculo: true },
  tarefa:          { label: 'Tarefa',                      sentido: 'manual',   precisaAlvo: false, precisaVinculo: false },
}

export const SITUACOES = {
  concluido:  { label: 'Concluído',          classe: 'bg-emerald-50 text-emerald-700' },
  em_dia:     { label: 'Dentro do limite',   classe: 'bg-emerald-50 text-emerald-700' },
  andamento:  { label: 'Em andamento',       classe: 'bg-marca-100 text-marca' },
  pendente:   { label: 'Pendente',           classe: 'bg-gray-100 text-gray-700' },
  atencao:    { label: 'Acima do limite',    classe: 'bg-red-50 text-red-700' },
  atrasado:   { label: 'Prazo vencido',      classe: 'bg-amber-50 text-amber-700' },
  sem_dados:  { label: 'Sem dados',          classe: 'bg-gray-100 text-gray-500' },
}

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const pct = (a, b) => (b > 0 ? Math.max(0, Math.round((a / b) * 100)) : null)

export function calcularObjetivo(obj, dados = {}) {
  const tipo = TIPOS_OBJETIVO[obj?.tipo]
  if (!tipo) return { situacao: 'sem_dados', percentual: null, atual: null, alvo: null, texto: 'Tipo de objetivo desconhecido' }
  const hoje = dados.hoje || new Date().toISOString().slice(0, 10)
  const vencido = !!obj.prazo && String(obj.prazo).slice(0, 10) < hoje
  let atual = null, alvo = obj.valor_alvo != null ? num(obj.valor_alvo) : null, texto = ''

  if (tipo.sentido === 'manual') {
    if (obj.concluido_em) return { situacao: 'concluido', percentual: 100, atual: null, alvo: null, texto: 'Você marcou como concluída' }
    return { situacao: vencido ? 'atrasado' : 'pendente', percentual: 0, atual: null, alvo: null, texto: vencido ? 'Prazo vencido' : 'Aguardando sua conclusão' }
  }

  switch (obj.tipo) {
    case 'reserva':
      atual = num(dados.reservaAtual)
      if (alvo == null && num(dados.metaReserva) > 0) alvo = num(dados.metaReserva)
      break
    case 'meta': {
      const meta = (dados.metas || []).find(m => String(m.id) === String(obj.vinculo_id))
      if (!meta) return { situacao: 'sem_dados', percentual: null, atual: null, alvo, texto: 'A meta vinculada não foi encontrada no aplicativo' }
      atual = num(meta.valor_atual) + num(dados.vinculadoMeta?.(meta.id))
      if (alvo == null) alvo = num(meta.valor_desejado)
      texto = meta.nome
      break
    }
    case 'investimento': atual = num(dados.totalInvestido); break
    case 'renda_mes': atual = num(dados.rendaMes); break
    case 'gastos_mes': atual = num(dados.gastosMes); break
    case 'gasto_categoria': atual = num(dados.gastosPorCategoria?.[obj.vinculo_id]); break
    default: break
  }

  if (!(alvo > 0)) return { situacao: 'sem_dados', percentual: null, atual, alvo: null, texto: texto || 'Valor de referência não definido' }
  const percentual = pct(atual, alvo)

  if (tipo.sentido === 'limite') {
    const dentro = atual <= alvo
    return { situacao: dentro ? 'em_dia' : 'atencao', percentual, atual, alvo, restante: alvo - atual, texto: texto || (dentro ? 'Dentro do limite combinado' : 'Acima do limite combinado') }
  }
  if (atual >= alvo) return { situacao: 'concluido', percentual: 100, atual, alvo, restante: 0, texto: texto || 'Objetivo alcançado' }
  return { situacao: vencido ? 'atrasado' : (atual > 0 ? 'andamento' : 'pendente'), percentual, atual, alvo, restante: alvo - atual, texto }
}

// Resumo do plano: quantos objetivos estão cumpridos (concluídos ou dentro do limite).
export function resumirPlano(objetivos = [], dados = {}) {
  const itens = objetivos.map(o => ({ objetivo: o, progresso: calcularObjetivo(o, dados) }))
  const cumpridos = itens.filter(i => ['concluido', 'em_dia'].includes(i.progresso.situacao)).length
  const atencao = itens.filter(i => ['atencao', 'atrasado'].includes(i.progresso.situacao)).length
  const tarefasPendentes = itens.filter(i => i.objetivo.tipo === 'tarefa' && !i.objetivo.concluido_em).length
  return {
    itens, total: itens.length, cumpridos, atencao, tarefasPendentes,
    percentual: itens.length ? Math.round((cumpridos / itens.length) * 100) : 0,
  }
}

// Próxima ação sugerida: tarefa pendente de maior prioridade e prazo mais próximo.
const PESO = { alta: 0, media: 1, baixa: 2 }
export function proximasAcoes(objetivos = [], limite = 3) {
  return objetivos
    .filter(o => o.tipo === 'tarefa' && !o.concluido_em)
    .sort((a, b) => (PESO[a.prioridade] ?? 1) - (PESO[b.prioridade] ?? 1)
      || String(a.prazo || '9999').localeCompare(String(b.prazo || '9999'))
      || (a.ordem || 0) - (b.ordem || 0))
    .slice(0, limite)
}

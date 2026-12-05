// Mini CRM da Consultoria: etapa de cada interessado derivada dos dados reais
// (status do interesse, agendamentos e planos financeiros). Não cria estados
// novos no banco: "Em acompanhamento" = cliente com plano ativo ou atendimento
// já realizado e relacionamento em aberto.
import { STATUS_ATIVOS, inicioAgendamento } from './consultoria.js'

export const ETAPAS_CRM = [
  { id: 'novo', label: 'Novos interessados' },
  { id: 'contatado', label: 'Contatados' },
  { id: 'agendado', label: 'Agendados' },
  { id: 'acompanhamento', label: 'Em acompanhamento' },
  { id: 'concluido', label: 'Concluídos' },
  { id: 'cancelado', label: 'Cancelados' },
]

export function montarLinhasCRM({ interesses = [], agendamentos = [], planos = [], usuarios = [], agora = Date.now() }) {
  const usuarioPorId = new Map(usuarios.map(u => [u.id, u]))
  const planoAtivo = new Set(planos.filter(p => p.status === 'ativo').map(p => p.cliente_id))
  const revisao = new Map(planos.filter(p => p.status === 'ativo' && p.data_fim).map(p => [p.cliente_id, p.data_fim]))
  return interesses.map(i => {
    const ags = agendamentos.filter(a => (i.usuario_id && a.cliente_id === i.usuario_id) || a.interesse_id === i.id)
    const futuros = ags
      .filter(a => STATUS_ATIVOS.includes(a.status) && (inicioAgendamento(a)?.getTime() || 0) >= agora - 3600000)
      .sort((a, b) => (inicioAgendamento(a)?.getTime() || 0) - (inicioAgendamento(b)?.getTime() || 0))
    const realizados = ags.filter(a => a.status === 'concluido')
    let etapa = i.status
    if (i.status !== 'cancelado' && i.status !== 'concluido') {
      if ((i.usuario_id && planoAtivo.has(i.usuario_id)) || (realizados.length && !futuros.length)) etapa = 'acompanhamento'
      else if (futuros.length) etapa = 'agendado'
    }
    const u = usuarioPorId.get(i.usuario_id)
    return {
      ...i,
      etapa,
      email: u?.email || null,
      usuario: u || null,
      proximoAtendimento: futuros[0] || null,
      atendimentos: realizados.length,
      proximaRevisao: i.usuario_id ? revisao.get(i.usuario_id) || null : null,
    }
  })
}

export function contarEtapas(linhas) {
  const c = Object.fromEntries(ETAPAS_CRM.map(e => [e.id, 0]))
  for (const l of linhas) if (c[l.etapa] != null) c[l.etapa]++
  return c
}

export function filtrarLinhasCRM(linhas, { busca = '', etapa = 'todos', periodoDias = null, agora = Date.now() } = {}) {
  const t = busca.trim().toLocaleLowerCase('pt-BR')
  const desde = periodoDias ? agora - periodoDias * 86400000 : null
  return linhas.filter(l => (etapa === 'todos' || l.etapa === etapa)
    && (!t || `${l.nome || ''} ${l.email || ''}`.toLocaleLowerCase('pt-BR').includes(t))
    && (!desde || Date.parse(l.criado_em || '') >= desde))
}

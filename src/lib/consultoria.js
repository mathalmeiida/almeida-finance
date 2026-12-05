// Regras e textos da Almeida Consultoria (funções puras, testadas em
// tests/consultoria.test.mjs). O horário gravado é sempre o de Brasília.

export const OBJETIVOS = [
  { value: 'organizacao_financeira', label: 'Organização financeira', descricao: 'Receitas, despesas e controle do mês' },
  { value: 'sair_dividas', label: 'Sair das dívidas', descricao: 'Plano para quitar dívidas e recuperar o fôlego' },
  { value: 'planejamento_investimentos', label: 'Planejamento de investimentos', descricao: 'Objetivos, prazos e diversificação' },
  { value: 'planejamento_familiar', label: 'Planejamento familiar', descricao: 'Finanças da casa e objetivos em família' },
  { value: 'gestao_empresarial', label: 'Gestão financeira empresarial', descricao: 'Fluxo de caixa, custos e pró-labore' },
  { value: 'outros', label: 'Outros assuntos', descricao: 'Um tema financeiro específico' },
]
export const ROTULO_OBJETIVO = Object.fromEntries(OBJETIVOS.map(o => [o.value, o.label]))

export const STATUS_AGENDAMENTO = {
  pendente:     { label: 'Aguardando confirmação', classe: 'bg-amber-50 text-amber-700' },
  confirmado:   { label: 'Confirmada',             classe: 'bg-emerald-50 text-emerald-700' },
  em_andamento: { label: 'Em andamento',           classe: 'bg-marca-100 text-marca' },
  concluido:    { label: 'Concluída',              classe: 'bg-gray-100 text-gray-700' },
  cancelado:    { label: 'Cancelada',              classe: 'bg-red-50 text-red-700' },
  reagendado:   { label: 'Reagendada',             classe: 'bg-gray-100 text-gray-500' },
}
export const STATUS_ATIVOS = ['pendente', 'confirmado', 'em_andamento']

// Janelas da sala de vídeo (as mesmas da Edge Function criar-sala-video).
export const SALA_ANTES_CONSULTOR_MIN = 30
export const SALA_ANTES_CLIENTE_MIN = 15
export const SALA_DEPOIS_MIN = 60

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function inicioAgendamento(ag) {
  if (!ag?.data || !ag?.horario) return null
  const h = String(ag.horario).slice(0, 5)
  const d = new Date(`${ag.data}T${h}:00-03:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function fimAgendamento(ag) {
  const ini = inicioAgendamento(ag)
  return ini ? new Date(ini.getTime() + (Number(ag.duracao_minutos) || 60) * 60000) : null
}

export function formatarHora(h) { return h ? String(h).slice(0, 5) : '' }

export function formatarDataCurta(iso) {
  if (!iso) return ''
  const [a, m, d] = String(iso).slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function formatarDataLonga(iso) {
  if (!iso) return ''
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d, 12))
  return `${DIAS[dt.getUTCDay()]}, ${d} de ${MESES[m - 1]}`
}

export function formatarDiaSemanaCurto(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return DIAS[new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay()].slice(0, 3)
}

export function formatarDataHora(isoTs) {
  if (!isoTs) return ''
  return new Date(isoTs).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

// Texto relativo curto: "agora", "em 20 min", "em 3 h", "amanhã", "em 4 dias".
export function tempoAte(inicio, agora = new Date()) {
  if (!inicio) return ''
  const min = Math.round((inicio.getTime() - agora.getTime()) / 60000)
  if (min <= 0) return 'agora'
  if (min < 60) return `em ${min} min`
  if (min < 24 * 60) return `em ${Math.round(min / 60)} h`
  const dias = Math.round(min / (24 * 60))
  return dias === 1 ? 'amanhã' : `em ${dias} dias`
}

// Ativos ainda por acontecer (ou acontecendo), histórico e o próximo.
export function separarAgendamentos(lista = [], agora = new Date()) {
  const ativos = [], historico = []
  for (const ag of lista) {
    const fim = fimAgendamento(ag)
    if (STATUS_ATIVOS.includes(ag.status) && fim && fim.getTime() + SALA_DEPOIS_MIN * 60000 >= agora.getTime()) ativos.push(ag)
    else if (ag.status !== 'reagendado') historico.push(ag)
  }
  const porInicio = (a, b) => (inicioAgendamento(a)?.getTime() || 0) - (inicioAgendamento(b)?.getTime() || 0)
  ativos.sort(porInicio)
  historico.sort((a, b) => -porInicio(a, b))
  return { proximo: ativos[0] || null, ativos, historico }
}

// Pode cancelar ou reagendar: pendente/confirmado e ainda não começou.
export function podeAlterar(ag, agora = new Date()) {
  const ini = inicioAgendamento(ag)
  return ['pendente', 'confirmado'].includes(ag?.status) && !!ini && ini.getTime() > agora.getTime()
}

// Situação da sala para o botão "Entrar". O servidor confere de novo.
export function situacaoSala(ag, agora = new Date(), { ehAdmin = false } = {}) {
  if (!ag || !['confirmado', 'em_andamento'].includes(ag.status)) {
    return { podeEntrar: false, motivo: ag?.status === 'pendente' ? 'Aguardando confirmação do consultor' : '' }
  }
  const ini = inicioAgendamento(ag), fim = fimAgendamento(ag)
  if (!ini || !fim) return { podeEntrar: false, motivo: '' }
  const abre = new Date(ini.getTime() - (ehAdmin ? SALA_ANTES_CONSULTOR_MIN : SALA_ANTES_CLIENTE_MIN) * 60000)
  if (agora < abre) {
    const hora = abre.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const dia = abre.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
    const quando = dia === diaISO(0, agora) ? `hoje às ${hora}` : `em ${formatarDataCurta(dia).slice(0, 5)} às ${hora}`
    return { podeEntrar: false, abreEm: abre, motivo: `A sala abre ${quando}` }
  }
  if (agora.getTime() > fim.getTime() + SALA_DEPOIS_MIN * 60000) return { podeEntrar: false, motivo: 'O horário deste atendimento terminou' }
  if (!ehAdmin && !ag.sala_video_url && ag.status !== 'em_andamento') return { podeEntrar: false, aguardando: true, motivo: 'Aguardando o consultor abrir a sala' }
  return { podeEntrar: true, motivo: '' }
}

// Agrupa horários livres (RPC af_cons_horarios_livres) por data.
export function agruparHorarios(linhas = []) {
  const mapa = new Map()
  for (const l of linhas) {
    const data = String(l.data).slice(0, 10)
    if (!mapa.has(data)) mapa.set(data, [])
    mapa.get(data).push(String(l.horario).slice(0, 5))
  }
  return [...mapa.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([data, horarios]) => ({ data, horarios: horarios.sort() }))
}

// URL do iframe da videochamada: só salas do Daily (https), token em parâmetro.
export function urlSalaComToken(url, token) {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.daily.co')) return null
    u.searchParams.set('t', token)
    return u.toString()
  } catch { return null }
}

// Data de hoje (Brasília) somada de N dias, em ISO.
export function diaISO(n = 0, agora = new Date()) {
  return new Date(agora.getTime() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

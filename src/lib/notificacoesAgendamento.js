import { supabase } from './supabase'

/**
 * Envia notificação de agendamento via sistema existente de push
 * Reutiliza a tabela push_notifications e service worker
 */

const TITULOS = {
  confirmacao: '✅ Consultoria confirmada',
  lembrete_24h: '📅 Consultoria amanhã',
  lembrete_15min: '⏰ Consultoria em 15 minutos',
  disponivel: '🎥 Sua consultoria está disponível',
  cancelamento: '❌ Consultoria cancelada',
  reagendamento: '📆 Consultoria reagendada',
  novo_plano: '🎯 Novo Plano Financeiro disponível',
}

/**
 * Cria notificação para o cliente
 */
export async function notificarCliente({ clienteId, tipo, agendamento }) {
  if (!clienteId || !tipo || !agendamento) return

  const titulo = TITULOS[tipo] || 'Almeida Consultoria'
  const mensagem = construirMensagem(tipo, agendamento)

  try {
    // Insere notificação na tabela existente
    const { error } = await supabase
      .from('push_notifications')
      .insert({
        usuario_id: clienteId,
        titulo,
        mensagem,
        tipo: 'consultoria',
        dados: {
          agendamento_id: agendamento.id,
          tipo,
          rota: '/consultoria/agendar',
        },
        enviado: false,
      })

    if (error) throw error

    // O service worker existente já processa a fila automaticamente
    console.log(`[Notificação] ${tipo} enviada para ${clienteId}`)
  } catch (err) {
    console.error(`[Notificação] Erro ao enviar ${tipo}:`, err)
  }
}

/**
 * Constrói mensagem da notificação baseada no tipo
 */
function construirMensagem(tipo, agendamento) {
  const data = formatarData(agendamento.data)
  const hora = formatarHora(agendamento.horario)

  switch (tipo) {
    case 'confirmacao':
      return `Sua consultoria foi confirmada para ${data} às ${hora}`

    case 'lembrete_24h':
      return `Lembre-se: consultoria amanhã às ${hora}`

    case 'lembrete_15min':
      return `Sua consultoria começa em 15 minutos. Prepare-se!`

    case 'disponivel':
      return `Sua consultoria está pronta. Toque para entrar`

    case 'cancelamento':
      return agendamento.motivo_cancelamento
        ? `Consultoria de ${data} cancelada: ${agendamento.motivo_cancelamento}`
        : `Consultoria de ${data} cancelada`

    case 'reagendamento':
      return `Consultoria reagendada para ${data} às ${hora}`

    case 'novo_plano':
      return agendamento.titulo || 'Seu consultor criou um plano financeiro personalizado para você'

    default:
      return 'Você tem uma atualização sobre sua consultoria'
  }
}

/**
 * Agenda lembretes automáticos para um agendamento
 * Será chamado quando admin confirmar o agendamento
 */
export async function agendarLembretes(agendamento) {
  if (!agendamento?.cliente_id || !agendamento?.data || !agendamento?.horario) return

  // Calcula timestamps dos lembretes
  const dataHora = new Date(`${agendamento.data}T${agendamento.horario}`)
  const agora = new Date()

  // 24 horas antes
  const lembrete24h = new Date(dataHora.getTime() - 24 * 60 * 60 * 1000)
  if (lembrete24h > agora) {
    await agendarNotificacao({
      clienteId: agendamento.cliente_id,
      tipo: 'lembrete_24h',
      agendamento,
      enviarEm: lembrete24h,
    })
  }

  // 15 minutos antes
  const lembrete15min = new Date(dataHora.getTime() - 15 * 60 * 1000)
  if (lembrete15min > agora) {
    await agendarNotificacao({
      clienteId: agendamento.cliente_id,
      tipo: 'lembrete_15min',
      agendamento,
      enviarEm: lembrete15min,
    })
  }
}

/**
 * Agenda notificação para envio futuro
 * Na prática, o service worker verifica periodicamente e envia no horário
 */
async function agendarNotificacao({ clienteId, tipo, agendamento, enviarEm }) {
  try {
    const { error } = await supabase
      .from('push_notifications')
      .insert({
        usuario_id: clienteId,
        titulo: TITULOS[tipo],
        mensagem: construirMensagem(tipo, agendamento),
        tipo: 'consultoria',
        dados: {
          agendamento_id: agendamento.id,
          tipo,
          rota: '/consultoria/agendar',
        },
        enviado: false,
        agendar_para: enviarEm.toISOString(),
      })

    if (error) throw error
  } catch (err) {
    console.error(`[Notificação] Erro ao agendar ${tipo}:`, err)
  }
}

/**
 * Cancela lembretes pendentes de um agendamento
 */
export async function cancelarLembretes(agendamentoId) {
  if (!agendamentoId) return

  try {
    // Remove notificações não enviadas deste agendamento
    await supabase
      .from('push_notifications')
      .delete()
      .eq('dados->>agendamento_id', agendamentoId)
      .eq('enviado', false)
  } catch (err) {
    console.error('[Notificação] Erro ao cancelar lembretes:', err)
  }
}

// Helpers
function formatarData(data) {
  if (!data) return ''
  const [ano, mes, dia] = data.split('-')
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  return `${dia}/${meses[parseInt(mes) - 1]}`
}

function formatarHora(hora) {
  if (!hora) return ''
  return hora.substring(0, 5)
}

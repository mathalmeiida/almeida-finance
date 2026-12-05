import { supabase } from './supabase'

// Notificações da Almeida Consultoria (tabela consultoria_notificacoes).
// Quem cria as notificações é o banco (triggers em agendamentos, planos e
// objetivos): confirmação, lembretes de 24h e 15 min, sala aberta, cancelamento,
// reagendamento, atendimento concluído e plano publicado. O app só lê e marca
// como lidas. O envio por push é feito pela Edge Function push-consultoria.

export const ICONE_NOTIFICACAO = {
  solicitacao_recebida: 'calendario', novo_agendamento: 'calendario', confirmacao: 'confirmado',
  reagendamento: 'calendario', cancelamento: 'cancelado', lembrete_24h: 'relogio', lembrete_15min: 'relogio',
  sala_aberta: 'video', atendimento_concluido: 'confirmado', novo_plano: 'plano', tarefa_concluida: 'confirmado',
}

export async function listarNotificacoes(limite = 40) {
  const { data, error } = await supabase
    .from('consultoria_notificacoes')
    .select('id, tipo, titulo, mensagem, rota, agendamento_id, plano_id, enviar_em, lida_em')
    .order('enviar_em', { ascending: false })
    .limit(limite)
  if (error) throw error
  return data || []
}

export async function marcarNotificacoesLidas(ids = null) {
  const { data, error } = await supabase.rpc('af_cons_notificacoes_marcar_lidas', { p_ids: ids })
  if (error) throw error
  return data || 0
}

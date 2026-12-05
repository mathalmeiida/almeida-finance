/**
 * Videochamada da consultoria (Daily Prebuilt em iframe).
 * Sala e token são gerados na Edge Function criar-sala-video, que identifica o
 * usuário pelo JWT da sessão. A chave do Daily nunca chega ao navegador.
 */
import { supabase } from './supabase'

const MENSAGENS = {
  nao_configurado: 'A videochamada ainda não foi configurada. Fale com o consultor pelo WhatsApp.',
  aguardando: 'O consultor ainda não abriu a sala. Aguarde alguns instantes e tente de novo.',
  cedo: 'A sala ainda não está aberta.',
  encerrada: 'O horário desta consultoria já terminou.',
  status: 'A sala só abre para consultorias confirmadas.',
}

export async function obterSalaEToken(agendamentoId) {
  const { data, error } = await supabase.functions.invoke('criar-sala-video', { body: { agendamentoId } })
  if (!error && data?.url && data?.token) return { url: data.url, token: data.token, erro: null, codigo: null }

  // Erros HTTP da função chegam em error.context (Response).
  let corpo = data
  try { if (!corpo && error?.context?.json) corpo = await error.context.json() } catch { /* sem corpo */ }
  const codigo = corpo?.codigo || null
  return { url: null, token: null, codigo, erro: MENSAGENS[codigo] || corpo?.error || 'Não foi possível abrir a sala agora. Tente novamente.' }
}

export { urlSalaComToken } from './consultoria'

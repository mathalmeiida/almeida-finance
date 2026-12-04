/**
 * Integração com Daily.co para videochamadas
 * 
 * SEGURANÇA: Sala e token são gerados no servidor via Edge Function
 * A API Key NUNCA é exposta no frontend
 */

import { supabase } from './supabase'

/**
 * Solicita criação de sala e token via Edge Function segura
 */
export async function obterSalaEToken(agendamentoId, usuarioId) {
  try {
    const { data, error } = await supabase.functions.invoke('criar-sala-video', {
      body: { agendamentoId, usuarioId },
    })

    if (error) throw error

    return {
      url: data.url,
      token: data.token,
      error: null,
    }
  } catch (error) {
    console.error('[Daily] Erro:', error)
    return {
      url: null,
      token: null,
      error: error.message || 'Erro ao criar sala',
    }
  }
}

/**
 * Verifica se Daily está configurado (Edge Function disponível)
 */
export async function dailyConfigurado() {
  try {
    const { data } = await supabase.functions.invoke('criar-sala-video', {
      body: { ping: true },
    })
    return !!data
  } catch {
    return false
  }
}

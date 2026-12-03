import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { ehMigrationPendente } from './useFamiliaFinanceiro'

// Horários, fuso e ativação das notificações diárias (af_notificacao_preferencias).
export const PADRAO_NOTIFICACAO = { manha_ativa: true, noite_ativa: true, horario_manha: '08:00', horario_noite: '20:00', fuso: 'America/Sao_Paulo' }
export function fusoDoDispositivo() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || PADRAO_NOTIFICACAO.fuso } catch { return PADRAO_NOTIFICACAO.fuso }
}
const hhmm = v => String(v || '').slice(0, 5)
export function validarHorarios({ horario_manha, horario_noite }) {
  if (!(hhmm(horario_manha) >= '04:00' && hhmm(horario_manha) <= '12:00')) return 'O horário da manhã deve ficar entre 04:00 e 12:00.'
  if (!(hhmm(horario_noite) >= '16:00' && hhmm(horario_noite) <= '22:45')) return 'O horário da noite deve ficar entre 16:00 e 22:45.'
  return null
}

export function usePreferenciasNotificacao() {
  const { usuario, modoConsultoria } = useAuth()
  const uid = modoConsultoria ? null : usuario?.id
  const [estado, setEstado] = useState({ prefs: PADRAO_NOTIFICACAO, carregando: !!uid, pendente: false, erro: '' })
  const carregar = useCallback(async () => {
    if (!uid) { setEstado({ prefs: PADRAO_NOTIFICACAO, carregando: false, pendente: false, erro: '' }); return }
    const { data, error } = await supabase.from('af_notificacao_preferencias').select('manha_ativa,noite_ativa,horario_manha,horario_noite,fuso').eq('usuario_id', uid).maybeSingle()
    if (error) { setEstado({ prefs: PADRAO_NOTIFICACAO, carregando: false, pendente: ehMigrationPendente(error), erro: ehMigrationPendente(error) ? '' : error.message }); return }
    const prefs = data ? { ...data, horario_manha: hhmm(data.horario_manha), horario_noite: hhmm(data.horario_noite) } : { ...PADRAO_NOTIFICACAO, fuso: fusoDoDispositivo() }
    setEstado({ prefs, carregando: false, pendente: false, erro: '' })
  }, [uid])
  useEffect(() => { carregar() }, [carregar])
  async function salvar(prox) {
    if (!uid) throw new Error('Sessão indisponível')
    const msg = validarHorarios(prox)
    if (msg) throw new Error(msg)
    const linha = { usuario_id: uid, manha_ativa: !!prox.manha_ativa, noite_ativa: !!prox.noite_ativa, horario_manha: hhmm(prox.horario_manha), horario_noite: hhmm(prox.horario_noite), fuso: prox.fuso || fusoDoDispositivo() }
    const { error } = await supabase.from('af_notificacao_preferencias').upsert(linha, { onConflict: 'usuario_id' })
    if (error) throw error
    setEstado(s => ({ ...s, prefs: { ...linha } }))
  }
  return { ...estado, salvar, recarregar: carregar }
}

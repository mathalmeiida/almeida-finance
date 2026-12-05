import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

// Situação do período experimental, calculada no servidor (af_trial_meu_status).
// Uma consulta por sessão e usuário; sem a migration aplicada, fica inativo.
const cache = new Map() // uid -> Promise<status|null>

function consultar(uid) {
  if (!cache.has(uid)) {
    cache.set(uid, supabase.rpc('af_trial_meu_status').then(({ data, error }) => (error ? null : data), () => null))
  }
  return cache.get(uid)
}

export function marcoDoAviso(dias) {
  if (dias == null || dias <= 0) return null
  if (dias <= 1) return 1
  if (dias <= 3) return 3
  if (dias <= 7) return 7
  return null
}

export function usePeriodoExperimental() {
  const { usuario, perfil, somenteLeitura, recarregarPerfil } = useAuth()
  const uid = usuario?.id
  const [status, setStatus] = useState(null)

  useEffect(() => {
    if (!uid || somenteLeitura) { setStatus(null); return undefined }
    let vivo = true
    consultar(uid).then(s => {
      if (!vivo || !s) return
      setStatus(s)
      // O servidor pode ter concedido ou vencido o teste agora: atualiza o plano exibido.
      if (perfil && s.plano_atual && s.plano_atual !== perfil.subscription_plan) recarregarPerfil?.()
    })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, somenteLeitura])

  const ativo = status?.status === 'ativo' && status.dias_restantes > 0
  const marco = ativo ? marcoDoAviso(status.dias_restantes) : null
  const avisoPendente = marco != null && !(status?.avisos && status.avisos[String(marco)])

  async function registrarAviso() {
    if (!avisoPendente) return
    const { data, error } = await supabase.rpc('af_trial_marcar_aviso', { p_marco: marco })
    if (!error && data) setStatus(s => ({ ...s, avisos: { ...(s.avisos || {}), [String(marco)]: new Date().toISOString() } }))
  }

  return { status, ativo, diasRestantes: ativo ? status.dias_restantes : 0, fim: status?.fim || null, marco, avisoPendente, registrarAviso }
}

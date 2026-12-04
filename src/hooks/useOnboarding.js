import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../contexts/AuthContext'

/**
 * Controla o fluxo de primeiro acesso (onboarding).
 *
 * NOVO COMPORTAMENTO (card de configuração compacto):
 *   - TODOS os usuários vão direto para a Home com card de configuração
 *   - Onboarding tradicional de 6 etapas NUNCA é exibido automaticamente
 *   - O card compacto detecta e orienta a configuração inicial
 *
 * Regra de exibição:
 *   - precisaOnboarding sempre retorna FALSE
 *   - Nenhum usuário é bloqueado ou forçado ao fluxo tradicional
 *   - Card de configuração gerencia toda a experiência inicial
 */
export function useOnboarding() {
  const { usuario, perfil, marcarOnboardingConcluido } = useAuth()
  const [verificando, setVerificando] = useState(true)
  const [precisaOnboarding, setPrecisaOnboarding] = useState(false)
  const jaVerificou = useRef(false)

  const verificar = useCallback(async () => {
    if (!usuario) {
      jaVerificou.current = false
      setVerificando(false)
      setPrecisaOnboarding(false)
      return
    }
    
    if (perfil == null) { 
      if (!jaVerificou.current) setVerificando(true)
      return 
    }

    if (!jaVerificou.current) setVerificando(true)
    try {
      // NUNCA mostra onboarding tradicional
      // Card de configuração compacto gerencia toda experiência inicial
      setPrecisaOnboarding(false)
    } catch (err) {
      console.error('[useOnboarding] Erro ao verificar:', err)
      setPrecisaOnboarding(false)
    } finally {
      jaVerificou.current = true
      setVerificando(false)
    }
  }, [usuario, perfil])

  useEffect(() => {
    if (usuario) verificar()
    else { setVerificando(false); setPrecisaOnboarding(false) }
  }, [usuario, verificar])

  const concluir = useCallback(async () => {
    try {
      await marcarOnboardingConcluido()
    } catch {
      // Falha silenciosa
    } finally {
      setPrecisaOnboarding(false)
    }
  }, [marcarOnboardingConcluido])

  return { verificando, precisaOnboarding, concluir, reverificar: verificar }
}

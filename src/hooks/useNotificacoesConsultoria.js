import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { listarNotificacoes, marcarNotificacoesLidas } from '../lib/notificacoesAgendamento'

/**
 * Avisos da Almeida Consultoria do usuário logado. A tabela só devolve as
 * notificações já liberadas (lembretes futuros aparecem no horário certo).
 * Fora do ar (migration pendente) o hook só fica vazio, sem quebrar a tela.
 */
export function useNotificacoesConsultoria() {
  const { usuario, modoConsultoria } = useAuth()
  const [notificacoes, setNotificacoes] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [indisponivel, setIndisponivel] = useState(false)

  const buscar = useCallback(async () => {
    if (!usuario || modoConsultoria) { setNotificacoes([]); setCarregando(false); return }
    try {
      setNotificacoes(await listarNotificacoes())
      setIndisponivel(false)
    } catch {
      setIndisponivel(true)
    } finally {
      setCarregando(false)
    }
  }, [usuario, modoConsultoria])

  useEffect(() => { buscar() }, [buscar])
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') buscar() }
    document.addEventListener('visibilitychange', aoVoltar)
    const t = setInterval(aoVoltar, 60000)
    return () => { document.removeEventListener('visibilitychange', aoVoltar); clearInterval(t) }
  }, [buscar])

  async function marcarLidas(ids = null) {
    const agora = new Date().toISOString()
    setNotificacoes(prev => prev.map(n => (!n.lida_em && (!ids || ids.includes(n.id)) ? { ...n, lida_em: agora } : n)))
    try { await marcarNotificacoesLidas(ids) } catch { buscar() }
  }

  const naoLidas = notificacoes.filter(n => !n.lida_em).length
  return { notificacoes, naoLidas, carregando, indisponivel, marcarLidas, recarregar: buscar }
}

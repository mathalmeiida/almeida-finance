import { useCallback, useEffect, useState } from 'react'
import { Bell, Smartphone } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePushNotificacoes } from './usePushNotificacoes'

// Etapas do aparelho (notificações e instalação), comuns aos três ambientes.
// A decisão "Mais tarde" vale para a conta neste aparelho: não se repete ao
// trocar de ambiente. Nenhuma das duas é obrigatória.
let promptInstalacao = null
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalacao = e })
  window.addEventListener('appinstalled', () => { promptInstalacao = null; window.dispatchEvent(new Event('af-instalado')) })
}
const chave = uid => `af-config-aparelho:${uid}`
function lerDecisoes(uid) {
  try {
    const v = JSON.parse(localStorage.getItem(chave(uid)) || '{}') || {}
    // Quem fechou o antigo card "Complete sua experiência" já decidiu adiar.
    if (localStorage.getItem('af-experiencia-v1:' + uid)) return { notificacoes: true, pwa: true, ...v }
    return v
  } catch { return {} }
}
const estaInstalado = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)

export function useEtapasAparelho(uid) {
  const push = usePushNotificacoes()
  const [instalado, setInstalado] = useState(estaInstalado)
  const [adiadas, setAdiadas] = useState(() => lerDecisoes(uid))
  const [ajudaInstalar, setAjudaInstalar] = useState(false)
  const mobile = push.plataforma !== 'desktop'
  useEffect(() => { setAdiadas(lerDecisoes(uid)) }, [uid])
  useEffect(() => {
    if (!uid) return undefined
    const registrar = () => {
      const ok = estaInstalado()
      setInstalado(ok)
      // Mesmo registro do antigo card: o envio de lembretes usa esta tabela.
      if (ok && mobile) supabase.from('af_push_instalacoes').upsert({ usuario_id: uid, plataforma: push.plataforma, ultimo_uso: new Date().toISOString() }, { onConflict: 'usuario_id,plataforma' }).then(() => {}, () => {})
    }
    registrar()
    window.addEventListener('af-instalado', registrar)
    window.addEventListener('focus', registrar)
    return () => { window.removeEventListener('af-instalado', registrar); window.removeEventListener('focus', registrar) }
  }, [uid, mobile, push.plataforma])

  const adiar = useCallback(id => {
    const novo = { ...lerDecisoes(uid), [id]: true }
    try { localStorage.setItem(chave(uid), JSON.stringify(novo)) } catch { /* ignora */ }
    setAdiadas(novo)
  }, [uid])

  async function instalar() {
    if (promptInstalacao) {
      const e = promptInstalacao; promptInstalacao = null
      try { await e.prompt(); await e.userChoice } catch { setAjudaInstalar(true) }
      setInstalado(estaInstalado())
    } else setAjudaInstalar(true)
  }

  // Aplicável: o aparelho permite a ação. Resolvida: feita ou adiada.
  const notifAplicavel = push.suportado
  const etapas = [
    {
      id: 'notificacoes', titulo: 'Ativar notificações', icone: Bell,
      descricao: push.permissao === 'denied' ? 'Libere as notificações do Almeida Finance nos ajustes do aparelho.' : 'Dois lembretes por dia: 08h e 20h.',
      acao: 'Ativar', desabilitada: push.carregando || push.permissao === 'denied',
      aplicavel: notifAplicavel && !push.verificando, feita: push.ativado, adiada: !!adiadas.notificacoes,
      executar: () => push.ativar(), maisTarde: true,
    },
    {
      id: 'pwa', titulo: 'Instalar aplicativo', icone: Smartphone,
      descricao: ajudaInstalar || push.ehiOS
        ? (push.ehiOS ? 'No Safari, toque em Compartilhar e em Adicionar à Tela de Início.' : 'Use o menu do navegador e toque em Instalar aplicativo.')
        : 'Abra suas finanças com um toque, como um aplicativo.',
      acao: 'Instalar', desabilitada: push.ehiOS,
      aplicavel: mobile, feita: instalado, adiada: !!adiadas.pwa,
      executar: instalar, maisTarde: true,
    },
  ]
  return { etapas, adiar, erro: push.erro, verificando: push.verificando }
}

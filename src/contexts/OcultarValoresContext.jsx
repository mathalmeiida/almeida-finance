import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { definirOcultarValoresGlobal } from '../lib/utils'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'

// Controla a preferência de OCULTAR os valores financeiros na interface.
// É apenas visual — não altera nenhum cálculo ou dado. A preferência é do
// usuário autenticado: cópia local por usuário (persiste entre reloads e ao
// reabrir o PWA) e sincronização com perfis.preferencias quando a coluna existe.
// O banco só é gravado quando o próprio usuário alterna a opção.
const OcultarValoresContext = createContext(null)

const CHAVE = 'almeida_valores_ocultos' // legado (aparelho), usado como valor inicial
const chaveDe = uid => `${CHAVE}_${uid}`

// Sem a coluna perfis.preferencias no banco (migration ainda não aplicada), a
// sincronização falha sempre: marca na sessão para não repetir as chamadas.
const CHAVE_SEM_COLUNA = 'af_preferencias_indisponivel'
const colunaIndisponivel = () => { try { return sessionStorage.getItem(CHAVE_SEM_COLUNA) === '1' } catch { return false } }
const marcarSeColunaAusente = (err) => {
  if (err && (err.code === '42703' || err.code === 'PGRST204' || /preferencias/.test(err.message || ''))) {
    try { sessionStorage.setItem(CHAVE_SEM_COLUNA, '1') } catch { /* ignora */ }
  }
}

function lerLocal(uid) {
  try {
    const v = uid ? localStorage.getItem(chaveDe(uid)) : null
    return (v ?? localStorage.getItem(CHAVE)) === '1'
  } catch { return false }
}
function gravarLocal(uid, valor) {
  try {
    localStorage.setItem(CHAVE, valor ? '1' : '0')
    if (uid) localStorage.setItem(chaveDe(uid), valor ? '1' : '0')
  } catch { /* ignora */ }
}

export function OcultarValoresProvider({ children }) {
  const { usuario } = useAuth()
  const uid = usuario?.id || null
  const [ocultar, setOcultar] = useState(() => lerLocal(null))
  const [sincronizando, setSincronizando] = useState(false)
  const uidRef = useRef(uid)
  uidRef.current = uid

  // Sincroniza o estado global que o formatCurrency() consulta, para que TODA
  // exibição de moeda no app seja mascarada/revelada de uma vez. Feito de forma
  // síncrona na renderização (não em efeito) para já valer no 1º paint após um
  // reload com a preferência ativa.
  definirOcultarValoresGlobal(ocultar)

  // Ao entrar (ou trocar de conta): aplica a cópia local do usuário e lê o banco.
  useEffect(() => {
    let vivo = true
    setOcultar(lerLocal(uid))
    if (!uid || colunaIndisponivel()) return undefined
    supabase.from('perfis').select('preferencias').eq('id', uid).single().then(({ data, error }) => {
      if (!vivo || uidRef.current !== uid) return
      if (error) { marcarSeColunaAusente(error); return }
      const valorBanco = data?.preferencias?.valores_ocultos
      if (typeof valorBanco === 'boolean') { setOcultar(valorBanco); gravarLocal(uid, valorBanco) }
    }, () => {})
    return () => { vivo = false }
  }, [uid])

  // Grava no banco (com atraso, para cliques repetidos virarem uma escrita só).
  const timer = useRef(null)
  const salvarNoBanco = useCallback((valor) => {
    const dono = uidRef.current
    clearTimeout(timer.current)
    if (!dono || colunaIndisponivel()) return
    timer.current = setTimeout(async () => {
      setSincronizando(true)
      try {
        const { data: perfil, error: erroLeitura } = await supabase.from('perfis').select('preferencias').eq('id', dono).single()
        if (erroLeitura) throw erroLeitura
        if (uidRef.current !== dono) return
        const { error } = await supabase.from('perfis')
          .update({ preferencias: { ...(perfil?.preferencias || {}), valores_ocultos: valor } })
          .eq('id', dono)
        if (error) throw error
      } catch (err) {
        marcarSeColunaAusente(err)
        console.warn('[OcultarValores] Erro ao salvar preferência:', err)
      } finally {
        setSincronizando(false)
      }
    }, 500)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const alternar = useCallback(() => {
    setOcultar(v => {
      const novo = !v
      definirOcultarValoresGlobal(novo)
      gravarLocal(uidRef.current, novo)
      salvarNoBanco(novo)
      return novo
    })
  }, [salvarNoBanco])

  const valor = useMemo(() => ({ ocultar, alternar, sincronizando }), [ocultar, alternar, sincronizando])

  return (
    <OcultarValoresContext.Provider value={valor}>
      {children}
    </OcultarValoresContext.Provider>
  )
}

export function useOcultarValores() {
  const ctx = useContext(OcultarValoresContext)
  // Fallback seguro se usado fora do provider (não quebra a tela).
  if (!ctx) return { ocultar: false, alternar: () => {}, sincronizando: false }
  return ctx
}

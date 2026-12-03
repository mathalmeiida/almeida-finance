import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'

// Ambiente ativo: Almeida Pessoal, Família ou Empresas. Os dados de cada
// ambiente ficam em tabelas próprias, isoladas por RLS; este contexto apenas
// guarda a escolha (último ambiente usado, grupo e empresa selecionados) e
// quais ambientes a conta pode abrir (af_meus_ambientes, validado no servidor).
export const AMBIENTES = {
  pessoal: { id: 'pessoal', nome: 'Almeida Pessoal', curto: 'Pessoal', home: '/' },
  familia: { id: 'familia', nome: 'Almeida Família', curto: 'Família', home: '/familia/inicio' },
  empresas: { id: 'empresas', nome: 'Almeida Empresas', curto: 'Empresas', home: '/empresas' },
}
const PADRAO = { ambiente: 'pessoal', familiaId: null, empresaId: null }
const chaveDe = uid => `almeida_ambiente_${uid}`
const ID = /^[0-9a-f-]{36}$/i

export function lerAmbienteSalvo(uid) {
  if (!uid) return PADRAO
  try {
    const v = JSON.parse(localStorage.getItem(chaveDe(uid)) || 'null')
    return {
      salvo: !!AMBIENTES[v?.ambiente],
      ambiente: AMBIENTES[v?.ambiente] ? v.ambiente : 'pessoal',
      familiaId: ID.test(v?.familiaId || '') ? v.familiaId : null,
      empresaId: ID.test(v?.empresaId || '') ? v.empresaId : null,
    }
  } catch { return PADRAO }
}

// Ambiente correspondente à rota (rotas compartilhadas, como Configurações,
// mantêm o ambiente atual).
export function ambienteDaRota(pathname) {
  if (pathname === '/') return 'pessoal'
  if (pathname === '/familia/inicio' || pathname.startsWith('/familia/inicio/')) return 'familia'
  if (pathname === '/empresas' || pathname.startsWith('/empresas/')) return 'empresas'
  return null
}

const AmbienteContext = createContext(null)

export function AmbienteProvider({ children }) {
  const { usuario, modoConsultoria } = useAuth()
  const uid = usuario?.id || null
  const [salvo, setSalvo] = useState(() => lerAmbienteSalvo(uid))
  const [acesso, setAcesso] = useState({ uid: null, pessoal: true, familia: false, empresas: false, carregando: true, erro: false })

  useEffect(() => { setSalvo(lerAmbienteSalvo(uid)) }, [uid])

  useEffect(() => {
    let vivo = true
    if (!uid || modoConsultoria) { setAcesso({ uid, pessoal: true, familia: false, empresas: false, carregando: false, erro: false }); return undefined }
    setAcesso(a => ({ ...a, carregando: true }))
    supabase.rpc('af_meus_ambientes').then(({ data, error }) => {
      if (!vivo) return
      setAcesso({ uid, pessoal: true, familia: !error && !!data?.familia, empresas: !error && !!data?.empresas, carregando: false, erro: !!error })
    }, () => { if (vivo) setAcesso({ uid, pessoal: true, familia: false, empresas: false, carregando: false, erro: true }) })
    return () => { vivo = false }
  }, [uid, modoConsultoria])

  const persistir = useCallback(prox => {
    setSalvo(atual => {
      const novo = { ...atual, ...prox }
      try { if (uid) localStorage.setItem(chaveDe(uid), JSON.stringify(novo)) } catch { /* ignora */ }
      return novo
    })
  }, [uid])

  const disponiveis = useMemo(() => Object.keys(AMBIENTES).filter(id => id === 'pessoal' || acesso[id]), [acesso])
  // Enquanto valida, mantém o salvo (evita piscar o menu); depois, só o permitido.
  const ambiente = modoConsultoria ? 'pessoal'
    : acesso.carregando ? salvo.ambiente
    : disponiveis.includes(salvo.ambiente) ? salvo.ambiente : 'pessoal'

  const valor = useMemo(() => ({
    ambiente,
    info: AMBIENTES[ambiente],
    disponiveis,
    carregando: acesso.carregando,
    familiaId: salvo.familiaId,
    empresaId: salvo.empresaId,
    definirAmbiente: id => { if (AMBIENTES[id]) persistir({ ambiente: id }) },
    selecionarFamilia: id => persistir({ familiaId: ID.test(id || '') ? id : null }),
    selecionarEmpresa: id => persistir({ empresaId: ID.test(id || '') ? id : null }),
  }), [ambiente, disponiveis, acesso.carregando, salvo.familiaId, salvo.empresaId, persistir])

  return <AmbienteContext.Provider value={valor}>{children}</AmbienteContext.Provider>
}

export function useAmbiente() {
  const ctx = useContext(AmbienteContext)
  // Fora do provider (ex.: testes de componentes isolados): ambiente pessoal.
  return ctx || { ambiente: 'pessoal', info: AMBIENTES.pessoal, disponiveis: ['pessoal'], carregando: false, familiaId: null, empresaId: null, definirAmbiente: () => {}, selecionarFamilia: () => {}, selecionarEmpresa: () => {} }
}

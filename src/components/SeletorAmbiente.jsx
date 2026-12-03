import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserRound, Users, Building2, ChevronDown, Check } from 'lucide-react'
import { useAmbiente, AMBIENTES } from '../contexts/AmbienteContext'

const ICONES = { pessoal: UserRound, familia: Users, empresas: Building2 }

// Seletor de ambiente (Pessoal / Família / Empresas). Só aparece quando a conta
// tem mais de um ambiente liberado pelo servidor.
export default function SeletorAmbiente({ compacto = false, recolhido = false, className = '' }) {
  const { ambiente, disponiveis, definirAmbiente } = useAmbiente()
  const navigate = useNavigate()
  const [aberto, setAberto] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!aberto) return undefined
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false) }
    const esc = e => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])

  if (disponiveis.length < 2) return null
  const Atual = ICONES[ambiente]

  function escolher(id) {
    setAberto(false)
    definirAmbiente(id)
    navigate(AMBIENTES[id].home)
  }

  return (
    <div ref={ref} className={`relative ${compacto ? 'mt-1 inline-block' : 'w-full'} ${className}`}>
      <button type="button" onClick={() => setAberto(v => !v)} aria-haspopup="listbox" aria-expanded={aberto}
        aria-label={`Ambiente atual: ${AMBIENTES[ambiente].nome}. Trocar ambiente`}
        title={recolhido ? AMBIENTES[ambiente].nome : undefined}
        className={`flex items-center gap-2 rounded-xl border border-marca/20 bg-marca-100/40 text-marca font-semibold transition-colors hover:bg-marca-100 ${compacto ? 'px-2.5 py-1 text-xs' : recolhido ? 'justify-center w-full py-2' : 'w-full px-3 py-2 text-sm'}`}>
        <Atual size={compacto ? 14 : 17} className="shrink-0" />
        {!recolhido && <span className="flex-1 truncate text-left">{AMBIENTES[ambiente].nome}</span>}
        {!recolhido && <ChevronDown size={compacto ? 13 : 15} className={`shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} />}
      </button>
      {aberto && (
        <ul role="listbox" aria-label="Ambientes" className={`absolute z-50 mt-1 min-w-[220px] rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl ${recolhido ? 'left-full ml-2 top-0' : 'left-0'}`}>
          {disponiveis.map(id => {
            const I = ICONES[id], sel = id === ambiente
            return (
              <li key={id} role="option" aria-selected={sel}>
                <button type="button" onClick={() => escolher(id)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-left transition-colors ${sel ? 'bg-marca text-white' : 'text-gray-700 hover:bg-gray-100'}`}>
                  <I size={18} className={sel ? '' : 'text-marca'} />
                  <span className="flex-1">{AMBIENTES[id].nome}</span>
                  {sel && <Check size={16} />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

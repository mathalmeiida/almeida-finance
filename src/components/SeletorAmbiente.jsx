import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { UserRound, Users, Building2, ChevronDown, Check } from 'lucide-react'
import { useAmbiente, AMBIENTES } from '../contexts/AmbienteContext'
import { useAuth } from '../contexts/AuthContext'
import FotoPerfil from './FotoPerfil'
import { AvatarAmbiente } from './ambientes/IdentidadeAmbiente'

// Imagem de cada ambiente no seletor: foto pessoal, foto da família e logo da
// empresa selecionadas (cada uma independente); ícone padrão quando não há.
function ImagemAmbiente({ id, familiaId, empresaId, size }) {
  const { usuario, perfil } = useAuth()
  if (id === 'pessoal') return <span className="w-5 h-5 rounded-full overflow-hidden shrink-0 inline-flex"><FotoPerfil perfil={perfil} usuario={usuario} tamanho="sm" className="!w-5 !h-5 !text-[9px]" /></span>
  const tipo = id === 'familia' ? 'familia' : 'empresa'
  const alvo = id === 'familia' ? familiaId : empresaId
  if (!alvo) { const I = ICONES[id]; return <I size={size} className="shrink-0" /> }
  return <AvatarAmbiente tipo={tipo} id={alvo} tamanho="sm" />
}

const ICONES = { pessoal: UserRound, familia: Users, empresas: Building2 }
const LARGURA = 240

// Seletor de ambiente (Pessoal / Família / Empresas). Só aparece quando a conta
// tem mais de um ambiente liberado pelo servidor. O menu é desenhado em um
// portal no <body> (position: fixed), acima de cards, calendários e carrosséis,
// sem ser cortado por overflow nem preso a contextos de empilhamento.
export default function SeletorAmbiente({ compacto = false, recolhido = false, className = '' }) {
  const { ambiente, disponiveis, definirAmbiente, familiaId, empresaId } = useAmbiente()
  const navigate = useNavigate()
  const [aberto, setAberto] = useState(false)
  const [pos, setPos] = useState(null)
  const botaoRef = useRef(null)
  const menuRef = useRef(null)

  function posicionar() {
    const b = botaoRef.current?.getBoundingClientRect()
    if (!b) return
    const vw = window.innerWidth, vh = window.innerHeight
    const largura = Math.min(LARGURA, vw - 16)
    // Barra lateral recolhida: abre ao lado; senão, abaixo (ou acima, se faltar espaço).
    let left = recolhido ? b.right + 8 : b.left
    left = Math.max(8, Math.min(left, vw - largura - 8))
    const altura = (disponiveis.length * 46) + 16
    const abaixo = recolhido ? b.top : b.bottom + 6
    const top = abaixo + altura > vh - 8 && b.top - altura - 6 > 8 ? b.top - altura - 6 : Math.max(8, Math.min(abaixo, vh - altura - 8))
    setPos({ top, left, width: largura })
  }

  useLayoutEffect(() => { if (aberto) posicionar() }, [aberto]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!aberto) return undefined
    const fora = e => {
      if (botaoRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
      setAberto(false)
    }
    const esc = e => { if (e.key === 'Escape') setAberto(false) }
    const reposicionar = () => posicionar()
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', reposicionar)
    window.addEventListener('scroll', reposicionar, true)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', reposicionar)
      window.removeEventListener('scroll', reposicionar, true)
    }
  }, [aberto]) // eslint-disable-line react-hooks/exhaustive-deps

  if (disponiveis.length < 2) return null
  const Atual = ICONES[ambiente]

  function escolher(id) {
    setAberto(false)
    definirAmbiente(id)
    navigate(AMBIENTES[id].home)
  }

  return (
    <div className={`relative ${compacto ? 'mt-1 inline-block' : 'w-full'} ${className}`}>
      <button ref={botaoRef} type="button" onClick={() => setAberto(v => !v)} aria-haspopup="listbox" aria-expanded={aberto}
        aria-label={`Ambiente atual: ${AMBIENTES[ambiente].nome}. Trocar ambiente`}
        title={recolhido ? AMBIENTES[ambiente].nome : undefined}
        className={`flex items-center gap-2 rounded-xl border border-marca/20 bg-marca-100/40 text-marca font-semibold transition-colors hover:bg-marca-100 ${compacto ? 'px-2.5 py-1 text-xs' : recolhido ? 'justify-center w-full py-2' : 'w-full px-3 py-2 text-sm'}`}>
        {Atual && <ImagemAmbiente id={ambiente} familiaId={familiaId} empresaId={empresaId} size={compacto ? 14 : 17} />}
        {!recolhido && <span className="flex-1 truncate text-left">{AMBIENTES[ambiente].nome}</span>}
        {!recolhido && <ChevronDown size={compacto ? 13 : 15} className={`shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} />}
      </button>
      {aberto && pos && createPortal(
        <ul ref={menuRef} role="listbox" aria-label="Ambientes"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: 2147483000 }}
          className="rounded-2xl border border-gray-200 bg-white p-1.5 shadow-2xl">
          {disponiveis.map(id => {
            const I = ICONES[id], sel = id === ambiente
            return (
              <li key={id} role="option" aria-selected={sel}>
                <button type="button" onClick={() => escolher(id)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-left transition-colors ${sel ? 'bg-marca text-white' : 'text-gray-700 hover:bg-gray-100'}`}>
                  {I && <span className={sel ? '' : 'text-marca'}><ImagemAmbiente id={id} familiaId={familiaId} empresaId={empresaId} size={18} /></span>}
                  <span className="flex-1">{AMBIENTES[id].nome}</span>
                  {sel && <Check size={16} />}
                </button>
              </li>
            )
          })}
        </ul>,
        document.body
      )}
    </div>
  )
}

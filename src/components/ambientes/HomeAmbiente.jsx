import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { SlidersHorizontal, Eye, EyeOff, ChevronUp, ChevronDown, X } from 'lucide-react'
import FotoPerfil from '../FotoPerfil'
import SeletorFotoPerfil from '../SeletorFotoPerfil'
import SeletorAmbiente from '../SeletorAmbiente'
import Modal from '../Modal'
import { useAuth } from '../../contexts/AuthContext'
import { useIdentidadeAmbiente } from '../../hooks/useIdentidadeAmbiente'
import { AvatarAmbiente, EditorImagemAmbiente } from './IdentidadeAmbiente'

// Blocos visuais das Homes de Família e Empresas. Usam as mesmas classes e
// componentes da Home Pessoal (FotoPerfil, SeletorAmbiente, af-shortcut-*),
// então seguem tema claro/escuro e a cor da marca. Sem dados próprios.

function saudacaoBrasilia(nome) {
  const h = parseInt(new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' }).format(new Date()), 10) % 24
  const periodo = h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'
  return nome ? `${periodo}, ${nome}` : periodo
}

// Cabeçalho igual ao da Home Pessoal: foto (abre o seletor), saudação e seletor de ambiente.
// identidade: { tipo: 'familia' | 'empresa', id } mostra a foto/logo e o nome
// do próprio ambiente (independentes da foto pessoal). Sem ela, foto pessoal.
export function CabecalhoHome({ subtitulo, direita, identidade: amb = null }) {
  const { usuario, perfil, somenteLeitura, recarregarPerfil } = useAuth()
  const [editando, setEditando] = useState(false)
  const { identidade } = useIdentidadeAmbiente(amb?.tipo, amb?.id)
  const primeiroNome = perfil?.nome ? perfil.nome.split(' ')[0] : usuario?.email?.split('@')[0] || ''
  const ehAmbiente = Boolean(amb?.id)
  const podeEditar = !somenteLeitura && (!ehAmbiente || identidade?.pode_editar === true)
  const titulo = (ehAmbiente && (identidade?.nome || amb.nome)) || saudacaoBrasilia(primeiroNome)
  return (
    <>
      <div className="af-home-hero px-1 pt-3 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-14 h-14 flex-shrink-0">
            <button onClick={() => podeEditar && setEditando(true)} disabled={!podeEditar}
              aria-label={ehAmbiente ? (amb.tipo === 'empresa' ? 'Alterar logo da empresa' : 'Alterar foto da família') : 'Editar foto de perfil'}
              className={`w-full h-full ${podeEditar ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}>
              {ehAmbiente
                ? <AvatarAmbiente tipo={amb.tipo} id={amb.id} className="!w-14 !h-14" />
                : <FotoPerfil perfil={perfil} usuario={usuario} tamanho="md" className="!w-14 !h-14 !text-xl" />}
            </button>
          </div>
          <div className="min-w-0">
            <p className="af-home-greeting text-base font-semibold text-gray-900 truncate">{titulo}</p>
            {subtitulo && <p className="text-xs text-gray-500 truncate">{subtitulo}</p>}
            <SeletorAmbiente compacto />
          </div>
        </div>
        {direita}
      </div>
      {editando && podeEditar && !ehAmbiente && createPortal(
        <SeletorFotoPerfil usuario={usuario} perfil={perfil} onAtualizar={async () => { if (recarregarPerfil) await recarregarPerfil() }} onFechar={() => setEditando(false)} />,
        document.body
      )}
      {editando && podeEditar && ehAmbiente && (
        <EditorImagemAmbiente tipo={amb.tipo} id={amb.id} nome={identidade?.nome} onFechar={() => setEditando(false)} />
      )}
    </>
  )
}

// Grade de atalhos que abre UM painel de detalhe por vez (no lugar de vários cards expansíveis).
// itens: { id, label, icone, rota? }. ativo/onSelecionar controlados pelo pai.
// semGrade: mostra só o painel do item ativo (aberto pelo carrossel de atalhos), com botão de fechar.
export const GradeAbas = React.forwardRef(function GradeAbas({ titulo, itens, ativo, onSelecionar, children, colunas = 'grid-cols-3 sm:grid-cols-5', semGrade = false }, ref) {
  const navigate = useNavigate()
  const atual = itens.find(i => i.id === ativo)
  if (semGrade) {
    if (!atual || atual.rota) return null
    return (
      <section ref={ref} className="card space-y-2 scroll-mt-20" role="region" aria-label={atual.label} data-testid="painel-atalho">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><span className="w-8 h-8 rounded-xl flex items-center justify-center bg-marca-100 text-marca"><atual.icone size={16} strokeWidth={1.8} /></span>{atual.label}</h2>
          <button type="button" onClick={() => onSelecionar(null)} aria-label={`Fechar ${atual.label}`} className="touch-target rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"><X size={18} /></button>
        </div>
        {children}
      </section>
    )
  }
  return (
    <section ref={ref} className="card space-y-3 scroll-mt-20" aria-label={titulo}>
      <h2 className="text-sm font-semibold text-gray-900">{titulo}</h2>
      <div className={`grid ${colunas} gap-2`}>
        {itens.map(i => {
          const sel = i.id === ativo
          return (
            <button key={i.id} type="button" aria-pressed={i.rota ? undefined : sel}
              onClick={() => (i.rota ? navigate(i.rota) : onSelecionar(sel ? null : i.id))}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-3 text-center transition-colors min-h-[84px] ${sel ? 'bg-marca text-white border-marca shadow-sm' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${sel ? 'bg-white/20 text-white' : 'bg-marca-100 text-marca'}`}><i.icone size={18} strokeWidth={1.8} /></span>
              <span className="text-[11px] font-medium leading-tight">{i.label}</span>
            </button>
          )
        })}
      </div>
      {atual && !atual.rota && (
        <div className="rounded-2xl border border-gray-100 p-3 space-y-2" role="region" aria-label={atual.label}>
          <p className="text-sm font-semibold text-gray-900">{atual.label}</p>
          {children}
        </div>
      )}
    </section>
  )
})

// Carrossel de atalhos personalizável (ordem e visibilidade), guardado neste
// aparelho por usuário e ambiente. Mesmo visual da Home Pessoal (af-shortcut-*).
// itens: { id, label, icone, acao }
export function AtalhosAmbiente({ ambiente, itens }) {
  const { usuario, somenteLeitura } = useAuth()
  const chave = `almeida_atalhos_${ambiente}_${usuario?.id || 'anon'}`
  const ler = () => { try { const c = JSON.parse(localStorage.getItem(chave) || 'null'); return { ordem: Array.isArray(c?.ordem) ? c.ordem : [], ocultos: Array.isArray(c?.ocultos) ? c.ocultos : [] } } catch { return { ordem: [], ocultos: [] } } }
  const [config, setConfig] = useState(ler)
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState(null)
  useEffect(() => { setConfig(ler()) }, [chave]) // eslint-disable-line react-hooks/exhaustive-deps
  const ids = itens.map(i => i.id)
  const ordenar = c => [...c.ordem.filter(id => ids.includes(id)), ...ids.filter(id => !c.ordem.includes(id))]
  const porId = Object.fromEntries(itens.map(i => [i.id, i]))
  const visiveis = ordenar(config).filter(id => !config.ocultos.includes(id)).map(id => porId[id])
  const trilho = useRef(null)
  function abrir() { setRascunho({ ordem: ordenar(config), ocultos: config.ocultos.filter(id => ids.includes(id)) }); setEditando(true) }
  function mover(id, d) { setRascunho(r => { const o = [...r.ordem], i = o.indexOf(id), j = i + d; if (j < 0 || j >= o.length) return r; [o[i], o[j]] = [o[j], o[i]]; return { ...r, ordem: o } }) }
  function alternar(id) { setRascunho(r => { const o = r.ocultos.includes(id) ? r.ocultos.filter(x => x !== id) : [...r.ocultos, id]; return o.length >= ids.length ? r : { ...r, ocultos: o } }) }
  function salvar() { try { localStorage.setItem(chave, JSON.stringify(rascunho)) } catch { /* ignora */ } setConfig(rascunho); setEditando(false) }
  return (
    <section aria-label="Atalhos" data-testid="atalhos-home">
      <div ref={trilho} className="flex gap-2 overflow-x-auto py-1 snap-x snap-mandatory overscroll-x-contain scrollbar-hide" style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
        {visiveis.map(a => (
          <button key={a.id} type="button" onClick={() => a.acao()} className="af-shortcut-btn snap-start flex-shrink-0" aria-label={a.label} data-atalho={a.id}>
            <div className="af-shortcut-icon"><a.icone size={24} strokeWidth={1.8} /></div>
            <span className="text-center leading-tight text-text-sec text-[10px]">{a.label}</span>
          </button>
        ))}
      </div>
      {!somenteLeitura && (
        <div className="flex justify-end mt-1">
          <button type="button" onClick={abrir} className="flex items-center gap-1 text-[11px] font-semibold text-marca hover:underline" data-testid="atalhos-personalizar"><SlidersHorizontal size={12} /> Personalizar</button>
        </div>
      )}
      {editando && rascunho && (
        <Modal aberto onFechar={() => setEditando(false)} titulo="Personalizar atalhos">
          <p className="text-xs text-gray-500 mb-3">Use as setas para mudar a ordem e o olho para mostrar ou ocultar.</p>
          <ul className="space-y-1.5">
            {rascunho.ordem.map((id, i) => {
              const a = porId[id], oculto = rascunho.ocultos.includes(id)
              return (
                <li key={id} className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${oculto ? 'border-gray-100 bg-gray-50' : 'border-gray-200 bg-white'}`}>
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${oculto ? 'text-gray-300' : 'text-marca bg-marca-100'}`}><a.icone size={16} /></span>
                  <span className={`flex-1 min-w-0 text-sm truncate ${oculto ? 'text-gray-400 line-through' : 'text-gray-800'}`}>{a.label}</span>
                  <button type="button" onClick={() => alternar(id)} aria-label={oculto ? `Mostrar ${a.label}` : `Ocultar ${a.label}`} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-gray-100">{oculto ? <EyeOff size={15} className="text-gray-400" /> : <Eye size={15} className="text-gray-600" />}</button>
                  <div className="flex flex-col">
                    <button type="button" disabled={i === 0} onClick={() => mover(id, -1)} aria-label={`Mover ${a.label} para cima`} className="w-7 h-4 flex items-center justify-center text-gray-500 disabled:text-gray-200"><ChevronUp size={14} /></button>
                    <button type="button" disabled={i === rascunho.ordem.length - 1} onClick={() => mover(id, 1)} aria-label={`Mover ${a.label} para baixo`} className="w-7 h-4 flex items-center justify-center text-gray-500 disabled:text-gray-200"><ChevronDown size={14} /></button>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" onClick={() => setEditando(false)} className="btn-secondary text-sm">Cancelar</button>
            <button type="button" onClick={salvar} className="btn-primary text-sm">Salvar</button>
          </div>
        </Modal>
      )}
    </section>
  )
}

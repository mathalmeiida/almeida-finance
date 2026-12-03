import React, { forwardRef, useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

// Card minimalista e recolhível das Homes de Família e Empresas. O estado
// (aberto/fechado) fica salvo por card neste dispositivo.
const CardRecolhivel = forwardRef(function CardRecolhivel({ id, titulo, icone: Icone, resumo, inicialAberto = false, destacar = false, children, acoes }, refExterno) {
  const chave = `almeida_card_${id}`
  const [aberto, setAberto] = useState(() => {
    try { const v = localStorage.getItem(chave); return v == null ? inicialAberto : v === '1' } catch { return inicialAberto }
  })
  const refInterno = useRef(null)
  const ref = refExterno || refInterno
  // ?secao=<id>: abre e rola até o card.
  useEffect(() => {
    if (!destacar) return
    setAberto(true)
    const t = setTimeout(() => ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 60)
    return () => clearTimeout(t)
  }, [destacar, ref])
  function alternar() {
    setAberto(v => { try { localStorage.setItem(chave, v ? '0' : '1') } catch { /* ignora */ } return !v })
  }
  return (
    <section ref={ref} id={`card-${id}`} className="card !p-0 overflow-hidden scroll-mt-20">
      <button type="button" onClick={alternar} aria-expanded={aberto} aria-controls={`card-${id}-conteudo`}
        className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-gray-50 transition-colors">
        {Icone && <span className="w-9 h-9 rounded-xl bg-marca-100 flex items-center justify-center shrink-0"><Icone size={18} className="text-marca" /></span>}
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-gray-900 truncate">{titulo}</span>
          {resumo != null && <span className="block text-xs text-gray-500 truncate">{resumo}</span>}
        </span>
        <ChevronDown size={18} className={`shrink-0 text-gray-400 transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      <div id={`card-${id}-conteudo`} hidden={!aberto} className="px-4 pb-4 pt-1 space-y-3">
        {aberto && children}
        {aberto && acoes}
      </div>
    </section>
  )
})
export default CardRecolhivel

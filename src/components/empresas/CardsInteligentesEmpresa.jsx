import React, { useState } from 'react'
import { AlertTriangle, AlertCircle, Info, CheckCircle2, Sparkles, ChevronRight } from 'lucide-react'
import { MASCARA_VALOR } from '../../lib/utils'

// Cards inteligentes do Almeida Empresas: avisos curtos e acionáveis, sem
// gráficos. Os textos vêm prontos de alertasEmpresa (src/lib/empresaInteligencia.js).
const ESTILO = {
  critico: { Icone: AlertTriangle, bolha: 'bg-red-100 text-red-700', borda: 'border-red-200', rotulo: 'Urgente' },
  atencao: { Icone: AlertCircle, bolha: 'bg-amber-100 text-amber-700', borda: 'border-amber-200', rotulo: 'Atenção' },
  info: { Icone: Info, bolha: 'bg-marca-100 text-marca', borda: 'border-gray-200', rotulo: 'Para saber' },
  positivo: { Icone: CheckCircle2, bolha: 'bg-emerald-100 text-emerald-700', borda: 'border-emerald-200', rotulo: 'Boa notícia' },
}
// Com "ocultar valores" ligado, nenhum valor em reais aparece nos textos.
const mascarar = (t, ocultar) => (ocultar ? String(t).replace(/-?R\$\s?[\d.]+,\d{2}/g, MASCARA_VALOR) : t)

export default function CardsInteligentesEmpresa({ alertas = [], carregando = false, ocultar = false, onAcao, limite = 3 }) {
  const [todos, setTodos] = useState(false)
  if (carregando) return <section className="card" aria-label="Avisos da empresa"><p className="text-sm text-gray-500">Analisando as finanças da empresa…</p></section>
  if (!alertas.length) return null
  const visiveis = todos ? alertas : alertas.slice(0, limite)
  return (
    <section className="card space-y-2" aria-label="Avisos da empresa" data-testid="cards-inteligentes">
      <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5"><Sparkles size={16} className="text-marca" /> O que merece atenção</h2>
      <ul className="space-y-2">
        {visiveis.map(a => {
          const e = ESTILO[a.nivel] || ESTILO.info
          return (
            <li key={a.id} className={`rounded-2xl border ${e.borda} p-3 flex items-start gap-3`} data-alerta={a.id} data-nivel={a.nivel}>
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${e.bolha}`} aria-hidden="true"><e.Icone size={18} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{e.rotulo}</p>
                <p className="text-sm font-semibold text-gray-900 leading-snug">{mascarar(a.titulo, ocultar)}</p>
                <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{mascarar(a.texto, ocultar)}</p>
                {a.acao && onAcao && (
                  <button type="button" onClick={() => onAcao(a.acao)} className="mt-1.5 inline-flex items-center gap-0.5 text-xs font-semibold text-marca hover:underline">
                    {a.acao.rotulo} <ChevronRight size={14} />
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {alertas.length > limite && (
        <button type="button" className="w-full text-xs font-semibold text-marca py-1" onClick={() => setTodos(v => !v)} aria-expanded={todos}>
          {todos ? 'Mostrar menos' : `Ver mais ${alertas.length - limite} ${alertas.length - limite === 1 ? 'aviso' : 'avisos'}`}
        </button>
      )}
    </section>
  )
}

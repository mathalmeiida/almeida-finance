import React from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Circle, Target } from 'lucide-react'
import { usePlanosFinanceiros } from '../../hooks/usePlanosFinanceiros'
import { useProgressoPlano } from '../../hooks/useProgressoPlano'
import { proximasAcoes } from '../../lib/progressoPlano'
import PainelPlano from './PainelPlano'

const painel = 'rounded-2xl border border-marca/15 bg-white shadow-sm'

function Resumo({ plano, onVerTudo }) {
  const { resumo } = useProgressoPlano(plano.plano_objetivos)
  const acoes = proximasAcoes(plano.plano_objetivos, 2)
  return (
    <section className={`${painel} p-5`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca-100 text-marca"><Target size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-marca">Meu Plano Financeiro</p>
          <p className="truncate text-base font-bold text-gray-900">{plano.titulo}</p>
          <p className="mt-0.5 text-sm text-gray-600">
            <strong className="text-gray-900">{resumo.cumpridos} de {resumo.total}</strong> objetivos cumpridos
            {resumo.atencao > 0 && <> · <span className="text-amber-700">{resumo.atencao} pedem atenção</span></>}
          </p>
        </div>
      </div>
      {acoes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {acoes.map(a => <li key={a.id} className="flex items-center gap-2 text-sm text-gray-700"><Circle size={12} className="shrink-0 text-marca" /><span className="truncate">{a.titulo}</span></li>)}
        </ul>
      )}
      {onVerTudo
        ? <button type="button" onClick={onVerTudo} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-marca">Ver plano completo <ChevronRight size={15} /></button>
        : <Link to="/planos/meu" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-marca">Ver plano completo <ChevronRight size={15} /></Link>}
    </section>
  )
}

// Cartão do plano ativo (Home e Central do Cliente). Sem plano e sem
// `mostrarVazio`, não ocupa espaço. `detalhado` mostra o plano completo.
export default function CardMeuPlano({ mostrarVazio = false, detalhado = false, onVerTudo }) {
  const { planoAtivo, carregando, erro } = usePlanosFinanceiros()
  if (detalhado) return <PainelPlano />
  if (carregando || erro) return null
  if (!planoAtivo) {
    if (!mostrarVazio) return null
    return (
      <section className={`${painel} p-5`}>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca-100 text-marca"><Target size={20} /></span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900">Meu Plano Financeiro</p>
            <p className="mt-0.5 text-sm text-gray-600">Seu plano personalizado é publicado aqui depois da consultoria, com objetivos acompanhados pelos seus dados.</p>
          </div>
        </div>
      </section>
    )
  }
  return <Resumo plano={planoAtivo} onVerTudo={onVerTudo} />
}

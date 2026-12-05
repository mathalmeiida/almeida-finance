import React, { useEffect, useState } from 'react'
import { HeartPulse, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { useSaudeFinanceira } from '../hooks/useSaudeFinanceira'
import {
  ListaIndicadores, ListaPendencias, ListaRecomendacoes, ComoCalculamos,
} from './DiagnosticoIndicadores'

// Diagnóstico financeiro compacto e recolhível do Custo de vida (antiga tela
// Saúde financeira). Sempre do mês atual, independente do mês navegado.
export default function CardDiagnosticoFinanceiro({ abertoInicial = false }) {
  const { saudeFinanceira: s, carregando } = useSaudeFinanceira()
  const [aberto, setAberto] = useState(abertoInicial)
  useEffect(() => { if (abertoInicial) setAberto(true) }, [abertoInicial])

  if (carregando || !s) {
    return (
      <section id="diagnostico" className="card !p-4 flex items-center gap-2 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin text-marca" /> Calculando diagnóstico...
      </section>
    )
  }

  const resumo = s.temDados
    ? (s.parcial ? `Nota parcial: ${s.avaliados} de ${s.indicadores.length} indicadores avaliados` : 'Todos os indicadores avaliados')
    : 'Dados insuficientes para o diagnóstico'

  return (
    <section id="diagnostico" className="card !p-4 space-y-3 scroll-mt-20" aria-label="Diagnóstico financeiro">
      <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto}
        className="flex w-full items-center gap-3 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca-100">
          <HeartPulse size={20} className="text-marca" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-gray-900">Diagnóstico financeiro</span>
          <span className="block text-xs text-gray-500">Mês atual · {resumo}</span>
        </span>
        {s.temDados && (
          <span className="shrink-0 text-right">
            <span className="block text-xl font-bold tabular-nums text-gray-900">{s.pontuacao}<span className="text-xs font-medium text-gray-500">/100</span></span>
            <span className="block text-[11px] font-semibold" style={{ color: s.cor }}>{s.nivelTexto}</span>
          </span>
        )}
        {aberto ? <ChevronUp size={18} className="shrink-0 text-gray-400" /> : <ChevronDown size={18} className="shrink-0 text-gray-400" />}
      </button>

      {!s.temDados && <ListaPendencias pendencias={s.pendencias} />}

      {aberto && (
        <div className="space-y-3">
          <ListaIndicadores indicadores={s.indicadores} />
          {s.temDados && <ListaPendencias pendencias={s.pendencias} />}
          <ListaRecomendacoes recomendacoes={s.recomendacoes} />
          <ComoCalculamos />
        </div>
      )}
    </section>
  )
}

import React from 'react'
import { ChevronRight } from 'lucide-react'
import './CardProgressivo.css'

// Card compacto de configuração progressiva (Individual, Família e Empresas):
// mostra só a etapa pendente atual, com barra fina e percentual. Quem decide
// as etapas e quando cada uma está concluída é o componente que o usa.
export default function CardProgressivo({ titulo, percentual, etapa, onAcao, onNaoPossuo, onMaisTarde, ocupado = false, erro = '', testId }) {
  if (!etapa) return null
  const Icone = etapa.icone
  return (
    <section className="card af-cp" aria-label={titulo} data-testid={testId} data-etapa-atual={etapa.id}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-gray-900">{titulo}</h3>
        <span className="text-xs font-semibold text-marca tabular-nums">{percentual}%</span>
      </div>
      <div className="af-cp-barra mt-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentual} aria-label={`${titulo}: ${percentual}% concluído`}>
        <div className="af-cp-barra-cheia" style={{ width: `${percentual}%` }} />
      </div>
      <div key={etapa.id} className="af-cp-etapa mt-3 flex items-center gap-3">
        <span className="af-cp-icone shrink-0" aria-hidden="true">{Icone && <Icone size={20} />}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900">{etapa.titulo}</p>
          {etapa.descricao && <p className="text-xs text-gray-500 mt-0.5">{etapa.descricao}</p>}
        </div>
      </div>
      {erro && <p role="alert" className="text-xs text-red-600 mt-2">{erro}</p>}
      <div className="mt-3 flex items-center gap-2">
        {onAcao && (
          <button type="button" onClick={onAcao} disabled={ocupado || etapa.desabilitada} className="btn-primary af-cp-botao flex-1 inline-flex items-center justify-center gap-1 disabled:opacity-50">
            {ocupado ? 'Aguarde…' : (etapa.acao || 'Configurar')}{!ocupado && <ChevronRight size={16} />}
          </button>
        )}
        {onNaoPossuo && (
          <button type="button" onClick={onNaoPossuo} disabled={ocupado} className="af-cp-secundario">Não possuo</button>
        )}
        {onMaisTarde && (
          <button type="button" onClick={onMaisTarde} disabled={ocupado} className="af-cp-secundario">Mais tarde</button>
        )}
      </div>
    </section>
  )
}

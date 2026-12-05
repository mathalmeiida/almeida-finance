import React from 'react'
import { HeartPulse, ChevronRight } from 'lucide-react'
import { Vazio } from './comum'

const COR = { saudavel: 'text-emerald-700 bg-emerald-50 border-emerald-200', atencao: 'text-amber-800 bg-amber-50 border-amber-200', critica: 'text-red-700 bg-red-50 border-red-200' }
const NIVEL = { bom: ['Bom', 'bg-emerald-100 text-emerald-800'], atencao: ['Atenção', 'bg-amber-100 text-amber-800'], ruim: ['Ruim', 'bg-red-100 text-red-700'] }
// Barra de progresso simples (texto + largura), sem gráficos.
const Barra = ({ v, max }) => <span className="block h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true"><span className="block h-full bg-marca" style={{ width: `${Math.round(v / max * 100)}%` }} /></span>

// Card compacto para a Home.
export function CardSaudeEmpresa({ saude, carregando, onAbrir }) {
  if (carregando || saude.semDados) return null
  return (
    <button type="button" onClick={onAbrir} className={`w-full rounded-2xl border p-3 text-left flex items-center gap-3 ${COR[saude.faixa.id]}`} data-testid="card-saude" aria-label={`Saúde financeira: ${saude.nota} de 100, ${saude.faixa.rotulo}`}>
      <HeartPulse size={22} className="shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-wide opacity-80">Saúde financeira</span>
        <span className="block text-sm font-bold">{saude.nota}/100 • {saude.faixa.rotulo}</span>
        {saude.prioridades[0] && <span className="block text-xs truncate">Melhorar: {saude.prioridades[0].nome.toLowerCase()}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0" />
    </button>
  )
}

export default function SaudeEmpresa({ saude, carregando }) {
  if (carregando) return <section className="card"><Vazio>Carregando…</Vazio></section>
  if (saude.semDados) return <section className="card"><Vazio>Registre o caixa e alguns lançamentos para calcular a saúde financeira.</Vazio></section>
  return (
    <div className="space-y-3">
      <section className={`rounded-3xl border p-4 ${COR[saude.faixa.id]}`} data-testid="nota-saude">
        <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Nota da empresa</p>
        <p className="text-3xl font-bold tabular-nums">{saude.nota}<span className="text-base font-semibold">/100</span></p>
        <p className="text-sm font-semibold">{saude.faixa.rotulo}</p>
        {saude.prioridades.length > 0 && <p className="text-xs mt-1">Prioridade: {saude.prioridades.map(p => p.nome.toLowerCase()).join(' e ')}.</p>}
      </section>
      <section className="card" aria-label="Indicadores">
        <ul className="divide-y divide-gray-100">
          {saude.indicadores.map(i => (
            <li key={i.id} className="py-3 space-y-1" data-indicador={i.id}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-gray-900">{i.nome}</p>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${NIVEL[i.nivel][1]}`}>{NIVEL[i.nivel][0]}</span>
              </div>
              <p className="text-sm tabular-nums text-gray-900">{i.valor}</p>
              <p className="text-xs text-gray-600">{i.texto}</p>
              <div className="flex items-center gap-2"><span className="flex-1"><Barra v={i.pontos} max={i.max} /></span><span className="text-[11px] text-gray-500 tabular-nums">{i.pontos}/{i.max}</span></div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-gray-500 pt-2">Calculado com os lançamentos e contas cadastrados. Quanto mais completo o registro, mais fiel a nota.</p>
      </section>
    </div>
  )
}

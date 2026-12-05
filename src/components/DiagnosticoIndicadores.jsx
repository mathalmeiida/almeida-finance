import React from 'react'
import { Link } from 'react-router-dom'
import {
  Wallet, ShieldCheck, CreditCard, PiggyBank, CircleAlert, Lightbulb, ChevronRight, Info,
} from 'lucide-react'
import { PESOS } from '../lib/saudeFinanceira'

// Partes do diagnóstico financeiro reutilizadas no Custo de vida e na Consultoria.
// Recebem o resultado de calcularSaudeFinanceira (via useSaudeFinanceira).

const ICONES = { gastos: Wallet, reserva: ShieldCheck, parcelamentos: CreditCard, investimentos: PiggyBank }

export const COR_STATUS = {
  excelente: 'bg-emerald-50 text-emerald-700',
  bom: 'bg-emerald-50 text-emerald-700',
  atencao: 'bg-amber-50 text-amber-700',
  critico: 'bg-red-50 text-red-700',
  pendente: 'bg-gray-100 text-gray-600',
  nao_avaliado: 'bg-gray-100 text-gray-600',
}
export const ROTULO_STATUS = {
  excelente: 'Ótimo', bom: 'Bom', atencao: 'Atenção', critico: 'Crítico',
  pendente: 'Pendente', nao_avaliado: 'Não avaliado',
}

export function ListaIndicadores({ indicadores, mostrarAcoes = true }) {
  return (
    <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
      {indicadores.map(i => {
        const Icone = ICONES[i.id] || Info
        return (
          <li key={i.id} className="flex items-start gap-3 px-3 py-2.5">
            <Icone size={18} className="mt-0.5 shrink-0 text-marca" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-gray-900">{i.categoria}</p>
              <p className="text-xs text-gray-600">{i.descricao}</p>
              {mostrarAcoes && i.acao && (
                <Link to={i.acao.link} className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-marca">
                  {i.acao.texto} <ChevronRight size={13} />
                </Link>
              )}
            </div>
            <div className="shrink-0 text-right">
              <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${COR_STATUS[i.status] || COR_STATUS.pendente}`}>
                {ROTULO_STATUS[i.status] || i.status}
              </span>
              <p className="mt-0.5 text-xs tabular-nums text-gray-500">
                {i.pontos === null ? `— de ${i.maximo}` : `${i.pontos} de ${i.maximo}`}
              </p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function ListaPendencias({ pendencias, mostrarAcoes = true }) {
  if (!pendencias?.length) return null
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-amber-800">
        <CircleAlert size={15} aria-hidden="true" /> Informações pendentes
      </p>
      <ul className="space-y-1.5">
        {pendencias.map(p => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-amber-900">
            <span className="min-w-0">{p.texto}</span>
            {mostrarAcoes && p.acao && (
              <Link to={p.acao.link} className="inline-flex items-center gap-0.5 text-xs font-semibold text-marca">
                {p.acao.texto} <ChevronRight size={13} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ListaRecomendacoes({ recomendacoes, mostrarAcoes = true }) {
  if (!recomendacoes?.length) return null
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-gray-900">Recomendações</p>
      <ul className="space-y-1.5">
        {recomendacoes.map(r => (
          <li key={r.texto} className="flex items-start gap-2 text-sm text-gray-700">
            <Lightbulb size={15} className="mt-0.5 shrink-0 text-marca" aria-hidden="true" />
            <span className="min-w-0">
              {r.texto}
              {mostrarAcoes && r.acao && (
                <> <Link to={r.acao.link} className="whitespace-nowrap text-xs font-semibold text-marca">{r.acao.texto}</Link></>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ComoCalculamos() {
  return (
    <p className="text-[11px] leading-relaxed text-gray-500">
      Como calculamos: comprometimento da renda ({PESOS.gastos} pontos), reserva de emergência sobre as despesas
      essenciais ({PESOS.reserva}), parcelamentos ({PESOS.parcelamentos}) e investimentos fora da reserva
      ({PESOS.investimentos}), total de 100. Indicadores sem dados ficam fora da nota, que passa a ser parcial.
    </p>
  )
}

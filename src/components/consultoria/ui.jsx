import React from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { STATUS_AGENDAMENTO } from '../../lib/consultoria'

// Peças visuais da Almeida Consultoria, no padrão das telas de Consultoria.
export const painel = 'rounded-2xl border border-marca/15 bg-white shadow-sm'
export const bloco = 'rounded-xl bg-marca-100/50 border border-marca/10'
export const botaoPerigo = 'inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60'
export const botaoTexto = 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-marca transition-opacity hover:opacity-80'

export function ChipStatus({ status, className = '' }) {
  const cfg = STATUS_AGENDAMENTO[status] || { label: status, classe: 'bg-gray-100 text-gray-600' }
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${cfg.classe} ${className}`}>{cfg.label}</span>
}

export function Chip({ classe, children }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${classe}`}>{children}</span>
}

export function TituloSecao({ icone: Icone, titulo, descricao, acao }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {Icone && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca-100 text-marca"><Icone size={20} /></span>}
        <div className="min-w-0">
          <h2 className="text-base font-bold text-gray-900 sm:text-lg">{titulo}</h2>
          {descricao && <p className="mt-0.5 text-sm text-gray-600">{descricao}</p>}
        </div>
      </div>
      {acao}
    </div>
  )
}

export function EstadoVazio({ icone: Icone, titulo, texto, acao }) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      {Icone && <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-marca-100 text-marca"><Icone size={24} /></span>}
      <p className="text-sm font-semibold text-gray-900">{titulo}</p>
      {texto && <p className="mt-1 max-w-sm text-sm text-gray-600">{texto}</p>}
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  )
}

export function Carregando({ texto = 'Carregando...' }) {
  return <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500"><Loader2 size={18} className="animate-spin text-marca" />{texto}</div>
}

export function Aviso({ tipo = 'erro', children }) {
  const cores = { erro: 'border-red-200 bg-red-50 text-red-800', info: 'border-marca/15 bg-marca-100/50 text-gray-700', alerta: 'border-amber-200 bg-amber-50 text-amber-800' }
  return (
    <div role={tipo === 'erro' ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${cores[tipo]}`}>
      <AlertCircle size={16} className="mt-0.5 shrink-0" /><div className="min-w-0">{children}</div>
    </div>
  )
}

export function Campo({ rotulo, valor }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{rotulo}</p>
      <p className="mt-0.5 break-words text-sm font-semibold text-gray-900">{valor || '—'}</p>
    </div>
  )
}

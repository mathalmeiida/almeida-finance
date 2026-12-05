import React from 'react'
import { exibirMoeda } from '../../../lib/utils'

// Peças visuais comuns dos módulos do Almeida Empresas (mesmas classes da
// Home: card, btn-primary, btn-secondary, input, label).
export const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
export const mesBR = chave => { const [a, m] = String(chave).split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }
export const criarMoeda = (ocultar, carregando = false) => c => (carregando ? '…' : exibirMoeda((Number(c) || 0) / 100, ocultar))

export function Pendente({ children }) {
  return (
    <section className="card space-y-1" role="status" data-testid="modulo-pendente">
      <p className="text-sm font-semibold text-gray-900">Disponível após a atualização do banco</p>
      <p className="text-sm text-gray-600">{children || 'Esta função depende da atualização mais recente do Almeida Empresas no banco de dados.'}</p>
    </section>
  )
}

export function Numero({ rotulo, valor, detalhe, cor = '', testid }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 min-w-0" data-testid={testid}>
      <p className="text-[11px] text-gray-500 truncate">{rotulo}</p>
      <p className={`text-base font-bold tabular-nums truncate ${cor}`}>{valor}</p>
      {detalhe && <p className="text-[11px] text-gray-500 truncate">{detalhe}</p>}
    </div>
  )
}

export function Aviso({ tipo = 'erro', children, onFechar }) {
  if (!children) return null
  const cls = tipo === 'erro' ? 'text-red-700 bg-red-50' : 'text-emerald-800 bg-emerald-50'
  return (
    <p role={tipo === 'erro' ? 'alert' : 'status'} className={`text-sm rounded-xl p-3 flex items-start gap-2 ${cls}`}>
      <span className="flex-1">{children}</span>
      {onFechar && <button type="button" className="text-xs font-semibold" onClick={onFechar}>OK</button>}
    </p>
  )
}

export function Selo({ children, cor = 'bg-marca-100 text-marca' }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${cor}`}>{children}</span>
}

export function Vazio({ children }) {
  return <p className="text-sm text-gray-500">{children}</p>
}

// Executa uma ação por vez e traduz o erro (evita envio duplicado por toque repetido).
export function useAcao(traduzir) {
  const trava = React.useRef(false)
  const [ocupado, setOcupado] = React.useState(false)
  const [erro, setErro] = React.useState('')
  const [aviso, setAviso] = React.useState('')
  const rodar = React.useCallback(async (fn, msg) => {
    if (trava.current) return false
    trava.current = true; setOcupado(true); setErro(''); setAviso('')
    try { const r = await fn(); if (msg) setAviso(typeof msg === 'function' ? msg(r) : msg); return r ?? true }
    catch (e) { setErro(traduzir(e)); return false }
    finally { trava.current = false; setOcupado(false) }
  }, [traduzir])
  return { ocupado, erro, aviso, setErro, setAviso, rodar }
}

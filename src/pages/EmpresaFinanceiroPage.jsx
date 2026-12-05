import React, { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useAmbiente } from '../contexts/AmbienteContext'
import { useEmpresas } from '../hooks/useEmpresaPainel'
import EmpresaFinanceiro from '../components/EmpresaFinanceiro'
import './PlanosAcessos.css'

// Lançamentos, contas, fluxo e relatórios da empresa selecionada no Almeida
// Empresas (reaproveita o módulo financeiro empresarial existente).
export default function EmpresaFinanceiroPage() {
  const { usuario, somenteLeitura } = useAuth()
  const { empresaId, selecionarEmpresa } = useAmbiente()
  const [params] = useSearchParams()
  const { empresas, carregando, erro } = useEmpresas(somenteLeitura ? null : usuario?.id)
  const atual = empresas.find(e => e.id === empresaId) || empresas[0] || null
  useEffect(() => { if (atual && atual.id !== empresaId) selecionarEmpresa(atual.id) }, [atual, empresaId, selecionarEmpresa])
  if (somenteLeitura) return <div className="card">O Almeida Empresas é independente do modo Consultoria.</div>
  return (
    <div className="space-y-3 max-w-5xl mx-auto">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div><h1 className="text-xl font-bold">Lançamentos e contas</h1>{atual && <p className="text-sm text-gray-500">{atual.nome}</p>}</div>
        {empresas.length > 1 && <select className="input !w-auto" aria-label="Empresa" value={atual?.id || ''} onChange={e => selecionarEmpresa(e.target.value)}>{empresas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</select>}
      </div>
      {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{erro}</p>}
      {carregando ? <p className="text-sm text-gray-500">Carregando…</p>
        : !atual ? <div className="card space-y-2"><p className="text-sm">Nenhuma empresa ativa nesta conta.</p><Link className="btn-primary inline-flex" to="/acessos?aba=empresas">Usuários e acessos</Link></div>
        : <EmpresaFinanceiro key={atual.id + params.toString()} empresaId={atual.id} papel={atual.papel} parametros={Object.fromEntries(params.entries())} />}
    </div>
  )
}

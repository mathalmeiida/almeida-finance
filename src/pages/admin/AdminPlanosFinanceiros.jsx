import React, { useEffect, useMemo, useState } from 'react'
import { Loader2, Search, FileText, ChevronRight } from 'lucide-react'
import { useGestaoPlanos } from '../../hooks/usePlanosFinanceiros'

// Área dedicada aos planos financeiros dos clientes (mesmas tabelas do
// "Meu Plano Financeiro"; nada é duplicado). Sem gráficos.
const ROTULO = { rascunho: 'Em elaboração', ativo: 'Ativo', concluido: 'Concluído' }
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')

export default function AdminPlanosFinanceiros({ usuarios = [], abrirCliente }) {
  const { listar } = useGestaoPlanos()
  const [planos, setPlanos] = useState(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [status, setStatus] = useState('todos')

  useEffect(() => {
    let vivo = true
    listar().then(l => { if (vivo) setPlanos(l) }, e => { if (vivo) { setErro(e?.message || 'Não foi possível carregar os planos.'); setPlanos([]) } })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const porId = useMemo(() => new Map(usuarios.map(u => [u.id, u])), [usuarios])
  const linhas = useMemo(() => (planos || []).map(p => {
    const objs = p.plano_objetivos || []
    const feitos = objs.filter(o => o.concluido_em).length
    return { ...p, cliente: porId.get(p.cliente_id), objetivos: objs.length, feitos, pendentes: objs.length - feitos }
  }), [planos, porId])

  const filtradas = linhas.filter(l => {
    if (status !== 'todos' && l.status !== status) return false
    const t = busca.trim().toLocaleLowerCase('pt-BR')
    return !t || `${l.titulo || ''} ${l.cliente?.nome || ''} ${l.cliente?.email || ''}`.toLocaleLowerCase('pt-BR').includes(t)
  })
  const contar = s => linhas.filter(l => l.status === s).length
  const pendentesTotal = linhas.filter(l => l.status === 'ativo').reduce((s, l) => s + l.pendentes, 0)

  if (planos == null) return <div className="flex justify-center py-16"><Loader2 size={26} className="animate-spin text-marca" /></div>

  return (
    <div className="space-y-4" data-testid="admin-planos-financeiros">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[['Planos ativos', contar('ativo')], ['Em elaboração', contar('rascunho')], ['Concluídos', contar('concluido')], ['Tarefas pendentes', pendentesTotal]].map(([r, v]) => (
          <div key={r} className="card !p-4"><p className="text-xs text-gray-500">{r}</p><p className="text-2xl font-bold text-gray-900 tabular-nums">{v}</p></div>
        ))}
      </div>
      <div className="card space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <label className="flex flex-1 items-center gap-2 rounded-xl bg-gray-100 px-3 py-2.5 min-w-0">
            <Search size={16} className="text-gray-500 shrink-0" />
            <input className="bg-transparent outline-none w-full text-sm" placeholder="Buscar por cliente ou título" value={busca} onChange={e => setBusca(e.target.value)} />
          </label>
          <select className="bg-gray-100 rounded-lg p-2 text-sm" value={status} onChange={e => setStatus(e.target.value)} aria-label="Filtrar status">
            <option value="todos">Todos</option><option value="ativo">Ativos</option><option value="rascunho">Em elaboração</option><option value="concluido">Concluídos</option>
          </select>
        </div>
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {!filtradas.length ? <p className="text-sm text-gray-500 py-6 text-center">Nenhum plano encontrado.</p> : (
          <ul className="divide-y divide-gray-100">
            {filtradas.map(l => (
              <li key={l.id}>
                <button type="button" onClick={() => l.cliente && abrirCliente?.(l.cliente)} className="w-full flex items-center gap-3 py-3 text-left hover:bg-gray-50 rounded-lg px-2">
                  <span className="w-9 h-9 rounded-xl bg-marca-100 text-marca flex items-center justify-center shrink-0"><FileText size={17} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-900 truncate">{l.titulo || 'Plano financeiro'}</span>
                    <span className="block text-xs text-gray-500 truncate">{l.cliente?.nome || l.cliente?.email || 'Cliente'} · {ROTULO[l.status] || l.status} · objetivos {l.feitos}/{l.objetivos} · revisão {dataBR(l.data_fim)}</span>
                  </span>
                  {l.objetivos > 0 && (
                    <span className="hidden sm:inline-flex items-center gap-2">
                      <span className="h-1.5 w-16 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full bg-marca" style={{ width: `${Math.round((l.feitos / l.objetivos) * 100)}%` }} /></span>
                    </span>
                  )}
                  <ChevronRight size={16} className="text-gray-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

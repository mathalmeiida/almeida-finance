import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowUp, Eye, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useGestaoPlanos, TIPOS_OBJETIVO } from '../../hooks/usePlanosFinanceiros'
import { supabase } from '../../lib/supabase'
import { CATEGORIAS_CUSTO } from '../../lib/custoDeVida'
import { ROTULO_OBJETIVO, diaISO, formatarDataCurta } from '../../lib/consultoria'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { Aviso, Carregando, TituloSecao, painel } from '../../components/consultoria/ui'

const novoObjetivo = () => ({ chave: crypto.randomUUID(), tipo: 'tarefa', titulo: '', orientacao: '', vinculo_id: '', valor_alvo: '', prazo: '', prioridade: 'media' })

function validar(plano, objetivos) {
  if (!plano.cliente_id) return 'Selecione o cliente.'
  if (!plano.titulo.trim()) return 'Informe o título do plano.'
  if (plano.data_fim && plano.data_fim < plano.data_inicio) return 'A data final precisa ser depois da inicial.'
  for (const [i, o] of objetivos.entries()) {
    const t = TIPOS_OBJETIVO[o.tipo]
    if (!o.titulo.trim()) return `Objetivo ${i + 1}: informe o título.`
    if (t.precisaAlvo && !(Number(o.valor_alvo) > 0)) return `Objetivo ${i + 1}: informe o valor de referência.`
    if (t.precisaVinculo && !o.vinculo_id) return `Objetivo ${i + 1}: selecione ${o.tipo === 'meta' ? 'a meta' : 'a categoria'}.`
  }
  return ''
}

export default function AdminCriarPlanoFinanceiro() {
  const { ehAdmin, idUsuarioLogado } = useAuth()
  const navigate = useNavigate()
  const { id: planoId } = useParams()
  const [params] = useSearchParams()
  const gestao = useGestaoPlanos()

  const [plano, setPlano] = useState({ cliente_id: params.get('cliente') || '', agendamento_id: params.get('agendamento') || '', titulo: '', descricao: '', diagnostico: '', data_inicio: diaISO(0), data_fim: '', status: 'rascunho' })
  const [objetivos, setObjetivos] = useState([novoObjetivo()])
  const [clientes, setClientes] = useState([])
  const [busca, setBusca] = useState('')
  const [metas, setMetas] = useState({ lista: [], semAcesso: false })
  const [atendimentos, setAtendimentos] = useState([])
  const [carregando, setCarregando] = useState(!!planoId)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    supabase.from('perfis').select('id, nome, email').order('nome').then(({ data }) => setClientes((data || []).filter(c => c.id !== idUsuarioLogado)))
  }, [idUsuarioLogado])

  useEffect(() => {
    if (!planoId) return
    gestao.buscar(planoId).then(p => {
      setPlano({ id: p.id, cliente_id: p.cliente_id, agendamento_id: p.agendamento_id || '', titulo: p.titulo, descricao: p.descricao || '', diagnostico: p.diagnostico || '', data_inicio: p.data_inicio, data_fim: p.data_fim || '', status: p.status })
      setObjetivos((p.plano_objetivos || []).map(o => ({ ...o, chave: o.id, orientacao: o.orientacao || '', vinculo_id: o.vinculo_id || '', valor_alvo: o.valor_alvo ?? '', prazo: o.prazo || '' })))
    }).catch(e => setErro(traduzirErro(e))).finally(() => setCarregando(false))
  }, [planoId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Metas (só com acesso autorizado pelo cliente) e atendimentos do cliente.
  useEffect(() => {
    if (!plano.cliente_id) { setMetas({ lista: [], semAcesso: false }); setAtendimentos([]); return }
    let ativo = true
    Promise.all([
      supabase.from('metas').select('id, nome, valor_desejado').eq('usuario_id', plano.cliente_id).order('nome'),
      supabase.from('consultoria_acessos').select('status').eq('cliente_id', plano.cliente_id).eq('consultor_id', idUsuarioLogado).maybeSingle(),
      supabase.from('agendamentos').select('id, data, horario, objetivo, status').eq('cliente_id', plano.cliente_id).in('status', ['concluido', 'confirmado', 'em_andamento']).order('data', { ascending: false }),
    ]).then(([m, a, ag]) => {
      if (!ativo) return
      setMetas({ lista: m.data || [], semAcesso: a.data?.status !== 'autorizado' })
      setAtendimentos(ag.data || [])
    })
    return () => { ativo = false }
  }, [plano.cliente_id, idUsuarioLogado])

  const clientesFiltrados = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return t ? clientes.filter(c => `${c.nome || ''} ${c.email || ''}`.toLowerCase().includes(t)) : clientes
  }, [clientes, busca])

  const alterarObj = (chave, campo, valor) => setObjetivos(l => l.map(o => (o.chave === chave ? { ...o, [campo]: valor, ...(campo === 'tipo' ? { vinculo_id: '', valor_alvo: '' } : {}) } : o)))
  const mover = (i, d) => setObjetivos(l => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n })

  async function salvar(publicar) {
    const msg = validar(plano, objetivos)
    if (msg) return setErro(msg)
    if (publicar && !objetivos.length) return setErro('Adicione ao menos um objetivo para publicar.')
    setSalvando(true); setErro('')
    try {
      const id = await gestao.salvar(plano, objetivos)
      if (publicar) await gestao.publicar(id)
      navigate('/admin/agenda', { replace: true })
    } catch (e) { setErro(traduzirErro(e)) } finally { setSalvando(false) }
  }

  if (!ehAdmin) return <div className="card m-4"><p className="text-sm text-red-700">Acesso restrito ao consultor.</p></div>
  if (carregando) return <Carregando texto="Carregando plano..." />

  const cliente = clientes.find(c => c.id === plano.cliente_id)
  const publicado = plano.status === 'ativo'

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 p-4 pb-12 text-gray-900 sm:p-6">
      <Link to="/admin/agenda" className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"><ArrowLeft size={17} /> Agenda da consultoria</Link>

      <section className={`${painel} space-y-4 p-5 sm:p-6`}>
        <TituloSecao titulo={planoId ? 'Editar plano financeiro' : 'Novo plano financeiro'} descricao="Objetivos ligados aos dados do app têm o progresso calculado automaticamente para o cliente." />
        {publicado && <Aviso tipo="info">Este plano está publicado: as alterações aparecem para o cliente assim que você salvar.</Aviso>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="p-cliente">Cliente</label>
            {planoId ? <p className="text-sm font-semibold">{cliente?.nome || cliente?.email || 'Cliente'}</p> : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input className="input" placeholder="Buscar por nome ou e-mail" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar cliente" />
                <select id="p-cliente" className="input" value={plano.cliente_id} onChange={e => setPlano({ ...plano, cliente_id: e.target.value, agendamento_id: '' })}>
                  <option value="">Selecione</option>
                  {clientesFiltrados.map(c => <option key={c.id} value={c.id}>{c.nome || c.email}{c.nome && c.email ? ` (${c.email})` : ''}</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="sm:col-span-2"><label className="label" htmlFor="p-titulo">Título</label>
            <input id="p-titulo" className="input" maxLength={120} value={plano.titulo} onChange={e => setPlano({ ...plano, titulo: e.target.value })} placeholder="Ex.: Plano para sair do cheque especial" /></div>
          <div><label className="label" htmlFor="p-ini">Início</label><input id="p-ini" type="date" className="input" value={plano.data_inicio} onChange={e => setPlano({ ...plano, data_inicio: e.target.value })} /></div>
          <div><label className="label" htmlFor="p-fim">Término (opcional)</label><input id="p-fim" type="date" className="input" value={plano.data_fim} onChange={e => setPlano({ ...plano, data_fim: e.target.value })} /></div>
          {atendimentos.length > 0 && (
            <div className="sm:col-span-2"><label className="label" htmlFor="p-ag">Atendimento de origem (opcional)</label>
              <select id="p-ag" className="input" value={plano.agendamento_id} onChange={e => setPlano({ ...plano, agendamento_id: e.target.value })}>
                <option value="">Nenhum</option>
                {atendimentos.map(a => <option key={a.id} value={a.id}>{formatarDataCurta(a.data)} · {ROTULO_OBJETIVO[a.objetivo] || 'Consultoria'}</option>)}
              </select></div>
          )}
          <div className="sm:col-span-2"><label className="label" htmlFor="p-desc">Apresentação do plano</label>
            <textarea id="p-desc" className="input resize-none" rows={3} maxLength={2000} value={plano.descricao} onChange={e => setPlano({ ...plano, descricao: e.target.value })} placeholder="O objetivo geral e como o plano está organizado." /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="p-diag">Diagnóstico do consultor</label>
            <textarea id="p-diag" className="input resize-none" rows={4} maxLength={5000} value={plano.diagnostico} onChange={e => setPlano({ ...plano, diagnostico: e.target.value })} placeholder="Situação encontrada, pontos fortes e riscos." /></div>
        </div>
      </section>

      <section className={`${painel} space-y-4 p-5 sm:p-6`}>
        <TituloSecao titulo={`Objetivos (${objetivos.length})`} descricao="Tarefas são concluídas pelo cliente. Os demais acompanham os dados reais do app."
          acao={<button type="button" className="btn-secondary inline-flex items-center gap-1.5" onClick={() => setObjetivos(l => [...l, novoObjetivo()])}><Plus size={16} /> Objetivo</button>} />
        {metas.semAcesso && plano.cliente_id && <Aviso tipo="alerta">Sem acesso autorizado aos dados deste cliente: objetivos do tipo “Meta do aplicativo” ficam indisponíveis até ele autorizar.</Aviso>}
        <ol className="space-y-3">
          {objetivos.map((o, i) => {
            const t = TIPOS_OBJETIVO[o.tipo]
            return (
              <li key={o.chave} className="rounded-2xl border border-gray-100 bg-gray-50/60 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-gray-900">Objetivo {i + 1}</span>
                  <div className="flex gap-1">
                    <button type="button" className="touch-target rounded-lg hover:bg-white" aria-label="Mover para cima" onClick={() => mover(i, -1)} disabled={i === 0}><ArrowUp size={15} /></button>
                    <button type="button" className="touch-target rounded-lg hover:bg-white" aria-label="Mover para baixo" onClick={() => mover(i, 1)} disabled={i === objetivos.length - 1}><ArrowDown size={15} /></button>
                    <button type="button" className="touch-target rounded-lg text-red-600 hover:bg-red-50" aria-label="Remover objetivo" onClick={() => setObjetivos(l => l.filter(x => x.chave !== o.chave))}><Trash2 size={15} /></button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div><label className="label" htmlFor={`t-${o.chave}`}>Tipo</label>
                    <select id={`t-${o.chave}`} className="input" value={o.tipo} onChange={e => alterarObj(o.chave, 'tipo', e.target.value)}>
                      {Object.entries(TIPOS_OBJETIVO).map(([k, v]) => <option key={k} value={k} disabled={k === 'meta' && metas.semAcesso}>{v.label}</option>)}
                    </select></div>
                  <div><label className="label" htmlFor={`n-${o.chave}`}>Título</label>
                    <input id={`n-${o.chave}`} className="input" maxLength={160} value={o.titulo} onChange={e => alterarObj(o.chave, 'titulo', e.target.value)} /></div>
                  {o.tipo === 'meta' && (
                    <div><label className="label" htmlFor={`v-${o.chave}`}>Meta</label>
                      <select id={`v-${o.chave}`} className="input" value={o.vinculo_id} onChange={e => alterarObj(o.chave, 'vinculo_id', e.target.value)}>
                        <option value="">Selecione</option>{metas.lista.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                      </select></div>
                  )}
                  {o.tipo === 'gasto_categoria' && (
                    <div><label className="label" htmlFor={`v-${o.chave}`}>Categoria do custo de vida</label>
                      <select id={`v-${o.chave}`} className="input" value={o.vinculo_id} onChange={e => alterarObj(o.chave, 'vinculo_id', e.target.value)}>
                        <option value="">Selecione</option>{CATEGORIAS_CUSTO.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </select></div>
                  )}
                  {o.tipo !== 'tarefa' && (
                    <div><label className="label" htmlFor={`a-${o.chave}`}>{t.sentido === 'limite' ? 'Limite mensal (R$)' : `Valor objetivo (R$)${t.precisaAlvo ? '' : ' — opcional'}`}</label>
                      <input id={`a-${o.chave}`} type="number" min="0.01" step="0.01" inputMode="decimal" className="input" value={o.valor_alvo} onChange={e => alterarObj(o.chave, 'valor_alvo', e.target.value)} /></div>
                  )}
                  <div><label className="label" htmlFor={`d-${o.chave}`}>Prazo (opcional)</label>
                    <input id={`d-${o.chave}`} type="date" className="input" value={o.prazo} onChange={e => alterarObj(o.chave, 'prazo', e.target.value)} /></div>
                  <div><label className="label" htmlFor={`p-${o.chave}`}>Prioridade</label>
                    <select id={`p-${o.chave}`} className="input" value={o.prioridade} onChange={e => alterarObj(o.chave, 'prioridade', e.target.value)}>
                      <option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option>
                    </select></div>
                  <div className="sm:col-span-2"><label className="label" htmlFor={`o-${o.chave}`}>Orientação ao cliente</label>
                    <textarea id={`o-${o.chave}`} className="input resize-none" rows={2} maxLength={3000} value={o.orientacao} onChange={e => alterarObj(o.chave, 'orientacao', e.target.value)} placeholder="Como chegar lá, passo a passo." /></div>
                </div>
                {o.tipo === 'reserva' && <p className="mt-2 text-xs text-gray-500">Sem valor, usa a meta de reserva que o cliente definiu na Home.</p>}
              </li>
            )
          })}
        </ol>
      </section>

      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="button" className="btn-secondary inline-flex flex-1 items-center justify-center gap-2" disabled={salvando} onClick={() => salvar(false)}>
          {salvando ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {publicado ? 'Salvar alterações' : 'Salvar rascunho'}
        </button>
        {!publicado && (
          <button type="button" className="btn-primary inline-flex flex-1 items-center justify-center gap-2" disabled={salvando} onClick={() => salvar(true)}>
            <Eye size={16} /> Publicar para o cliente
          </button>
        )}
      </div>
    </div>
  )
}

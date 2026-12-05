import React, { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Bell, CalendarClock, CalendarDays, CalendarPlus, CheckCircle2, ClipboardList, Clock, Loader2,
  MessageCircle, Plus, RefreshCw, StickyNote, Trash2, Video, XCircle,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useAgendamentos, useBloqueios, useDisponibilidade, useNotasConsultoria } from '../../hooks/useAgendamentos'
import { useNotificacoesConsultoria } from '../../hooks/useNotificacoesConsultoria'
import { useGestaoPlanos } from '../../hooks/usePlanosFinanceiros'
import Modal from '../../components/Modal'
import ReagendarConsultoria from '../../components/consultoria/ReagendarConsultoria'
import SalaEspera from '../../components/consultoria/SalaEspera'
import VideoConsultoria from '../../components/consultoria/VideoConsultoria'
import ListaNotificacoes from '../../components/consultoria/ListaNotificacoes'
import { Aviso, Campo, Carregando, Chip, ChipStatus, EstadoVazio, TituloSecao, botaoPerigo, painel } from '../../components/consultoria/ui'
import {
  OBJETIVOS, ROTULO_OBJETIVO, STATUS_ATIVOS, diaISO, formatarDataCurta, formatarDataHora, formatarDataLonga,
  formatarHora, inicioAgendamento, situacaoSala,
} from '../../lib/consultoria'
import { linkWhatsApp, mascararTelefone } from '../../lib/utils'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { supabase } from '../../lib/supabase'

const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const ABAS = [
  { id: 'agenda', label: 'Agenda', icone: CalendarDays },
  { id: 'disponibilidade', label: 'Disponibilidade', icone: Clock },
  { id: 'bloqueios', label: 'Bloqueios', icone: CalendarClock },
  { id: 'avisos', label: 'Avisos', icone: Bell },
]
const FILTROS = [
  { id: 'proximos', label: 'Próximos' }, { id: 'pendentes', label: 'A confirmar' },
  { id: 'hoje', label: 'Hoje' }, { id: 'concluidos', label: 'Concluídos' },
  { id: 'cancelados', label: 'Cancelados' }, { id: 'historico', label: 'Histórico' },
]
// Rota declarada em App.jsx: /admin/planos/editar/:id
const rotaEditarPlano = id => `/admin/planos/editar/${encodeURIComponent(id)}`
const STATUS_PLANO = {
  rascunho: { label: 'Rascunho', classe: 'bg-gray-100 text-gray-700' }, ativo: { label: 'Publicado', classe: 'bg-emerald-50 text-emerald-700' },
  concluido: { label: 'Concluído', classe: 'bg-marca-100 text-marca' }, arquivado: { label: 'Arquivado', classe: 'bg-gray-100 text-gray-500' },
}

// ── Modal de um agendamento ─────────────────────────────────────────────────
function ModalAgendamento({ ag, onFechar, acoes, onAbrirSala, modoInicial = 'ver' }) {
  const navigate = useNavigate()
  const [modo, setModo] = useState(modoInicial) // ver | cancelar | reagendar | concluir
  const [texto, setTexto] = useState({ motivo: '', resumo: ag.resumo_cliente || '', proximos: ag.proximos_passos || '', nota: '' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const notas = useNotasConsultoria(ag.cliente_id)
  const sala = situacaoSala(ag, new Date(), { ehAdmin: true })

  async function executar(fn) {
    setSalvando(true); setErro('')
    try { await fn(); return true } catch (e) { setErro(traduzirErro(e)); return false } finally { setSalvando(false) }
  }

  if (modo === 'reagendar') {
    return <ReagendarConsultoria agendamento={ag} aberto porConsultor onFechar={() => setModo('ver')}
      onConfirmar={async (d, h) => { await acoes.reagendar(ag.id, d, h); onFechar() }} />
  }

  if (modo === 'cancelar') {
    return (
      <Modal aberto onFechar={() => setModo('ver')} titulo="Cancelar consultoria">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">O cliente recebe um aviso com o motivo informado.</p>
          <div><label htmlFor="adm-motivo" className="label">Motivo</label>
            <textarea id="adm-motivo" className="input resize-none" rows={3} maxLength={500} value={texto.motivo} onChange={e => setTexto(t => ({ ...t, motivo: e.target.value }))} /></div>
          {erro && <Aviso>{erro}</Aviso>}
          <div className="flex gap-3">
            <button type="button" className="btn-secondary flex-1" onClick={() => setModo('ver')}>Voltar</button>
            <button type="button" className={`${botaoPerigo} flex-1`} disabled={salvando || !texto.motivo.trim()}
              onClick={async () => { if (await executar(() => acoes.cancelar(ag.id, texto.motivo))) onFechar() }}>Cancelar consultoria</button>
          </div>
        </div>
      </Modal>
    )
  }

  if (modo === 'concluir') {
    const jaConcluido = ag.status === 'concluido'
    return (
      <Modal aberto onFechar={() => setModo('ver')} titulo={jaConcluido ? 'Resumo do atendimento' : 'Concluir atendimento'} tamanho="lg">
        <div className="space-y-4">
          <div><label htmlFor="adm-resumo" className="label">Resumo para o cliente</label>
            <textarea id="adm-resumo" className="input resize-none" rows={4} maxLength={5000} value={texto.resumo} onChange={e => setTexto(t => ({ ...t, resumo: e.target.value }))}
              placeholder="Principais pontos conversados e conclusões." /></div>
          <div><label htmlFor="adm-proximos" className="label">Próximos passos</label>
            <textarea id="adm-proximos" className="input resize-none" rows={3} maxLength={5000} value={texto.proximos} onChange={e => setTexto(t => ({ ...t, proximos: e.target.value }))}
              placeholder="O que o cliente deve fazer até o próximo encontro." /></div>
          <div><label htmlFor="adm-nota" className="label">Nota interna (o cliente não vê)</label>
            <textarea id="adm-nota" className="input resize-none" rows={2} maxLength={5000} value={texto.nota} onChange={e => setTexto(t => ({ ...t, nota: e.target.value }))} /></div>
          {erro && <Aviso>{erro}</Aviso>}
          <div className="flex gap-3">
            <button type="button" className="btn-secondary flex-1" onClick={() => setModo('ver')}>Voltar</button>
            <button type="button" className="btn-primary flex flex-1 items-center justify-center gap-2" disabled={salvando}
              onClick={async () => {
                const ok = await executar(async () => {
                  if (jaConcluido) await acoes.registrarResumo(ag.id, texto)
                  else await acoes.concluir(ag.id, texto)
                  if (texto.nota.trim() && ag.cliente_id) await notas.adicionar(texto.nota, ag.id)
                })
                if (ok) onFechar()
              }}>
              {salvando ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} {jaConcluido ? 'Salvar resumo' : 'Concluir e enviar resumo'}
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  const ativo = STATUS_ATIVOS.includes(ag.status)
  return (
    <Modal aberto onFechar={onFechar} titulo="Consultoria" tamanho="lg">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><ChipStatus status={ag.status} />{ag.reagendado_de && <Chip classe="bg-gray-100 text-gray-600">Reagendada</Chip>}</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo rotulo="Cliente" valor={ag.nome} />
          <Campo rotulo="WhatsApp" valor={ag.whatsapp ? <a className="text-marca underline" href={linkWhatsApp(ag.whatsapp)} target="_blank" rel="noopener noreferrer">{mascararTelefone(ag.whatsapp)}</a> : null} />
          <Campo rotulo="Data" valor={<span className="capitalize">{formatarDataLonga(ag.data)}</span>} />
          <Campo rotulo="Horário" valor={`${formatarHora(ag.horario)} · ${ag.duracao_minutos || 60} min`} />
          <Campo rotulo="Objetivo" valor={ROTULO_OBJETIVO[ag.objetivo]} />
          {ag.status === 'cancelado' && <Campo rotulo="Cancelada por" valor={ag.cancelado_por === 'cliente' ? 'Cliente' : 'Consultor'} />}
        </div>
        {ag.observacoes && <Campo rotulo="Pedido do cliente" valor={<span className="whitespace-pre-line font-normal text-gray-700">{ag.observacoes}</span>} />}
        {ag.motivo_cancelamento && <Aviso tipo="alerta">Motivo do cancelamento: {ag.motivo_cancelamento}</Aviso>}
        {ag.resumo_cliente && <Campo rotulo="Resumo enviado ao cliente" valor={<span className="whitespace-pre-line font-normal text-gray-700">{ag.resumo_cliente}</span>} />}
        {!ag.cliente_id && <Aviso tipo="info">Agendamento sem conta vinculada: a sala de vídeo e os avisos do app ficam indisponíveis. Use o WhatsApp.</Aviso>}

        {erro && <Aviso>{erro}</Aviso>}

        <div className="flex flex-wrap gap-2">
          {ag.status === 'pendente' && <button type="button" className="btn-primary inline-flex items-center gap-2" disabled={salvando} onClick={() => executar(() => acoes.confirmar(ag.id))}><CheckCircle2 size={16} /> Confirmar</button>}
          {['confirmado', 'em_andamento'].includes(ag.status) && ag.cliente_id && (
            sala.podeEntrar
              ? <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => onAbrirSala(ag)}><Video size={16} /> {ag.status === 'em_andamento' ? 'Voltar à sala' : 'Abrir sala'}</button>
              : <span className="self-center text-xs text-gray-500">{sala.motivo}</span>
          )}
          {['confirmado', 'em_andamento'].includes(ag.status) && <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setModo('concluir')}><CheckCircle2 size={16} /> Concluir</button>}
          {ag.status === 'concluido' && <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setModo('concluir')}><StickyNote size={16} /> {ag.resumo_cliente ? 'Editar resumo' : 'Registrar resumo'}</button>}
          {['pendente', 'confirmado'].includes(ag.status) && <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setModo('reagendar')}><CalendarClock size={16} /> Reagendar</button>}
          {ativo && <button type="button" className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50" onClick={() => setModo('cancelar')}><XCircle size={16} /> Cancelar</button>}
          {ag.cliente_id && <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => navigate(`/admin/planos/criar?cliente=${ag.cliente_id}&agendamento=${ag.id}`)}><ClipboardList size={16} /> Criar plano</button>}
        </div>

        {ag.cliente_id && (
          <div className="border-t border-gray-100 pt-4">
            <p className="text-sm font-semibold text-gray-900">Notas internas sobre o cliente</p>
            <form className="mt-2 flex gap-2" onSubmit={async e => { e.preventDefault(); if (!texto.nota.trim()) return; if (await executar(() => notas.adicionar(texto.nota, ag.id))) setTexto(t => ({ ...t, nota: '' })) }}>
              <input className="input flex-1" maxLength={5000} value={texto.nota} onChange={e => setTexto(t => ({ ...t, nota: e.target.value }))} placeholder="Anotação visível só para você" aria-label="Nova nota interna" />
              <button type="submit" className="btn-secondary" disabled={salvando || !texto.nota.trim()}>Salvar</button>
            </form>
            {notas.carregando ? <Carregando /> : notas.notas.length > 0 && (
              <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
                {notas.notas.map(n => <li key={n.id} className="rounded-xl bg-gray-50 p-2.5 text-sm text-gray-700"><span className="block text-[11px] text-gray-400">{formatarDataHora(n.criado_em)}</span><span className="whitespace-pre-line">{n.texto}</span></li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

// ── Novo agendamento pelo consultor (a partir de um interesse ou manual) ──
function ModalNovoAgendamento({ interesse, onFechar, criar }) {
  const [f, setF] = useState({
    nome: interesse?.nome || '', whatsapp: interesse?.whatsapp || '', data: diaISO(1), horario: '10:00',
    objetivo: 'organizacao_financeira', observacoes: '', duracao_minutos: 60,
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  async function salvar(e) {
    e.preventDefault()
    if (!f.nome.trim() || !f.data || !f.horario) return setErro('Informe nome, data e horário.')
    setSalvando(true); setErro('')
    try {
      await criar({ ...f, nome: f.nome.trim(), whatsapp: String(f.whatsapp).replace(/\D/g, '') || null, cliente_id: interesse?.usuario_id, interesse_id: interesse?.id })
      onFechar()
    } catch (err) { setErro(traduzirErro(err)) } finally { setSalvando(false) }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Novo agendamento" tamanho="lg">
      <form className="space-y-4" onSubmit={salvar}>
        {interesse ? <Aviso tipo="info">A partir do interesse de <strong>{interesse.nome}</strong>. O cliente recebe a confirmação no app.</Aviso>
          : <Aviso tipo="info">Sem conta vinculada, o atendimento é combinado pelo WhatsApp (sem sala no app).</Aviso>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="na-nome">Nome</label><input id="na-nome" className="input" maxLength={120} value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} /></div>
          <div><label className="label" htmlFor="na-whats">WhatsApp</label><input id="na-whats" className="input" inputMode="numeric" value={mascararTelefone(f.whatsapp)} onChange={e => setF({ ...f, whatsapp: e.target.value })} /></div>
          <div><label className="label" htmlFor="na-data">Data</label><input id="na-data" type="date" min={diaISO(0)} className="input" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} /></div>
          <div><label className="label" htmlFor="na-hora">Horário</label><input id="na-hora" type="time" step={900} className="input" value={f.horario} onChange={e => setF({ ...f, horario: e.target.value })} /></div>
          <div><label className="label" htmlFor="na-obj">Objetivo</label>
            <select id="na-obj" className="input" value={f.objetivo} onChange={e => setF({ ...f, objetivo: e.target.value })}>{OBJETIVOS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
          <div><label className="label" htmlFor="na-dur">Duração</label>
            <select id="na-dur" className="input" value={f.duracao_minutos} onChange={e => setF({ ...f, duracao_minutos: Number(e.target.value) })}>{[30, 45, 60, 90].map(m => <option key={m} value={m}>{m} minutos</option>)}</select></div>
        </div>
        <div><label className="label" htmlFor="na-obs">Observações</label><textarea id="na-obs" className="input resize-none" rows={2} maxLength={1000} value={f.observacoes} onChange={e => setF({ ...f, observacoes: e.target.value })} /></div>
        {erro && <Aviso>{erro}</Aviso>}
        <div className="flex gap-3">
          <button type="button" className="btn-secondary flex-1" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn-primary flex-1" disabled={salvando}>{salvando ? 'Salvando...' : 'Agendar e confirmar'}</button>
        </div>
      </form>
    </Modal>
  )
}

// ── Abas ──────────────────────────────────────────────────────────────────
function AbaAgenda({ ag, onAbrir, onNovo }) {
  const [filtro, setFiltro] = useState('proximos')
  const hoje = diaISO(0)
  const agora = Date.now()
  const lista = useMemo(() => {
    const ativos = ag.agendamentos.filter(a => STATUS_ATIVOS.includes(a.status))
    const futuro = a => (inicioAgendamento(a)?.getTime() || 0) + ((a.duracao_minutos || 60) + 60) * 60000 >= agora
    if (filtro === 'pendentes') return ativos.filter(a => a.status === 'pendente' && futuro(a))
    if (filtro === 'hoje') return ag.agendamentos.filter(a => a.data === hoje && a.status !== 'reagendado')
    if (filtro === 'concluidos') return ag.agendamentos.filter(a => a.status === 'concluido').reverse()
    if (filtro === 'cancelados') return ag.agendamentos.filter(a => a.status === 'cancelado').reverse()
    if (filtro === 'historico') return ag.agendamentos.filter(a => a.status !== 'reagendado' && (!STATUS_ATIVOS.includes(a.status) || !futuro(a))).reverse()
    return ativos.filter(futuro)
  }, [ag.agendamentos, filtro, hoje, agora])

  const contagem = {
    pendentes: ag.agendamentos.filter(a => a.status === 'pendente').length,
    hoje: ag.agendamentos.filter(a => a.data === hoje && STATUS_ATIVOS.includes(a.status)).length,
    confirmadas: ag.agendamentos.filter(a => a.status === 'confirmado' && a.data >= hoje).length,
    concluidas: ag.agendamentos.filter(a => a.status === 'concluido').length,
    canceladas: ag.agendamentos.filter(a => a.status === 'cancelado').length,
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[['Hoje', contagem.hoje, 'hoje'], ['A confirmar', contagem.pendentes, 'pendentes'], ['Próximos confirmados', contagem.confirmadas, 'proximos'], ['Concluídos', contagem.concluidas, 'concluidos'], ['Cancelados', contagem.canceladas, 'cancelados']].map(([r, v, id]) => (
          <button type="button" key={r} onClick={() => setFiltro(id)} className={`rounded-xl border bg-white p-3 text-left ${filtro === id ? 'border-marca/40' : 'border-gray-100'}`}><p className="text-xs text-gray-500">{r}</p><p className="text-xl font-extrabold text-gray-900 tabular-nums">{v}</p></button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {FILTROS.map(f => (
            <button key={f.id} type="button" onClick={() => setFiltro(f.id)} aria-pressed={filtro === f.id}
              className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${filtro === f.id ? 'bg-marca text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>{f.label}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary inline-flex items-center gap-1.5" onClick={() => ag.recarregar()} aria-label="Atualizar agenda"><RefreshCw size={15} /></button>
          <button type="button" className="btn-primary inline-flex items-center gap-1.5" onClick={onNovo}><CalendarPlus size={16} /> Novo</button>
        </div>
      </div>
      {ag.erro && <Aviso>{ag.erro}</Aviso>}
      {ag.carregando ? <Carregando /> : !lista.length ? <EstadoVazio icone={CalendarDays} titulo="Nada por aqui" texto="Nenhum agendamento neste filtro." /> : (
        <ul className="space-y-2">
          {lista.map(a => (
            <li key={a.id}>
              <button type="button" onClick={() => onAbrir(a)} className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-gray-100 bg-white p-3 text-left transition-colors hover:border-marca/30">
                <span className="w-20 shrink-0 text-sm"><span className="block font-bold text-gray-900">{formatarDataCurta(a.data).slice(0, 5)}</span><span className="text-gray-500">{formatarHora(a.horario)}</span></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-gray-900">{a.nome}</span><span className="block truncate text-xs text-gray-500">{ROTULO_OBJETIVO[a.objetivo] || 'Consultoria'}</span></span>
                <ChipStatus status={a.status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AbaDisponibilidade() {
  const { disponibilidade, carregando, erro, criarDisponibilidade, atualizarDisponibilidade, removerDisponibilidade } = useDisponibilidade()
  const [f, setF] = useState({ dia_semana: 1, hora_inicio: '09:00', hora_fim: '18:00' })
  const [msg, setMsg] = useState('')
  async function add(e) {
    e.preventDefault(); setMsg('')
    if (f.hora_fim <= f.hora_inicio) return setMsg('O horário final precisa ser depois do inicial.')
    try { await criarDisponibilidade({ dia_semana: Number(f.dia_semana), hora_inicio: f.hora_inicio, hora_fim: f.hora_fim, ativo: true }) } catch (err) { setMsg(traduzirErro(err)) }
  }
  const porDia = DIAS_SEMANA.map((nome, i) => ({ nome, itens: disponibilidade.filter(d => d.dia_semana === i) }))
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">Janelas em que os clientes podem marcar atendimentos de 60 minutos (horário de Brasília, antecedência mínima de 2 horas).</p>
      <form onSubmit={add} className="grid grid-cols-1 gap-2 rounded-xl bg-gray-50 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <div><label className="label" htmlFor="d-dia">Dia</label><select id="d-dia" className="input" value={f.dia_semana} onChange={e => setF({ ...f, dia_semana: e.target.value })}>{DIAS_SEMANA.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
        <div><label className="label" htmlFor="d-ini">Início</label><input id="d-ini" type="time" className="input" value={f.hora_inicio} onChange={e => setF({ ...f, hora_inicio: e.target.value })} /></div>
        <div><label className="label" htmlFor="d-fim">Fim</label><input id="d-fim" type="time" className="input" value={f.hora_fim} onChange={e => setF({ ...f, hora_fim: e.target.value })} /></div>
        <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5"><Plus size={16} /> Adicionar</button>
      </form>
      {(msg || erro) && <Aviso>{msg || erro}</Aviso>}
      {carregando ? <Carregando /> : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white">
          {porDia.map(d => (
            <li key={d.nome} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <span className="w-24 shrink-0 text-sm font-semibold text-gray-900">{d.nome}</span>
              {d.itens.length ? d.itens.map(it => (
                <span key={it.id} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${it.ativo ? 'bg-marca-100 text-marca' : 'bg-gray-100 text-gray-400 line-through'}`}>
                  <button type="button" title={it.ativo ? 'Pausar' : 'Reativar'} onClick={() => atualizarDisponibilidade(it.id, { ativo: !it.ativo }).catch(err => setMsg(traduzirErro(err)))}>{formatarHora(it.hora_inicio)}–{formatarHora(it.hora_fim)}</button>
                  <button type="button" aria-label="Remover janela" onClick={() => { if (window.confirm('Remover esta janela?')) removerDisponibilidade(it.id).catch(err => setMsg(traduzirErro(err))) }}><Trash2 size={12} /></button>
                </span>
              )) : <span className="text-xs text-gray-400">Sem atendimento</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AbaBloqueios() {
  const { bloqueios, carregando, erro, criarBloqueio, removerBloqueio } = useBloqueios()
  const [f, setF] = useState({ data_inicio: diaISO(1), data_fim: diaISO(1), hora_inicio: '', hora_fim: '', motivo: '' })
  const [msg, setMsg] = useState('')
  async function add(e) {
    e.preventDefault(); setMsg('')
    if (f.data_fim < f.data_inicio) return setMsg('A data final precisa ser igual ou depois da inicial.')
    if (!!f.hora_inicio !== !!f.hora_fim || (f.hora_inicio && f.hora_fim <= f.hora_inicio)) return setMsg('Informe os dois horários (fim depois do início) ou deixe ambos vazios para o dia inteiro.')
    try {
      await criarBloqueio({ data_inicio: f.data_inicio, data_fim: f.data_fim, hora_inicio: f.hora_inicio || null, hora_fim: f.hora_fim || null, motivo: f.motivo.trim() || null })
      setF(v => ({ ...v, motivo: '' }))
    } catch (err) { setMsg(traduzirErro(err)) }
  }
  const futuros = bloqueios.filter(b => b.data_fim >= diaISO(0))
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">Férias, feriados e compromissos. Horários bloqueados somem da agenda dos clientes.</p>
      <form onSubmit={add} className="grid grid-cols-1 gap-2 rounded-xl bg-gray-50 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1.4fr_auto] lg:items-end">
        <div><label className="label" htmlFor="b-di">De</label><input id="b-di" type="date" className="input" value={f.data_inicio} onChange={e => setF({ ...f, data_inicio: e.target.value })} /></div>
        <div><label className="label" htmlFor="b-df">Até</label><input id="b-df" type="date" className="input" value={f.data_fim} onChange={e => setF({ ...f, data_fim: e.target.value })} /></div>
        <div><label className="label" htmlFor="b-hi">Das (opcional)</label><input id="b-hi" type="time" className="input" value={f.hora_inicio} onChange={e => setF({ ...f, hora_inicio: e.target.value })} /></div>
        <div><label className="label" htmlFor="b-hf">Às (opcional)</label><input id="b-hf" type="time" className="input" value={f.hora_fim} onChange={e => setF({ ...f, hora_fim: e.target.value })} /></div>
        <div><label className="label" htmlFor="b-m">Motivo</label><input id="b-m" className="input" maxLength={200} value={f.motivo} onChange={e => setF({ ...f, motivo: e.target.value })} placeholder="Ex.: feriado" /></div>
        <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5"><Plus size={16} /> Bloquear</button>
      </form>
      {(msg || erro) && <Aviso>{msg || erro}</Aviso>}
      {carregando ? <Carregando /> : !futuros.length ? <EstadoVazio icone={CalendarClock} titulo="Nenhum bloqueio futuro" /> : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 bg-white">
          {futuros.map(b => (
            <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">{formatarDataCurta(b.data_inicio)}{b.data_fim !== b.data_inicio ? ` a ${formatarDataCurta(b.data_fim)}` : ''}</p>
                <p className="text-xs text-gray-500">{b.hora_inicio ? `${formatarHora(b.hora_inicio)} às ${formatarHora(b.hora_fim)}` : 'Dia inteiro'}{b.motivo ? ` · ${b.motivo}` : ''}</p>
              </div>
              <button type="button" className="touch-target rounded-lg text-red-600 hover:bg-red-50" aria-label="Remover bloqueio" onClick={() => { if (window.confirm('Remover este bloqueio?')) removerBloqueio(b.id).catch(err => setMsg(traduzirErro(err))) }}><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Área única de planos financeiros (menu "Planos financeiros" da Central e
// perfil do cliente). clienteId: restringe a um cliente.
export function AbaPlanos({ clienteId = null, onAbrirCliente }) {
  const navigate = useNavigate()
  const gestao = useGestaoPlanos()
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('todos')
  const [planos, setPlanos] = useState([])
  const [nomes, setNomes] = useState({})
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  async function carregar() {
    setCarregando(true); setErro('')
    try {
      const lista = await gestao.listar(clienteId ? { clienteId } : {})
      setPlanos(lista)
      const ids = [...new Set(lista.map(p => p.cliente_id))]
      if (ids.length) {
        const { data } = await supabase.from('perfis').select('id, nome').in('id', ids)
        setNomes(Object.fromEntries((data || []).map(p => [p.id, p.nome])))
      }
    } catch (e) { setErro(traduzirErro(e)) } finally { setCarregando(false) }
  }
  useEffect(() => { carregar() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function acao(fn) { setErro(''); try { await fn(); await carregar() } catch (e) { setErro(traduzirErro(e)) } }

  const contar = s => planos.filter(p => p.status === s).length
  const tarefasPendentes = planos.filter(p => p.status === 'ativo')
    .reduce((s, p) => s + (p.plano_objetivos || []).filter(o => o.tipo === 'tarefa' && !o.concluido_em).length, 0)
  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  const visiveis = planos.filter(p => (filtroStatus === 'todos' || p.status === filtroStatus)
    && (!termo || `${p.titulo || ''} ${nomes[p.cliente_id] || ''}`.toLocaleLowerCase('pt-BR').includes(termo)))
  const novoPlano = clienteId ? `/admin/planos/criar?cliente=${encodeURIComponent(clienteId)}` : '/admin/planos/criar'

  return (
    <div className="space-y-4" data-testid="planos-financeiros">
      {!clienteId && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[['Ativos', contar('ativo')], ['Em elaboração', contar('rascunho')], ['Concluídos', contar('concluido')], ['Tarefas pendentes', tarefasPendentes]].map(([r, v]) => (
            <div key={r} className="rounded-xl border border-gray-100 bg-white p-3"><p className="text-xs text-gray-500">{r}</p><p className="text-xl font-extrabold text-gray-900 tabular-nums">{v}</p></div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {clienteId ? <p className="text-sm text-gray-600">Planos deste cliente. Um plano ativo por vez.</p> : (
          <div className="flex flex-1 flex-wrap gap-2">
            <input className="input min-w-0 flex-1 sm:max-w-xs" placeholder="Buscar cliente ou título" aria-label="Buscar plano" value={busca} onChange={e => setBusca(e.target.value)} />
            <select className="input w-auto" aria-label="Filtrar status do plano" value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)}>
              <option value="todos">Todos</option><option value="ativo">Ativos</option><option value="rascunho">Em elaboração</option><option value="concluido">Concluídos</option>
            </select>
          </div>
        )}
        <button type="button" className="btn-primary inline-flex items-center gap-1.5" onClick={() => navigate(novoPlano)}><Plus size={16} /> Novo plano</button>
      </div>
      {erro && <Aviso>{erro}</Aviso>}
      {carregando ? <Carregando /> : !visiveis.length ? <EstadoVazio icone={ClipboardList} titulo="Nenhum plano encontrado" texto="Crie um plano a partir de uma consultoria concluída." /> : (
        <ul className="space-y-2">
          {visiveis.map(p => {
            const st = STATUS_PLANO[p.status] || STATUS_PLANO.rascunho
            const tarefas = (p.plano_objetivos || []).filter(o => o.tipo === 'tarefa')
            const objetivos = p.plano_objetivos || []
            const feitos = objetivos.filter(o => o.concluido_em).length
            return (
              <li key={p.id} className="rounded-xl border border-gray-100 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{p.titulo}</p>
                    <p className="text-xs text-gray-500">{nomes[p.cliente_id] || 'Cliente'} · {objetivos.length} objetivos · {tarefas.filter(t => t.concluido_em).length}/{tarefas.length} tarefas concluídas{p.data_fim ? ` · revisão ${formatarDataCurta(p.data_fim)}` : ''}</p>
                    {objetivos.length > 0 && <span className="mt-2 block h-1.5 w-32 overflow-hidden rounded-full bg-gray-100"><span className="block h-full rounded-full bg-marca" style={{ width: `${Math.round((feitos / objetivos.length) * 100)}%` }} /></span>}
                  </div>
                  <Chip classe={st.classe}>{st.label}</Chip>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to={rotaEditarPlano(p.id)} className="btn-secondary">Editar</Link>
                  {onAbrirCliente && !clienteId && <button type="button" className="btn-secondary" onClick={() => onAbrirCliente(p.cliente_id)}>Perfil do cliente</button>}
                  {p.status === 'rascunho' && <button type="button" className="btn-primary" onClick={() => acao(() => gestao.publicar(p.id))}>Publicar</button>}
                  {p.status === 'ativo' && <button type="button" className="btn-secondary" onClick={() => acao(() => gestao.alterarStatus(p.id, 'concluido'))}>Marcar concluído</button>}
                  {p.status === 'rascunho' && <button type="button" className="rounded-xl px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50" onClick={() => { if (window.confirm('Excluir este rascunho?')) acao(() => gestao.excluirRascunho(p.id)) }}>Excluir</button>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ── Página ────────────────────────────────────────────────────────────────
export default function AdminAgenda({ interesseParaAgendar = null, onConsumido }) {
  const { ehAdmin } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const paginaPropria = pathname === '/admin/agenda'
  const ag = useAgendamentos({ todos: true })
  const avisos = useNotificacoesConsultoria()
  const [aba, setAba] = useState('agenda')
  const [abertoId, setAbertoId] = useState(null)
  const [novo, setNovo] = useState(null) // { interesse } | null
  const [esperaPara, setEsperaPara] = useState(null)
  const [chamada, setChamada] = useState(null)
  const [modoInicial, setModoInicial] = useState('ver')

  useEffect(() => {
    if (interesseParaAgendar) { setAba('agenda'); setNovo({ interesse: interesseParaAgendar }); onConsumido?.() }
  }, [interesseParaAgendar]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!ehAdmin) return <div className="card"><p className="text-sm text-red-700">Acesso restrito ao consultor.</p></div>

  const aberto = ag.agendamentos.find(a => a.id === abertoId) || null
  const acoes = { confirmar: ag.confirmar, cancelar: ag.cancelar, reagendar: ag.reagendar, concluir: ag.concluir, registrarResumo: ag.registrarResumo }

  return (
    <div className={`w-full min-w-0 space-y-4 text-gray-900 ${paginaPropria ? 'mx-auto max-w-6xl p-4 pb-10 sm:p-6' : ''}`}>
      {paginaPropria && <Link to="/admin" className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"><ArrowLeft size={17} /> Central administrativa</Link>}
      <section className={`${painel} overflow-hidden`}>
        <div className="p-5 sm:p-6">
          <TituloSecao icone={MessageCircle} titulo="Almeida Consultoria" descricao="Agenda, salas de vídeo, planos financeiros e avisos dos clientes." />
        </div>
        <nav className="flex gap-1 overflow-x-auto border-t border-gray-100 px-3 py-2" aria-label="Seções da consultoria">
          {ABAS.map(({ id, label, icone: Icone }) => (
            <button key={id} type="button" onClick={() => setAba(id)} aria-current={aba === id ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ${aba === id ? 'bg-marca-100 text-marca' : 'text-gray-600 hover:bg-gray-50'}`}>
              <Icone size={16} /> {label}{id === 'avisos' && avisos.naoLidas > 0 && <span className="rounded-full bg-marca px-1.5 text-[11px] text-white">{avisos.naoLidas}</span>}
            </button>
          ))}
        </nav>
      </section>

      <section className={`${painel} p-4 sm:p-5`}>
        {aba === 'agenda' && <AbaAgenda ag={ag} onAbrir={a => setAbertoId(a.id)} onNovo={() => setNovo({ interesse: null })} />}
        {aba === 'disponibilidade' && <AbaDisponibilidade />}
        {aba === 'bloqueios' && <AbaBloqueios />}
        {aba === 'avisos' && (
          <div className="space-y-2">
            {avisos.naoLidas > 0 && <div className="flex justify-end"><button type="button" className="btn-secondary" onClick={() => avisos.marcarLidas()}>Marcar todos como lidos</button></div>}
            <ListaNotificacoes notificacoes={avisos.notificacoes} onMarcarLidas={avisos.marcarLidas}
              onAbrir={n => { if (n.agendamento_id) { setAba('agenda'); setAbertoId(n.agendamento_id) } else if (n.plano_id) navigate(rotaEditarPlano(n.plano_id)) }} />
          </div>
        )}
      </section>

      {aberto && !esperaPara && !chamada && (
        <ModalAgendamento key={aberto.id + aberto.status} ag={aberto} acoes={acoes} modoInicial={modoInicial}
          onFechar={() => { setAbertoId(null); setModoInicial('ver') }}
          onAbrirSala={a => { setAbertoId(null); setEsperaPara(a) }} />
      )}
      {novo && <ModalNovoAgendamento interesse={novo.interesse} onFechar={() => setNovo(null)} criar={ag.criarComoConsultor} />}
      {esperaPara && (
        <SalaEspera agendamento={esperaPara} aberto ehConsultor onFechar={() => setEsperaPara(null)}
          antesDeEntrar={() => (esperaPara.status === 'confirmado' ? ag.iniciar(esperaPara.id) : null)}
          onEntrar={sala => { setChamada({ agendamento: esperaPara, sala }); setEsperaPara(null) }} />
      )}
      {chamada && (
        <VideoConsultoria agendamento={chamada.agendamento} sala={chamada.sala} ehConsultor
          onSair={() => setChamada(null)}
          onConcluir={() => { setModoInicial('concluir'); setAbertoId(chamada.agendamento.id); setChamada(null) }} />
      )}
    </div>
  )
}

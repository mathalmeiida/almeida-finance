import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MessageCircle, Loader2, CalendarPlus, Search, MoreVertical, UserRound, PhoneCall, CalendarClock, CheckCircle2, XCircle } from 'lucide-react'
import { mascararTelefone, linkWhatsApp } from '../../lib/utils'
import { supabase } from '../../lib/supabase'
import { useAgendamentos } from '../../hooks/useAgendamentos'
import { useGestaoPlanos } from '../../hooks/usePlanosFinanceiros'
import { formatarDataCurta, formatarHora } from '../../lib/consultoria'
import { ETAPAS_CRM, montarLinhasCRM, contarEtapas, filtrarLinhasCRM } from '../../lib/crmConsultoria'

// Mini CRM da Consultoria. Recebe a FONTE ÚNICA de interesses do Admin (o
// badge de novas solicitações e esta lista compartilham o mesmo estado).
const CHIP = {
  novo: 'bg-marca-100 text-marca', contatado: 'bg-amber-50 text-amber-800', agendado: 'bg-sky-50 text-sky-800',
  acompanhamento: 'bg-emerald-50 text-emerald-800', concluido: 'bg-gray-100 text-gray-700', cancelado: 'bg-gray-100 text-gray-500',
}
const ROTULO = { novo: 'Novo interessado', contatado: 'Contatado', agendado: 'Agendado', acompanhamento: 'Em acompanhamento', concluido: 'Concluído', cancelado: 'Cancelado' }
const dataBR = iso => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—')

function MenuAcoes({ linha, onAgendar, onPerfil, onContato, onProximo, onStatus, ocupado }) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!aberto) return undefined
    const fora = e => { if (!ref.current?.contains(e.target)) setAberto(false) }
    document.addEventListener('pointerdown', fora)
    return () => document.removeEventListener('pointerdown', fora)
  }, [aberto])
  const item = (Icone, texto, fn, perigo = false) => (
    <button type="button" disabled={ocupado} onClick={() => { setAberto(false); fn() }}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50 ${perigo ? 'text-red-700' : 'text-gray-700'}`}>
      <Icone size={15} /> {texto}
    </button>
  )
  return (
    <div className="relative inline-block" ref={ref}>
      <button type="button" aria-label={`Ações para ${linha.nome}`} aria-expanded={aberto} onClick={() => setAberto(v => !v)}
        className="touch-target rounded-lg text-gray-500 hover:bg-gray-100"><MoreVertical size={18} /></button>
      {aberto && (
        <div className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-xl border border-gray-100 bg-white py-1 shadow-xl" role="menu">
          {linha.usuario_id && item(UserRound, 'Abrir perfil do cliente', onPerfil)}
          <a href={linkWhatsApp(linha.whatsapp)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"><MessageCircle size={15} /> Conversar no WhatsApp</a>
          {item(PhoneCall, 'Registrar contato feito', onContato)}
          {item(CalendarClock, 'Definir próximo contato', onProximo)}
          {onAgendar && item(CalendarPlus, 'Agendar atendimento', onAgendar)}
          {linha.status !== 'concluido' && item(CheckCircle2, 'Finalizar acompanhamento', () => onStatus('concluido'))}
          {linha.status !== 'cancelado' && item(XCircle, 'Cancelar interesse', () => onStatus('cancelado'), true)}
          {['concluido', 'cancelado'].includes(linha.status) && item(UserRound, 'Reabrir', () => onStatus('contatado'))}
        </div>
      )}
    </div>
  )
}

export default function AdminConsultorias({ interesses = [], carregando, atualizarStatus, onAgendar, usuarios = [], onAbrirPerfil, recarregar }) {
  const ag = useAgendamentos({ todos: true })
  const { listar } = useGestaoPlanos()
  const [planos, setPlanos] = useState([])
  const [busca, setBusca] = useState('')
  const [etapa, setEtapa] = useState('todos')
  const [periodo, setPeriodo] = useState('')
  const [ocupadoId, setOcupadoId] = useState(null)
  const [erro, setErro] = useState('')
  const [extras, setExtras] = useState({}) // id -> campos de contato atualizados localmente

  useEffect(() => { listar().then(setPlanos, () => setPlanos([])) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const linhas = useMemo(() => montarLinhasCRM({
    interesses: interesses.map(i => ({ ...i, ...(extras[i.id] || {}) })), agendamentos: ag.agendamentos || [], planos, usuarios,
  }), [interesses, extras, ag.agendamentos, planos, usuarios])
  const contagem = contarEtapas(linhas)
  const visiveis = filtrarLinhasCRM(linhas, { busca, etapa, periodoDias: periodo ? Number(periodo) : null })

  async function mudarStatus(l, status) {
    if (status === 'cancelado' && !window.confirm(`Cancelar o interesse de ${l.nome}?`)) return
    setOcupadoId(l.id); setErro('')
    try { await atualizarStatus(l.id, status) } catch { setErro('Não foi possível alterar o status.') } finally { setOcupadoId(null) }
  }

  // Último e próximo contato (colunas da migration 202612090001).
  async function salvarContato(l, campos) {
    setOcupadoId(l.id); setErro('')
    try {
      const { error } = await supabase.from('consultoria_interesses').update(campos).eq('id', l.id)
      if (error) throw error
      setExtras(x => ({ ...x, [l.id]: { ...(x[l.id] || {}), ...campos } }))
      if (campos.status && recarregar) await recarregar()
    } catch (e) {
      setErro(/column|42703|schema cache/i.test(`${e?.code} ${e?.message}`)
        ? 'Registro de contato indisponível: aplique a migration 202612090001 no banco.'
        : 'Não foi possível salvar o contato.')
    } finally { setOcupadoId(null) }
  }
  const registrarContato = l => salvarContato(l, { ultimo_contato_em: new Date().toISOString(), ...(l.status === 'novo' ? { status: 'contatado' } : {}) })
  function definirProximo(l) {
    const atual = l.proximo_contato || ''
    const valor = window.prompt('Próximo contato (AAAA-MM-DD). Deixe vazio para remover.', atual)
    if (valor === null) return
    if (valor && !/^\d{4}-\d{2}-\d{2}$/.test(valor.trim())) return setErro('Use o formato AAAA-MM-DD.')
    salvarContato(l, { proximo_contato: valor.trim() || null })
  }

  if (carregando) return <div className="flex items-center justify-center py-16"><Loader2 size={24} className="animate-spin text-marca" /></div>

  const acoes = l => ({
    linha: l, ocupado: ocupadoId === l.id,
    onAgendar: onAgendar ? () => onAgendar(l) : null,
    onPerfil: () => onAbrirPerfil?.(l.usuario || { id: l.usuario_id, nome: l.nome, email: l.email }),
    onContato: () => registrarContato(l), onProximo: () => definirProximo(l), onStatus: s => mudarStatus(l, s),
  })
  const proximo = l => (l.proximoAtendimento ? `${formatarDataCurta(l.proximoAtendimento.data).slice(0, 5)} ${formatarHora(l.proximoAtendimento.horario)}` : '—')

  return (
    <div className="space-y-4" data-testid="crm-consultorias">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {ETAPAS_CRM.map(e => (
          <button key={e.id} type="button" onClick={() => setEtapa(etapa === e.id ? 'todos' : e.id)} aria-pressed={etapa === e.id}
            className={`card !p-3 text-left ${etapa === e.id ? 'ring-1 ring-marca/40' : ''}`}>
            <p className="text-xs text-gray-500">{e.label}</p>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{contagem[e.id]}</p>
          </button>
        ))}
      </div>

      <div className="card space-y-3">
        <div className="flex flex-col gap-2 lg:flex-row">
          <label className="flex flex-1 items-center gap-2 rounded-xl bg-gray-100 px-3 py-2.5 min-w-0">
            <Search size={16} className="text-gray-500 shrink-0" />
            <input className="bg-transparent outline-none w-full text-sm" placeholder="Buscar por nome ou e-mail" value={busca} onChange={e => setBusca(e.target.value)} />
          </label>
          <select className="bg-gray-100 rounded-lg p-2 text-sm" aria-label="Filtrar etapa" value={etapa} onChange={e => setEtapa(e.target.value)}>
            <option value="todos">Todas as etapas</option>
            {ETAPAS_CRM.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
          <select className="bg-gray-100 rounded-lg p-2 text-sm" aria-label="Filtrar período" value={periodo} onChange={e => setPeriodo(e.target.value)}>
            <option value="">Todo o período</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
          </select>
        </div>
        {(erro || ag.erro) && <p role="alert" className="text-sm text-red-600">{erro || ag.erro}</p>}

        {!visiveis.length ? <p className="py-6 text-center text-sm text-gray-500">Nenhum interessado neste filtro.</p> : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b border-gray-100 text-xs text-gray-500">
                    <th className="pb-2 pr-3 font-medium">Cliente</th><th className="pb-2 pr-3 font-medium">Solicitação</th>
                    <th className="pb-2 pr-3 font-medium">Último contato</th><th className="pb-2 pr-3 font-medium">Próximo contato</th>
                    <th className="pb-2 pr-3 font-medium">Próximo atendimento</th><th className="pb-2 pr-3 font-medium">Etapa</th><th className="pb-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {visiveis.map(l => (
                    <tr key={l.id}>
                      <td className="py-2.5 pr-3 min-w-0">
                        <button type="button" disabled={!l.usuario_id} onClick={acoes(l).onPerfil} className="text-left disabled:cursor-default">
                          <span className="block font-medium text-gray-900">{l.nome}</span>
                          <span className="block text-xs text-gray-500">{l.email || mascararTelefone(l.whatsapp)}</span>
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-gray-600">{dataBR(l.criado_em)}</td>
                      <td className="py-2.5 pr-3 text-gray-600">{dataBR(l.ultimo_contato_em)}</td>
                      <td className="py-2.5 pr-3 text-gray-600">{l.proximo_contato ? formatarDataCurta(l.proximo_contato) : '—'}</td>
                      <td className="py-2.5 pr-3 text-gray-600">{proximo(l)}</td>
                      <td className="py-2.5 pr-3"><span className={`text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${CHIP[l.etapa]}`}>{ROTULO[l.etapa]}</span></td>
                      <td className="py-2.5 text-right"><MenuAcoes {...acoes(l)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="md:hidden space-y-2">
              {visiveis.map(l => (
                <li key={l.id} className="rounded-xl border border-gray-100 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900">{l.nome}</p>
                      <p className="truncate text-xs text-gray-500">{l.email || mascararTelefone(l.whatsapp)}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${CHIP[l.etapa]}`}>{ROTULO[l.etapa]}</span>
                      <MenuAcoes {...acoes(l)} />
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-gray-500">Solicitação {dataBR(l.criado_em)} · último contato {dataBR(l.ultimo_contato_em)} · próximo atendimento {proximo(l)}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

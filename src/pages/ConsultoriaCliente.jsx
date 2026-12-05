import React, { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Activity, Bell, CalendarDays, CalendarPlus, ChevronRight, Clock, History, LayoutGrid, MessageCircle,
  RefreshCw, Sparkles, Target, Video,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useAgendamentos } from '../hooks/useAgendamentos'
import { useNotificacoesConsultoria } from '../hooks/useNotificacoesConsultoria'
import { usePlanosFinanceiros } from '../hooks/usePlanosFinanceiros'
import AgendarConsultoria from '../components/consultoria/AgendarConsultoria'
import DetalhesAgendamento from '../components/consultoria/DetalhesAgendamento'
import SalaEspera from '../components/consultoria/SalaEspera'
import VideoConsultoria from '../components/consultoria/VideoConsultoria'
import DiagnosticoFinanceiro from '../components/consultoria/DiagnosticoFinanceiro'
import ListaNotificacoes from '../components/consultoria/ListaNotificacoes'
import CardMeuPlano from '../components/plano/CardMeuPlano'
import { Aviso, Carregando, ChipStatus, EstadoVazio, TituloSecao, painel } from '../components/consultoria/ui'
import {
  ROTULO_OBJETIVO, formatarDataCurta, formatarDataLonga, formatarHora, inicioAgendamento,
  separarAgendamentos, situacaoSala, tempoAte,
} from '../lib/consultoria'

const fotoMatheus = '/images/foto%20perfil.png'

const ABAS = [
  { id: 'inicio', label: 'Início', icone: LayoutGrid },
  { id: 'agenda', label: 'Agendamentos', icone: CalendarDays },
  { id: 'plano', label: 'Meu plano', icone: Target },
  { id: 'diagnostico', label: 'Diagnóstico', icone: Activity },
  { id: 'historico', label: 'Histórico', icone: History },
  { id: 'avisos', label: 'Avisos', icone: Bell },
]

function LinhaAgendamento({ ag, onAbrir }) {
  return (
    <button type="button" onClick={() => onAbrir(ag)} className="flex w-full items-center gap-3 rounded-xl border border-gray-100 p-3 text-left transition-colors hover:border-marca/30 hover:bg-gray-50">
      <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-marca-100 text-marca">
        <span className="text-sm font-bold leading-none">{formatarDataCurta(ag.data).slice(0, 2)}</span>
        <span className="text-[10px] font-semibold uppercase">{['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(ag.data.slice(5, 7)) - 1]}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-gray-900">{ROTULO_OBJETIVO[ag.objetivo] || 'Consultoria'}</span>
        <span className="block text-xs text-gray-500">{formatarHora(ag.horario)} · {ag.duracao_minutos || 60} min</span>
      </span>
      <ChipStatus status={ag.status} />
      <ChevronRight size={16} className="shrink-0 text-gray-400" />
    </button>
  )
}

function ProximoAtendimento({ ag, onAbrir, onEntrar, somenteLeitura }) {
  const agora = new Date()
  const sala = situacaoSala(ag, agora)
  return (
    <section className={`${painel} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-marca">Próximo atendimento</p>
          <p className="mt-1 text-lg font-bold capitalize text-gray-900">{formatarDataLonga(ag.data)}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-600"><Clock size={15} /> {formatarHora(ag.horario)} · {tempoAte(inicioAgendamento(ag), agora)}</p>
          <p className="mt-1 text-sm text-gray-600">{ROTULO_OBJETIVO[ag.objetivo] || 'Consultoria'}</p>
        </div>
        <ChipStatus status={ag.status} />
      </div>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {!somenteLeitura && sala.podeEntrar && (
          <button type="button" className="btn-primary inline-flex flex-1 items-center justify-center gap-2" onClick={() => onEntrar(ag)}><Video size={18} /> Entrar na consultoria</button>
        )}
        <button type="button" className={`${sala.podeEntrar && !somenteLeitura ? 'btn-secondary' : 'btn-primary'} flex-1`} onClick={() => onAbrir(ag)}>Ver detalhes</button>
      </div>
      {!sala.podeEntrar && sala.motivo && <p className="mt-3 text-center text-xs text-gray-500">{sala.motivo}</p>}
    </section>
  )
}

function Historico({ itens, onAbrir }) {
  if (!itens.length) return <EstadoVazio icone={History} titulo="Nenhum atendimento ainda" texto="Depois de cada consultoria, o resumo e os próximos passos ficam guardados aqui." />
  return (
    <ul className="space-y-3">
      {itens.map(ag => (
        <li key={ag.id} className="rounded-2xl border border-gray-100 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">{ROTULO_OBJETIVO[ag.objetivo] || 'Consultoria'}</p>
              <p className="text-xs capitalize text-gray-500">{formatarDataLonga(ag.data)} · {formatarHora(ag.horario)}</p>
            </div>
            <ChipStatus status={ag.status} />
          </div>
          {ag.status === 'concluido' && ag.resumo_cliente && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-gray-700">{ag.resumo_cliente}</p>}
          {ag.status === 'concluido' && !ag.resumo_cliente && <p className="mt-2 text-sm text-gray-500">O consultor ainda vai registrar o resumo deste atendimento.</p>}
          {ag.status === 'cancelado' && ag.motivo_cancelamento && <p className="mt-2 text-sm text-gray-600">Motivo: {ag.motivo_cancelamento}</p>}
          {['confirmado', 'pendente', 'em_andamento'].includes(ag.status) && <p className="mt-2 text-sm text-gray-500">Horário passou sem registro de conclusão.</p>}
          <button type="button" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-marca" onClick={() => onAbrir(ag)}>Ver atendimento <ChevronRight size={15} /></button>
        </li>
      ))}
    </ul>
  )
}

export default function ConsultoriaCliente() {
  const { perfil, somenteLeitura, consultoriaAlvo } = useAuth()
  const ag = useAgendamentos()
  const avisos = useNotificacoesConsultoria()
  const { planoAtivo } = usePlanosFinanceiros()
  const [params, setParams] = useSearchParams()
  const aba = ABAS.some(a => a.id === params.get('aba')) ? params.get('aba') : 'inicio'
  const [agendarAberto, setAgendarAberto] = useState(false)
  const [detalheId, setDetalheId] = useState(null)
  const [esperaPara, setEsperaPara] = useState(null)
  const [chamada, setChamada] = useState(null) // { agendamento, sala }

  const { proximo, ativos, historico } = useMemo(() => separarAgendamentos(ag.agendamentos), [ag.agendamentos])
  const detalhe = ag.agendamentos.find(a => a.id === detalheId) || null
  const abasVisiveis = somenteLeitura ? ABAS.filter(a => a.id !== 'avisos') : ABAS
  const primeiroNome = String(perfil?.nome || '').trim().split(/\s+/)[0]

  function irPara(id) { setParams(id === 'inicio' ? {} : { aba: id }, { replace: true }) }
  const abrir = a => setDetalheId(a.id)
  const entrar = a => { setDetalheId(null); setEsperaPara(a) }
  const botaoAgendar = !somenteLeitura && (
    <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => setAgendarAberto(true)}><CalendarPlus size={17} /> Agendar consultoria</button>
  )

  return (
    <div className="w-full min-w-0 space-y-5 pb-mobilenav text-gray-900 md:pb-4">
      <section className={`${painel} overflow-hidden`}>
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
          <img src={fotoMatheus} alt="Matheus Almeida, consultor" decoding="async" className="h-16 w-16 shrink-0 rounded-2xl object-cover sm:h-20 sm:w-20" />
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-marca-100 px-3 py-1 text-xs font-semibold text-marca"><Sparkles size={13} /> Almeida Consultoria</span>
            <h1 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
              {somenteLeitura ? `Central de ${consultoriaAlvo?.nome || 'cliente'}` : `Central do Cliente${primeiroNome ? `, ${primeiroNome}` : ''}`}
            </h1>
            <p className="mt-1 text-sm text-gray-600">Agendamentos, seu plano financeiro, diagnóstico e histórico de atendimentos.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {botaoAgendar}
            {!somenteLeitura && (
              <button type="button" onClick={() => irPara('avisos')} className="btn-secondary relative inline-flex items-center gap-2" aria-label={`Avisos${avisos.naoLidas ? `, ${avisos.naoLidas} não lidos` : ''}`}>
                <Bell size={17} /> Avisos
                {avisos.naoLidas > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-marca px-1 text-[11px] font-bold text-white">{avisos.naoLidas > 9 ? '9+' : avisos.naoLidas}</span>}
              </button>
            )}
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-t border-gray-100 px-3 py-2" aria-label="Seções da Central do Cliente">
          {abasVisiveis.map(({ id, label, icone: Icone }) => (
            <button key={id} type="button" onClick={() => irPara(id)} aria-current={aba === id ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${aba === id ? 'bg-marca-100 text-marca' : 'text-gray-600 hover:bg-gray-50'}`}>
              <Icone size={16} /> {label}
              {id === 'avisos' && avisos.naoLidas > 0 && <span className="h-2 w-2 rounded-full bg-marca" aria-hidden="true" />}
            </button>
          ))}
        </nav>
      </section>

      {ag.erro && (
        <Aviso>
          Não foi possível carregar seus agendamentos. {ag.erro}
          <button type="button" className="ml-2 inline-flex items-center gap-1 font-semibold underline" onClick={() => ag.recarregar()}><RefreshCw size={13} /> Tentar de novo</button>
        </Aviso>
      )}

      {aba === 'inicio' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            {ag.carregando ? <section className={`${painel} p-5`}><Carregando /></section>
              : proximo ? <ProximoAtendimento ag={proximo} onAbrir={abrir} onEntrar={entrar} somenteLeitura={somenteLeitura} />
              : (
                <section className={`${painel} p-5`}>
                  <EstadoVazio icone={MessageCircle} titulo="Nenhuma consultoria marcada"
                    texto="Escolha um horário e receba orientação para organizar suas finanças e alcançar seus objetivos." acao={botaoAgendar} />
                </section>
              )}
            <CardMeuPlano mostrarVazio onVerTudo={() => irPara('plano')} />
          </div>
          <div className="min-w-0 space-y-5">
            {!somenteLeitura && (
              <section className={`${painel} p-5`}>
                <TituloSecao icone={Bell} titulo="Avisos recentes"
                  acao={avisos.notificacoes.length > 0 && <button type="button" className="text-sm font-semibold text-marca" onClick={() => irPara('avisos')}>Ver todos</button>} />
                <div className="mt-2"><ListaNotificacoes notificacoes={avisos.notificacoes} limite={4} onMarcarLidas={avisos.marcarLidas} /></div>
              </section>
            )}
            <DiagnosticoFinanceiro compacto diagnosticoConsultor={planoAtivo?.diagnostico} />
          </div>
        </div>
      )}

      {aba === 'agenda' && (
        <section className={`${painel} space-y-4 p-5 sm:p-6`}>
          <TituloSecao icone={CalendarDays} titulo="Agendamentos" descricao="Consultorias marcadas e pedidos aguardando confirmação." acao={botaoAgendar} />
          {ag.carregando ? <Carregando /> : ativos.length ? (
            <div className="space-y-2">{ativos.map(a => <LinhaAgendamento key={a.id} ag={a} onAbrir={abrir} />)}</div>
          ) : <EstadoVazio icone={CalendarDays} titulo="Nenhum agendamento ativo" texto="Quando você marcar uma consultoria, ela aparece aqui." />}
          {!somenteLeitura && <p className="text-xs text-gray-500">Você pode ter até duas consultorias marcadas ao mesmo tempo. Horários no fuso de Brasília.</p>}
        </section>
      )}

      {aba === 'plano' && (
        <div className="space-y-5">
          <CardMeuPlano mostrarVazio detalhado />
        </div>
      )}

      {aba === 'diagnostico' && <DiagnosticoFinanceiro diagnosticoConsultor={planoAtivo?.diagnostico} />}

      {aba === 'historico' && (
        <section className={`${painel} space-y-4 p-5 sm:p-6`}>
          <TituloSecao icone={History} titulo="Histórico de atendimentos" descricao="Resumos, próximos passos e cancelamentos." />
          {ag.carregando ? <Carregando /> : <Historico itens={historico} onAbrir={abrir} />}
        </section>
      )}

      {aba === 'avisos' && !somenteLeitura && (
        <section className={`${painel} space-y-2 p-5 sm:p-6`}>
          <TituloSecao icone={Bell} titulo="Avisos da consultoria"
            acao={avisos.naoLidas > 0 && <button type="button" className="btn-secondary" onClick={() => avisos.marcarLidas()}>Marcar todos como lidos</button>} />
          {avisos.indisponivel ? <Aviso tipo="alerta">Os avisos estão temporariamente indisponíveis.</Aviso>
            : avisos.carregando ? <Carregando /> : <ListaNotificacoes notificacoes={avisos.notificacoes} onMarcarLidas={avisos.marcarLidas} />}
          <p className="pt-2 text-xs text-gray-500">Para receber os lembretes também no celular, ative as notificações em <Link to="/configuracoes" className="font-semibold text-marca">Configurações</Link>.</p>
        </section>
      )}

      {agendarAberto && <AgendarConsultoria aberto onFechar={() => setAgendarAberto(false)} agendar={ag.agendar} />}

      {detalhe && (
        <DetalhesAgendamento agendamento={detalhe} aberto onFechar={() => setDetalheId(null)} somenteLeitura={somenteLeitura}
          onCancelar={ag.cancelar} onReagendar={ag.reagendar} onEntrar={entrar} />
      )}

      {esperaPara && (
        <SalaEspera agendamento={esperaPara} aberto onFechar={() => setEsperaPara(null)}
          onEntrar={sala => { setChamada({ agendamento: esperaPara, sala }); setEsperaPara(null) }} />
      )}

      {chamada && <VideoConsultoria agendamento={chamada.agendamento} sala={chamada.sala} onSair={() => { setChamada(null); ag.recarregar({ silencioso: true }) }} />}
    </div>
  )
}

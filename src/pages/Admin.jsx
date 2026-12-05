import IndicadoresPush from '../components/IndicadoresPush'
import React, { useState, useRef, useEffect, useMemo } from 'react'

import { useNavigate } from 'react-router-dom'

import {

  Users, UserPlus, Activity, CheckCircle2, Loader2, ShieldCheck,

  MoreVertical, Eye, UserX, UserCheck, AlertTriangle, MessageCircle, CalendarClock,

  RotateCcw, Clock, EyeOff, MessageSquarePlus, Search, BarChart3, Filter, Download,

  MessageSquare

} from 'lucide-react'

import { useAdminUsuarios } from '../hooks/useAdminUsuarios'

import { useConsultoriaInteresses, useAgendamentos } from '../hooks/useConsultoria'

import { useConsultoriaAcessos } from '../hooks/useConsultoriaAcessos'

import { useFeedbacks } from '../hooks/useFeedbacks'

import { useAuth } from '../contexts/AuthContext'

import Modal from '../components/Modal'

import AdminConsultorias from './admin/AdminConsultorias'

import AdminAgenda from './admin/AdminAgenda'

import { LayoutDashboard, ArrowLeft, ChevronRight, CalendarDays, BriefcaseBusiness } from 'lucide-react'
import { hojeISO } from '../lib/utils'
import './admin/AdminPro.css'
import FichaCliente, { MeusClientes } from './admin/FichaCliente'
import AdminFeedbacks from './admin/AdminFeedbacks'
import { progressoConfiguracao, situacaoTeste, planoEfetivo, indicadoresUsuarios } from '../lib/adminUsuarios'
import { AbaPlanos } from './admin/AdminAgenda'
import PerfilCliente from './admin/PerfilCliente'
  // Rótulo do status de acesso de consultoria de um cliente (visão do consultor).
function BadgeAcessoConsultoria({ status }) {

  if (status === 'pendente') {

    return (

      <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">

        <Clock size={12} /> Aguardando autorização

      </span>

    )

  }

  if (status === 'autorizado') {

    return (

      <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 px-2 py-0.5 rounded-full">

        <CheckCircle2 size={12} /> Acesso autorizado

      </span>

    )

  }

  if (status === 'recusado') {

    return (

      <span className="inline-flex items-center gap-1 text-xs text-red-700 bg-red-50 px-2 py-0.5 rounded-full">

        <UserX size={12} /> Acesso recusado

      </span>

    )

  }

  if (status === 'revogado') {

    return (

      <span className="inline-flex items-center gap-1 text-xs text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full">

        <EyeOff size={12} /> Acesso revogado

      </span>

    )

  }

  return <span className="text-xs text-gray-400">—</span>

}
  // Formata um TIMESTAMPTZ (ISO) para data pt-BR; traço se nulo.
function fmtData(iso) {

  if (!iso) return '—'

  return new Date(iso).toLocaleDateString('pt-BR')

}
  // Data + hora curtas para "último acesso".
function fmtDataHora(iso) {

  if (!iso) return 'Nunca'

  return new Date(iso).toLocaleString('pt-BR', {

    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',

  })

}



function CardMetrica({ icon: Icon, label, valor, cor, bg }) {

  return (

    <div className="card">

      <div className="flex items-center gap-3">

        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${bg}`}>

          <Icon size={18} className={cor} />

        </div>

        <div className="min-w-0">

          <p className="text-xs text-gray-500">{label}</p>

          <p className="text-xl font-bold text-gray-900">{valor}</p>

        </div>

      </div>

    </div>

  )

}



function BadgeStatus({ ativo }) {

  return ativo ? (

    <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 px-2 py-0.5 rounded-full">

      <CheckCircle2 size={12} /> Ativo

    </span>

  ) : (

    <span className="inline-flex items-center gap-1 text-xs text-red-700 bg-red-50 px-2 py-0.5 rounded-full">

      <UserX size={12} /> Desativado

    </span>

  )

}
  // Menu de ações (três pontos) por linha.
function MenuAcoes({

  usuario, ehPropriaConta, acesso,

  onVerDetalhes, onDesativar, onReativar, onReiniciarOnboarding,

  onSolicitarConsultoria, onVisualizarComoCliente,

}) {

  const [aberto, setAberto] = useState(false)

  const ref = useRef(null)



  useEffect(() => {

    function clicarFora(e) {

      if (ref.current && !ref.current.contains(e.target)) setAberto(false)

    }

    if (aberto) document.addEventListener('mousedown', clicarFora)

    return () => document.removeEventListener('mousedown', clicarFora)

  }, [aberto])



  const statusAcesso = acesso?.status

  const autorizado = statusAcesso === 'autorizado'
  // "Solicitar acesso" aparece quando ainda não há vínculo ativo (sem acesso,  // recusado ou revogado). Enquanto pendente, mostramos "Cancelar solicitação".
  const podeSolicitar = !statusAcesso || statusAcesso === 'recusado' || statusAcesso === 'revogado'

  const pendente = statusAcesso === 'pendente'



  return (

    <div className="relative inline-block text-left" ref={ref}>

      <button

        onClick={() => setAberto(v => !v)}

        className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"

        aria-label="Ações"

      >

        <MoreVertical size={16} />

      </button>

      {aberto && (

        <div className="absolute right-0 mt-1 w-56 bg-white border border-gray-200 rounded-xl shadow-lg z-20 py-1">

          <button

            onClick={() => { setAberto(false); onVerDetalhes(usuario) }}

            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"

          >

            <Eye size={15} /> Ver detalhes

          </button>

          <button

            onClick={() => { setAberto(false); onReiniciarOnboarding(usuario) }}

            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"

          >

            <RotateCcw size={15} /> Reiniciar onboarding

          </button>



          {/* ── Acesso de consultoria — nunca para a própria conta admin ── */}

          {!ehPropriaConta && (

            <>

              <div className="my-1 border-t border-gray-100" />

              {autorizado ? (

                <button

                  onClick={() => { setAberto(false); onVisualizarComoCliente(usuario) }}

                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-700 hover:bg-blue-50"

                >

                  <Eye size={15} /> Visualizar como cliente

                </button>

              ) : pendente ? (

                <button

                  onClick={() => { setAberto(false); onSolicitarConsultoria(usuario, acesso) }}

                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-amber-700 hover:bg-amber-50"

                >

                  <Clock size={15} /> Cancelar solicitação

                </button>

              ) : podeSolicitar ? (

                <button

                  onClick={() => { setAberto(false); onSolicitarConsultoria(usuario, acesso) }}

                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"

                >

                  <MessageCircle size={15} /> Solicitar acesso para consultoria

                </button>

              ) : null}

            </>

          )}



          <div className="my-1 border-t border-gray-100" />

          {usuario.ativo ? (

            <button

              onClick={() => { setAberto(false); onDesativar(usuario) }}

              disabled={ehPropriaConta}

              title={ehPropriaConta ? 'Você não pode desativar a própria conta' : ''}

              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"

            >

              <UserX size={15} /> Desativar usuário

            </button>

          ) : (

            <button

              onClick={() => { setAberto(false); onReativar(usuario) }}

              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-green-700 hover:bg-green-50"

            >

              <UserCheck size={15} /> Reativar usuário

            </button>

          )}

        </div>

      )}

    </div>

  )

}
// Progresso real da configuração progressiva (barra fina, sem gráfico).
function ProgressoConfig({ valor }) {
  if (valor == null) return <span className="text-xs text-gray-400">Sem registro</span>
  return (
    <span className="inline-flex items-center gap-2" title={`${valor}% configurado`}>
      <span className="h-1.5 w-14 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full rounded-full bg-marca" style={{ width: `${valor}%` }} /></span>
      <span className="text-xs text-gray-600 tabular-nums">{valor}%</span>
    </span>
  )
}

function CelulaTeste({ u }) {
  const t = situacaoTeste(u)
  if (t.emTeste) return <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${t.vencendo ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-700'}`}>{t.dias} dia(s) · até {fmtData(t.fim)}</span>
  if (t.status === 'expirado' || t.status === 'encerrado') return <span className="text-xs text-gray-500">Encerrado em {fmtData(u.trial_fim)}</span>
  if (t.status === 'convertido') return <span className="text-xs text-gray-500">Convertido</span>
  return <span className="text-xs text-gray-400">—</span>
}

// Ações do período experimental (validadas no banco: somente admin real).
function AcoesTesteAdmin({ u, prorrogar, encerrar, permanente, onConcluido }) {
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState('')
  if (u.papel === 'admin') return null
  const t = situacaoTeste(u)
  async function executar(fn, confirmacao) {
    if (confirmacao && !window.confirm(confirmacao)) return
    setOcupado(true); setMsg('')
    try { await fn(); onConcluido?.() } catch (e) { setMsg(e?.message || 'Não foi possível concluir.') } finally { setOcupado(false) }
  }
  return (
    <div className="pt-3 space-y-2">
      <p className="text-xs font-semibold text-gray-500">Período experimental e acesso</p>
      <div className="flex flex-wrap gap-2">
        {u.trial_status && u.trial_status !== 'convertido' && !u.plano_override && (
          <button type="button" disabled={ocupado} className="btn-secondary text-xs px-3 py-1.5"
            onClick={() => executar(() => prorrogar(u.id, 15), `Prorrogar o período experimental de ${u.nome || u.email} em 15 dias?`)}>Prorrogar 15 dias</button>
        )}
        {t.emTeste && (
          <button type="button" disabled={ocupado} className="btn-secondary text-xs px-3 py-1.5"
            onClick={() => executar(() => encerrar(u.id), 'Encerrar agora o período experimental? Os dados do usuário são preservados.')}>Encerrar teste</button>
        )}
        {!u.plano_override && (
          <button type="button" disabled={ocupado} className="btn-secondary text-xs px-3 py-1.5"
            onClick={() => executar(() => permanente(u.id), `Conceder acesso permanente completo a ${u.nome || u.email}?`)}>Conceder acesso permanente</button>
        )}
      </div>
      {msg && <p role="alert" className="text-xs text-red-600">{msg}</p>}
    </div>
  )
}

  // Linha de detalhe no modal "Ver detalhes".
function LinhaDetalhe({ rotulo, valor }) {

  return (

    <div className="flex justify-between gap-4 py-2 border-b border-gray-100 last:border-0">

      <span className="text-xs text-gray-500">{rotulo}</span>

      <span className="text-sm text-gray-800 text-right">{valor}</span>

    </div>

  )

}



export default function Admin() {

  const { usuario: usuarioLogado, entrarModoConsultoria } = useAuth()

  const navigate = useNavigate()

  const { usuarios, carregando, erro, metricas, desativar, reativar, reiniciarOnboarding, prorrogarTeste, encerrarTeste, concederPermanente } = useAdminUsuarios()
  // Interesses de consultoria — FONTE ÚNICA, compartilhada com a aba  // Consultorias (via props). Assim o badge e a lista usam o MESMO array:  // mudar o status atualiza o indicador na hora, sem precisar recarregar.
  const { interesses, carregando: carregandoInteresses, erro: erroInteresses, atualizarStatus, recarregar: recarregarInteresses } = useConsultoriaInteresses()

  const novasSolicitacoes = interesses.filter(i => i.status === 'novo').length
  // Feedbacks — fonte única compartilhada com a aba Feedbacks (badge + lista).
  const {

    feedbacks,

    carregando: carregandoFeedbacks,
    erro: erroFeedbacks,

    atualizarStatus: atualizarStatusFeedback,

  } = useFeedbacks()

  const novosFeedbacks = feedbacks.filter(f => f.status === 'novo').length
  // Acessos de consultoria (autorizações). statusPorCliente: clienteId → linha.
  const { statusPorCliente, solicitarAcesso, cancelarSolicitacao, carregando: carregandoAcessos, erro: erroAcessos } = useConsultoriaAcessos()



  // Filtros exclusivamente locais: não alteram dados, permissões ou acesso ao banco.
  const [buscaUsuarios, setBuscaUsuarios] = useState('')
  const [filtroStatus, setFiltroStatus] = useState('todos')
  const [filtroOnboarding, setFiltroOnboarding] = useState('todos')
  const [ordenacao, setOrdenacao] = useState('recentes')

  const usuariosFiltrados = useMemo(() => {
    const termo = buscaUsuarios.trim().toLocaleLowerCase('pt-BR')
    return (usuarios || []).filter(u => {
      if (termo && !`${u.nome || ''} ${u.email || ''}`.toLocaleLowerCase('pt-BR').includes(termo)) return false
      if (filtroStatus === 'ativos' && u.ativo === false) return false
      if (filtroStatus === 'desativados' && u.ativo !== false) return false
      // Progresso real da configuração progressiva (não usa onboarding_concluido).
      const prog = progressoConfiguracao(u)
      if (filtroOnboarding === 'concluidos' && prog !== 100) return false
      if (filtroOnboarding === 'pendentes' && prog === 100) return false
      const teste = situacaoTeste(u)
      if (filtroOnboarding === 'teste' && !teste.emTeste) return false
      if (filtroOnboarding === 'teste_vencendo' && !teste.vencendo) return false
      if (filtroOnboarding === 'assinantes' && (teste.emTeste || !u.subscription_plan || u.subscription_plan === 'free')) return false
      if (filtroOnboarding === 'gratuito' && (teste.emTeste || (u.subscription_plan && u.subscription_plan !== 'free'))) return false
      return true
    }).sort((a,b) => {
      if (ordenacao === 'nome') return (a.nome || '').localeCompare(b.nome || '', 'pt-BR')
      if (ordenacao === 'acesso') return (Date.parse(b.ultimo_acesso || '') || 0) - (Date.parse(a.ultimo_acesso || '') || 0)
      return (Date.parse(b.criado_em || '') || 0) - (Date.parse(a.criado_em || '') || 0)
    })
  }, [usuarios, buscaUsuarios, filtroStatus, filtroOnboarding, ordenacao])

  const crescimentoMensal = useMemo(() => {
    const hoje = new Date()
    return Array.from({length: 6}, (_, i) => {
      const inicio = new Date(hoje.getFullYear(), hoje.getMonth() - (5-i), 1)
      const fim = new Date(inicio.getFullYear(), inicio.getMonth()+1, 1)
      const total = (usuarios || []).filter(u => {
        const d = new Date(u.criado_em)
        return !Number.isNaN(d.getTime()) && d >= inicio && d < fim
      }).length
      return { mes: inicio.toLocaleDateString('pt-BR', {month:'short'}).replace('.', ''), total }
    })
  }, [usuarios])
  const maiorCrescimento = Math.max(1, ...crescimentoMensal.map(m => m.total))
  const semAcesso = (usuarios || []).filter(u => !u.ultimo_acesso).length
  const pendentesOnboarding = (usuarios || []).filter(u => progressoConfiguracao(u) !== 100).length
  const indicadores = useMemo(() => indicadoresUsuarios(usuarios || []), [usuarios])

  function exportarUsuariosFiltrados() {
    // Exportação somente após ação explícita do administrador: contém dados pessoais.
    const dados = [['Nome','E-mail','Plano efetivo','Cadastro','Ultimo acesso','Configuracao (%)','Teste ate','Status'],
      ...usuariosFiltrados.map(u => [u.nome || '',u.email || '',planoEfetivo(u),fmtData(u.criado_em),fmtDataHora(u.ultimo_acesso),progressoConfiguracao(u) ?? '',u.trial_fim ? fmtData(u.trial_fim) : '',u.ativo === false ? 'Desativado':'Ativo'])]
    const escapar = v => `"${String(v).replace(/"/g,'""')}"`
    const csv = '\uFEFF' + dados.map(linha => linha.map(escapar).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}))
    const a = document.createElement('a'); a.href=url; a.download='usuarios-almeida-finance.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  const [fichaAlvo, setFichaAlvo] = useState(null)
  const [aba, setAba] = useState('visao') // 'usuarios' | 'consultorias' | 'agenda'
  // Interesse selecionado para virar agendamento (passa da aba Consultorias → Agenda).
  const [interesseParaAgendar, setInteresseParaAgendar] = useState(null)



  const [detalhe, setDetalhe] = useState(null)       // usuário em "ver detalhes"

  const [confirmando, setConfirmando] = useState(null) // usuário a desativar

  const [reiniciando, setReiniciando] = useState(null) // usuário a reiniciar onboarding
  // Solicitação/cancelamento de acesso de consultoria: { usuario, acesso } | null
  const [consultoriaAlvo, setConsultoriaAlvo] = useState(null)

  const [processando, setProcessando] = useState(false)

  const [erroAcao, setErroAcao] = useState('')
  // Abre o modal de solicitar/cancelar acesso de consultoria.
  function abrirConsultoria(usuario, acesso) {

    setErroAcao('')

    setConsultoriaAlvo({ usuario, acesso: acesso || null })

  }
  // Confirma a solicitação (ou o cancelamento, se já estava pendente).
  async function confirmarConsultoria() {

    if (!consultoriaAlvo) return

    const { usuario, acesso } = consultoriaAlvo

    setProcessando(true); setErroAcao('')

    try {

      if (acesso?.status === 'pendente') {

        await cancelarSolicitacao(acesso.id)

      } else {

        await solicitarAcesso(usuario.id)

      }

      setConsultoriaAlvo(null)

    } catch (e) {

      setErroAcao(e.message || 'Não foi possível concluir a ação.')

    } finally {

      setProcessando(false)

    }

  }
  // Entra no modo "Visualizar como cliente" (somente leitura) e vai à Home
  // (ou a uma tela interna, ex.: o diagnóstico financeiro do Custo de vida).
  async function visualizarComoCliente(usuario, destino) {

    setErroAcao('')

    try {

      await entrarModoConsultoria({ id: usuario.id, nome: usuario.nome, email: usuario.email })

      navigate(typeof destino === 'string' && destino.startsWith('/') ? destino : '/')

    } catch (e) {

      setErroAcao(e.message || 'Não foi possível abrir a visualização do cliente.')

    }

  }



  function agendarInteresse(interesse) {

    setInteresseParaAgendar(interesse)

    setAba('agenda')

  }



  const ABAS = [
    { id: 'visao', label: 'Visão geral', icon: LayoutDashboard },
    { id: 'clientes', label: 'Meus clientes', icon: Users },

    { id: 'usuarios',     label: 'Gestão de usuários',     icon: Users },
    { id: 'analytics', label: 'Indicadores', icon: BarChart3 },

    { id: 'consultorias', label: 'Consultorias', icon: MessageCircle, badge: novasSolicitacoes },

    { id: 'agenda',       label: 'Agenda',       icon: CalendarClock },

    { id: 'planos_financeiros', label: 'Planos financeiros', icon: BriefcaseBusiness },

    { id: 'feedbacks',    label: 'Feedbacks',    icon: MessageSquarePlus, badge: novosFeedbacks },

    // WhatsApp Financeiro: oculto temporariamente (estrutura preservada abaixo).

  ]



  async function confirmarDesativar() {

    if (!confirmando) return

    setProcessando(true); setErroAcao('')

    try {

      await desativar(confirmando.id)

      setConfirmando(null)

    } catch (e) {

      setErroAcao(e.message || 'Não foi possível desativar a conta.')

    } finally {

      setProcessando(false)

    }

  }



  async function handleReativar(u) {

    setErroAcao('')

    try {

      await reativar(u.id)

    } catch (e) {

      setErroAcao(e.message || 'Não foi possível reativar a conta.')

    }

  }



  async function confirmarReiniciarOnboarding() {

    if (!reiniciando) return

    setProcessando(true); setErroAcao('')

    try {

      await reiniciarOnboarding(reiniciando.id)

      setReiniciando(null)

    } catch (e) {

      setErroAcao(e.message || 'Não foi possível reiniciar o onboarding.')

    } finally {

      setProcessando(false)

    }

  }



  return (

    <div className="af-admin-pro">
      <aside className="af-admin-sidebar">
        <div className="af-admin-brand"><img src="/branding/almeida-finance-logo.png?v=3" alt="" width="40" height="40" decoding="async"/><div><strong>Almeida Finance</strong><small>Central administrativa</small></div></div>
        <nav aria-label="Menu administrativo" className="af-admin-nav">
        {ABAS.map(t => (

          <button

            key={t.id}
            aria-current={aba === t.id || (aba === "ficha" && t.id === "clientes") ? "page" : undefined}

            onClick={() => setAba(t.id)}

            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${

              (aba === t.id || (aba === 'ficha' && t.id === 'clientes')) ? 'bg-marca text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'

            }`}

          >

            <t.icon size={15} />

            {t.label}

            {/* Indicador de novas solicitações de consultoria */}

            {t.badge > 0 && (

              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${

                aba === t.id ? 'bg-white/25 text-white' : 'bg-red-500 text-white'

              }`}>

                {t.badge}

              </span>

            )}

          </button>

        ))}

        </nav>
        <button className="af-admin-back" onClick={() => navigate('/')}><ArrowLeft size={17}/> Voltar ao app pessoal</button>
      </aside>
      <main className="af-admin-main space-y-5 min-w-0">
        <header className="af-admin-heading">
          <div><h1>Central administrativa</h1><p>Gerencie seus clientes, consultorias e resultados.</p></div>
          <button className="btn-secondary" onClick={() => navigate('/admin/planos')}>Planos de assinatura</button>
        </header>
        {aba === 'visao' && <VisaoAdmin usuarios={usuarios} metricas={metricas} carregando={carregando} erro={erro} statusPorCliente={statusPorCliente} carregandoAcessos={carregandoAcessos} erroAcessos={erroAcessos} novasSolicitacoes={(carregandoInteresses || erroInteresses) ? null : novasSolicitacoes} novosFeedbacks={(carregandoFeedbacks || erroFeedbacks) ? null : novosFeedbacks} setAba={setAba} analisar={u => {setErroAcao('');setFichaAlvo(u);setAba('ficha')}} erroAcao={erroAcao}/>}

        {aba === 'clientes' && <MeusClientes usuarios={usuarios} statusPorCliente={statusPorCliente} carregando={carregando || carregandoAcessos} erro={erro || erroAcessos} analisar={u=>{setErroAcao('');setFichaAlvo(u);setAba('ficha')}} solicitar={()=>setAba('usuarios')}/> }
        {aba === 'planos_financeiros' && <section className="card"><AbaPlanos onAbrirCliente={id => { const u = usuarios.find(x => x.id === id); if (u) { setErroAcao(''); setFichaAlvo(u); setAba('ficha') } }} /></section>}
        {aba === 'ficha' && erroAcao && <p role="alert" className="card text-red-700">{erroAcao}</p>}
        {aba === 'ficha' && fichaAlvo && (
          <PerfilCliente key={fichaAlvo.id} cliente={fichaAlvo} acesso={statusPorCliente[fichaAlvo.id]}
            interesses={interesses.filter(i => i.usuario_id === fichaAlvo.id)}
            voltar={() => setAba('clientes')} visualizar={visualizarComoCliente}
            agendar={() => { const i = interesses.find(x => x.usuario_id === fichaAlvo.id); agendarInteresse(i || { usuario_id: fichaAlvo.id, nome: fichaAlvo.nome || fichaAlvo.email, whatsapp: '' }) }}
            solicitarAcesso={() => abrirConsultoria(fichaAlvo, statusPorCliente[fichaAlvo.id])}
            abrirAgenda={() => setAba('agenda')} />
        )}

      {/* ── Aba: Consultorias ── (recebe a FONTE ÚNICA de interesses) */}

      {aba === 'consultorias' && (

        <AdminConsultorias
          interesses={interesses}
          carregando={carregandoInteresses}
          atualizarStatus={atualizarStatus}
          onAgendar={agendarInteresse}
          usuarios={usuarios}
          recarregar={recarregarInteresses}
          onAbrirPerfil={u => { setErroAcao(''); setFichaAlvo(usuarios.find(x => x.id === u.id) || u); setAba('ficha') }}
        />

      )}



      {/* Aviso de novas solicitações — card no topo do painel (qualquer aba). */}

      {novasSolicitacoes > 0 && aba !== 'consultorias' && aba !== 'visao' && (

        <button

          onClick={() => setAba('consultorias')}

          className="w-full card border-red-200 bg-red-50/50 flex items-center gap-3 text-left hover:bg-red-50 transition-colors"

        >

          <span className="w-9 h-9 rounded-xl bg-red-100 flex items-center justify-center flex-shrink-0">

            <MessageCircle size={18} className="text-red-600" />

          </span>

          <span className="min-w-0">

            <span className="block text-sm font-semibold text-gray-900">

              {novasSolicitacoes} nova{novasSolicitacoes > 1 ? 's' : ''} solicitaç{novasSolicitacoes > 1 ? 'ões' : 'ão'} de consultoria

            </span>

            <span className="block text-xs text-gray-500">Toque para ver os clientes interessados</span>

          </span>

        </button>

      )}



      {/* ── Aba: Agenda ── */}

      {aba === 'agenda' && (

        <AdminAgenda

          interesseParaAgendar={interesseParaAgendar}

          onConsumido={() => setInteresseParaAgendar(null)}

        />

      )}



      {/* ── Aba: Feedbacks ── (fonte única de feedbacks) */}

      {aba === 'feedbacks' && (

        <AdminFeedbacks

          feedbacks={feedbacks}

          carregando={carregandoFeedbacks}

          atualizarStatus={atualizarStatusFeedback}

        />

      )}



      {aba === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="card space-y-4">
            <h2 className="text-lg font-semibold">Cadastros nos últimos 6 meses</h2>
            <p className="text-sm text-gray-500">Quantidade mensal, calculada a partir das datas de cadastro disponíveis.</p>
            <div className="flex h-48 gap-3 items-end" role="img" aria-label="Gráfico de novos cadastros por mês">
              {crescimentoMensal.map((m, i) => <div key={`${m.mes}-${i}`} className="flex-1 h-full flex flex-col items-center justify-end gap-2 min-w-0">
                <span className="text-xs font-semibold text-gray-800">{m.total}</span>
                <div className="rounded-t-lg bg-marca w-full max-w-14" style={{height:`${Math.max(4, m.total / maiorCrescimento * 80)}%`}} />
                <span className="text-xs text-gray-500 capitalize">{m.mes}</span>
              </div>)}
            </div>
          </section>
          <section className="card space-y-4">
            <h2 className="text-lg font-semibold">Acompanhamento de usuários</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-gray-100 p-4"><p className="text-sm text-gray-500">Sem acesso registrado</p><p className="text-2xl font-bold">{semAcesso}</p></div>
              <div className="rounded-xl bg-gray-100 p-4"><p className="text-sm text-gray-500">Configuração pendente</p><p className="text-2xl font-bold">{pendentesOnboarding}</p></div>
              <div className="rounded-xl bg-gray-100 p-4"><p className="text-sm text-gray-500">Ativos (30 dias)</p><p className="text-2xl font-bold">{metricas.ativos30}</p></div>
              <div className="rounded-xl bg-gray-100 p-4"><p className="text-sm text-gray-500">Em período experimental</p><p className="text-2xl font-bold">{indicadores.emTeste}</p></div>
            </div>
            <p className="text-xs text-gray-500">Atividade usa a métrica já calculada pelo aplicativo. Não representa sessões ou eventos detalhados.</p>
          </section>
        </div>
      )}

      {/* ── Aba: WhatsApp Financeiro ── */}
      {aba === 'whatsapp' && (
        <div className="card space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-500 rounded-lg flex items-center justify-center">
              <MessageSquare size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-gray-900">WhatsApp Financeiro</h2>
              <p className="text-sm text-gray-500">Teste o parser de mensagens</p>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => navigate('/admin/whatsapp')}
              className="px-4 py-2 bg-marca text-white rounded-lg hover:bg-marca-hover transition-colors font-medium"
            >
              Abrir simulador
            </button>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <p className="text-sm text-blue-800">
              <strong>Modo simulação:</strong> Teste como o sistema interpreta mensagens do WhatsApp e identifica receitas/despesas. Nenhuma transação é gravada no banco de dados.
            </p>
          </div>
        </div>
      )}

      {/* ── Aba: Usuários ── */}

      {aba === 'usuarios' && (carregando ? (

        <div className="flex items-center justify-center py-24">

          <Loader2 size={28} className="animate-spin text-blue-500" />

        </div>

      ) : erro ? (

        <div className="card text-sm text-red-600">

          Não foi possível carregar os dados: {erro}

        </div>

      ) : (

        <>

          {/* Cards de métricas */}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">

            <CardMetrica icon={Users} label="Total de usuários" valor={indicadores.total}
              cor="text-marca" bg="bg-marca-100" />
            <CardMetrica icon={Activity} label="Contas ativas" valor={indicadores.ativos}
              cor="text-marca" bg="bg-marca-100" />
            <CardMetrica icon={AlertTriangle} label="Desativadas" valor={indicadores.desativados}
              cor="text-marca" bg="bg-marca-100" />
            <CardMetrica icon={UserPlus} label="Novos (30 dias)" valor={indicadores.novos}
              cor="text-marca" bg="bg-marca-100" />
            <CardMetrica icon={CheckCircle2} label="Assinantes" valor={indicadores.assinantes}
              cor="text-marca" bg="bg-marca-100" />
            <CardMetrica icon={Clock} label="Em teste" valor={indicadores.emTeste}
              cor="text-amber-700" bg="bg-amber-50" />
            <CardMetrica icon={Clock} label="Teste vence em 7 dias" valor={indicadores.vencendo}
              cor="text-amber-700" bg="bg-amber-50" />

          </div>



          {erroAcao && (

            <div className="card text-sm text-red-600 flex items-center gap-2">

              <AlertTriangle size={16} /> {erroAcao}

            </div>

          )}



          <div className="card space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <label className="flex flex-1 items-center gap-2 rounded-xl bg-gray-100 px-3 py-2.5 min-w-0">
                <Search size={17} className="text-gray-500 shrink-0" />
                <input className="bg-transparent outline-none w-full min-w-0 text-sm placeholder:text-gray-500" placeholder="Buscar por nome ou e-mail" value={buscaUsuarios} onChange={e=>setBuscaUsuarios(e.target.value)} />
              </label>
              <button type="button" onClick={exportarUsuariosFiltrados} className="inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium bg-gray-100 hover:bg-gray-200"><Download size={16}/> Exportar CSV</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-center gap-2"><Filter size={15} className="text-gray-500"/><select className="w-full bg-gray-100 rounded-lg p-2 text-sm" value={filtroStatus} onChange={e=>setFiltroStatus(e.target.value)}><option value="todos">Todos os status</option><option value="ativos">Ativos</option><option value="desativados">Desativados</option></select></label>
              <select aria-label="Filtrar plano e configuração" className="bg-gray-100 rounded-lg p-2 text-sm" value={filtroOnboarding} onChange={e=>setFiltroOnboarding(e.target.value)}><option value="todos">Todos os planos</option><option value="teste">Em período experimental</option><option value="teste_vencendo">Teste vence em 7 dias</option><option value="assinantes">Assinantes</option><option value="gratuito">Plano gratuito</option><option value="concluidos">Configuração concluída</option><option value="pendentes">Configuração pendente</option></select>
              <select aria-label="Ordenar usuários" className="bg-gray-100 rounded-lg p-2 text-sm" value={ordenacao} onChange={e=>setOrdenacao(e.target.value)}><option value="recentes">Cadastro mais recente</option><option value="nome">Nome A–Z</option><option value="acesso">Último acesso</option></select>
            </div>
            <p className="text-xs text-gray-500">Exibindo {usuariosFiltrados.length} de {usuarios.length} usuários</p>
          </div>

          {/* Lista de usuários */}

          <div className="card">

            <h2 className="text-base font-semibold text-gray-900 mb-4">

              Usuários cadastrados ({usuariosFiltrados.length})

            </h2>



            {usuariosFiltrados.length === 0 ? (

              <p className="text-sm text-gray-500">Nenhum usuário corresponde aos filtros.</p>

            ) : (

              <>

              {/* Desktop (md+): tabela */}

              <div className="hidden md:block overflow-x-auto">

                <table className="w-full text-sm">

                  <thead>

                    <tr className="text-left border-b border-gray-100">

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Nome</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">E-mail</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Cadastro</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Último acesso</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Plano</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Configuração</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Teste</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Consultoria</th>

                      <th className="pb-2 pr-4 text-xs font-medium text-gray-500">Status</th>

                      <th className="pb-2 text-xs font-medium text-gray-500 text-right">Ações</th>

                    </tr>

                  </thead>

                  <tbody className="divide-y divide-gray-50">

                    {usuariosFiltrados.map(u => {

                      const ehPropriaConta = u.id === usuarioLogado?.id

                      const acesso = statusPorCliente[u.id]

                      return (

                        <tr key={u.id} className={u.ativo === false ? 'bg-red-50/30' : ''}>

                          <td className="py-2.5 pr-4 text-gray-800">

                            <span className="flex items-center gap-2">

                              {u.nome || '—'}

                              {u.papel === 'admin' && (

                                <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full font-medium">

                                  admin

                                </span>

                              )}

                            </span>

                          </td>

                          <td className="py-2.5 pr-4 text-gray-600">{u.email || '—'}</td>

                          <td className="py-2.5 pr-4 text-gray-600">{fmtData(u.criado_em)}</td>

                          <td className="py-2.5 pr-4 text-gray-600">{fmtDataHora(u.ultimo_acesso)}</td>

                          <td className="py-2.5 pr-4 text-xs text-gray-700 whitespace-nowrap">{planoEfetivo(u)}</td>

                          <td className="py-2.5 pr-4"><ProgressoConfig valor={progressoConfiguracao(u)} /></td>

                          <td className="py-2.5 pr-4"><CelulaTeste u={u} /></td>

                          <td className="py-2.5 pr-4">

                            {ehPropriaConta ? <span className="text-xs text-gray-400">—</span>

                              : <BadgeAcessoConsultoria status={acesso?.status} />}

                          </td>

                          <td className="py-2.5 pr-4">

                            <BadgeStatus ativo={u.ativo !== false} />

                          </td>

                          <td className="py-2.5 text-right">

                            <MenuAcoes

                              usuario={u}

                              ehPropriaConta={ehPropriaConta}

                              acesso={acesso}

                              onVerDetalhes={setDetalhe}

                              onDesativar={setConfirmando}

                              onReativar={handleReativar}

                              onReiniciarOnboarding={setReiniciando}

                              onSolicitarConsultoria={abrirConsultoria}

                              onVisualizarComoCliente={visualizarComoCliente}

                            />

                          </td>

                        </tr>

                      )

                    })}

                  </tbody>

                </table>

              </div>



              {/* Mobile (<md): cada usuário como card */}

              <div className="md:hidden space-y-3">

                {usuariosFiltrados.map(u => {

                  const ehPropriaConta = u.id === usuarioLogado?.id

                  const acesso = statusPorCliente[u.id]

                  return (

                    <div

                      key={u.id}

                      className={`rounded-xl border p-3 ${u.ativo === false ? 'border-red-100 bg-red-50/30' : 'border-gray-100 bg-white'}`}

                    >

                      <div className="flex items-start justify-between gap-2">

                        <div className="min-w-0">

                          <p className="text-sm font-semibold text-gray-900 flex items-center gap-2 flex-wrap">

                            <span className="truncate">{u.nome || '—'}</span>

                            {u.papel === 'admin' && (

                              <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full font-medium">admin</span>

                            )}

                          </p>

                          <p className="text-xs text-gray-500 truncate">{u.email || '—'}</p>

                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">

                          <BadgeStatus ativo={u.ativo !== false} />

                          <MenuAcoes

                            usuario={u}

                            ehPropriaConta={ehPropriaConta}

                            acesso={acesso}

                            onVerDetalhes={setDetalhe}

                            onDesativar={setConfirmando}

                            onReativar={handleReativar}

                            onReiniciarOnboarding={setReiniciando}

                            onSolicitarConsultoria={abrirConsultoria}

                            onVisualizarComoCliente={visualizarComoCliente}

                          />

                        </div>

                      </div>

                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 pt-3 border-t border-gray-100">

                        <div>

                          <p className="text-[11px] text-gray-400">Cadastro</p>

                          <p className="text-xs text-gray-700">{fmtData(u.criado_em)}</p>

                        </div>

                        <div>

                          <p className="text-[11px] text-gray-400">Último acesso</p>

                          <p className="text-xs text-gray-700">{fmtDataHora(u.ultimo_acesso)}</p>

                        </div>

                        <div>

                          <p className="text-[11px] text-gray-400">Plano</p>

                          <p className="text-xs text-gray-700">{planoEfetivo(u)}</p>

                        </div>

                        <div>

                          <p className="text-[11px] text-gray-400">Configuração</p>

                          <ProgressoConfig valor={progressoConfiguracao(u)} />

                        </div>

                        <div>

                          <p className="text-[11px] text-gray-400">Teste</p>

                          <CelulaTeste u={u} />

                        </div>

                        <div>

                          <p className="text-[11px] text-gray-400">Consultoria</p>

                          {ehPropriaConta

                            ? <p className="text-xs text-gray-400">—</p>

                            : <div className="mt-0.5"><BadgeAcessoConsultoria status={acesso?.status} /></div>}

                        </div>

                      </div>

                    </div>

                  )

                })}

              </div>

              </>

            )}

          </div>

        </>

      ))}



      {/* Modal: Ver detalhes */}

      {detalhe && (

        <Modal aberto={true} onFechar={() => setDetalhe(null)} titulo="Detalhes do usuário">

          <div className="space-y-1">

            <LinhaDetalhe rotulo="Nome" valor={detalhe.nome || '—'} />

            <LinhaDetalhe rotulo="E-mail" valor={detalhe.email || '—'} />

            <LinhaDetalhe rotulo="Data de cadastro" valor={fmtData(detalhe.criado_em)} />

            <LinhaDetalhe rotulo="Último acesso" valor={fmtDataHora(detalhe.ultimo_acesso)} />

            <LinhaDetalhe rotulo="Plano efetivo" valor={planoEfetivo(detalhe)} />

            <LinhaDetalhe rotulo="Configuração financeira" valor={progressoConfiguracao(detalhe) == null ? 'Sem registro' : `${progressoConfiguracao(detalhe)}%`} />

            <LinhaDetalhe rotulo="Período experimental" valor={detalhe.trial_fim ? `${fmtData(detalhe.trial_inicio)} a ${fmtData(detalhe.trial_fim)} (${detalhe.trial_status})` : '—'} />

            <AcoesTesteAdmin u={detalhe} prorrogar={prorrogarTeste} encerrar={encerrarTeste} permanente={concederPermanente} onConcluido={() => setDetalhe(null)} />

            <LinhaDetalhe

              rotulo="Papel"

              valor={detalhe.papel === 'admin' ? 'Administrador' : 'Usuário'}

            />

            <LinhaDetalhe

              rotulo="Status da conta"

              valor={detalhe.ativo !== false ? 'Ativo' : 'Desativado'}

            />

            <LinhaDetalhe

              rotulo="Acesso de consultoria"

              valor={(() => {

                const s = statusPorCliente[detalhe.id]?.status

                if (s === 'pendente') return 'Aguardando autorização'

                if (s === 'autorizado') return 'Acesso autorizado'

                if (s === 'recusado') return 'Acesso recusado'

                if (s === 'revogado') return 'Acesso revogado'

                return 'Sem solicitação'

              })()}

            />

          </div>

        </Modal>

      )}



      {/* Modal: confirmação de desativação */}

      {confirmando && (

        <Modal aberto={true} onFechar={() => !processando && setConfirmando(null)} titulo="Desativar usuário">

          <div className="space-y-4">

            <div className="flex items-start gap-3 bg-red-50 border border-red-100 rounded-xl p-3">

              <AlertTriangle size={18} className="text-red-500 flex-shrink-0 mt-0.5" />

              <p className="text-sm text-red-700">

                Você vai desativar <strong>{confirmando.nome || confirmando.email}</strong>.

                A pessoa perderá o acesso ao aplicativo, mas <strong>nenhum dado será apagado</strong>.

                Você pode reativar a conta depois.

              </p>

            </div>

            {erroAcao && <p className="text-xs text-red-500">{erroAcao}</p>}

            <div className="flex gap-3">

              <button onClick={() => setConfirmando(null)} disabled={processando}

                className="btn-secondary flex-1">Cancelar</button>

              <button onClick={confirmarDesativar} disabled={processando}

                className="btn-primary flex-1 flex items-center justify-center gap-2 !bg-red-600 hover:!bg-red-700">

                {processando ? <><Loader2 size={15} className="animate-spin" /> Desativando...</> : 'Desativar'}

              </button>

            </div>

          </div>

        </Modal>

      )}



      {/* Modal: confirmação de reinício do onboarding */}

      {reiniciando && (

        <Modal aberto={true} onFechar={() => !processando && setReiniciando(null)} titulo="Reiniciar onboarding deste usuário?">

          <div className="space-y-4">

            <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl p-3">

              <RotateCcw size={18} className="text-blue-500 flex-shrink-0 mt-0.5" />

              <p className="text-sm text-blue-800">

                Na próxima vez que <strong>{reiniciando.nome || reiniciando.email}</strong> acessar

                o Almeida Finance, ele começará novamente pela primeira etapa do onboarding.

                Nenhum dado financeiro é apagado — receitas, despesas, cartões, parcelas e saldo

                permanecem intactos.

              </p>

            </div>

            {erroAcao && <p className="text-xs text-red-500">{erroAcao}</p>}

            <div className="flex gap-3">

              <button onClick={() => setReiniciando(null)} disabled={processando}

                className="btn-secondary flex-1">Cancelar</button>

              <button onClick={confirmarReiniciarOnboarding} disabled={processando}

                className="btn-primary flex-1 flex items-center justify-center gap-2">

                {processando ? <><Loader2 size={15} className="animate-spin" /> Reiniciando...</> : 'Confirmar reinício'}

              </button>

            </div>

          </div>

        </Modal>

      )}



      {/* Modal: solicitar / cancelar acesso de consultoria */}

      {consultoriaAlvo && (() => {

        const ehCancelamento = consultoriaAlvo.acesso?.status === 'pendente'

        const nome = consultoriaAlvo.usuario.nome || consultoriaAlvo.usuario.email

        return (

          <Modal

            aberto={true}

            onFechar={() => !processando && setConsultoriaAlvo(null)}

            titulo={ehCancelamento ? 'Cancelar solicitação?' : 'Solicitar acesso para consultoria?'}

          >

            <div className="space-y-4">

              <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl p-3">

                <MessageCircle size={18} className="text-blue-500 flex-shrink-0 mt-0.5" />

                <p className="text-sm text-blue-800">

                  {ehCancelamento ? (

                    <>A solicitação pendente para <strong>{nome}</strong> será cancelada.</>

                  ) : (

                    <>

                      Será enviada a <strong>{nome}</strong> uma solicitação para visualizar os

                      dados financeiros durante a consultoria. O acesso só é liberado depois que

                      o cliente <strong>autorizar</strong>, é <strong>somente leitura</strong> e

                      pode ser revogado por ele a qualquer momento.

                    </>

                  )}

                </p>

              </div>

              {erroAcao && <p className="text-xs text-red-500">{erroAcao}</p>}

              <div className="flex gap-3">

                <button onClick={() => setConsultoriaAlvo(null)} disabled={processando}

                  className="btn-secondary flex-1">Voltar</button>

                <button onClick={confirmarConsultoria} disabled={processando}

                  className="btn-primary flex-1 flex items-center justify-center gap-2">

                  {processando

                    ? <><Loader2 size={15} className="animate-spin" /> Processando...</>

                    : (ehCancelamento ? 'Cancelar solicitação' : 'Enviar solicitação')}

                </button>

              </div>

            </div>

          </Modal>

        )

      })()}

    </main>
    </div>

  )

}


function VisaoAdmin({ usuarios, metricas, carregando, erro, statusPorCliente, carregandoAcessos, erroAcessos, novasSolicitacoes, novosFeedbacks, setAba, analisar, erroAcao }) {
  const { agendamentos, carregando: carregandoAgenda, erro: erroAgenda } = useAgendamentos()
  const clientes = usuarios.filter(u => statusPorCliente[u.id]?.status === 'autorizado' && u.ativo !== false)
  const agora = new Date().toLocaleTimeString('pt-BR', {timeZone:'America/Sao_Paulo', hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const hoje = hojeISO()
  // 'agendado' é o status legado (antes da migration 202612070101, que o converte em 'confirmado').
  const proximos = agendamentos.filter(a => ['agendado', 'pendente', 'confirmado', 'em_andamento'].includes(a.status) && (a.data > hoje || (a.data === hoje && String(a.horario || '').slice(0,5) >= agora))).slice(0,4)
  const valor = (v, indisponivel) => indisponivel ? '—' : v
  return <div className="space-y-5">
    <IndicadoresPush />
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      <CardMetrica icon={Users} label="Total de usuários" valor={valor(metricas.total, carregando || erro)} cor="text-marca" bg="bg-surface-2"/>
      <CardMetrica icon={Activity} label="Ativos (30 dias)" valor={valor(metricas.ativos30, carregando || erro)} cor="text-marca" bg="bg-surface-2"/>
      <CardMetrica icon={ShieldCheck} label="Clientes autorizados" valor={valor(clientes.length, carregando || erro || carregandoAcessos || erroAcessos)} cor="text-marca" bg="bg-surface-2"/>
      <CardMetrica icon={MessageCircle} label="Novas solicitações" valor={novasSolicitacoes ?? '—'} cor="text-marca" bg="bg-surface-2"/>
    </div>
    {(erro || erroAcessos || erroAcao) && <p role="alert" className="card text-red-700">{erro || erroAcessos || erroAcao}</p>}
    <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-4">
      <section className="card min-w-0"><div className="af-admin-section-title"><h2>Meus clientes</h2><button onClick={() => setAba('clientes')}>Ver todos <ChevronRight size={15}/></button></div>
        {carregando || carregandoAcessos ? <p>Carregando clientes…</p> : erro || erroAcessos ? <p>Não foi possível carregar os clientes.</p> : !clientes.length ? <p className="text-gray-500 text-sm py-6">Nenhum cliente com acesso autorizado. Solicite autorização na gestão de usuários.</p> : <div className="divide-y divide-gray-100">{clientes.slice(0,6).map(u => <div key={u.id} className="flex flex-wrap items-center gap-3 py-3"><span className="af-admin-avatar">{(u.nome || u.email || '?').slice(0,1).toUpperCase()}</span><div className="flex-1 min-w-0"><p className="font-semibold truncate">{u.nome || u.email}</p><BadgeAcessoConsultoria status="autorizado"/></div><button className="btn-secondary" onClick={() => analisar(u)}>Analisar</button></div>)}</div>}
      </section>
      <section className="card min-w-0"><div className="af-admin-section-title"><h2>Próximas consultorias</h2><button onClick={() => setAba('agenda')}>Agenda <ChevronRight size={15}/></button></div>
        {carregandoAgenda ? <p>Carregando agenda…</p> : erroAgenda ? <p role="alert">Não foi possível carregar a agenda.</p> : proximos.length === 0 ? <p className="text-gray-500 text-sm py-6">Nenhuma consultoria futura agendada.</p> : proximos.map(a => <div key={a.id} className="flex gap-3 items-center py-3 border-b border-gray-100"><span className="af-admin-avatar"><CalendarDays size={19}/></span><div className="min-w-0"><p className="font-semibold truncate">{a.nome}</p><p className="text-sm text-gray-500">{a.data.split('-').reverse().join('/')} · {String(a.horario || '').slice(0,5)}</p></div></div>)}
      </section>
      <section className="card"><div className="af-admin-section-title"><h2>Ações pendentes</h2></div><button className="af-admin-action" onClick={() => setAba('consultorias')}>Solicitações de consultoria <strong>{novasSolicitacoes ?? '—'}</strong></button><button className="af-admin-action" onClick={() => setAba('feedbacks')}>Novos feedbacks <strong>{novosFeedbacks ?? '—'}</strong></button></section>
      <section className="card"><div className="af-admin-section-title"><h2>Ferramentas profissionais</h2></div><div className="grid grid-cols-2 gap-2">{[{id:'clientes',label:'Analisar clientes',Icon:Users},{id:'agenda',label:'Agenda',Icon:CalendarClock},{id:'analytics',label:'Indicadores',Icon:BarChart3},{id:'whatsapp',label:'WhatsApp',Icon:MessageSquare}].map(({id,label,Icon}) => <button className="af-admin-tool" key={id} onClick={() => setAba(id)}><Icon size={21}/><span>{label}</span></button>)}</div></section>
    </div>
  </div>
}

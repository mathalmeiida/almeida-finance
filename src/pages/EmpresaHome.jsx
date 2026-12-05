import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, TrendingUp, TrendingDown, Activity, CreditCard, UserRound, PiggyBank, Target, BarChart2, Sparkles, FileText, Users, Receipt, Plus, Trash2, Pencil, Eye, EyeOff, Info, Wallet, Check } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useAmbiente } from '../contexts/AmbienteContext'
import { useOcultarValores } from '../contexts/OcultarValoresContext'
import { useEmpresas, useEmpresaPainel, lancarProLaboreNoPessoal } from '../hooks/useEmpresaPainel'
import { resumoEmpresa, fluxoCaixa, porCategoria, emAberto, statusLancamento, ROTULO_STATUS, hojeLocal, mesAnterior, variacao } from '../lib/empresaFinanceiro'
import { horizonteCompartilhado, totalCategoria, abertosCategoria } from '../lib/financasCompartilhadas'
import { dreEmpresa, limiteEmpresaHoje, alertasEmpresa, dataCurta } from '../lib/empresaInteligencia'
import { rotuloPapel } from '../lib/afAcessos'
import { exibirMoeda } from '../lib/utils'
import { traduzirErro } from '../lib/errosAmigaveis'
import CalendarioFinanceiroHome from '../components/CalendarioFinanceiroHome'
import Modal from '../components/Modal'
import InputMoeda from '../components/InputMoeda'
import { LinhaValor, Vazio, ProjecaoMeses, FluxoTabela, SimulacaoESe } from '../components/ambientes/PainelCompartilhado'
import { CabecalhoHome, AtalhosAmbiente, GradeAbas } from '../components/ambientes/HomeAmbiente'
import CardsInteligentesEmpresa from '../components/empresas/CardsInteligentesEmpresa'
import PrimeirosPassosEmpresa from '../components/empresas/PrimeirosPassosEmpresa'
import ModalBaixaEmpresa from '../components/empresas/ModalBaixaEmpresa'
import ModalCaixaEmpresa from '../components/empresas/ModalCaixaEmpresa'
import { CardSaudeEmpresa } from '../components/empresas/modulos/SaudeEmpresa'
import { saudeEmpresa } from '../lib/empresaGestao'
import { Users2, FileSignature, BellRing, Scale, HeartPulse, CalendarCheck, FolderOpen, FileSpreadsheet } from 'lucide-react'

const EmpresaModulos = lazy(() => import('./EmpresaModulos'))
const GESTAO = ['fluxo', 'cartoes', 'pro-labore', 'investimentos', 'dre', 'projecao', 'metas', 'e-se', 'equipe']

// Home do Almeida Empresas: mesma identidade da Home pessoal (card vinho de
// saldo + "pode gastar hoje", calendário, atalhos), com cards inteligentes e o
// financeiro da empresa selecionada (isolado por empresa e por papel no banco).
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
const TIPOS_META = { faturamento: 'Faturamento mensal', reserva: 'Reserva de caixa', reducao_custos: 'Redução de custos', outro: 'Outro objetivo' }

export default function EmpresaHome() {
  const { usuario, somenteLeitura } = useAuth()
  const { empresaId, selecionarEmpresa } = useAmbiente()
  const [params] = useSearchParams()
  const modulo = params.get('modulo')
  const { empresas, carregando, erro } = useEmpresas(somenteLeitura ? null : usuario?.id)
  const atual = empresas.find(e => e.id === empresaId) || empresas[0] || null
  useEffect(() => { if (atual && atual.id !== empresaId) selecionarEmpresa(atual.id) }, [atual, empresaId, selecionarEmpresa])
  if (somenteLeitura) return <div className="card">O Almeida Empresas é independente do modo Consultoria.</div>
  return (
    <div className="space-y-3 max-w-5xl mx-auto pb-4">
      <CabecalhoHome subtitulo={atual ? `${atual.nome} • ${rotuloPapel(atual.papel)}` : 'Gestão financeira da empresa'} />
      {empresas.length > 1 && (
        <label className="block text-xs text-gray-500">Empresa
          <select className="input mt-1 !py-1.5 !text-sm" value={atual?.id || ''} onChange={e => selecionarEmpresa(e.target.value)}>
            {empresas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </label>
      )}
      {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{erro}</p>}
      {carregando ? <div className="card"><p className="text-sm text-gray-500">Carregando…</p></div>
        : !atual ? (
          <div className="card space-y-3">
            <h1 className="text-lg font-bold">Almeida Empresas</h1>
            <p className="text-sm text-gray-600">Nenhuma empresa ativa nesta conta. Crie a empresa ou aceite um convite em Usuários e acessos.</p>
            <Link to="/acessos?aba=empresas" className="btn-primary inline-flex">Usuários e acessos</Link>
          </div>
        ) : modulo ? (
          <Suspense fallback={<div className="card"><p className="text-sm text-gray-500">Carregando…</p></div>}>
            <EmpresaModulos key={atual.id + modulo} empresa={atual} modulo={modulo} usuarioId={usuario?.id} />
          </Suspense>
        ) : <PainelEmpresa key={atual.id} empresa={atual} usuarioId={usuario?.id} />}
    </div>
  )
}

function PainelEmpresa({ empresa, usuarioId }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const secao = params.get('secao')
  const { ocultar, alternar } = useOcultarValores()
  const hoje = hojeLocal(), mes = hoje.slice(0, 7)
  const p = useEmpresaPainel(empresa.id)
  // Enquanto o financeiro da empresa carrega, valores aparecem como "…" (nunca R$ 0,00).
  const moeda = c => (p.carregando ? '…' : exibirMoeda((Number(c) || 0) / 100, ocultar))
  const gestor = ['titular', 'admin', 'gestor'].includes(empresa.papel)
  const administra = ['titular', 'admin'].includes(empresa.papel)
  const [mesCal, setMesCal] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [meta, setMeta] = useState(null), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const [baixa, setBaixa] = useState(null), [caixa, setCaixa] = useState(false), [explicar, setExplicar] = useState(false), [aviso, setAviso] = useState('')

  const base = useMemo(() => ({ lancamentos: p.lancamentos, movimentos: p.movimentos, saldoInicial: p.config.saldo, saldoInicialData: p.config.data, hoje }), [p.lancamentos, p.movimentos, p.config, hoje])
  const resumo = useMemo(() => resumoEmpresa(base), [base])
  const fluxo = useMemo(() => fluxoCaixa({ ...base, meses: 12 }), [base])
  const horizonte = useMemo(() => horizonteCompartilhado({ ...base, meses: 12 }), [base])
  const limite = useMemo(() => limiteEmpresaHoje({ ...base, reservaPct: p.config.reservaPct }), [base, p.config.reservaPct])
  const alertas = useMemo(() => (p.carregando || p.legado ? [] : alertasEmpresa({ ...base, reservaPct: p.config.reservaPct, metas: p.metas })), [base, p.config.reservaPct, p.metas, p.carregando, p.legado])
  const dre = useMemo(() => dreEmpresa({ lancamentos: p.lancamentos, movimentos: p.movimentos, mes }), [p.lancamentos, p.movimentos, mes])
  const saude = useMemo(() => saudeEmpresa(base), [base])
  const drePassado = useMemo(() => dreEmpresa({ lancamentos: p.lancamentos, movimentos: p.movimentos, mes: mesAnterior(mes) }), [p.lancamentos, p.movimentos, mes])
  const custos = useMemo(() => porCategoria({ ...base, inicio: `${mes}-01`, fim: `${mes}-31` }).filter(c => c.tipo === 'despesa'), [base, mes])
  const varFat = variacao(dre.receitaBruta, drePassado.receitaBruta)
  const cartoes = abertosCategoria(p.lancamentos, ['cartao'])
  const proLaboreMes = totalCategoria({ ...base, categorias: ['pro_labore'], mes })
  const proLaboreAberto = abertosCategoria(p.lancamentos, ['pro_labore']).reduce((s, l) => s + emAberto(l), 0)
  const investMes = totalCategoria({ ...base, categorias: ['investimentos'], mes })
  const investTotal = totalCategoria({ ...base, categorias: ['investimentos'] })
  const resgateTotal = totalCategoria({ ...base, categorias: ['investimentos'], tipo: 'receita' })
  const contas = [...p.lancamentos].filter(l => emAberto(l) > 0).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).slice(0, 8)
  const aReceberQtd = p.lancamentos.filter(l => l.tipo === 'receita' && emAberto(l) > 0).length
  const aPagarQtd = p.lancamentos.filter(l => l.tipo !== 'receita' && emAberto(l) > 0).length

  async function salvarMeta(e) {
    e.preventDefault()
    const alvo = Math.round((Number(meta.alvo) || 0) * 100), atualV = Math.round((Number(meta.atual) || 0) * 100)
    if (!meta.nome.trim() || alvo <= 0) { setErro('Informe o nome e o valor da meta.'); return }
    setOcupado(true); setErro('')
    try {
      const linha = { nome: meta.nome.trim().slice(0, 80), tipo: meta.tipo, valor_alvo_centavos: alvo, valor_atual_centavos: Math.max(0, atualV), prazo: meta.prazo || null }
      if (meta.id) await p.atualizarMeta(meta.id, linha); else await p.criarMeta(linha)
      setMeta(null)
    } catch (err) { setErro(traduzirErro(err)) } finally { setOcupado(false) }
  }
  // Metas de faturamento acompanham o faturamento real do mês.
  const progressoMeta = m => m.tipo === 'faturamento' ? dre.receitaBruta : m.tipo === 'reserva' ? Math.max(0, resumo.saldo) : Number(m.valor_atual_centavos) || 0

  // Pagar/receber pela Home. Se o pagamento entrou e o envio ao Pessoal falhar,
  // o pagamento continua registrado e o aviso explica o que faltou.
  async function confirmarBaixa({ valorCentavos, data, lancarNoPessoal }) {
    const conta = baixa
    const movimentoId = await p.registrarBaixa(conta.id, valorCentavos, data)
    let msg = conta.tipo === 'receita' ? 'Recebimento registrado.' : 'Pagamento registrado.'
    if (lancarNoPessoal) {
      try { await lancarProLaboreNoPessoal({ usuarioId, movimentoId, empresaNome: empresa.nome, valorCentavos, data }); msg += ' O pró-labore também entrou nas suas receitas pessoais.' }
      catch (err) { msg += ` Não foi possível lançar no Pessoal: ${traduzirErro(err)}` }
    }
    setAviso(msg)
  }

  // Um painel de detalhe por vez na grade de gestão (no lugar de vários cards expansíveis).
  const [gestaoAba, setGestaoAba] = useState(GESTAO.includes(secao) ? secao : null)
  const irPara = id => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  const abrirGestao = id => { setGestaoAba(id); irPara('sec-gestao') }
  useEffect(() => {
    if (!secao) return
    if (GESTAO.includes(secao)) abrirGestao(secao)
    else if (secao === 'calendario') irPara('sec-calendario')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secao])
  const irFinanceiro = (q = {}) => { const s = new URLSearchParams(q).toString(); navigate('/empresas/financeiro' + (s ? '?' + s : '')) }
  function acaoAlerta(a) {
    if (a.secao === 'calendario') irPara('sec-calendario')
    else if (a.secao) abrirGestao(a.secao)
    else irFinanceiro({ aba: 'lancamentos', ...(a.status ? { status: a.status } : {}), ...(a.tipo ? { tipo: a.tipo } : {}) })
  }
  function etapaInicial(id) {
    if (id === 'saldo') setCaixa(true)
    else if (id === 'receita') irFinanceiro({ novo: '1', tipo: 'receita' })
    else if (id === 'despesa') irFinanceiro({ novo: '1', tipo: 'despesa' })
    else irFinanceiro({ novo: '1', tipo: 'despesa', situacao: 'previsto' })
  }
  const itensGestao = [
    { id: 'lancamentos', label: 'Lançamentos e contas', icone: Receipt, rota: '/empresas/financeiro' },
    { id: 'fluxo', label: 'Fluxo de caixa', icone: Activity },
    { id: 'cartoes', label: 'Cartões', icone: CreditCard },
    { id: 'pro-labore', label: 'Pró-labore', icone: UserRound },
    { id: 'investimentos', label: 'Investimentos', icone: PiggyBank },
    { id: 'dre', label: 'Resultados (DRE)', icone: FileText },
    { id: 'projecao', label: 'Projeção', icone: BarChart2 },
    { id: 'metas', label: 'Metas', icone: Target },
    { id: 'e-se', label: 'E se...?', icone: Sparkles },
    { id: 'equipe', label: 'Equipe', icone: Users },
    { id: 'contatos', label: 'Clientes e fornecedores', icone: Users2, rota: '/empresas?modulo=contatos' },
    { id: 'orcamentos', label: 'Orçamentos', icone: FileSignature, rota: '/empresas?modulo=orcamentos' },
    { id: 'cobrancas', label: 'Cobranças', icone: BellRing, rota: '/empresas?modulo=cobrancas' },
    { id: 'precos', label: 'Preços e margens', icone: Scale, rota: '/empresas?modulo=precos' },
    { id: 'saude', label: 'Saúde financeira', icone: HeartPulse, rota: '/empresas?modulo=saude' },
    { id: 'fechamento', label: 'Fechamento mensal', icone: CalendarCheck, rota: '/empresas?modulo=fechamento' },
    { id: 'documentos', label: 'Documentos', icone: FolderOpen, rota: '/empresas?modulo=documentos' },
    { id: 'contador', label: 'Contador', icone: FileSpreadsheet, rota: '/empresas?modulo=contador' },
    { id: 'notificacoes', label: 'Notificações', icone: BellRing, rota: '/empresas?modulo=notificacoes' },
  ]
  const atalhos = [
    gestor && { id: 'registrar', label: 'Registrar lançamento', icone: Plus, acao: () => irFinanceiro({ novo: '1' }) },
    gestor && { id: 'nova-conta', label: 'Nova conta a pagar', icone: TrendingDown, acao: () => irFinanceiro({ novo: '1', tipo: 'despesa', situacao: 'previsto' }) },
    gestor && { id: 'nova-receber', label: 'Nova conta a receber', icone: TrendingUp, acao: () => irFinanceiro({ novo: '1', tipo: 'receita', situacao: 'previsto' }) },
    { id: 'calendario', label: 'Calendário', icone: CalendarDays, acao: () => irPara('sec-calendario') },
    { id: 'contas', label: 'Contas', icone: Receipt, acao: () => irFinanceiro({ aba: 'contas' }) },
    administra && { id: 'caixa', label: 'Caixa e reserva', icone: Wallet, acao: () => setCaixa(true) },
    ...itensGestao.filter(i => !i.rota).map(i => ({ ...i, acao: () => abrirGestao(i.id) })),
  ].filter(Boolean)
  const reservaPct = p.config.reservaPct
  const semCaixa = !p.carregando && !p.config.data && !p.legado

  return (
    <>
      {p.erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{p.erro}</p>}
      {aviso && <p role="status" className="text-sm text-emerald-800 bg-emerald-50 rounded-xl p-3 flex items-start gap-2"><Check size={16} className="shrink-0 mt-0.5" /><span className="flex-1">{aviso}</span><button type="button" className="text-xs font-semibold" onClick={() => setAviso('')}>OK</button></p>}

      {/* Card vinho: saldo em caixa e quanto a empresa pode gastar hoje (mesma regra da Home pessoal) */}
      <section className="bg-marca-grad rounded-3xl p-4 text-white space-y-3 shadow-lg" aria-label="Saldo em caixa" data-testid="card-caixa">
        <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center">
          <div className="min-w-0">
            <p className="text-[11px] text-white/75 flex items-center gap-1">Saldo em caixa
              {administra && <button type="button" onClick={() => setCaixa(true)} className="text-white/70 hover:text-white" aria-label="Editar caixa da empresa"><Pencil size={12} /></button>}
            </p>
            <p className={`text-2xl font-bold tabular-nums leading-tight ${resumo.saldo < 0 ? 'text-red-200' : ''}`} data-testid="saldo-caixa">{moeda(resumo.saldo)}</p>
          </div>
          <div className="w-px h-12 bg-white/20" />
          <div className="text-right min-w-0">
            <p className="text-[11px] text-white/75 flex items-center justify-end gap-1">Pode gastar hoje
              <button type="button" onClick={() => setExplicar(true)} className="text-white/70 hover:text-white" aria-label="Como calculamos"><Info size={12} /></button>
            </p>
            <div className="flex items-center justify-end gap-2">
              <p className="text-2xl font-bold tabular-nums leading-tight" data-testid="pode-gastar">{p.legado ? '—' : moeda(limite.disponivelHoje)}</p>
              <button type="button" aria-label="Mostrar ou ocultar valores" onClick={alternar} className="text-white/80 hover:text-white">{ocultar ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>
            {!p.carregando && !p.legado && <p className="text-[10px] text-white/70">{limite.dataProximaReceita ? `por dia até ${dataCurta(limite.dataProximaReceita)}` : 'por dia até o fim do mês'} • reserva {reservaPct}%</p>}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <button type="button" onClick={() => abrirGestao('dre')} className="rounded-2xl bg-white/10 p-2.5 text-left min-w-0"><span className="block text-white/70 truncate">Faturamento do mês</span><strong className="tabular-nums text-sm block truncate">{moeda(dre.receitaBruta)}</strong></button>
          <button type="button" onClick={() => irFinanceiro({ aba: 'contas' })} className="rounded-2xl bg-white/10 p-2.5 text-left min-w-0"><span className="block text-white/70 truncate">A receber</span><strong className="tabular-nums text-sm block truncate">{moeda(resumo.aReceber)}</strong><span className="block text-[10px] text-white/60">{aReceberQtd} em aberto</span></button>
          <button type="button" onClick={() => irFinanceiro({ aba: 'contas' })} className="rounded-2xl bg-white/10 p-2.5 text-left min-w-0"><span className="block text-white/70 truncate">A pagar</span><strong className="tabular-nums text-sm block truncate">{moeda(resumo.aPagar)}</strong><span className="block text-[10px] text-white/60">{aPagarQtd} em aberto{resumo.atrasados ? ` • ${resumo.atrasados} atrasada(s)` : ''}</span></button>
        </div>
        {semCaixa && <p className="text-xs text-white/85">{administra ? 'Informe quanto a empresa tem em caixa para os valores ficarem certos.' : 'O titular ainda não informou o saldo inicial do caixa.'}</p>}
        {p.legado && <p className="text-xs text-white/80">Banco sem o financeiro completo: contas a pagar e categorias ficam disponíveis após a atualização.</p>}
      </section>

      {gestor && !p.carregando && !p.legado && (
        <PrimeirosPassosEmpresa empresaId={empresa.id} usuarioId={usuarioId} config={p.config} lancamentos={p.lancamentos} podeDefinirCaixa={administra} onEtapa={etapaInicial} />
      )}

      <CardsInteligentesEmpresa alertas={alertas} carregando={p.carregando} ocultar={ocultar} onAcao={acaoAlerta} />
      {!p.legado && <CardSaudeEmpresa saude={saude} carregando={p.carregando} onAbrir={() => navigate('/empresas?modulo=saude')} />}

      {/* Calendário empresarial completo */}
      <div id="sec-calendario" className="scroll-mt-20">
        <CalendarioFinanceiroHome horizonte={horizonte} mesVisivel={mesCal} onMudarMes={setMesCal}
          onAdicionarMovimentacao={gestor && !p.legado ? ({ tipo, data }) => irFinanceiro({ novo: '1', tipo: tipo === 'receita' ? 'receita' : 'despesa', data, ...(data > hoje ? { situacao: 'previsto' } : {}), ...(tipo === 'cartao' ? { categoria: 'cartao', situacao: 'previsto' } : {}) }) : undefined} />
      </div>

      <AtalhosAmbiente ambiente="empresas" itens={atalhos} />

      {/* Próximos compromissos, com pagar/receber em um toque */}
      <section className="card space-y-2" aria-label="Próximos compromissos" data-testid="compromissos">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-gray-900">Próximos compromissos</h2>
          <button type="button" className="text-xs font-semibold text-marca" onClick={() => irFinanceiro({ aba: 'contas' })}>Ver todos</button></div>
        {p.carregando ? <Vazio>Carregando…</Vazio> : !contas.length ? <Vazio>Nenhuma conta em aberto.</Vazio> : (
          <ul className="divide-y divide-gray-100">
            {contas.slice(0, 5).map(l => {
              const st = statusLancamento(l, hoje)
              const receber = l.tipo === 'receita'
              return (
                <li key={l.id} className="flex items-center gap-2 py-2">
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${receber ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{receber ? <TrendingUp size={15} /> : <TrendingDown size={15} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{l.descricao}</p>
                    <p className={`text-xs ${st === 'atrasado' ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>{receber ? 'Receber' : 'Pagar'} • {dataBR(l.vencimento)}{st === 'atrasado' ? ` • ${ROTULO_STATUS[st]}` : ''}{l.contraparte ? ` • ${l.contraparte}` : ''}</p>
                  </div>
                  <strong className={`text-sm tabular-nums shrink-0 ${st === 'atrasado' ? 'text-red-600' : ''}`}>{moeda(emAberto(l))}</strong>
                  {gestor && !p.legado && <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs shrink-0" onClick={() => { setAviso(''); setBaixa(l) }}>{receber ? 'Receber' : 'Pagar'}</button>}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Gestão empresarial em grade de atalhos */}
      <div id="sec-gestao" className="scroll-mt-20">
        <GradeAbas titulo="Gestão empresarial" itens={itensGestao} ativo={gestaoAba} onSelecionar={setGestaoAba} colunas="grid-cols-3 sm:grid-cols-5">
          {gestaoAba === 'fluxo' && <FluxoTabela fluxo={fluxo} moeda={moeda} meses={12} />}
          {gestaoAba === 'cartoes' && (!cartoes.length ? <Vazio>Registre faturas como conta a pagar na categoria “Fatura de cartão empresarial”.</Vazio>
            : cartoes.map(l => <LinhaValor key={l.id} rotulo={`${l.descricao} • vence ${dataBR(l.vencimento)}`} valor={moeda(emAberto(l))} />))}
          {gestaoAba === 'pro-labore' && (
            <>
              <LinhaValor rotulo="Pago no mês" valor={moeda(proLaboreMes)} />
              <LinhaValor rotulo="A pagar" valor={moeda(proLaboreAberto)} />
              <LinhaValor rotulo="Participação no faturamento" valor={dre.receitaBruta > 0 ? `${(Math.round(proLaboreMes / dre.receitaBruta * 1000) / 10).toLocaleString('pt-BR')}%` : '—'} />
              <p className="text-xs text-gray-500">Ao pagar um pró-labore pelos “Próximos compromissos”, você pode lançá-lo também como receita no seu Almeida Pessoal.</p>
            </>
          )}
          {gestaoAba === 'investimentos' && (
            <>
              <LinhaValor rotulo="Aplicado no mês" valor={moeda(investMes)} />
              <LinhaValor rotulo="Total aplicado" valor={moeda(investTotal)} />
              <LinhaValor rotulo="Total resgatado" valor={moeda(resgateTotal)} />
              <LinhaValor rotulo="Aplicado líquido" valor={moeda(investTotal - resgateTotal)} destaque />
            </>
          )}
          {gestaoAba === 'dre' && (
            <>
              <LinhaValor rotulo="Receita bruta" valor={moeda(dre.receitaBruta)} />
              <LinhaValor rotulo="(−) Impostos" valor={moeda(dre.impostos)} />
              <LinhaValor rotulo="= Receita líquida" valor={moeda(dre.receitaLiquida)} destaque />
              <LinhaValor rotulo="(−) Custos" valor={moeda(dre.custos)} />
              <LinhaValor rotulo="= Lucro bruto" valor={moeda(dre.lucroBruto)} destaque />
              <LinhaValor rotulo="(−) Despesas operacionais" valor={moeda(dre.despesasOperacionais)} />
              <LinhaValor rotulo="(−) Pró-labore" valor={moeda(dre.proLabore)} />
              <LinhaValor rotulo="= Resultado" valor={moeda(dre.resultado)} destaque cor={dre.resultado < 0 ? 'text-red-600' : 'text-emerald-700'} />
              <LinhaValor rotulo="Margem líquida" valor={dre.margemLiquida == null ? '—' : `${dre.margemLiquida.toLocaleString('pt-BR')}%`} />
              <LinhaValor rotulo="Faturamento vs mês anterior" valor={varFat == null ? '—' : `${varFat > 0 ? '+' : ''}${varFat.toLocaleString('pt-BR')}%`} />
              {custos.map(c => <LinhaValor key={c.categoria} rotulo={`Custo: ${c.nome}`} valor={moeda(c.total)} />)}
              <p className="text-xs text-gray-500">Regime de caixa (valores pagos e recebidos no mês). Aplicações e resgates de investimento ficam fora do resultado{dre.resgates ? ` (resgates no mês: ${moeda(dre.resgates)})` : ''}.</p>
            </>
          )}
          {gestaoAba === 'projecao' && <ProjecaoMeses fluxo={fluxo} moeda={moeda} meses={12} />}
          {gestaoAba === 'metas' && (
            <>
              {p.metasPendente ? <Vazio>As metas empresariais serão liberadas após a atualização do banco de dados.</Vazio>
                : !p.metas.length ? <Vazio>Nenhuma meta cadastrada.</Vazio>
                : p.metas.map(m => {
                  const atualM = progressoMeta(m), pct = Math.min(100, Math.round(atualM / m.valor_alvo_centavos * 100))
                  return (
                    <div key={m.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-sm"><strong className="truncate">{m.nome}</strong>
                        <span className="flex items-center gap-1">{pct}%{gestor && <button type="button" className="touch-target text-gray-400 hover:text-marca" aria-label={`Editar ${m.nome}`} onClick={() => setMeta({ id: m.id, nome: m.nome, tipo: m.tipo, alvo: m.valor_alvo_centavos / 100, atual: m.valor_atual_centavos / 100, prazo: m.prazo || '' })}><Pencil size={15} /></button>}
                          {administra && <button type="button" className="touch-target text-gray-400 hover:text-red-600" aria-label={`Excluir ${m.nome}`} onClick={() => { if (window.confirm('Excluir esta meta?')) p.excluirMeta(m.id).catch(e => setErro(traduzirErro(e))) }}><Trash2 size={15} /></button>}</span>
                      </div>
                      <p className="text-xs text-gray-500">{TIPOS_META[m.tipo]} • {moeda(atualM)} de {moeda(m.valor_alvo_centavos)}{m.prazo ? ` • até ${dataBR(m.prazo)}` : ''}</p>
                    </div>
                  )
                })}
              {gestor && !p.metasPendente && <button type="button" className="btn-secondary w-full" onClick={() => { setErro(''); setMeta({ nome: '', tipo: 'faturamento', alvo: 0, atual: 0, prazo: '' }) }}>+ Nova meta</button>}
              {erro && !meta && <p role="alert" className="text-sm text-red-600">{erro}</p>}
            </>
          )}
          {gestaoAba === 'e-se' && <SimulacaoESe fluxo={fluxo} moeda={moeda} />}
          {gestaoAba === 'equipe' && (
            <>
              <p className="text-sm text-gray-600">Seu papel: {rotuloPapel(empresa.papel)}. Titular e administradores convidam e definem papéis. Gestores registram lançamentos. Colaboradores apenas consultam.</p>
              <button type="button" className="btn-secondary w-full" onClick={() => navigate('/acessos?aba=empresas')}>Gerenciar equipe</button>
            </>
          )}
        </GradeAbas>
      </div>

      {meta && (
        <Modal aberto onFechar={() => !ocupado && setMeta(null)} titulo={meta.id ? 'Editar meta' : 'Nova meta empresarial'}>
          <form className="space-y-3" onSubmit={salvarMeta}>
            <label className="label block">Nome<input className="input mt-1" required maxLength={80} value={meta.nome} onChange={e => setMeta({ ...meta, nome: e.target.value })} /></label>
            <label className="label block">Tipo<select className="input mt-1" value={meta.tipo} onChange={e => setMeta({ ...meta, tipo: e.target.value })}>{Object.entries(TIPOS_META).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="label block">Valor alvo<InputMoeda valor={meta.alvo} onChangeValor={v => setMeta({ ...meta, alvo: v })} className="input mt-1" /></label>
            {!['faturamento', 'reserva'].includes(meta.tipo) && <label className="label block">Valor atingido<InputMoeda valor={meta.atual} onChangeValor={v => setMeta({ ...meta, atual: v })} className="input mt-1" /></label>}
            {['faturamento', 'reserva'].includes(meta.tipo) && <p className="text-xs text-gray-500">{meta.tipo === 'faturamento' ? 'O progresso usa o faturamento real do mês.' : 'O progresso usa o saldo em caixa atual.'}</p>}
            <label className="label block">Prazo (opcional)<input className="input mt-1" type="date" value={meta.prazo} onChange={e => setMeta({ ...meta, prazo: e.target.value })} /></label>
            {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
            <button className="btn-primary w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          </form>
        </Modal>
      )}

      {baixa && <ModalBaixaEmpresa conta={baixa} permitirPessoal={!!usuarioId} onFechar={() => setBaixa(null)} onConfirmar={confirmarBaixa} />}
      {caixa && <ModalCaixaEmpresa config={p.config} reservaDisponivel={p.config.reservaDisponivel} onFechar={() => setCaixa(false)} onSalvarSaldo={p.definirSaldoInicial} onSalvarReserva={p.definirReserva} />}
      {explicar && (
        <Modal aberto onFechar={() => setExplicar(false)} titulo="Como calculamos o “Pode gastar hoje”">
          <div className="space-y-2 text-sm text-gray-700">
            <LinhaValor rotulo="Saldo em caixa hoje" valor={moeda(limite.saldo)} />
            <LinhaValor rotulo={`(−) Contas a pagar até ${limite.dataProximaReceita ? dataCurta(limite.dataProximaReceita) : 'o fim do mês'}`} valor={moeda(limite.compromissos)} />
            <LinhaValor rotulo={`(−) Reserva de segurança (${reservaPct}%)`} valor={moeda(limite.reserva)} />
            <LinhaValor rotulo={`(÷) Dias até a próxima entrada`} valor={String(limite.dias)} />
            <LinhaValor rotulo="= Por dia" valor={moeda(limite.limite)} destaque />
            {limite.gastosHoje > 0 && <LinhaValor rotulo="(−) Já gasto hoje" valor={moeda(limite.gastosHoje)} />}
            <p className="text-xs text-gray-500">Mesma regra do Almeida Pessoal. Recebimentos futuros só contam quando entram. {administra ? 'Você pode mudar a reserva em “Caixa e reserva”.' : ''}</p>
          </div>
        </Modal>
      )}
    </>
  )
}

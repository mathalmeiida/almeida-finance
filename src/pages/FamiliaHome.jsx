import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Users, CalendarDays, CreditCard, PiggyBank, Receipt, Scale, Target, BarChart2, ShoppingCart, Sparkles, Plus, Check, Trash2, Settings, Info, TrendingUp, UserRound, Wallet, ClipboardList, Gift, CalendarCheck, Percent, Bell } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useAmbiente } from '../contexts/AmbienteContext'
import { useOcultarValores } from '../contexts/OcultarValoresContext'
import { useFamilyGroups } from '../hooks/useFamilyGroups'
import { useFamilyMembers } from '../hooks/useFamilyMembers'
import { useFamilyExpenseSplits } from '../hooks/useFamilyExpenseSplits'
import { useFamilyGoals } from '../hooks/useFamilyGoals'
import { useFamiliaFinanceiro } from '../hooks/useFamiliaFinanceiro'
import { resumoEmpresa, fluxoCaixa, emAberto, statusLancamento, ROTULO_STATUS, rotuloCategoria, validarLancamento, centavosDe, hojeLocal, CATEGORIAS_FAMILIA } from '../lib/empresaFinanceiro'
import { limiteHojeCompartilhado, horizonteCompartilhado, custoDeVida, totalCategoria, abertosCategoria, gerarParcelas } from '../lib/financasCompartilhadas'
import { exibirMoeda } from '../lib/utils'
import { lancamentosDeCaixa, mapaCompartilhados, pagoPor, normalizarCompartilhados, foraCaixaPorMes, rotuloSituacaoCompartilhada } from '../lib/familiaCompartilhamento'
import CompartilharPessoal from '../components/ambientes/CompartilharPessoal'
import { traduzirErro } from '../lib/errosAmigaveis'
import SeletorAmbiente from '../components/SeletorAmbiente'
import CalendarioFinanceiroHome from '../components/CalendarioFinanceiroHome'
import Modal from '../components/Modal'
import InputMoeda from '../components/InputMoeda'
import { LinhaValor, Vazio, ProjecaoMeses, PossoComprar, SimulacaoESe } from '../components/ambientes/PainelCompartilhado'
import { CabecalhoHome, AtalhosAmbiente, GradeAbas } from '../components/ambientes/HomeAmbiente'
import CardProgressivo from '../components/CardProgressivo'
import { useEtapasAparelho } from '../hooks/useEtapasAparelho'
import { useFamiliaOrganizacao } from '../hooks/useFamiliaOrganizacao'
import { modeloDe, acertosPorPar, avisosFamilia, dividirProporcional } from '../lib/familiaOrganizacao'
import { ListaAvisos, ModalModelo, PainelAcertos, PainelCompras, PainelMesadas, PainelRendas, PainelFechamento, PainelNotificacoes, ContribuicaoSugerida } from '../components/ambientes/FamiliaOrganizacaoPaineis'

const ORG = ['divisao', 'acertos', 'fechamento', 'compras', 'mesadas', 'custo', 'metas', 'investimentos', 'rendas', 'notificacoes', 'integrantes', 'pessoal']
const PLAN = ['cartoes', 'projecao', 'posso-comprar', 'e-se']

// Home do Almeida Família: mesmo layout da Home pessoal, com dados do grupo
// familiar selecionado (tabelas próprias, isoladas por RLS).
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
const categoriasDe = tipo => CATEGORIAS_FAMILIA.filter(c => c.tipo === 'ambos' || c.tipo === tipo)

export default function FamiliaHome() {
  const { usuario, perfil, somenteLeitura } = useAuth()
  const { familiaId, selecionarFamilia } = useAmbiente()
  const { grupos, carregando: carregandoGrupos, erro: erroGrupos } = useFamilyGroups(somenteLeitura ? null : usuario?.id)
  const grupoId = grupos.some(g => g.id === familiaId) ? familiaId : grupos[0]?.id || null
  useEffect(() => { if (grupoId && grupoId !== familiaId) selecionarFamilia(grupoId) }, [grupoId, familiaId, selecionarFamilia])

  if (somenteLeitura) return <div className="card">O Almeida Família é independente do modo Consultoria.</div>
  return (
    <div className="space-y-3 max-w-5xl mx-auto pb-4">
      <CabecalhoHome subtitulo="Finanças compartilhadas da família" identidade={grupoId ? { tipo: 'familia', id: grupoId, nome: grupos.find(g => g.id === grupoId)?.nome } : null} />


      {grupos.length > 1 && (
        <label className="block text-xs text-gray-500">Grupo
          <select className="input mt-1 !py-1.5 !text-sm" value={grupoId || ''} onChange={e => selecionarFamilia(e.target.value)}>
            {grupos.map(g => <option key={g.id} value={g.id}>{g.nome}</option>)}
          </select>
        </label>
      )}
      {erroGrupos && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{erroGrupos}</p>}
      {carregandoGrupos ? <div className="card"><p className="text-sm text-gray-500">Carregando…</p></div>
        : !grupoId ? (
          <div className="card space-y-3">
            <h1 className="text-lg font-bold">Almeida Família</h1>
            <p className="text-sm text-gray-600">Você ainda não participa de um grupo familiar. Crie um grupo ou aceite um convite para começar.</p>
            <Link to="/familia" className="btn-primary inline-flex">Grupos e convites</Link>
          </div>
        ) : <PainelFamilia key={grupoId} grupo={grupos.find(g => g.id === grupoId)} usuario={usuario} />}
    </div>
  )
}

// "Configure seu Almeida Família": uma etapa por vez. As etapas do grupo são só
// do administrador; notificações e instalação são do aparelho (não se repetem
// quando já resolvidas em outro ambiente). "Mais tarde" vale até sair da Home.
function ConfiguracaoFamilia({ uid, etapas }) {
  const aparelho = useEtapasAparelho(uid)
  const [adiadas, setAdiadas] = useState({})
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState('')
  const todas = [...etapas, ...aparelho.etapas.filter(e => e.aplicavel || e.feita).map(e => ({ ...e, resolvida: e.feita || e.adiada }))]
  const resolvidas = todas.filter(e => e.resolvida).length
  const atual = todas.find(e => !e.resolvida && !adiadas[e.id])
  if (!atual) return null
  async function acionar() {
    setErro('')
    if (atual.abrir) return atual.abrir()
    setOcupado(true)
    try { await atual.executar?.() } catch (e) { setErro(e?.message || 'Não foi possível concluir agora.') } finally { setOcupado(false) }
  }
  return (
    <CardProgressivo testId="config-familia" titulo="Configure seu Almeida Família" percentual={Math.round(resolvidas / todas.length * 100)} etapa={atual}
      ocupado={ocupado} erro={erro || (atual.id === 'notificacoes' ? aparelho.erro : '')} onAcao={acionar}
      onMaisTarde={() => { setErro(''); if (atual.maisTarde) aparelho.adiar(atual.id); else setAdiadas(a => ({ ...a, [atual.id]: true })) }} />
  )
}

function PainelFamilia({ grupo, usuario }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const secao = params.get('secao')
  const { ocultar } = useOcultarValores()
  const hoje = hojeLocal()
  const fin = useFamiliaFinanceiro(grupo.id)
  // Enquanto o financeiro do grupo carrega, valores aparecem como "…" (nunca R$ 0,00).
  const moeda = c => (fin.carregando ? '…' : exibirMoeda((Number(c) || 0) / 100, ocultar))
  const membros = useFamilyMembers(grupo.id)
  const divisoes = useFamilyExpenseSplits(grupo.id)
  const metas = useFamilyGoals(grupo.id)
  const admin = membros.ehAdmin?.(usuario.id) || grupo.papel === 'admin'
  const [form, setForm] = useState(null)
  const [config, setConfig] = useState(null)
  const [erro, setErro] = useState(''), [aviso, setAviso] = useState(''), [ocupado, setOcupado] = useState(false)
  const [mesCal, setMesCal] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })

  const base = useMemo(() => ({
    lancamentos: lancamentosDeCaixa(fin.lancamentos), movimentos: [],
    saldoInicial: Number(fin.config?.saldo_inicial_centavos) || 0,
    saldoInicialData: fin.config?.saldo_inicial_data || null, hoje,
  }), [fin.lancamentos, fin.config, hoje])
  const reservaPct = fin.config?.reserva_percentual ?? 20
  const configurado = !!fin.config?.saldo_inicial_data
  // Modelo financeiro (migration 202612050001). Sem a migration, grupos com saldo
  // configurado seguem como "parte compartilhada", igual à conversão feita no banco.
  const modeloDisponivel = !!fin.config && 'modelo_financeiro' in fin.config
  const modelo = modeloDe(fin.config?.modelo_financeiro ?? (configurado ? 'parcial' : 'separadas'))
  const temCaixa = (fin.carregando && !fin.config) || modelo.temCaixa
  const [modalModelo, setModalModelo] = useState(false)
  // Em contas separadas não existe conta da família: os registros antigos do caixa ficam
  // guardados, mas fora das telas e dos totais (voltam se o modelo mudar).
  const caixaVisivel = useMemo(() => (temCaixa ? base.lancamentos : []), [temCaixa, base.lancamentos])
  const resumo = useMemo(() => resumoEmpresa(base), [base])
  const fluxo = useMemo(() => fluxoCaixa({ ...base, meses: 12 }), [base])
  const limite = useMemo(() => limiteHojeCompartilhado({ ...base, reservaPct }), [base, reservaPct])
  // Itens pagos por integrantes: datas efetivas (vencimento da parcela), mostrados no calendário e na projeção,
  // sempre fora do caixa da família.
  const compart = useMemo(() => normalizarCompartilhados(fin.lancamentos, hoje), [fin.lancamentos, hoje])
  const foraCaixa = useMemo(() => compart.map(l => ({ data: l.data, tipo: l.tipo, valor_centavos: l.valor_centavos, descricao: `${rotuloSituacaoCompartilhada(l, hoje, pagoPor(l, membros.membros))} • ${l.descricao}` })), [compart, membros.membros])
  const foraMeses = useMemo(() => foraCaixaPorMes(compart, hoje, 6).filter(m => m.qtd), [compart, hoje])
  const horizonte = useMemo(() => horizonteCompartilhado(temCaixa ? { ...base, meses: 12, foraCaixa } : { lancamentos: [], movimentos: [], saldoInicial: 0, hoje, meses: 12, foraCaixa }), [temCaixa, base, foraCaixa, hoje])
  // Itens pagos por integrantes (origem pessoal) entram nos totais do mês e no custo de vida,
  // mas não movem o caixa da família (saldo, limite, calendário e projeção).
  const baseTodos = useMemo(() => ({ ...base, lancamentos: [...caixaVisivel, ...compart] }), [base, caixaVisivel, compart])
  const org = useFamiliaOrganizacao(grupo.id)
  const nomes = useMemo(() => Object.fromEntries((membros.membros || []).map(m => [m.user_id, String(m.user?.nome_completo || 'Integrante').split(' ')[0]])), [membros.membros])
  const acertos = useMemo(() => acertosPorPar(divisoes.divisoes, org.parciaisAbertos), [divisoes.divisoes, org.parciaisAbertos])
  const meuSaldoAcertos = acertos.reduce((s, a) => s + (a.para === usuario.id ? a.valor : a.de === usuario.id ? -a.valor : 0), 0)
  const avisos = avisosFamilia({ hoje, uid: usuario.id, caixa: caixaVisivel, compartilhados: compart, acertos, compras: org.compras, mesadas: org.mesadas, pagamentosMesada: org.pagamentosMesada, metas: metas.metas, limite: temCaixa && configurado ? limite : null, nomes, moeda })
  // Divisão proporcional: só quando todos os integrantes informaram e autorizaram a renda.
  const rendasAutorizadas = org.rendas.filter(r => r.autorizada)
  const proporcionalLiberada = (membros.membros || []).length > 1 && (membros.membros || []).every(m => rendasAutorizadas.some(r => r.user_id === m.user_id))
  const totaisMes = useMemo(() => resumoEmpresa(baseTodos), [baseTodos])
  const custo = useMemo(() => custoDeVida(baseTodos), [baseTodos])
  const mes = hoje.slice(0, 7)
  const investidoMes = totalCategoria({ lancamentos: fin.lancamentos, categorias: ['investimentos'], mes })
  const investidoTotal = totalCategoria({ lancamentos: fin.lancamentos, categorias: ['investimentos'] })
  const resgatadoTotal = totalCategoria({ lancamentos: fin.lancamentos, categorias: ['investimentos'], tipo: 'receita' })
  const cartoesAbertos = abertosCategoria(lancamentosDeCaixa(fin.lancamentos), ['cartao'])
  const parcelamentos = useMemo(() => {
    const m = new Map()
    for (const l of fin.lancamentos) if (l.parcelamento_id) {
      const p = m.get(l.parcelamento_id) || { id: l.parcelamento_id, descricao: String(l.descricao).replace(/\s*\(\d+\/\d+\)$/, ''), total: 0, aberto: 0, restantes: 0, parcelas: l.parcelas }
      p.total += l.valor_centavos; p.aberto += emAberto(l); if (emAberto(l) > 0) p.restantes++
      m.set(l.parcelamento_id, p)
    }
    return [...m.values()].filter(p => p.restantes > 0)
  }, [fin.lancamentos])
  const pendenteDivisoes = (divisoes.divisoes || []).reduce((s, d) => s + (d.family_split_participants || []).filter(p => !p.pago && p.participant_id !== d.paid_by).reduce((a, p) => a + Number(p.valor_devido || 0), 0), 0)
  const recentes = [...caixaVisivel, ...compart].sort((a, b) => String(b.vencimento || b.data).localeCompare(String(a.vencimento || a.data))).slice(0, 8)
  // Itens compartilhados só mudam pelo item pessoal (o banco também bloqueia edição direta).
  const podeEditar = l => !l.origem_tipo && (admin || l.criado_por === usuario.id)

  // Atalhos do menu: ?secao=registrar abre o formulário.
  useEffect(() => {
    if (secao === 'registrar' && !fin.pendente && !fin.carregando) { abrirNovo('despesa'); const p = new URLSearchParams(params); p.delete('secao'); setParams(p, { replace: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secao, fin.pendente, fin.carregando])

  function abrirNovo(tipo = 'despesa', data = hoje, extra = {}) {
    setErro('')
    // pagador: 'caixa' (conta da família) ou o integrante que pagou do próprio bolso.
    setForm({ tipo, situacao: 'realizado', descricao: '', categoria: tipo === 'receita' ? 'salario' : 'mercado', valor: 0, data, vencimento: data, cartao: '', parcelas: 1, responsavel_id: '', pagador: temCaixa ? 'caixa' : usuario.id, divisao: 'igual', ...extra })
  }
  // Partes de uma despesa paga por integrante: igual ou proporcional à renda autorizada.
  function partesDivisao(f) {
    const total = centavosDe(f.valor)
    if (f.divisao === 'proporcional') return dividirProporcional(total, membros.membros.map(m => ({ user_id: m.user_id, renda_centavos: rendasAutorizadas.find(r => r.user_id === m.user_id)?.renda_centavos })))
    return divisoes.dividirIgualmente(f.valor, membros.membros)
  }
  async function executar(fn, msg) {
    if (ocupado) return false
    setOcupado(true); setErro(''); setAviso('')
    try { await fn(); if (msg) setAviso(msg); return true }
    catch (e) { setErro(traduzirErro(e)); return false }
    finally { setOcupado(false) }
  }
  async function salvar(e) {
    e.preventDefault()
    // Paga por um integrante: vira despesa dividida (não mexe na conta da família).
    if (form.tipo === 'despesa' && !form.id && form.pagador !== 'caixa') {
      const descricao = form.descricao.trim()
      if (!descricao || !(form.valor > 0)) { setErro('Informe a descrição e o valor.'); return }
      const ok = await executar(() => divisoes.criarDivisao({ descricao, valor_total: centavosDe(form.valor), paid_by: form.pagador, categoria: form.categoria, participantes: partesDivisao(form) }), 'Despesa dividida registrada.')
      if (ok) setForm(null)
      return
    }
    const parcelado = form.tipo === 'despesa' && Number(form.parcelas) > 1 && !form.id
    const situacao = parcelado ? 'previsto' : form.situacao
    const msg = validarLancamento({ ...form, situacao, valor: form.valor })
    if (msg) { setErro(msg); return }
    const comum = { cartao: form.categoria === 'cartao' && form.cartao.trim() ? form.cartao.trim().slice(0, 60) : null, responsavel_id: form.responsavel_id || null }
    const ok = await executar(async () => {
      if (form.id) {
        await fin.atualizar(form.id, { tipo: form.tipo, descricao: form.descricao.trim(), valor_centavos: centavosDe(form.valor), data: form.data, categoria: form.categoria, situacao, vencimento: situacao === 'previsto' ? form.vencimento : null, ...comum })
      } else if (parcelado) {
        const pid = crypto.randomUUID()
        await fin.criar(gerarParcelas({ descricao: form.descricao, valorCentavos: centavosDe(form.valor), parcelas: form.parcelas, primeiroVencimento: form.vencimento, categoria: form.categoria === 'mercado' ? 'parcelamento' : form.categoria }).map(p => ({ ...p, parcelamento_id: pid, ...comum })))
      } else {
        await criarComDivisao({ tipo: form.tipo, descricao: form.descricao.trim(), valor_centavos: centavosDe(form.valor), data: form.data, categoria: form.categoria, situacao, vencimento: situacao === 'previsto' ? form.vencimento : null, ...comum })
      }
    }, form.id ? 'Lançamento atualizado.' : 'Lançamento registrado.')
    if (ok) setForm(null)
  }
  // Paga pela conta da família: entra só no caixa. Dividir entre integrantes algo que a
  // conta da família já pagou criaria dívida duplicada, por isso não é oferecido aqui.
  async function criarComDivisao(linha) {
    await fin.criar(linha)
  }
  async function salvarModelo(id) {
    await fin.definirModelo(id)
    setAviso('Modelo financeiro atualizado.')
  }
  async function salvarConfig(e) {
    e.preventDefault()
    const ok = await executar(() => fin.definirConfig({ saldoCentavos: Math.round((Number(config.saldo) || 0) * 100), data: config.data, reserva: Number(config.reserva) }), 'Saldo da família atualizado.')
    if (ok) setConfig(null)
  }

  const avisoPendente = fin.pendente && (
    <div className="card flex gap-3 items-start text-sm"><Info size={18} className="text-marca shrink-0 mt-0.5" />
      <p>O financeiro compartilhado da família será liberado após a atualização do banco de dados. Divisão de despesas, metas e integrantes já estão disponíveis.</p></div>
  )
  const estadoLimite = !configurado ? null : limite.projecaoNegativa ? 'negativo' : limite.disponivelHoje > 0 ? 'positivo' : 'zerado'

  // Um painel de detalhe por grade (organização e planejamento), sem vários cards expansíveis.
  const [orgAba, setOrgAba] = useState(ORG.includes(secao) ? secao : null)
  const [planAba, setPlanAba] = useState(PLAN.includes(secao) ? secao : null)
  const refOrg = useRef(null), refPlan = useRef(null)
  const irPara = id => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  // Um painel aberto por vez: abrir um atalho fecha o painel do outro grupo.
  const abrirOrg = id => { setPlanAba(null); setOrgAba(id); irPara('sec-org') }
  const abrirPlan = id => { setOrgAba(null); setPlanAba(id); irPara('sec-plan') }
  useEffect(() => {
    if (!secao) return
    if (ORG.includes(secao)) abrirOrg(secao)
    else if (PLAN.includes(secao)) abrirPlan(secao)
    else if (secao === 'calendario' || secao === 'lancamentos') irPara(`sec-${secao}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secao])

  const itensOrg = [
    { id: 'divisao', label: 'Divisão de despesas', icone: Scale }, { id: 'acertos', label: 'Quem deve a quem', icone: Wallet },
    { id: 'fechamento', label: 'Fechamento do mês', icone: CalendarCheck },
    { id: 'compras', label: 'Lista de compras', icone: ClipboardList }, { id: 'mesadas', label: 'Mesadas', icone: Gift },
    { id: 'custo', label: 'Custo de vida', icone: Receipt },
    { id: 'metas', label: 'Metas', icone: Target }, temCaixa && { id: 'investimentos', label: 'Investimentos', icone: PiggyBank },
    { id: 'rendas', label: 'Rendas', icone: Percent }, { id: 'notificacoes', label: 'Avisos no celular', icone: Bell },
    { id: 'integrantes', label: 'Integrantes', icone: Users },
    { id: 'pessoal', label: 'Do meu Pessoal', icone: UserRound },
  ].filter(Boolean)
  // Cartões, projeção e simulações dependem da conta da família.
  const itensPlan = !temCaixa ? [] : [
    !fin.pendente && { id: 'cartoes', label: 'Cartões e parcelas', icone: CreditCard },
    !fin.pendente && configurado && { id: 'projecao', label: 'Projeção', icone: BarChart2 },
    !fin.pendente && configurado && { id: 'posso-comprar', label: 'Posso comprar?', icone: ShoppingCart },
    !fin.pendente && configurado && { id: 'e-se', label: 'E se...?', icone: Sparkles },
  ].filter(Boolean)
  const atalhos = [
    !fin.pendente && { id: 'despesa', label: temCaixa ? 'Registrar gasto' : 'Dividir gasto', icone: Plus, acao: () => abrirNovo('despesa') },
    !fin.pendente && temCaixa && { id: 'receita', label: 'Receita', icone: TrendingUp, acao: () => abrirNovo('receita') },
    !fin.pendente && { id: 'calendario', label: 'Calendário', icone: CalendarDays, acao: () => irPara('sec-calendario') },
    ...itensPlan.map(i => ({ ...i, acao: () => abrirPlan(i.id) })),
    ...itensOrg.map(i => ({ ...i, acao: () => abrirOrg(i.id) })),
    { id: 'grupos', label: 'Grupos e convites', icone: Users, acao: () => navigate('/familia') },
  ].filter(Boolean)
  const linhasPlan = (
    <>
      {planAba === 'cartoes' && (
        <>
          {!cartoesAbertos.length && !parcelamentos.length ? <Vazio>Nenhuma fatura ou parcelamento em aberto.</Vazio> : (
            <div className="space-y-1">
              {cartoesAbertos.map(l => <LinhaValor key={l.id} rotulo={`${l.cartao || l.descricao} • vence ${dataBR(l.vencimento)}`} valor={moeda(emAberto(l))} />)}
              {parcelamentos.map(p => <LinhaValor key={p.id} rotulo={`${p.descricao} • ${p.restantes} de ${p.parcelas} restantes`} valor={moeda(p.aberto)} />)}
            </div>
          )}
          {compart.some(l => l.categoria === 'cartao' && l.situacao === 'previsto') && (
            <div className="border-t border-gray-100 pt-2 space-y-1">
              <p className="text-xs font-semibold text-gray-700">Compras de integrantes no cartão pessoal (fora do caixa)</p>
              {compart.filter(l => l.categoria === 'cartao' && l.situacao === 'previsto').sort((x, y) => x.data.localeCompare(y.data)).slice(0, 8).map(l => <LinhaValor key={l.id} rotulo={`${pagoPor(l, membros.membros)} • ${l.descricao} • ${l.data < hoje ? 'vencida em' : 'vence'} ${dataBR(l.data)}`} valor={moeda(l.valor_centavos)} />)}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2"><button type="button" className="btn-secondary" onClick={() => abrirNovo('despesa', hoje, { categoria: 'cartao', situacao: 'previsto' })}>+ Fatura</button><button type="button" className="btn-secondary" onClick={() => abrirNovo('despesa', hoje, { categoria: 'parcelamento', parcelas: 3 })}>+ Parcelamento</button></div>
        </>
      )}
      {planAba === 'projecao' && (
        <>
          <ProjecaoMeses fluxo={fluxo} moeda={moeda} />
          {foraMeses.length > 0 && (
            <div className="border-t border-gray-100 pt-2 space-y-1">
              <p className="text-xs font-semibold text-gray-700">Compromissos de integrantes (fora do caixa da família)</p>
              {foraMeses.map(m => <LinhaValor key={m.mes} rotulo={`${new Date(Number(m.mes.slice(0, 4)), Number(m.mes.slice(5)) - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' })} • ${m.qtd} item(ns)${m.receitas ? ` • receitas ${moeda(m.receitas)}` : ''}`} valor={moeda(m.despesas)} />)}
              <p className="text-xs text-gray-500">São despesas pessoais compartilhadas: aparecem no calendário, mas não reduzem o saldo projetado da família. Parcelas vencidas seguem aqui até o pagamento da fatura ser confirmado.</p>
            </div>
          )}
        </>
      )}
      {planAba === 'posso-comprar' && <PossoComprar fluxo={fluxo} reservaCentavos={limite.reserva} moeda={moeda} sujeito="a família" />}
      {planAba === 'e-se' && <SimulacaoESe fluxo={fluxo} moeda={moeda} />}
    </>
  )
  const linhasOrg = (
    <>
      {orgAba === 'acertos' && <PainelAcertos org={org} acertos={acertos} uid={usuario.id} nomes={nomes} moeda={moeda} />}
      {orgAba === 'fechamento' && <PainelFechamento caixa={caixaVisivel} compartilhados={compart} divisoes={divisoes.divisoes || []} membros={membros.membros || []} hoje={hoje} moeda={moeda} temCaixa={temCaixa} />}
      {orgAba === 'compras' && <PainelCompras org={org} uid={usuario.id} admin={admin} nomes={nomes} moeda={moeda} />}
      {orgAba === 'mesadas' && <PainelMesadas org={org} admin={admin} hoje={hoje} moeda={moeda} temCaixa={temCaixa} />}
      {orgAba === 'rendas' && <PainelRendas org={org} uid={usuario.id} membros={membros.membros || []} moeda={moeda} />}
      {orgAba === 'notificacoes' && (org.carregando ? <Vazio>Carregando…</Vazio> : <PainelNotificacoes org={org} uid={usuario.id} />)}
      {orgAba === 'pessoal' && (fin.pendente ? <Vazio>Disponível após a atualização do banco de dados.</Vazio> : <CompartilharPessoal grupoId={grupo.id} compartilhados={mapaCompartilhados(fin.lancamentos, usuario.id)} onMudou={fin.recarregar} />)}
      {orgAba === 'divisao' && (
        <>
          {divisoes.erro ? <Vazio>Não foi possível carregar as divisões.</Vazio> : !(divisoes.divisoes || []).length ? <Vazio>Nenhuma despesa dividida.</Vazio>
            : <><LinhaValor rotulo="Pendente entre integrantes" valor={moeda(pendenteDivisoes)} destaque />{(divisoes.divisoes || []).slice(0, 4).map(d => <LinhaValor key={d.id} rotulo={d.descricao} valor={moeda(d.valor_total)} />)}</>}
          <button type="button" className="btn-secondary w-full" onClick={() => navigate(`/familia/${grupo.id}?aba=despesas`)}>Abrir divisões</button>
        </>
      )}
      {orgAba === 'custo' && (!custo.mesesComDados ? <Vazio>O custo de vida aparece após o primeiro mês completo com despesas registradas.</Vazio> : (
        <>
          <LinhaValor rotulo="Média mensal" valor={moeda(custo.mediaMensal)} destaque />
          <p className="text-xs text-gray-500">Média dos últimos {custo.mesesComDados} mês(es) fechados, sem investimentos.</p>
          {custo.categorias.map(c => <LinhaValor key={c.categoria} rotulo={c.nome} valor={moeda(c.media)} />)}
          {temCaixa && <ContribuicaoSugerida custoMensal={custo.mediaMensal} membros={membros.membros || []} rendas={org.rendas} uid={usuario.id} moeda={moeda} />}
        </>
      ))}
      {orgAba === 'metas' && (
        <>
          {metas.erro ? <Vazio>Não foi possível carregar as metas.</Vazio> : !metas.metas.length ? <Vazio>Nenhuma meta cadastrada.</Vazio> : metas.metas.slice(0, 4).map(m => (
            <div key={m.id} className="space-y-1">
              <div className="flex justify-between text-sm"><strong className="truncate">{m.nome}</strong><span>{Math.round(m.progresso)}%</span></div>
              <p className="text-xs text-gray-500">{moeda(m.total_contribuido)} de {moeda(m.valor_alvo)} • faltam {moeda(Math.max(0, m.valor_alvo - m.total_contribuido))}</p>
            </div>
          ))}
          <button type="button" className="btn-secondary w-full" onClick={() => navigate(`/familia/${grupo.id}?aba=metas`)}>Gerenciar metas</button>
        </>
      )}
      {orgAba === 'investimentos' && (!fin.pendente ? (
        <>
          <LinhaValor rotulo="Aplicado no mês" valor={moeda(investidoMes)} />
          <LinhaValor rotulo="Total aplicado" valor={moeda(investidoTotal)} />
          <LinhaValor rotulo="Total resgatado" valor={moeda(resgatadoTotal)} />
          <LinhaValor rotulo="Aplicado líquido" valor={moeda(investidoTotal - resgatadoTotal)} destaque />
          <div className="grid grid-cols-2 gap-2"><button type="button" className="btn-secondary" onClick={() => abrirNovo('despesa', hoje, { categoria: 'investimentos' })}>+ Aporte</button><button type="button" className="btn-secondary" onClick={() => abrirNovo('receita', hoje, { categoria: 'investimentos' })}>+ Resgate</button></div>
        </>
      ) : <Vazio>Disponível após a atualização do banco de dados.</Vazio>)}
      {orgAba === 'integrantes' && (
        <>
          <p className="text-xs text-gray-500">{membros.carregando ? 'Carregando…' : `${membros.membros.length} de ${membros.limite || '—'} integrantes`}</p>
          {membros.membros.map(m => <LinhaValor key={m.user_id} rotulo={m.user?.nome_completo || 'Integrante'} valor={m.papel === 'admin' ? 'Administrador' : 'Integrante'} />)}
          <p className="text-xs text-gray-500">Administradores alteram qualquer lançamento e o saldo da família. Integrantes registram e alteram os próprios lançamentos.</p>
          <button type="button" className="btn-secondary w-full" onClick={() => navigate(`/familia/${grupo.id}?aba=membros`)}>{admin ? 'Gerenciar integrantes' : 'Ver integrantes'}</button>
        </>
      )}
    </>
  )

  return (
    <>
      {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{erro}</p>}
      {aviso && <p role="status" className="text-sm text-emerald-800 bg-emerald-50 rounded-xl p-3 flex items-center gap-2"><Check size={16} />{aviso}</p>}
      {fin.erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">Não foi possível carregar o financeiro da família. {fin.erro}</p>}
      {avisoPendente}

      {/* Modelo financeiro do grupo */}
      {!fin.pendente && !fin.carregando && (
        <div className="flex items-center gap-2 text-xs text-gray-600 px-1">
          <Scale size={14} className="text-marca shrink-0" />
          <span className="flex-1 min-w-0 truncate"><strong className="text-gray-800">{modelo.nome}</strong> • {modelo.descricao}</span>
          {admin && modeloDisponivel && <button type="button" className="font-medium text-marca shrink-0" onClick={() => setModalModelo(true)}>Alterar</button>}
        </div>
      )}

      {/* Contas separadas: sem conta da família, o resumo é o acerto entre as pessoas */}
      {!fin.pendente && !temCaixa && (
        <section className="bg-marca-grad rounded-3xl p-4 text-white space-y-2 shadow-lg" aria-label="Resumo da família">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0"><p className="text-xs text-white/75">{meuSaldoAcertos >= 0 ? 'Você tem a receber' : 'Você deve'}</p><p className="text-2xl font-bold tabular-nums truncate">{divisoes.carregando ? '…' : moeda(Math.abs(meuSaldoAcertos))}</p></div>
            <div className="min-w-0"><p className="text-xs text-white/75">Divididas em aberto</p><p className="text-2xl font-bold tabular-nums truncate">{divisoes.carregando ? '…' : moeda(pendenteDivisoes)}</p></div>
          </div>
          <p className="text-xs text-white/80">Cada um cuida das próprias contas. Os saldos pessoais nunca são somados.</p>
          {acertos.length > 0 && <button type="button" className="w-full rounded-xl bg-white text-marca font-semibold py-2" onClick={() => abrirOrg('acertos')}>Ver quem deve a quem</button>}
        </section>
      )}

      {!fin.carregando && !fin.pendente && (
        <ConfiguracaoFamilia
          uid={usuario.id}
          etapas={admin ? [
            modeloDisponivel && { id: 'modelo', titulo: 'Escolher o modelo financeiro', descricao: 'Como a família divide as contas.', icone: Users, acao: 'Escolher', resolvida: fin.config?.modelo_financeiro != null, abrir: () => setModalModelo(true) },
            temCaixa && { id: 'saldo', titulo: 'Informar saldo da família', descricao: 'Saldo atual da conta compartilhada. Pode ser R$ 0,00.', icone: Wallet, acao: 'Informar saldo', resolvida: configurado, abrir: () => setConfig({ saldo: 0, data: hoje, reserva: 20 }) },
          ].filter(Boolean) : []}
        />
      )}

      <ListaAvisos avisos={avisos} />

      {/* Card compacto: saldo familiar e quanto podemos gastar hoje */}
      {!fin.pendente && temCaixa && (
        <section className="bg-marca-grad rounded-3xl p-4 text-white space-y-3 shadow-lg" aria-label="Saldo familiar">
          <div className="flex items-start justify-between gap-3">
            <div className="grid grid-cols-2 gap-3 flex-1 min-w-0">
              <div className="min-w-0"><p className="text-xs text-white/75">Saldo familiar</p><p className="text-2xl font-bold tabular-nums truncate">{fin.carregando ? '…' : configurado ? moeda(resumo.saldo) : '—'}</p></div>
              <div className="min-w-0"><p className="text-xs text-white/75">Podemos gastar hoje</p><p className="text-2xl font-bold tabular-nums truncate">{fin.carregando ? '…' : configurado ? moeda(limite.disponivelHoje) : '—'}</p></div>
            </div>
            {admin && <button type="button" aria-label="Configurar saldo da família" className="p-2 rounded-xl bg-white/15 hover:bg-white/25" onClick={() => setConfig({ saldo: (Number(fin.config?.saldo_inicial_centavos) || 0) / 100, data: fin.config?.saldo_inicial_data || hoje, reserva: reservaPct })}><Settings size={18} /></button>}
          </div>
          {configurado && estadoLimite === 'negativo' && <p className="text-xs text-white/90">Atenção aos próximos compromissos. Evitem novos gastos hoje.</p>}
          {configurado && estadoLimite === 'zerado' && <p className="text-xs text-white/90">Limite de hoje zerado. Priorizem a economia.</p>}
          {configurado && estadoLimite === 'positivo' && <p className="text-xs text-white/80">{grupo.nome} • até {limite.dias === 1 ? 'amanhã' : `${limite.dias} dias`} • reserva de {reservaPct}% preservada</p>}
          {!configurado && !fin.carregando && admin && <button type="button" className="w-full rounded-xl bg-white text-marca font-semibold py-2.5" onClick={() => setConfig({ saldo: 0, data: hoje, reserva: 20 })}>Configurar saldo da família</button>}
          {!configurado && !fin.carregando && <p className="text-sm text-white/90">{admin ? 'Informe o saldo atual da família para calcular o limite diário.' : 'O administrador do grupo ainda não informou o saldo da família.'}</p>}
        </section>
      )}

      {/* Receitas e despesas do mês */}
      {!fin.pendente && (
        <section id="sec-lancamentos" className="card space-y-3 scroll-mt-20" aria-label="Receitas e despesas do mês">
          <h2 className="text-sm font-semibold text-gray-900">Receitas e despesas do mês</h2>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-gray-100 p-3"><p className="text-xs text-gray-500">Entradas</p><p className="text-lg font-bold tabular-nums text-emerald-700">{moeda(totaisMes.faturamento)}</p></div>
            <div className="rounded-2xl border border-gray-100 p-3"><p className="text-xs text-gray-500">Saídas</p><p className="text-lg font-bold tabular-nums text-rose-700">{moeda(totaisMes.despesasMes)}</p></div>
          </div>
          {fin.carregando ? <Vazio>Carregando…</Vazio> : !recentes.length ? <Vazio>Nenhuma movimentação registrada.</Vazio> : (
            <ul className="divide-y divide-gray-100">
              {recentes.slice(0, 5).map(l => {
                const st = statusLancamento(l, hoje)
                return (
                  <li key={l.id} className="py-2 flex items-center gap-3 text-sm">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{l.descricao}</p>
                      <p className="text-xs text-gray-500">{l.origem_tipo ? `Pago por ${pagoPor(l, membros.membros)} • ` : ''}{rotuloCategoria(l.categoria)} • {dataBR(l.situacao === 'previsto' ? l.vencimento : l.data)} • <span className={st === 'atrasado' ? 'text-red-600' : ''}>{ROTULO_STATUS[st]}</span></p>
                    </div>
                    <strong className={`tabular-nums ${l.tipo === 'receita' ? 'text-emerald-700' : 'text-rose-700'}`}>{l.tipo === 'receita' ? '+' : '−'}{moeda(l.valor_centavos)}</strong>
                    {podeEditar(l) && l.situacao === 'previsto' && <button type="button" className="touch-target text-emerald-700" aria-label={`Marcar ${l.descricao} como ${l.tipo === 'receita' ? 'recebido' : 'pago'}`} disabled={ocupado} onClick={() => executar(() => fin.marcarRealizado(l.id, hoje), 'Baixa registrada.')}><Check size={17} /></button>}
                    {podeEditar(l) && <button type="button" className="touch-target text-gray-400 hover:text-red-600" aria-label={`Excluir ${l.descricao}`} disabled={ocupado} onClick={() => { if (window.confirm('Excluir este lançamento da família?')) executar(() => fin.excluir(l.id), 'Lançamento excluído.') }}><Trash2 size={16} /></button>}
                  </li>
                )
              })}
            </ul>
          )}
          {temCaixa
            ? <div className="grid grid-cols-3 gap-2"><button type="button" className="btn-secondary" onClick={() => abrirNovo('receita')}>+ Receita</button><button type="button" className="btn-secondary" onClick={() => abrirNovo('receita', hoje, { categoria: 'contribuicao', responsavel_id: usuario.id })}>+ Contribuição</button><button type="button" className="btn-primary" onClick={() => abrirNovo('despesa')}>+ Despesa</button></div>
            : <button type="button" className="btn-primary w-full" onClick={() => abrirNovo('despesa')}>+ Dividir uma despesa</button>}
        </section>
      )}

      {/* Calendário financeiro completo */}
      {!fin.pendente && (
        <div id="sec-calendario" className="scroll-mt-20">
          {configurado || !temCaixa ? <CalendarioFinanceiroHome horizonte={horizonte} mesVisivel={mesCal} onMudarMes={setMesCal} onAdicionarMovimentacao={({ tipo, data }) => abrirNovo(temCaixa && tipo === 'receita' ? 'receita' : 'despesa', data, temCaixa && tipo === 'cartao' ? { categoria: 'cartao' } : {})} />
            : <section className="card space-y-2"><h2 className="text-sm font-semibold text-gray-900">Calendário financeiro</h2><Vazio>{fin.carregando ? 'Carregando…' : 'Informe o saldo da família para ver o calendário com saldo previsto.'}</Vazio></section>}
        </div>
      )}

      <AtalhosAmbiente ambiente="familia" itens={atalhos} />

      {/* Detalhe do atalho escolhido no carrossel (sem grade inferior de atalhos). */}
      <div id="sec-org" className="scroll-mt-20">
        <GradeAbas ref={refOrg} semGrade titulo="Organização familiar" itens={itensOrg} ativo={orgAba} onSelecionar={setOrgAba}>{linhasOrg}</GradeAbas>
      </div>
      {itensPlan.length > 0 && (
        <div id="sec-plan" className="scroll-mt-20">
          <GradeAbas ref={refPlan} semGrade titulo="Cartões e planejamento" itens={itensPlan} ativo={planAba} onSelecionar={setPlanAba}>{linhasPlan}</GradeAbas>
        </div>
      )}

      {form && (
        <Modal aberto onFechar={() => !ocupado && setForm(null)} titulo={form.id ? 'Editar lançamento' : form.tipo === 'receita' ? 'Nova receita da família' : 'Nova despesa da família'}>
          <form className="space-y-3" onSubmit={salvar}>
            <div className="grid grid-cols-2 gap-2">
              <label className="label">Tipo<select className="input mt-1" value={form.tipo} onChange={e => { const tipo = e.target.value; setForm({ ...form, tipo, categoria: categoriasDe(tipo).some(c => c.id === form.categoria) ? form.categoria : (tipo === 'receita' ? 'salario' : 'mercado'), parcelas: 1 }) }}><option value="despesa">Despesa</option>{temCaixa && <option value="receita">Receita</option>}</select></label>
              <label className="label">Categoria<select className="input mt-1" value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}>{categoriasDe(form.tipo).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
            </div>
            <label className="label block">Descrição<input className="input mt-1" required maxLength={150} value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} /></label>
            <label className="label block">Valor{form.parcelas > 1 ? ' total' : ''}<InputMoeda valor={form.valor} onChangeValor={v => setForm({ ...form, valor: v })} className="input mt-1" required /></label>
            {form.tipo === 'despesa' && !form.id && (
              <label className="label block">Quem pagou?<select className="input mt-1" value={form.pagador} onChange={e => setForm({ ...form, pagador: e.target.value, parcelas: 1 })}>
                {temCaixa && <option value="caixa">Conta da família</option>}
                {membros.membros.map(m => <option key={m.user_id} value={m.user_id}>{m.user_id === usuario.id ? 'Eu, do meu bolso' : `${m.user?.nome_completo || 'Integrante'}, do próprio bolso`}</option>)}
              </select></label>
            )}
            {form.tipo === 'despesa' && !form.id && form.pagador !== 'caixa' ? (
              <div className="rounded-xl border border-gray-200 p-3 space-y-2">
                <label className="label block">Como dividir<select className="input mt-1" value={form.divisao} onChange={e => setForm({ ...form, divisao: e.target.value })}>
                  <option value="igual">Partes iguais</option>
                  <option value="proporcional" disabled={!proporcionalLiberada}>De acordo com a renda{proporcionalLiberada ? '' : ' (falta autorização de renda)'}</option>
                </select></label>
                {form.valor > 0 && membros.membros.length > 0 && (() => {
                  let partes = []
                  try { partes = partesDivisao(form) } catch { partes = [] }
                  return <div className="space-y-0.5">{partes.map(p => <LinhaValor key={p.user_id} rotulo={p.user_id === usuario.id ? 'Você' : nomes[p.user_id] || 'Integrante'} valor={moeda(p.valor_devido)} />)}</div>
                })()}
                <p className="text-xs text-gray-500">{membros.membros.length < 2 ? 'Convide alguém para o grupo para dividir despesas.' : 'Não entra na conta da família. Quem pagou passa a ter a receber a parte dos outros.'}</p>
              </div>
            ) : <>
            {form.categoria === 'cartao' && <label className="label block">Cartão (opcional)<input className="input mt-1" maxLength={60} value={form.cartao} onChange={e => setForm({ ...form, cartao: e.target.value })} placeholder="Ex.: Nubank da casa" /></label>}
            {form.tipo === 'despesa' && !form.id && (
              <label className="label block">Parcelas<select className="input mt-1" value={form.parcelas} onChange={e => setForm({ ...form, parcelas: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map(n => <option key={n} value={n}>{n === 1 ? 'Sem parcelamento' : `${n}x mensais`}</option>)}</select></label>
            )}
            {!(form.parcelas > 1) && (
              <label className="label block">Situação<select className="input mt-1" value={form.situacao} onChange={e => setForm({ ...form, situacao: e.target.value })}><option value="realizado">{form.tipo === 'receita' ? 'Já recebido' : 'Já pago'}</option><option value="previsto">{form.tipo === 'receita' ? 'A receber' : 'A pagar'}</option></select></label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="label">{form.situacao === 'previsto' || form.parcelas > 1 ? 'Registro' : 'Data'}<input className="input mt-1" type="date" required value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} /></label>
              {(form.situacao === 'previsto' || form.parcelas > 1) && <label className="label">{form.parcelas > 1 ? '1º vencimento' : 'Vencimento'}<input className="input mt-1" type="date" required value={form.vencimento} onChange={e => setForm({ ...form, vencimento: e.target.value })} /></label>}
            </div>
            {membros.membros.length > 1 && (
              <label className="label block">Responsável (opcional)<select className="input mt-1" value={form.responsavel_id} onChange={e => setForm({ ...form, responsavel_id: e.target.value })}><option value="">Família</option>{membros.membros.map(m => <option key={m.user_id} value={m.user_id}>{m.user?.nome_completo || 'Integrante'}</option>)}</select></label>
            )}
            </>}
            {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
            <button className="btn-primary w-full" disabled={ocupado || !(form.valor > 0)}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          </form>
        </Modal>
      )}

      {modalModelo && <ModalModelo atual={modelo.id} onSalvar={salvarModelo} onFechar={() => setModalModelo(false)} />}

      {config && (
        <Modal aberto onFechar={() => !ocupado && setConfig(null)} titulo="Saldo da família">
          <form className="space-y-3" onSubmit={salvarConfig}>
            <p className="text-sm text-gray-600">Informe o saldo da conta compartilhada no início do dia escolhido. As movimentações registradas a partir dessa data são somadas automaticamente.</p>
            <label className="label block">Saldo atual<InputMoeda valor={config.saldo} onChangeValor={v => setConfig({ ...config, saldo: v })} className="input mt-1" /></label>
            <label className="label block">Data do saldo<input className="input mt-1" type="date" required max={hoje} value={config.data} onChange={e => setConfig({ ...config, data: e.target.value })} /></label>
            <label className="label block">Reserva preservada no limite diário<select className="input mt-1" value={config.reserva} onChange={e => setConfig({ ...config, reserva: Number(e.target.value) })}>{[0, 10, 15, 20, 25, 30].map(n => <option key={n} value={n}>{n}%</option>)}</select></label>
            {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
            <button className="btn-primary w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          </form>
        </Modal>
      )}
    </>
  )
}

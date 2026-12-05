import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, TrendingUp, TrendingDown, Activity, CreditCard, UserRound, PiggyBank, Target, BarChart2, Sparkles, FileText, Users, Receipt, Plus, Trash2, Pencil } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useAmbiente } from '../contexts/AmbienteContext'
import { useOcultarValores } from '../contexts/OcultarValoresContext'
import { useEmpresas, useEmpresaPainel } from '../hooks/useEmpresaPainel'
import { resumoEmpresa, fluxoCaixa, porCategoria, emAberto, statusLancamento, ROTULO_STATUS, hojeLocal, mesAnterior, variacao } from '../lib/empresaFinanceiro'
import { horizonteCompartilhado, demonstrativoResultados, totalCategoria, abertosCategoria } from '../lib/financasCompartilhadas'
import { rotuloPapel, permissoesEfetivas, ehAdminEmpresa } from '../lib/afAcessos'
import { exibirMoeda } from '../lib/utils'
import { traduzirErro } from '../lib/errosAmigaveis'
import SeletorAmbiente from '../components/SeletorAmbiente'
import CalendarioFinanceiroHome from '../components/CalendarioFinanceiroHome'
import Modal from '../components/Modal'
import InputMoeda from '../components/InputMoeda'
import { LinhaValor, Vazio, ProjecaoMeses, FluxoTabela, SimulacaoESe } from '../components/ambientes/PainelCompartilhado'
import { CabecalhoHome, AtalhosAmbiente, GradeAbas } from '../components/ambientes/HomeAmbiente'
import ConfiguracaoEmpresa from '../components/ambientes/ConfiguracaoEmpresa'

const GESTAO = ['fluxo', 'cartoes', 'pro-labore', 'investimentos', 'dre', 'projecao', 'metas', 'e-se', 'equipe']

// Home do Almeida Empresas: mesmo layout da Home pessoal, com o financeiro da
// empresa selecionada (isolado por empresa e por papel no banco).
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
const TIPOS_META = { faturamento: 'Faturamento mensal', reserva: 'Reserva de caixa', reducao_custos: 'Redução de custos', outro: 'Outro objetivo' }

export default function EmpresaHome() {
  const { usuario, perfil, somenteLeitura } = useAuth()
  const { empresaId, selecionarEmpresa } = useAmbiente()
  const { empresas, carregando, erro } = useEmpresas(somenteLeitura ? null : usuario?.id)
  const atual = empresas.find(e => e.id === empresaId) || empresas[0] || null
  useEffect(() => { if (atual && atual.id !== empresaId) selecionarEmpresa(atual.id) }, [atual, empresaId, selecionarEmpresa])
  if (somenteLeitura) return <div className="card">O Almeida Empresas é independente do modo Consultoria.</div>
  return (
    <div className="space-y-3 max-w-5xl mx-auto pb-4">
      <CabecalhoHome subtitulo={atual ? rotuloPapel(atual.papel) : 'Gestão financeira da empresa'} identidade={atual ? { tipo: 'empresa', id: atual.id, nome: atual.nome } : null} />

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
        ) : <PainelEmpresa key={atual.id} empresa={atual} />}
    </div>
  )
}

function PainelEmpresa({ empresa }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const secao = params.get('secao')
  const { ocultar } = useOcultarValores()
  const hoje = hojeLocal(), mes = hoje.slice(0, 7)
  const p = useEmpresaPainel(empresa.id)
  // Enquanto o financeiro da empresa carrega, valores aparecem como "…" (nunca R$ 0,00).
  const moeda = c => (p.carregando ? '…' : exibirMoeda((Number(c) || 0) / 100, ocultar))
  // Permissões efetivas vindas do servidor (padrão do papel enquanto carrega ou sem a migration).
  const perm = permissoesEfetivas(empresa.papel, p.config.permissoes)
  const gestor = perm.lancar
  const admin = ehAdminEmpresa(empresa.papel)
  const [mesCal, setMesCal] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [meta, setMeta] = useState(null), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)

  const base = useMemo(() => ({ lancamentos: p.lancamentos, movimentos: p.movimentos, saldoInicial: p.config.saldo, saldoInicialData: p.config.data, hoje }), [p.lancamentos, p.movimentos, p.config, hoje])
  const resumo = useMemo(() => resumoEmpresa(base), [base])
  const fluxo = useMemo(() => fluxoCaixa({ ...base, meses: 12 }), [base])
  const horizonte = useMemo(() => horizonteCompartilhado({ ...base, meses: 12 }), [base])
  const dre = useMemo(() => demonstrativoResultados({ lancamentos: p.lancamentos, movimentos: p.movimentos, mes }), [p.lancamentos, p.movimentos, mes])
  const drePassado = useMemo(() => demonstrativoResultados({ lancamentos: p.lancamentos, movimentos: p.movimentos, mes: mesAnterior(mes) }), [p.lancamentos, p.movimentos, mes])
  const custos = useMemo(() => porCategoria({ ...base, inicio: `${mes}-01`, fim: `${mes}-31` }).filter(c => c.tipo === 'despesa'), [base, mes])
  const varFat = variacao(dre.receitaBruta, drePassado.receitaBruta)
  const cartoes = abertosCategoria(p.lancamentos, ['cartao'])
  const proLaboreMes = totalCategoria({ ...base, categorias: ['pro_labore'], mes })
  const proLaboreAberto = abertosCategoria(p.lancamentos, ['pro_labore']).reduce((s, l) => s + emAberto(l), 0)
  const investMes = totalCategoria({ ...base, categorias: ['investimentos'], mes })
  const investTotal = totalCategoria({ ...base, categorias: ['investimentos'] })
  const resgateTotal = totalCategoria({ ...base, categorias: ['investimentos'], tipo: 'receita' })
  const contas = [...p.lancamentos].filter(l => emAberto(l) > 0).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).slice(0, 8)
  // Saldo inicial zero também conta como configurado.
  const configurado = !!p.config.data || !!p.config.saldoInformado || p.lancamentos.length > 0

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
  const aReceberQtd = p.lancamentos.filter(l => l.tipo === 'receita' && emAberto(l) > 0).length
  const aPagarQtd = p.lancamentos.filter(l => l.tipo !== 'receita' && emAberto(l) > 0).length
  const ver = perm.ver_financeiro
  const itensGestao = [
    ver && { id: 'fluxo', label: 'Fluxo de caixa', icone: Activity, relatorio: true },
    ver && { id: 'cartoes', label: 'Cartões', icone: CreditCard },
    ver && { id: 'pro-labore', label: 'Pró-labore', icone: UserRound },
    ver && { id: 'investimentos', label: 'Investimentos', icone: PiggyBank },
    ver && { id: 'dre', label: 'Resultados (DRE)', icone: FileText, relatorio: true },
    ver && { id: 'projecao', label: 'Projeção', icone: BarChart2 },
    ver && { id: 'metas', label: 'Metas', icone: Target },
    ver && { id: 'e-se', label: 'E se...?', icone: Sparkles },
    { id: 'equipe', label: 'Equipe', icone: Users },
  ].filter(i => i && (!i.relatorio || perm.relatorios))
  // Todos os atalhos ficam no carrossel personalizável (sem grade inferior).
  const atalhos = [
    gestor && { id: 'registrar', label: 'Registrar lançamento', icone: Plus, acao: () => navigate('/empresas/financeiro?novo=1') },
    ver && { id: 'calendario', label: 'Calendário', icone: CalendarDays, acao: () => irPara('sec-calendario') },
    ver && { id: 'contas', label: 'Contas', icone: Receipt, acao: () => navigate('/empresas/financeiro') },
    ...itensGestao.map(i => ({ ...i, acao: () => abrirGestao(i.id) })),
  ].filter(Boolean)
  const abrirReserva = () => { setErro(''); setMeta({ nome: 'Reserva de caixa', tipo: 'reserva', alvo: 0, atual: 0, prazo: '' }) }

  return (
    <>
      {p.erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{p.erro}</p>}

      {/* Configuração da empresa: só para quem administra (titular e administradores) */}
      {admin && <ConfiguracaoEmpresa painel={p} onAbrirReserva={abrirReserva} />}

      {!ver && !p.carregando && (
        <section className="card space-y-2" aria-label="Acesso ao financeiro">
          <h2 className="text-sm font-semibold text-gray-900">Financeiro da empresa</h2>
          <p className="text-sm text-gray-600">Seu acesso a {empresa.nome} não inclui a visualização financeira. Peça ao administrador para liberar, se precisar.</p>
        </section>
      )}

      {ver && <>
      {/* Card compacto: saldo em caixa, faturamento e resultado líquido */}
      <section className="bg-marca-grad rounded-3xl p-4 text-white space-y-3 shadow-lg" aria-label="Saldo em caixa">
        <div>
          <p className="text-xs text-white/75">Saldo em caixa</p>
          <p className="text-3xl font-bold tabular-nums">{p.carregando ? '…' : moeda(resumo.saldo)}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-2xl bg-white/10 p-2.5"><span className="block text-white/70">Faturamento do mês</span><strong className="tabular-nums text-sm">{moeda(dre.receitaBruta)}</strong></div>
          <div className="rounded-2xl bg-white/10 p-2.5"><span className="block text-white/70">Resultado líquido</span><strong className="tabular-nums text-sm">{moeda(dre.resultado)}</strong></div>
        </div>
        {p.legado && <p className="text-xs text-white/80">Banco sem o financeiro completo: contas a pagar e categorias ficam disponíveis após a atualização.</p>}
      </section>

      {/* Contas a receber e a pagar */}
      <div className="grid grid-cols-2 gap-3" id="sec-contas">
        <button type="button" onClick={() => navigate('/empresas/financeiro')} className="card text-left space-y-1 !p-4">
          <span className="flex items-center gap-1.5 text-xs text-gray-500"><TrendingUp size={14} className="text-emerald-600" /> A receber</span>
          <strong className="block text-lg tabular-nums text-emerald-700">{moeda(resumo.aReceber)}</strong>
          <span className="block text-xs text-gray-500">{aReceberQtd} conta(s) em aberto</span>
        </button>
        <button type="button" onClick={() => navigate('/empresas/financeiro')} className="card text-left space-y-1 !p-4">
          <span className="flex items-center gap-1.5 text-xs text-gray-500"><TrendingDown size={14} className="text-rose-600" /> A pagar</span>
          <strong className="block text-lg tabular-nums text-rose-700">{moeda(resumo.aPagar)}</strong>
          <span className="block text-xs text-gray-500">{aPagarQtd} conta(s){resumo.atrasados ? ` • ${resumo.atrasados} atrasada(s)` : ''}</span>
        </button>
      </div>

      {/* Calendário empresarial completo */}
      <div id="sec-calendario" className="scroll-mt-20">
        {configurado ? <CalendarioFinanceiroHome horizonte={horizonte} mesVisivel={mesCal} onMudarMes={setMesCal} onAdicionarMovimentacao={gestor ? () => navigate('/empresas/financeiro?novo=1') : undefined} />
          : <section className="card space-y-2"><h2 className="text-sm font-semibold text-gray-900">Calendário empresarial</h2><Vazio>{p.carregando ? 'Carregando…' : 'Registre o saldo inicial e os lançamentos da empresa para ver o calendário.'}</Vazio></section>}
      </div>
      </>}

      <AtalhosAmbiente ambiente="empresas" itens={atalhos} />

      {/* Próximos compromissos financeiros */}
      {ver && <section className="card space-y-2" aria-label="Próximos compromissos">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-gray-900">Próximos compromissos</h2>
          <button type="button" className="text-xs font-semibold text-marca" onClick={() => navigate('/empresas/financeiro')}>Ver todos</button></div>
        {p.carregando ? <Vazio>Carregando…</Vazio> : !contas.length ? <Vazio>Nenhuma conta em aberto.</Vazio> : contas.slice(0, 5).map(l => {
          const st = statusLancamento(l, hoje)
          return <LinhaValor key={l.id} rotulo={`${l.tipo === 'receita' ? 'Receber' : 'Pagar'} • ${l.descricao} • ${dataBR(l.vencimento)}${st === 'atrasado' ? ' • ' + ROTULO_STATUS[st] : ''}`} valor={moeda(emAberto(l))} cor={st === 'atrasado' ? 'text-red-600' : ''} />
        })}
      </section>}

      {/* Detalhe do atalho escolhido no carrossel (sem grade inferior de atalhos) */}
      <div id="sec-gestao" className="scroll-mt-20">
        <GradeAbas semGrade titulo="Gestão empresarial" itens={itensGestao} ativo={gestaoAba} onSelecionar={setGestaoAba}>
          {gestaoAba === 'fluxo' && <FluxoTabela fluxo={fluxo} moeda={moeda} />}
          {gestaoAba === 'cartoes' && (!cartoes.length ? <Vazio>Registre faturas como conta a pagar na categoria “Fatura de cartão”.</Vazio>
            : cartoes.map(l => <LinhaValor key={l.id} rotulo={`${l.descricao} • vence ${dataBR(l.vencimento)}`} valor={moeda(emAberto(l))} />))}
          {gestaoAba === 'pro-labore' && (
            <>
              <LinhaValor rotulo="Pago no mês" valor={moeda(proLaboreMes)} />
              <LinhaValor rotulo="A pagar" valor={moeda(proLaboreAberto)} />
              <LinhaValor rotulo="Participação no faturamento" valor={dre.receitaBruta > 0 ? `${(Math.round(proLaboreMes / dre.receitaBruta * 1000) / 10).toLocaleString('pt-BR')}%` : '—'} />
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
              <p className="text-xs text-gray-500">Regime de caixa (valores pagos e recebidos no mês). Investimentos ficam fora do resultado.</p>
            </>
          )}
          {gestaoAba === 'projecao' && <ProjecaoMeses fluxo={fluxo} moeda={moeda} />}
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
                          {['titular', 'admin'].includes(empresa.papel) && <button type="button" className="touch-target text-gray-400 hover:text-red-600" aria-label={`Excluir ${m.nome}`} onClick={() => { if (window.confirm('Excluir esta meta?')) p.excluirMeta(m.id).catch(e => setErro(traduzirErro(e))) }}><Trash2 size={15} /></button>}</span>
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
              <p className="text-sm text-gray-600">Seu papel: {rotuloPapel(empresa.papel)}. Administradores convidam colaboradores e definem o que cada um pode fazer: ver o financeiro, registrar lançamentos, registrar pagamentos e ver relatórios. Ter equipe é opcional.</p>
              <button type="button" className="btn-secondary w-full" onClick={() => navigate('/acessos?aba=empresas')}>{admin ? 'Gerenciar equipe' : 'Ver equipe'}</button>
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
    </>
  )
}

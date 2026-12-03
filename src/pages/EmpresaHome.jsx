import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, TrendingUp, TrendingDown, Activity, CreditCard, UserRound, PiggyBank, Target, BarChart2, Sparkles, FileText, Users, Receipt, Plus, Trash2, Pencil } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useAmbiente } from '../contexts/AmbienteContext'
import { useOcultarValores } from '../contexts/OcultarValoresContext'
import { useEmpresas, useEmpresaPainel } from '../hooks/useEmpresaPainel'
import { resumoEmpresa, fluxoCaixa, porCategoria, emAberto, statusLancamento, ROTULO_STATUS, hojeLocal, mesAnterior, variacao } from '../lib/empresaFinanceiro'
import { horizonteCompartilhado, demonstrativoResultados, totalCategoria, abertosCategoria } from '../lib/financasCompartilhadas'
import { rotuloPapel } from '../lib/afAcessos'
import { exibirMoeda } from '../lib/utils'
import { traduzirErro } from '../lib/errosAmigaveis'
import SeletorAmbiente from '../components/SeletorAmbiente'
import CardRecolhivel from '../components/CardRecolhivel'
import CalendarioFinanceiroHome from '../components/CalendarioFinanceiroHome'
import Modal from '../components/Modal'
import InputMoeda from '../components/InputMoeda'
import { LinhaValor, Vazio, ProjecaoMeses, FluxoTabela, SimulacaoESe } from '../components/ambientes/PainelCompartilhado'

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
  const primeiroNome = perfil?.nome ? perfil.nome.split(' ')[0] : ''
  return (
    <div className="space-y-3 max-w-5xl mx-auto pb-4">
      <header className="flex items-start justify-between gap-3 pt-2">
        <div className="min-w-0">
          <p className="text-base font-semibold text-gray-900">{primeiroNome ? `Olá, ${primeiroNome}` : 'Olá'}</p>
          <p className="text-xs text-gray-500">{atual ? `${atual.nome} • ${rotuloPapel(atual.papel)}` : 'Gestão financeira da empresa'}</p>
          <SeletorAmbiente compacto />
        </div>
        {empresas.length > 1 && (
          <label className="text-xs text-gray-500 shrink-0">Empresa
            <select className="input mt-1 !py-1.5 !text-sm" value={atual?.id || ''} onChange={e => selecionarEmpresa(e.target.value)}>
              {empresas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </label>
        )}
      </header>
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
  const moeda = c => exibirMoeda((Number(c) || 0) / 100, ocultar)
  const hoje = hojeLocal(), mes = hoje.slice(0, 7)
  const p = useEmpresaPainel(empresa.id)
  const gestor = ['titular', 'admin', 'gestor'].includes(empresa.papel)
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
  const configurado = !!p.config.data || p.lancamentos.length > 0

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

  return (
    <>
      {p.erro && <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">{p.erro}</p>}

      <section className="bg-marca-grad rounded-2xl p-5 text-white space-y-3" aria-label="Saldo em caixa">
        <p className="text-sm text-white/80">Saldo em caixa</p>
        <p className="text-3xl font-bold tabular-nums">{p.carregando ? '…' : moeda(resumo.saldo)}</p>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="rounded-xl bg-white/10 p-2"><span className="block text-white/70">Faturamento</span><strong className="tabular-nums text-sm">{moeda(dre.receitaBruta)}</strong></div>
          <div className="rounded-xl bg-white/10 p-2"><span className="block text-white/70">Resultado</span><strong className="tabular-nums text-sm">{moeda(dre.resultado)}</strong></div>
          <div className="rounded-xl bg-white/10 p-2"><span className="block text-white/70">Margem líquida</span><strong className="tabular-nums text-sm">{dre.margemLiquida == null ? '—' : `${dre.margemLiquida.toLocaleString('pt-BR')}%`}</strong></div>
        </div>
        {gestor && <button type="button" className="w-full rounded-xl bg-white text-marca font-semibold py-2.5 flex items-center justify-center gap-2" onClick={() => navigate('/empresas/financeiro?novo=1')}><Plus size={18} /> Registrar lançamento</button>}
        {p.legado && <p className="text-xs text-white/80">Banco sem o financeiro completo: contas a pagar e categorias ficam disponíveis após a atualização.</p>}
      </section>

      <CardRecolhivel id="emp-calendario" titulo="Calendário empresarial" icone={CalendarDays} resumo="Recebimentos, pagamentos e saldo previsto por dia" inicialAberto destacar={secao === 'calendario'}>
        {configurado ? <CalendarioFinanceiroHome horizonte={horizonte} mesVisivel={mesCal} onMudarMes={setMesCal} onAdicionarMovimentacao={gestor ? () => navigate('/empresas/financeiro?novo=1') : undefined} />
          : <Vazio>Registre o saldo inicial e os lançamentos da empresa para ver o calendário.</Vazio>}
      </CardRecolhivel>

      <CardRecolhivel id="emp-faturamento" titulo="Faturamento mensal" icone={TrendingUp} resumo={`${moeda(dre.receitaBruta)}${varFat == null ? '' : ` • ${varFat > 0 ? '+' : ''}${varFat.toLocaleString('pt-BR')}% vs mês anterior`}`}>
        <LinhaValor rotulo="Mês atual" valor={moeda(dre.receitaBruta)} destaque />
        <LinhaValor rotulo="Mês anterior" valor={moeda(drePassado.receitaBruta)} />
      </CardRecolhivel>

      <CardRecolhivel id="emp-custos" titulo="Custos e despesas" icone={TrendingDown} resumo={`No mês: ${moeda(resumo.despesasMes)}`}>
        {!custos.length ? <Vazio>Nenhuma despesa realizada neste mês.</Vazio> : custos.map(c => <LinhaValor key={c.categoria} rotulo={c.nome} valor={moeda(c.total)} />)}
      </CardRecolhivel>

      <CardRecolhivel id="emp-contas" titulo="Contas a pagar e receber" icone={Receipt} resumo={`A receber ${moeda(resumo.aReceber)} • A pagar ${moeda(resumo.aPagar)}${resumo.atrasados ? ` • ${resumo.atrasados} atrasada(s)` : ''}`}
        acoes={<button type="button" className="btn-secondary w-full" onClick={() => navigate('/empresas/financeiro')}>Abrir contas</button>}>
        {!contas.length ? <Vazio>Nenhuma conta em aberto.</Vazio> : contas.map(l => {
          const st = statusLancamento(l, hoje)
          return <LinhaValor key={l.id} rotulo={`${l.tipo === 'receita' ? 'Receber' : 'Pagar'} • ${l.descricao} • ${dataBR(l.vencimento)}${st === 'atrasado' ? ' • ' + ROTULO_STATUS[st] : ''}`} valor={moeda(emAberto(l))} cor={st === 'atrasado' ? 'text-red-600' : ''} />
        })}
      </CardRecolhivel>

      <CardRecolhivel id="emp-fluxo" titulo="Fluxo de caixa" icone={Activity} resumo={`Saldo previsto no fim do mês: ${moeda(fluxo[0]?.saldoProjetado ?? resumo.saldo)}`} destacar={secao === 'fluxo'}>
        <FluxoTabela fluxo={fluxo} moeda={moeda} />
      </CardRecolhivel>

      <CardRecolhivel id="emp-cartoes" titulo="Cartões empresariais" icone={CreditCard} resumo={`${cartoes.length} fatura(s) em aberto`} destacar={secao === 'cartoes'}>
        {!cartoes.length ? <Vazio>Registre faturas como conta a pagar na categoria “Fatura de cartão”.</Vazio>
          : cartoes.map(l => <LinhaValor key={l.id} rotulo={`${l.descricao} • vence ${dataBR(l.vencimento)}`} valor={moeda(emAberto(l))} />)}
      </CardRecolhivel>

      <CardRecolhivel id="emp-pro-labore" titulo="Pró-labore" icone={UserRound} resumo={`Pago no mês: ${moeda(proLaboreMes)}`} destacar={secao === 'pro-labore'}>
        <LinhaValor rotulo="Pago no mês" valor={moeda(proLaboreMes)} />
        <LinhaValor rotulo="A pagar" valor={moeda(proLaboreAberto)} />
        <LinhaValor rotulo="Participação no faturamento" valor={dre.receitaBruta > 0 ? `${(Math.round(proLaboreMes / dre.receitaBruta * 1000) / 10).toLocaleString('pt-BR')}%` : '—'} />
      </CardRecolhivel>

      <CardRecolhivel id="emp-investimentos" titulo="Investimentos" icone={PiggyBank} resumo={`Aplicado no mês: ${moeda(investMes)}`} destacar={secao === 'investimentos'}>
        <LinhaValor rotulo="Total aplicado" valor={moeda(investTotal)} />
        <LinhaValor rotulo="Total resgatado" valor={moeda(resgateTotal)} />
        <LinhaValor rotulo="Aplicado líquido" valor={moeda(investTotal - resgateTotal)} destaque />
      </CardRecolhivel>

      <CardRecolhivel id="emp-dre" titulo="Demonstrativo de resultados" icone={FileText} resumo={`Resultado do mês: ${moeda(dre.resultado)}`} destacar={secao === 'dre'}>
        <LinhaValor rotulo="Receita bruta" valor={moeda(dre.receitaBruta)} />
        <LinhaValor rotulo="(−) Impostos" valor={moeda(dre.impostos)} />
        <LinhaValor rotulo="= Receita líquida" valor={moeda(dre.receitaLiquida)} destaque />
        <LinhaValor rotulo="(−) Custos" valor={moeda(dre.custos)} />
        <LinhaValor rotulo="= Lucro bruto" valor={moeda(dre.lucroBruto)} destaque />
        <LinhaValor rotulo="(−) Despesas operacionais" valor={moeda(dre.despesasOperacionais)} />
        <LinhaValor rotulo="(−) Pró-labore" valor={moeda(dre.proLabore)} />
        <LinhaValor rotulo="= Resultado" valor={moeda(dre.resultado)} destaque cor={dre.resultado < 0 ? 'text-red-600' : 'text-emerald-700'} />
        <LinhaValor rotulo="Margem líquida" valor={dre.margemLiquida == null ? '—' : `${dre.margemLiquida.toLocaleString('pt-BR')}%`} />
        <p className="text-xs text-gray-500">Regime de caixa (valores pagos e recebidos no mês). Investimentos ficam fora do resultado.</p>
      </CardRecolhivel>

      <CardRecolhivel id="emp-projecao" titulo="Projeção financeira" icone={BarChart2} resumo={`Saldo previsto em 6 meses: ${moeda(fluxo[5]?.saldoProjetado ?? resumo.saldo)}`} destacar={secao === 'projecao'}>
        <ProjecaoMeses fluxo={fluxo} moeda={moeda} />
      </CardRecolhivel>

      <CardRecolhivel id="emp-metas" titulo="Metas empresariais" icone={Target} resumo={p.metasPendente ? 'Disponível após a atualização do banco' : `${p.metas.length} meta(s)`} destacar={secao === 'metas'}
        acoes={gestor && !p.metasPendente ? <button type="button" className="btn-secondary w-full" onClick={() => { setErro(''); setMeta({ nome: '', tipo: 'faturamento', alvo: 0, atual: 0, prazo: '' }) }}>+ Nova meta</button> : null}>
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
                <div className="h-2 rounded-full bg-gray-100 overflow-hidden"><div className="h-full bg-marca rounded-full" style={{ width: `${pct}%` }} /></div>
                <p className="text-xs text-gray-500">{TIPOS_META[m.tipo]} • {moeda(atualM)} de {moeda(m.valor_alvo_centavos)}{m.prazo ? ` • até ${dataBR(m.prazo)}` : ''}</p>
              </div>
            )
          })}
        {erro && !meta && <p role="alert" className="text-sm text-red-600">{erro}</p>}
      </CardRecolhivel>

      <CardRecolhivel id="emp-e-se" titulo="Simulação E se...?" icone={Sparkles} resumo="Teste mudanças de faturamento e custos" destacar={secao === 'e-se'}>
        <SimulacaoESe fluxo={fluxo} moeda={moeda} />
      </CardRecolhivel>

      <CardRecolhivel id="emp-equipe" titulo="Colaboradores e permissões" icone={Users} resumo={`Seu papel: ${rotuloPapel(empresa.papel)}`}
        acoes={<button type="button" className="btn-secondary w-full" onClick={() => navigate('/acessos?aba=empresas')}>Gerenciar equipe</button>}>
        <p className="text-sm text-gray-600">Titular e administradores convidam e definem papéis. Gestores registram lançamentos. Colaboradores apenas consultam.</p>
      </CardRecolhivel>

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

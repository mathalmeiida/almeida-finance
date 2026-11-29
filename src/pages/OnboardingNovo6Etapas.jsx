import React, { useState, useEffect } from 'react'
import { 
  Wallet, TrendingUp, TrendingDown, CreditCard, 
  PiggyBank, CheckCircle2, ArrowRight, ArrowLeft,
  Plus, X, Loader2
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useCartoes } from '../hooks/useCartoes'
import { useInvestimentos } from '../hooks/useInvestimentos'
import { useCategorias } from '../hooks/useCategorias'
import { supabase } from '../lib/supabase'
import { invalidarPorTabela } from '../lib/cacheDados'
import Modal from '../components/Modal'
import { hojeISO, formatCurrency } from '../lib/utils'
/**
 * Onboarding Simplificado - 6 Etapas
 * 
 * 1. Saldo bancário atual
 * 2. Receitas
 * 3. Despesas recorrentes
 * 4. Cartões de crédito
 * 5. Investimentos
 * 6. Revisão e conclusão
 */
// Máscara monetária local: o estado continua em reais, nunca em centavos.
function formatarSaldoOnboarding(valor) {
  if (valor == null || valor === '') return ''
  if (valor === '-') return '-'
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return ''
  return numero.toLocaleString('pt-BR', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })
}

function interpretarSaldoOnboarding(texto, permitirNegativo = false) {
  const negativo = permitirNegativo && texto.trim().startsWith('-')
  const digitos = texto.replace(/\D/g, '')
  if (!digitos) return negativo ? '-' : ''
  // Limita a precisão para que o valor em centavos seja um inteiro seguro.
  const centavos = Number(digitos)
  if (!Number.isSafeInteger(centavos) || centavos > 999999999999) return null
  const reais = (centavos / 100).toFixed(2)
  return negativo ? `-${reais}` : reais
}

function InputMoeda({ valor, onChangeValor, permitirNegativo = false,
  className = 'input', placeholder = '0,00', ...props }) {
  return (
    <div className="relative w-full min-w-0">
      <span aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-500 pointer-events-none">R$</span>
      <input
        {...props}
        type="text"
        inputMode={permitirNegativo ? 'decimal' : 'numeric'}
        placeholder={placeholder.replace(/^R\$\s*/, '')}
        className={`${className} !pl-12 !pr-4 tabular-nums w-full`}
        value={formatarSaldoOnboarding(valor)}
        onChange={(e) => {
          const novo = interpretarSaldoOnboarding(e.target.value, permitirNegativo)
          if (novo !== null) onChangeValor(novo)
        }}
        onBlur={() => {
          if (valor === '-') onChangeValor('')
        }}
      />
    </div>
  )
}

const ETAPAS = {
  SALDO: 'saldo',
  RECEITAS: 'receitas',
  DESPESAS: 'despesas',
  CARTOES: 'cartoes',
  INVESTIMENTOS: 'investimentos',
  REVISAO: 'revisao'
}
const ORDEM_ETAPAS = [
  ETAPAS.SALDO,
  ETAPAS.RECEITAS,
  ETAPAS.DESPESAS,
  ETAPAS.CARTOES,
  ETAPAS.INVESTIMENTOS,
  ETAPAS.REVISAO
]
const CHAVE_PROGRESSO = 'almeida_onboarding_progresso_v2'
export default function OnboardingNovo6Etapas({ aoConcluir }) {
  const { usuario, modoConsultoria, atualizarPreferenciasLimite, marcarOnboardingConcluido } = useAuth()
  const { criar: criarCartao } = useCartoes()
  const { criar: criarInvestimento } = useInvestimentos()
  const { categorias: categoriasReceita } = useCategorias('receita')
  const { categorias: categoriasDespesa } = useCategorias('despesa')
  const [etapaAtual, setEtapaAtual] = useState(ETAPAS.SALDO)
  const [salvando, setSalvando] = useState(false)
  const [modalCartao, setModalCartao] = useState(false)
  const [modalInvestimento, setModalInvestimento] = useState(false)
  // Dados do onboarding
  const [dados, setDados] = useState({
    saldo: '',
    receitas: [],
    despesas: [],
    cartoes: [],
    investimentos: [],
    cartoes_nao_utilizo: false,
    investimentos_nao_utilizo: false,
    cartoes_importados: [],
    investimentos_importados: []
  })
  // Form de cartão
  const [formCartao, setFormCartao] = useState({
    nome: '',
    limite_total: '',
    dia_fechamento: '',
    dia_vencimento: '',
    cor: '#6366f1'
  })
  // Form de investimento
  const [formInvestimento, setFormInvestimento] = useState({
    nome: '',
    tipo: 'renda_fixa',
    valor_atual: '',
    rentabilidade_mes: ''
  })
  // Carregar progresso salvo
  useEffect(() => {
    if (!usuario?.id) return
    try {
      const chave = `${CHAVE_PROGRESSO}_${usuario.id}`
      const salvo = localStorage.getItem(chave)
      if (salvo) {
        const progresso = JSON.parse(salvo)
        if (progresso.dados) setDados(atuais => ({ ...atuais, ...progresso.dados }))
        if (ORDEM_ETAPAS.includes(progresso.etapaAtual)) setEtapaAtual(progresso.etapaAtual)
      }
    } catch (err) {
      console.error('Erro ao carregar progresso:', err)
    }
  }, [usuario?.id])
  // Salvar progresso
  function salvarProgresso(novosDados = dados, novaEtapa = etapaAtual) {
    if (!usuario?.id) return
    try {
      const chave = `${CHAVE_PROGRESSO}_${usuario.id}`
      localStorage.setItem(chave, JSON.stringify({
        dados: novosDados,
        etapaAtual: novaEtapa,
        ultimaAtualizacao: new Date().toISOString()
      }))
    } catch (err) {
      console.error('Erro ao salvar progresso:', err)
    }
  }
  // Navegação entre etapas
  function proximaEtapa(novosDados = dados) {
    const indiceAtual = ORDEM_ETAPAS.indexOf(etapaAtual)
    if (indiceAtual < ORDEM_ETAPAS.length - 1) {
      const proxima = ORDEM_ETAPAS[indiceAtual + 1]
      setEtapaAtual(proxima)
      salvarProgresso(novosDados, proxima)
    }
  }
  function etapaAnterior() {
    const indiceAtual = ORDEM_ETAPAS.indexOf(etapaAtual)
    if (indiceAtual > 0) {
      const anterior = ORDEM_ETAPAS[indiceAtual - 1]
      setEtapaAtual(anterior)
      salvarProgresso(dados, anterior)
    }
  }
  // Adicionar cartão manualmente
  async function adicionarCartaoManual() {
    if (!formCartao.nome || !formCartao.limite_total || !formCartao.dia_fechamento || !formCartao.dia_vencimento) {
      alert('Preencha todos os campos obrigatórios do cartão')
      return
    }
    try {
      const novoCartao = await criarCartao({
        nome: formCartao.nome,
        limite_total: Number(formCartao.limite_total),
        dia_fechamento: parseInt(formCartao.dia_fechamento),
        dia_vencimento: parseInt(formCartao.dia_vencimento),
        cor: formCartao.cor
      })
      const novosDados = {
        ...dados,
        cartoes: [...dados.cartoes, novoCartao],
        cartoes_nao_utilizo: false
      }
      setDados(novosDados)
      salvarProgresso(novosDados)
      setFormCartao({
        nome: '',
        limite_total: '',
        dia_fechamento: '',
        dia_vencimento: '',
        cor: '#6366f1'
      })
      setModalCartao(false)
    } catch (err) {
      console.error('Erro ao criar cartão:', err)
      alert('Erro ao cadastrar cartão. Tente novamente.')
    }
  }
  // Adicionar investimento manualmente
  async function adicionarInvestimentoManual() {
    if (!formInvestimento.nome || !formInvestimento.valor_atual) {
      alert('Preencha todos os campos obrigatórios do investimento')
      return
    }
    try {
      const novoInvestimento = await criarInvestimento({
        nome: formInvestimento.nome,
        tipo: formInvestimento.tipo,
        valor_atual: Number(formInvestimento.valor_atual),
        rentabilidade_mes: formInvestimento.rentabilidade_mes ? Number(formInvestimento.rentabilidade_mes) : null
      })
      const novosDados = {
        ...dados,
        investimentos: [...dados.investimentos, novoInvestimento],
        investimentos_nao_utilizo: false
      }
      setDados(novosDados)
      salvarProgresso(novosDados)
      setFormInvestimento({
        nome: '',
        tipo: 'renda_fixa',
        valor_atual: '',
        rentabilidade_mes: ''
      })
      setModalInvestimento(false)
    } catch (err) {
      console.error('Erro ao criar investimento:', err)
      alert('Erro ao cadastrar investimento. Tente novamente.')
    }
  }
  // Adicionar receita
  function adicionarReceita() {
    const novaReceita = {
      id: Date.now(),
      descricao: '',
      valor: '',
      recorrente: true
    }
    const novosDados = {
      ...dados,
      receitas: [...dados.receitas, novaReceita]
    }
    setDados(novosDados)
    salvarProgresso(novosDados)
  }
  // Remover receita
  function removerReceita(id) {
    const novosDados = {
      ...dados,
      receitas: dados.receitas.filter(r => r.id !== id)
    }
    setDados(novosDados)
    salvarProgresso(novosDados)
  }
  // Atualizar receita
  function atualizarReceita(id, campo, valor) {
    const novosDados = {
      ...dados,
      receitas: dados.receitas.map(r =>
        r.id === id ? { ...r, [campo]: valor } : r
      )
    }
    setDados(novosDados)
    salvarProgresso(novosDados)
  }
  // Adicionar despesa
  function adicionarDespesa() {
    const novaDespesa = {
      id: Date.now(),
      descricao: '',
      valor: '',
      recorrente: true
    }
    const novosDados = {
      ...dados,
      despesas: [...dados.despesas, novaDespesa]
    }
    setDados(novosDados)
    salvarProgresso(novosDados)
  }
  // Remover despesa
  function removerDespesa(id) {
    const novosDados = {
      ...dados,
      despesas: dados.despesas.filter(d => d.id !== id)
    }
    setDados(novosDados)
    salvarProgresso(novosDados)
  }
  // Atualizar despesa
  function atualizarDespesa(id, campo, valor) {
    const novosDados = {
      ...dados,
      despesas: dados.despesas.map(d =>
        d.id === id ? { ...d, [campo]: valor } : d
      )
    }
    setDados(novosDados)
    salvarProgresso(novosDados)
  }
  // Concluir configuração
  async function concluirConfiguracao() {
    if (!usuario?.id || salvando) return
    setSalvando(true)
    try {
      if (modoConsultoria) throw new Error('Modo consultoria: edição bloqueada.')
      const { data: perfilAtual, error: erroPerfil } = await supabase
        .from('perfis').select('saldo_base, saldo_base_data, onboarding_concluido')
        .eq('id', usuario.id).single()
      if (erroPerfil) throw erroPerfil
      // Preserva o saldo já reconciliado de contas existentes.
      if (!perfilAtual.saldo_base_data && dados.saldo !== '') {
        const valor = Number(dados.saldo)
        if (!Number.isFinite(valor)) throw new Error('Saldo inválido.')
        await atualizarPreferenciasLimite({ saldo_base: valor, saldo_base_data: hojeISO() })
        const { data: confirmado, error: erroConfirmacao } = await supabase
          .from('perfis').select('saldo_base, saldo_base_data').eq('id', usuario.id).single()
        if (erroConfirmacao) throw erroConfirmacao
        if (!confirmado?.saldo_base_data || Number(confirmado.saldo_base) !== valor) {
          throw new Error('Não foi possível confirmar a gravação do saldo.')
        }
      }
      // 2. Salvar receitas (evitar duplicações)
      if (dados.receitas.length > 0) {
        const receitasParaSalvar = dados.receitas
          .filter(r => r.descricao && r.valor)
          .map(r => ({
            usuario_id: usuario.id,
            descricao: r.descricao,
            valor: Number(r.valor),
            data: hojeISO(),
            recorrente: r.recorrente,
            frequencia: r.recorrente ? 'mensal' : 'nao_repete',
            categoria: categoriasReceita.find(c => 
              c.nome.toLowerCase().includes(r.descricao.toLowerCase().split(' ')[0])
            )?.nome || null
          }))
        if (receitasParaSalvar.length > 0) {
          // Verificar duplicações antes de inserir
          const { data: receitasExistentes, error: erroConsulta } = await supabase
            .from('receitas')
            .select('descricao')
            .eq('usuario_id', usuario.id)
            .in('descricao', receitasParaSalvar.map(r => r.descricao))
          if (erroConsulta) throw erroConsulta
          const descExistentes = new Set((receitasExistentes || []).map(r => r.descricao))
          const receitasNovas = receitasParaSalvar.filter(r => !descExistentes.has(r.descricao))
          if (receitasNovas.length > 0) {
            const { error: erroInsercao } = await supabase.from('receitas').insert(receitasNovas)
            invalidarPorTabela(usuario.id, 'receitas')
            if (erroInsercao) throw erroInsercao
          }
        }
      }
      // 3. Salvar despesas (evitar duplicações)
      if (dados.despesas.length > 0) {
        const despesasParaSalvar = dados.despesas
          .filter(d => d.descricao && d.valor)
          .map(d => ({
            usuario_id: usuario.id,
            descricao: d.descricao,
            valor: Number(d.valor),
            data: hojeISO(),
            recorrente: d.recorrente,
            frequencia: d.recorrente ? 'mensal' : 'nao_repete',
            tipo_despesa: d.recorrente ? 'fixa' : 'variavel',
            categoria_id: categoriasDespesa.find(c => 
              c.nome.toLowerCase().includes(d.descricao.toLowerCase().split(' ')[0])
            )?.id || null
          }))
        if (despesasParaSalvar.length > 0) {
          // Verificar duplicações
          const { data: despesasExistentes, error: erroConsulta } = await supabase
            .from('despesas')
            .select('descricao')
            .eq('usuario_id', usuario.id)
            .in('descricao', despesasParaSalvar.map(d => d.descricao))
          if (erroConsulta) throw erroConsulta
          const descExistentes = new Set((despesasExistentes || []).map(d => d.descricao))
          const despesasNovas = despesasParaSalvar.filter(d => !descExistentes.has(d.descricao))
          if (despesasNovas.length > 0) {
            const { error: erroInsercao } = await supabase.from('despesas').insert(despesasNovas)
            invalidarPorTabela(usuario.id, 'despesas')
            if (erroInsercao) throw erroInsercao
          }
        }
      }
      // 4. Cartões e investimentos já foram salvos durante o cadastro manual
      // (via criarCartao e criarInvestimento)
      // Conclusão persistida e sincronizada pelo contexto existente.
      await marcarOnboardingConcluido()
      // 6. Limpar progresso salvo
      try {
        const chave = `${CHAVE_PROGRESSO}_${usuario.id}`
        localStorage.removeItem(chave)
      } catch {}
      // 7. Callback de conclusão
      if (aoConcluir) {
        await aoConcluir()
      }
    } catch (err) {
      console.error('Erro ao concluir onboarding:', err)
      alert('Erro ao salvar configurações: ' + (err?.message || 'Erro desconhecido') + (err?.code ? ' (' + err.code + ')' : ''))
    } finally {
      setSalvando(false)
    }
  }
  // Renderizar indicador de progresso
  const indiceAtual = ORDEM_ETAPAS.indexOf(etapaAtual)
  const percentualConcluido = Math.round(((indiceAtual + 1) / ORDEM_ETAPAS.length) * 100)
  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-marca/10 to-white flex flex-col">
      {/* Header com progresso */}
      <div className="bg-white border-b border-gray-200 py-4 px-4">
        <div className="max-w-4xl w-full mx-auto">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-lg font-bold text-gray-900">Configuração inicial</h1>
            <span className="text-sm text-gray-500">
              Etapa {indiceAtual + 1} de {ORDEM_ETAPAS.length}
            </span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div 
              className="bg-marca h-2 rounded-full transition-all duration-300"
              style={{ width: `${percentualConcluido}%` }}
            />
          </div>
        </div>
      </div>
      {/* Conteúdo da etapa atual */}
      <div className="flex-1 flex flex-col py-6 sm:py-10 px-4 sm:px-8">
        <div className="max-w-4xl w-full mx-auto my-auto">
          {/* ETAPA 1: Saldo bancário */}
          {etapaAtual === ETAPAS.SALDO && (
            <div className="card space-y-7 !p-6 sm:!p-10 lg:!p-12 !rounded-3xl shadow-lg">
              <div className="text-center">
                <div className="w-20 h-20 bg-marca rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Wallet size={32} className="text-white" />
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                  Qual é o seu saldo bancário atual?
                </h2>
                <p className="text-sm text-gray-500">
                  Informe quanto você tem disponível em conta corrente
                </p>
              </div>
              <div>
                <label className="label">Saldo atual (R$)</label>
                <InputMoeda
                  valor={dados.saldo}
                  permitirNegativo
                  onChangeValor={(valor) => {
                    const novosDados = { ...dados, saldo: valor }
                    setDados(novosDados)
                    salvarProgresso(novosDados)
                  }}
                  className="input !text-3xl sm:!text-4xl font-bold text-center !py-5"
                  placeholder="0,00"
                  aria-label="Saldo bancário atual em reais"
                  autoFocus
                />
              </div>
              <p className="text-sm text-gray-500 text-center">Digite os números: os dois últimos dígitos representam os centavos.</p>
              <button
                onClick={() => proximaEtapa()}
                className="btn-primary w-full flex items-center justify-center gap-2 !py-4 !text-base"
              >
                Continuar
                <ArrowRight size={18} />
              </button>
            </div>
          )}
          {/* ETAPA 2: Receitas */}
          {etapaAtual === ETAPAS.RECEITAS && (
            <div className="space-y-4">
              <div className="card !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center mb-6">
                  <div className="w-20 h-20 bg-green-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <TrendingUp size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                    Quais são suas receitas?
                  </h2>
                  <p className="text-sm text-gray-500">
                    Adicione salário, freelances e outras fontes de renda
                  </p>
                </div>
                {dados.receitas.length === 0 && (
                  <div className="text-center py-8 text-gray-500 text-sm">
                    Nenhuma receita adicionada ainda
                  </div>
                )}
                <div className="space-y-3">
                  {dados.receitas.map((receita) => (
                    <div key={receita.id} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
                      <div className="flex-1 space-y-2">
                        <input
                          type="text"
                          value={receita.descricao}
                          onChange={(e) => atualizarReceita(receita.id, 'descricao', e.target.value)}
                          placeholder="Ex: Salário, Freelance..."
                          className="input text-sm"
                        />
                        <InputMoeda
                          valor={receita.valor}
                          onChangeValor={(valor) => atualizarReceita(receita.id, 'valor', valor)}
                          className="input text-sm"
                          placeholder="R$ 0,00"
                        />
                      </div>
                      <button
                        onClick={() => removerReceita(receita.id)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={adicionarReceita}
                  className="btn-secondary w-full mt-4 flex items-center justify-center gap-2"
                >
                  <Plus size={18} />
                  Adicionar receita
                </button>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={etapaAnterior}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  <ArrowLeft size={18} />
                  Voltar
                </button>
                <button
                  onClick={() => proximaEtapa()}
                  className="btn-primary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  Continuar
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}
          {/* ETAPA 3: Despesas */}
          {etapaAtual === ETAPAS.DESPESAS && (
            <div className="space-y-4">
              <div className="card !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center mb-6">
                  <div className="w-20 h-20 bg-red-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <TrendingDown size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                    Quais são suas despesas recorrentes?
                  </h2>
                  <p className="text-sm text-gray-500">
                    Adicione aluguel, contas fixas e outras despesas mensais
                  </p>
                </div>
                {dados.despesas.length === 0 && (
                  <div className="text-center py-8 text-gray-500 text-sm">
                    Nenhuma despesa adicionada ainda
                  </div>
                )}
                <div className="space-y-3">
                  {dados.despesas.map((despesa) => (
                    <div key={despesa.id} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
                      <div className="flex-1 space-y-2">
                        <input
                          type="text"
                          value={despesa.descricao}
                          onChange={(e) => atualizarDespesa(despesa.id, 'descricao', e.target.value)}
                          placeholder="Ex: Aluguel, Luz, Internet..."
                          className="input text-sm"
                        />
                        <InputMoeda
                          valor={despesa.valor}
                          onChangeValor={(valor) => atualizarDespesa(despesa.id, 'valor', valor)}
                          className="input text-sm"
                          placeholder="R$ 0,00"
                        />
                      </div>
                      <button
                        onClick={() => removerDespesa(despesa.id)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={adicionarDespesa}
                  className="btn-secondary w-full mt-4 flex items-center justify-center gap-2"
                >
                  <Plus size={18} />
                  Adicionar despesa
                </button>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={etapaAnterior}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  <ArrowLeft size={18} />
                  Voltar
                </button>
                <button
                  onClick={() => proximaEtapa()}
                  className="btn-primary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  Continuar
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}
          {/* ETAPA 4: Cartões */}
          {etapaAtual === ETAPAS.CARTOES && (
            <div className="space-y-4">
              <div className="card !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center mb-6">
                  <div className="w-20 h-20 bg-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <CreditCard size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                    Você possui cartões de crédito?
                  </h2>
                  <p className="text-sm text-gray-500">
                    Escolha como deseja configurar seus cartões
                  </p>
                </div>
                {/* Lista de cartões já cadastrados */}
                {dados.cartoes.length > 0 && (
                  <div className="mb-4 space-y-2">
                    {dados.cartoes.map((cartao, idx) => (
                      <div key={idx} className="p-3 bg-gray-50 rounded-lg flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg" style={{ backgroundColor: cartao.cor }} />
                          <div>
                            <p className="font-semibold text-sm">{cartao.nome}</p>
                            <p className="text-xs text-gray-500">
                              Limite: {formatCurrency(cartao.limite_total)}
                            </p>
                          </div>
                        </div>
                        <CheckCircle2 size={20} className="text-green-500" />
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-3">
                  <button
                    onClick={() => setModalCartao(true)}
                    className="w-full p-4 border-2 border-gray-200 rounded-xl hover:border-marca hover:bg-gray-50 transition-all text-left"
                  >
                    <div className="flex items-center gap-3">
                      <Plus className="w-10 h-10 text-marca" />
                      <div>
                        <p className="font-semibold text-gray-900">Cadastrar manualmente</p>
                        <p className="text-sm text-gray-500">Informar limite, datas e detalhes</p>
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => {
                      const novosDados = { ...dados, cartoes_nao_utilizo: true }
                      setDados(novosDados)
                      proximaEtapa(novosDados)
                    }}
                    disabled={dados.cartoes.length > 0}
                    className="w-full p-4 border-2 border-gray-200 rounded-xl hover:border-gray-300 hover:bg-gray-50 transition-all text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-3">
                      <X className="w-10 h-10 text-gray-400" />
                      <div>
                        <p className="font-semibold text-gray-900">Não utilizo</p>
                        <p className="text-sm text-gray-500">Pular esta etapa</p>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={etapaAnterior}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  <ArrowLeft size={18} />
                  Voltar
                </button>
                {dados.cartoes.length > 0 && (
                  <button
                    onClick={() => proximaEtapa()}
                    className="btn-primary flex-1 flex items-center justify-center gap-2 !py-4"
                  >
                    Continuar
                    <ArrowRight size={18} />
                  </button>
                )}
              </div>
            </div>
          )}
          {/* ETAPA 5: Investimentos */}
          {etapaAtual === ETAPAS.INVESTIMENTOS && (
            <div className="space-y-4">
              <div className="card !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center mb-6">
                  <div className="w-20 h-20 bg-emerald-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <PiggyBank size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                    Você possui investimentos?
                  </h2>
                  <p className="text-sm text-gray-500">
                    Escolha como deseja configurar seus investimentos
                  </p>
                </div>
                {dados.investimentos.length > 0 && (
                  <div className="mb-4 space-y-2">
                    {dados.investimentos.map((item, idx) => (
                      <div key={item.id ?? idx} className="p-3 bg-gray-50 rounded-lg flex justify-between gap-2">
                        <span>{item.nome}</span>
                        <span>{formatCurrency(item.valor_atual)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-3">
                  <button
                    onClick={() => setModalInvestimento(true)}
                    className="w-full p-4 border-2 border-gray-200 rounded-xl hover:border-marca hover:bg-gray-50 transition-all text-left"
                  >
                    <div className="flex items-center gap-3">
                      <Plus className="w-10 h-10 text-marca" />
                      <div>
                        <p className="font-semibold text-gray-900">Cadastrar manualmente</p>
                        <p className="text-sm text-gray-500">Informar aplicações e valores</p>
                      </div>
                    </div>
                  </button>
                  <button type="button"
                    onClick={() => {
                      const novosDados = { ...dados, investimentos_nao_utilizo: true }
                      setDados(novosDados)
                      proximaEtapa(novosDados)
                    }}
                    disabled={dados.investimentos.length > 0}
                    className="w-full p-4 border-2 border-gray-200 rounded-xl hover:border-gray-300 hover:bg-gray-50 transition-all text-left"
                  >
                    <div className="flex items-center gap-3">
                      <X className="w-10 h-10 text-gray-400" />
                      <div>
                        <p className="font-semibold text-gray-900">Não utilizo</p>
                        <p className="text-sm text-gray-500">Pular esta etapa</p>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={etapaAnterior}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  <ArrowLeft size={18} />
                  Voltar
                </button>
                <button type="button" onClick={() => {
                  const novosDados = { ...dados, investimentos_nao_utilizo: dados.investimentos.length === 0 }
                  setDados(novosDados)
                  proximaEtapa(novosDados)
                }} className="btn-primary flex-1 flex items-center justify-center gap-2 !py-4">
                  {dados.investimentos.length === 0 ? 'Continuar sem investimentos' : 'Continuar'} <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}
          {/* ETAPA 6: Revisão */}
          {etapaAtual === ETAPAS.REVISAO && (
            <div className="space-y-4">
              <div className="card !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center mb-6">
                  <div className="w-20 h-20 bg-marca rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                    Revisão da configuração
                  </h2>
                  <p className="text-sm text-gray-500">
                    Confira os dados informados antes de concluir
                  </p>
                </div>
                <div className="space-y-4">
                  {/* Saldo */}
                  <div className="p-4 bg-gray-50 rounded-xl">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-500">Saldo bancário</p>
                        <p className="text-lg font-bold text-gray-900">
                          {dados.saldo ? formatCurrency(Number(dados.saldo)) : 'Não informado'}
                        </p>
                      </div>
                      <Wallet className="text-marca" />
                    </div>
                  </div>
                  {/* Receitas */}
                  <div className="p-4 bg-gray-50 rounded-xl">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-sm text-gray-500">Receitas cadastradas</p>
                        <p className="text-lg font-bold text-gray-900">
                          {dados.receitas.length} {dados.receitas.length === 1 ? 'receita' : 'receitas'}
                        </p>
                      </div>
                      <TrendingUp className="text-green-500" />
                    </div>
                    {dados.receitas.length > 0 && (
                      <div className="space-y-1 mt-3">
                        {dados.receitas.map(r => (
                          <div key={r.id} className="flex justify-between text-sm">
                            <span className="text-gray-600">{r.descricao}</span>
                            <span className="font-semibold text-green-600">
                              {formatCurrency(Number(r.valor))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {/* Despesas */}
                  <div className="p-4 bg-gray-50 rounded-xl">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-sm text-gray-500">Despesas cadastradas</p>
                        <p className="text-lg font-bold text-gray-900">
                          {dados.despesas.length} {dados.despesas.length === 1 ? 'despesa' : 'despesas'}
                        </p>
                      </div>
                      <TrendingDown className="text-red-500" />
                    </div>
                    {dados.despesas.length > 0 && (
                      <div className="space-y-1 mt-3">
                        {dados.despesas.map(d => (
                          <div key={d.id} className="flex justify-between text-sm">
                            <span className="text-gray-600">{d.descricao}</span>
                            <span className="font-semibold text-red-600">
                              {formatCurrency(Number(d.valor))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {/* Cartões */}
                  <div className="p-4 bg-gray-50 rounded-xl">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-500">Cartões de crédito</p>
                        <p className="text-lg font-bold text-gray-900">
                          {dados.cartoes_nao_utilizo ? 'Não utilizo' : `${dados.cartoes.length} cartões`}
                        </p>
                      </div>
                      <CreditCard className="text-indigo-500" />
                    </div>
                  </div>
                  {/* Investimentos */}
                  <div className="p-4 bg-gray-50 rounded-xl">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-500">Investimentos</p>
                        <p className="text-lg font-bold text-gray-900">
                          {dados.investimentos_nao_utilizo ? 'Não utilizo' : `${dados.investimentos.length} investimentos`}
                        </p>
                      </div>
                      <PiggyBank className="text-emerald-500" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={etapaAnterior}
                  disabled={salvando}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  <ArrowLeft size={18} />
                  Voltar
                </button>
                <button
                  onClick={concluirConfiguracao}
                  disabled={salvando}
                  className="btn-primary flex-1 flex items-center justify-center gap-2 !py-4"
                >
                  {salvando ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={18} />
                      Concluir configuração
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {/* Modal de cadastro de cartão */}
      {modalCartao && (
        <Modal
          aberto={modalCartao}
          onFechar={() => setModalCartao(false)}
          titulo="Cadastrar cartão de crédito"
        >
          <div className="space-y-4">
            <div>
              <label className="label">Nome do cartão</label>
              <input
                type="text"
                value={formCartao.nome}
                onChange={(e) => setFormCartao({ ...formCartao, nome: e.target.value })}
                className="input"
                placeholder="Ex: Bradesco Visa, Nubank"
                autoFocus
              />
            </div>
            <div>
              <label className="label">Limite total (R$)</label>
              <InputMoeda
                valor={formCartao.limite_total}
                onChangeValor={(valor) => setFormCartao({ ...formCartao, limite_total: valor })}
                className="input"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Dia de fechamento</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={formCartao.dia_fechamento}
                  onChange={(e) => setFormCartao({ ...formCartao, dia_fechamento: e.target.value })}
                  className="input"
                  placeholder="Ex: 20"
                />
              </div>
              <div>
                <label className="label">Dia de vencimento</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={formCartao.dia_vencimento}
                  onChange={(e) => setFormCartao({ ...formCartao, dia_vencimento: e.target.value })}
                  className="input"
                  placeholder="Ex: 28"
                />
              </div>
            </div>
            <div>
              <label className="label">Cor do cartão</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#22c55e'].map((cor) => (
                  <button
                    key={cor}
                    type="button"
                    onClick={() => setFormCartao({ ...formCartao, cor })}
                    className={`w-10 h-10 rounded-lg transition-transform ${
                      formCartao.cor === cor ? 'ring-2 ring-offset-2 ring-gray-900 scale-110' : ''
                    }`}
                    style={{ backgroundColor: cor }}
                  />
                ))}
              </div>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setModalCartao(false)}
                className="btn-secondary flex-1"
              >
                Cancelar
              </button>
              <button
                onClick={adicionarCartaoManual}
                className="btn-primary flex-1"
              >
                Adicionar
              </button>
            </div>
          </div>
        </Modal>
      )}
      {/* Modal de cadastro de investimento */}
      {modalInvestimento && (
        <Modal
          aberto={modalInvestimento}
          onFechar={() => setModalInvestimento(false)}
          titulo="Cadastrar investimento"
        >
          <div className="space-y-4">
            <div>
              <label className="label">Nome do investimento</label>
              <input
                type="text"
                value={formInvestimento.nome}
                onChange={(e) => setFormInvestimento({ ...formInvestimento, nome: e.target.value })}
                className="input"
                placeholder="Ex: Tesouro Selic, CDB, Ações..."
                autoFocus
              />
            </div>
            <div>
              <label className="label">Tipo</label>
              <select
                value={formInvestimento.tipo}
                onChange={(e) => setFormInvestimento({ ...formInvestimento, tipo: e.target.value })}
                className="input"
              >
                <option value="renda_fixa">Renda Fixa</option>
                <option value="renda_variavel">Renda Variável</option>
                <option value="fundo">Fundo de Investimento</option>
                <option value="previdencia">Previdência</option>
                <option value="cripto">Criptomoedas</option>
              </select>
            </div>
            <div>
              <label className="label">Valor atual (R$)</label>
              <InputMoeda
                valor={formInvestimento.valor_atual}
                onChangeValor={(valor) => setFormInvestimento({ ...formInvestimento, valor_atual: valor })}
                className="input"
              />
            </div>
            <div>
              <label className="label">Rentabilidade mensal (%) - Opcional</label>
              <input
                type="number"
                step="0.01"
                value={formInvestimento.rentabilidade_mes}
                onChange={(e) => setFormInvestimento({ ...formInvestimento, rentabilidade_mes: e.target.value })}
                className="input"
                placeholder="Ex: 1.5"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setModalInvestimento(false)}
                className="btn-secondary flex-1"
              >
                Cancelar
              </button>
              <button
                onClick={adicionarInvestimentoManual}
                className="btn-primary flex-1"
              >
                Adicionar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
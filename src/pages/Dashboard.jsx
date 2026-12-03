import ExperienciaMobile from '../components/ExperienciaMobile'
import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  TrendingUp, TrendingDown, CreditCard, Wallet, ArrowRight, ShoppingCart, Loader2, Sun, Plus, Pencil,
  CheckCircle2, Circle, Rocket, Eye, EyeOff, Check, CalendarClock, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, CalendarDays, PiggyBank, AlertTriangle, MessageCircle, BarChart2,
  Receipt, ReceiptText, Target, Bell, Moon, UtensilsCrossed, ShoppingBag, Zap, Info, X, MoreHorizontal, Sparkles, Upload, Camera, UserRound, Settings
} from 'lucide-react'
import { useProjecao } from '../hooks/useProjecao'
import { useReceitas } from '../hooks/useReceitas'
import { useDespesas } from '../hooks/useDespesas'
import { useCategorias } from '../hooks/useCategorias'
import { useCartoes } from '../hooks/useCartoes'
import { useComprasCartao } from '../hooks/useComprasCartao'
import { useConsultoriaInteresses } from '../hooks/useConsultoria'
import { useBeneficios } from '../hooks/useBeneficios'
import { useInvestimentos } from '../hooks/useInvestimentos'
import { supabase } from '../lib/supabase'
import { registrarLimiteDoDia } from '../lib/limiteNotificacao'
import SeletorAmbiente from '../components/SeletorAmbiente'
import { useAuth } from '../contexts/AuthContext'
import { useOcultarValores } from '../contexts/OcultarValoresContext'
import InputMoeda from '../components/InputMoeda'
import SeletorCategoriaModerno from '../components/SeletorCategoriaModerno'
import { formatCurrency, exibirMoeda, FORMAS_PAGAMENTO, hojeISO as hojeISOBrasil, hojeDateBrasil, isoLocal, dataNoMes, diasPlanejamento } from '../lib/utils'
import { classificarDespesa } from '../lib/classificarDespesa'
import { parcelaCompraNoMes, totalFaturaPendente } from '../lib/faturaCartao'
import Modal from '../components/Modal'
import ModalAnteciparPagamento from '../components/ModalAnteciparPagamento'
import HorizonteFinanceiro from '../components/HorizonteFinanceiro'
import { gerarHorizonte } from '../lib/horizonteFinanceiro'
import { progressoMeta } from '../lib/regrasFinanceiras'
import CalendarioFinanceiroHome from '../components/CalendarioFinanceiroHome'
import AtalhosHome from '../components/AtalhosHome'

import { useMetas } from '../hooks/useMetas'
import FotoPerfil from '../components/FotoPerfil'
import SeletorFotoPerfil from '../components/SeletorFotoPerfil'

// Chaves lidas em App.jsx (AreaAutenticada) para reabrir o onboarding e saber
// em qual etapa começar. Mesmas chaves usadas pela tela de Configurações.
const CHAVE_REFAZER = 'almeida_refazer_onboarding'
const CHAVE_ETAPA_ONBOARDING = 'almeida_onboarding_etapa'

// ─── Modal de Gasto rápido ────────────────────────────────────────────────────
// Categorias comuns de gasto do dia a dia — aparecem primeiro no seletor
// rápido (apenas ordenação visual; não cria, renomeia nem apaga categorias).
const CATEGORIAS_COMUNS = ['Alimentação', 'Transporte', 'Lazer', 'Mercado', 'Saúde', 'Serviços']

function FormGastoRapido({ onSalvar, onCancelar, carregando, onMaisOpcoes, erro, beneficios = [], dataInicial }) {
  const { categorias } = useCategorias('despesa')
  const { cartoes } = useCartoes()
  
  // Lembrar última forma de pagamento usada (localStorage)
  const getUltimaForma = () => {
    try {
      return localStorage.getItem('ultima_forma_pagamento') || ''
    } catch {
      return ''
    }
  }
  const salvarUltimaForma = (forma) => {
    try {
      localStorage.setItem('ultima_forma_pagamento', forma)
    } catch {}
  }
  
  const [form, setForm] = useState({
    descricao: '', valor: '', categoria_id: '', subcategoria_id: '',
    data: dataInicial || hojeISOBrasil(), 
    forma_pagamento: getUltimaForma(), // Lembra a última forma usada
    cartao_id: '', beneficio_id: '',
  })
  const [mostrarOpcoes, setMostrarOpcoes] = useState(false) // Oculta opções avançadas por padrão

  const formaSelecionada = FORMAS_PAGAMENTO.find(f => f.value === form.forma_pagamento)
  const nomeForma = String(formaSelecionada?.label || '').toLowerCase()
  const valorForma = String(form.forma_pagamento || '').toLowerCase()
  const ehCartaoCredito = valorForma === 'cartao_credito'
  const tipoBeneficio = ['vr', 'vale_refeicao', 'vale_refeição'].includes(valorForma)
    || nomeForma.includes('refeição') ? 'VR'
    : ['va', 'vale_alimentacao', 'vale_alimentação'].includes(valorForma)
      || nomeForma.includes('alimentação') && (nomeForma.includes('vale') || nomeForma.includes('cartão')) ? 'VA' : null
  const beneficiosCompativeis = beneficios.filter(b => String(b.tipo).toUpperCase() === tipoBeneficio)

  const categoriasOrdenadas = [...categorias].sort((a, b) => {
    const ia = CATEGORIAS_COMUNS.indexOf(a.nome)
    const ib = CATEGORIAS_COMUNS.indexOf(b.nome)
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.nome.localeCompare(b.nome)
  })

  function handleChange(e) {
    const { name, value } = e.target
    setForm(prev => ({
      ...prev, [name]: value,
      ...(name === 'categoria_id' ? { subcategoria_id: '' } : {}),
      ...(name === 'forma_pagamento' ? { cartao_id: '', beneficio_id: '' } : {}),
    }))
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (carregando) return
    const valorNum = Number(form.valor)
    if (!Number.isFinite(valorNum) || valorNum <= 0) return
    
    // Forma de pagamento agora é obrigatória (mas lembra a última)
    if (!form.forma_pagamento) return
    
    // Validações específicas apenas se a opção foi escolhida
    if (ehCartaoCredito && !form.cartao_id) return
    if (tipoBeneficio && !form.beneficio_id) return
    
    // Salvar forma para próximo uso
    salvarUltimaForma(form.forma_pagamento)
    
    const catSelecionada = categorias.find(c => c.id === form.categoria_id)
    const descricao = form.descricao.trim() || catSelecionada?.nome || 'Gasto'
    const tipo_despesa = classificarDespesa({ descricao, categoria: catSelecionada?.nome || '' })
    onSalvar({
      descricao, valor: valorNum,
      data: tipoBeneficio ? hojeISOBrasil() : form.data,
      recorrente: false,
      categoria_id: form.categoria_id || null,
      subcategoria_id: form.subcategoria_id || null,
      tipo_despesa,
      forma_pagamento: form.forma_pagamento,
      cartao_id: ehCartaoCredito ? form.cartao_id : null,
      beneficio_id: tipoBeneficio ? form.beneficio_id : null,
      tipo_beneficio: tipoBeneficio,
    }, catSelecionada?.nome || 'Sem categoria')
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {erro && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{erro}</p>}
      
      {/* VALOR - ÚNICO CAMPO REALMENTE OBRIGATÓRIO */}
      <div className="rounded-xl bg-gray-50 p-3 text-center">
        <label className="label">Quanto você gastou?</label>
        <InputMoeda valor={form.valor} onChangeValor={n => setForm(prev => ({ ...prev, valor: n }))}
          className="input text-2xl font-bold text-center py-3" prefixo={null} autoFocus />
      </div>
      
      {/* DESCRIÇÃO OPCIONAL - Sugerida pela categoria se escolhida */}
      <div>
        <label className="label">O que foi? <span className="text-gray-400 text-xs">(opcional)</span></label>
        <input name="descricao" value={form.descricao} onChange={handleChange}
          className="input" placeholder="Ex.: Almoço, mercado, Uber" />
      </div>
      
      {/* FORMA DE PAGAMENTO - SEMPRE VISÍVEL, lembra a última usada */}
      <div>
        <label className="label">Como você pagou?</label>
        <select name="forma_pagamento" value={form.forma_pagamento} onChange={handleChange} className="input" required>
          <option value="">Escolha a forma</option>
          {FORMAS_PAGAMENTO.map(f => <option key={f.value} value={f.value}>{f.icone} {f.label}</option>)}
        </select>
        {form.forma_pagamento && (
          <p className="text-xs text-gray-400 mt-1">Esta forma será lembrada para próximos gastos</p>
        )}
      </div>

      {/* CARTÃO - Aparece se escolheu cartão de crédito */}
      {ehCartaoCredito && (
        <div>
          <label className="label">Qual cartão?</label>
          {cartoes.length ? (
            <select name="cartao_id" value={form.cartao_id} onChange={handleChange} className="input" required>
              <option value="">Escolha o cartão</option>
              {cartoes.map(c => <option key={c.id} value={c.id}>{c.nome}{c.banco ? ` • ${c.banco}` : ''}</option>)}
            </select>
          ) : <p className="text-sm text-amber-600">Cadastre um cartão primeiro na aba Cartões.</p>}
        </div>
      )}
      
      {/* BENEFÍCIO - Aparece se escolheu VR/VA */}
      {tipoBeneficio && (
        <div>
          <label className="label">Qual benefício {tipoBeneficio}?</label>
          {beneficiosCompativeis.length ? (
            <select name="beneficio_id" value={form.beneficio_id} onChange={handleChange} className="input" required>
              <option value="">Escolha o benefício</option>
              {beneficiosCompativeis.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}
            </select>
          ) : <p className="text-sm text-amber-600">Nenhum benefício {tipoBeneficio} cadastrado.</p>}
        </div>
      )}
      
      {/* CATEGORIA OPCIONAL */}
      <div>
        <label className="label">Categoria <span className="text-gray-400 text-xs">(opcional)</span></label>
        <SeletorCategoriaModerno categorias={categoriasOrdenadas} value={form.categoria_id}
          onChange={categoria_id => setForm(prev => ({ ...prev, categoria_id, subcategoria_id: '' }))}
          subcategoriaValue={form.subcategoria_id}
          onSubcategoriaChange={subcategoria_id => setForm(prev => ({ ...prev, subcategoria_id }))} />
      </div>

      {/* BOTÃO "MAIS OPÇÕES" - Expande data */}
      {!mostrarOpcoes && (
        <button type="button" onClick={() => setMostrarOpcoes(true)}
          className="w-full text-center text-sm text-marca hover:text-marca/80 font-medium py-2">
          + Mais opções (mudar data)
        </button>
      )}

      {/* DATA - Só aparece se usuário pedir */}
      {mostrarOpcoes && (
        <div className="space-y-3 pt-2 border-t border-gray-200">
          <div>
            <label className="label">Quando foi?</label>
            <input name="data" type="date" value={tipoBeneficio ? hojeISOBrasil() : form.data}
              onChange={handleChange} disabled={!!tipoBeneficio} className="input" />
            <p className="text-xs text-gray-400 mt-1">Padrão: hoje</p>
          </div>
          
          <button type="button" onClick={() => setMostrarOpcoes(false)}
            className="w-full text-center text-sm text-gray-500 hover:text-gray-700 font-medium py-1">
            − Ocultar data
          </button>
        </div>
      )}

      {/* BOTÃO SALVAR - Requer valor E forma de pagamento */}
      <button type="submit" disabled={carregando || Number(form.valor) <= 0 || !form.forma_pagamento
        || (ehCartaoCredito && !form.cartao_id) || (tipoBeneficio && !form.beneficio_id)}
        className="btn-primary w-full flex items-center justify-center gap-2 py-3 text-base font-semibold">
        {carregando ? <><Loader2 size={16} className="animate-spin" /> Salvando...</> : '✓ Salvar gasto'}
      </button>
      
      <button type="button" onClick={onCancelar} 
        className="w-full text-center text-sm text-gray-500 hover:text-gray-700 py-2">
        Cancelar
      </button>
    </form>
  )
}

function SummaryCard({ title, value, icon: Icon, color, bgColor, subtitle, carregando }) {
  const { ocultar } = useOcultarValores()
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-500 min-w-0 truncate">{title}</span>
        <div className={`w-9 h-9 rounded-xl ${bgColor} flex items-center justify-center flex-shrink-0`}>
          <Icon size={18} className={color} />
        </div>
      </div>
      <div>
        {carregando ? (
          <div className="h-8 w-28 bg-gray-100 rounded-lg animate-pulse" />
        ) : (
          // Fonte menor em telas estreitas (2 colunas) para o valor não cortar;
          // volta ao tamanho atual a partir de sm. Quebra segura como fallback.
          <p className="text-xl sm:text-2xl font-bold text-gray-900 leading-tight break-words">
            {exibirMoeda(value, ocultar)}
          </p>
        )}
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
    </div>
  )
}

// ─── Limite diário dos benefícios na Home ────────────────────────────────────
// Mesma regra da aba Benefícios: saldo / dias até próxima recarga, ou limite manual.
// VR/VA independentes e separados do limite diário bancário.
function dataProximaRecargaBeneficio(b, agora = new Date()) {
  const dia = Number(b.recarga_dia)
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return null
  const a = agora.getFullYear(), m = agora.getMonth()
  for (let i = 0; i < 14; i++) {
    const mes = new Date(a, m + i, 1)
    const ultimo = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()
    const candidato = new Date(mes.getFullYear(), mes.getMonth(), Math.min(dia, ultimo), 12)
    if (candidato > new Date(a, m, agora.getDate(), 12)) return candidato
  }
  return null
}

function diasAteRecargaBeneficio(data, agora = new Date()) {
  if (!data) return null
  const origem = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate())
  const destino = Date.UTC(data.getFullYear(), data.getMonth(), data.getDate())
  return Math.max(1, Math.round((destino - origem) / 86400000))
}

function CardLimiteBeneficioHome({ b, titulo, Icone, saldo, proximaRecarga, ocultar, usuarioId, somenteLeitura, onGastoRapido }) {
  const [manual, setManual] = useState(null)
  const [editando, setEditando] = useState(false)
  const [valorEditado, setValorEditado] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [carregandoLimite, setCarregandoLimite] = useState(true)
  const [erroLimite, setErroLimite] = useState('')

  useEffect(() => {
    let ativo = true
    setManual(null)
    setCarregandoLimite(true)
    setErroLimite('')
    if (!usuarioId || !b?.id) { setCarregandoLimite(false); return }
    async function carregar() {
      const { data, error } = await supabase
        .from('beneficios_limites_diarios')
        .select('limite_manual')
        .eq('usuario_id', usuarioId)
        .eq('beneficio_id', b.id)
        .maybeSingle()
      if (!ativo) return
      if (error) {
        console.error('[Home] Erro ao carregar limite VR/VA:', error)
        setErroLimite('Não foi possível carregar o limite. Confira o SQL dos benefícios.')
      } else {
        setManual(data?.limite_manual == null ? null : Number(data.limite_manual))
      }
      setCarregandoLimite(false)
    }
    carregar()
    return () => { ativo = false }
  }, [usuarioId, b?.id])

  const prox = dataProximaRecargaBeneficio(b)
  const dias = diasAteRecargaBeneficio(prox)
  const automatico = dias ? Math.max(0, Number(saldo) || 0) / dias : null
  const personalizado = manual != null && Number(manual) > 0
  const limite = personalizado ? Number(manual) : automatico

  async function salvarLimite(e) {
    e.preventDefault()
    if (!usuarioId || somenteLeitura || salvando) return
    const valor = Number(valorEditado)
    if (!Number.isFinite(valor) || valor <= 0) {
      setErroLimite('Informe um limite maior que zero.')
      return
    }
    setSalvando(true)
    setErroLimite('')
    try {
      const { error } = await supabase.from('beneficios_limites_diarios').upsert({
        beneficio_id: b.id,
        usuario_id: usuarioId,
        limite_manual: valor,
        atualizado_em: new Date().toISOString(),
      }, { onConflict: 'beneficio_id' })
      if (error) throw error
      setManual(valor)
      setEditando(false)
    } catch (err) {
      setErroLimite(err.message || 'Não foi possível salvar o limite.')
    } finally {
      setSalvando(false)
    }
  }

  async function voltarAutomatico() {
    if (!usuarioId || somenteLeitura || salvando) return
    setSalvando(true)
    setErroLimite('')
    try {
      const { error } = await supabase.from('beneficios_limites_diarios')
        .delete().eq('beneficio_id', b.id).eq('usuario_id', usuarioId)
      if (error) throw error
      setManual(null)
      setEditando(false)
    } catch (err) {
      setErroLimite(err.message || 'Não foi possível voltar ao automático.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="rounded-xl bg-white border border-gray-200 px-3 py-3 min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Icone size={15} className="text-marca flex-shrink-0" />
          <span className="text-xs font-semibold text-gray-700 truncate">{titulo}</span>
        </div>
        {!somenteLeitura && (
          <button type="button" aria-label={`Editar limite diário ${b.tipo}`}
            onClick={() => { setEditando(v => !v); setValorEditado(personalizado ? String(manual) : ''); setErroLimite('') }}
            className="text-marca rounded-lg p-1 hover:bg-gray-100" title="Editar limite diário">
            <Pencil size={14} />
          </button>
        )}
      </div>
      <p className="text-[11px] text-gray-500">Saldo: <strong>{exibirMoeda(saldo, ocultar)}</strong></p>
      <div>
        <p className="text-[11px] text-gray-500">Limite diário {personalizado ? 'personalizado' : 'automático'}</p>
        <p className="text-lg sm:text-xl font-bold text-marca leading-tight break-words">
          {carregandoLimite ? 'Carregando...' : limite == null ? 'Não disponível' : exibirMoeda(limite, ocultar)}
          {!carregandoLimite && limite != null && <span className="text-xs font-normal text-gray-500"> /dia</span>}
        </p>
        <p className="text-[11px] text-gray-400 mt-1">
          {dias ? `${dias} dias até a próxima recarga` : 'Configure a data da recarga para cálculo automático'}
        </p>
      </div>
      {editando && !somenteLeitura && (
        <form onSubmit={salvarLimite} className="space-y-2 border-t border-gray-100 pt-2">
          <label className="text-xs font-medium text-gray-600 block">Meu limite por dia (R$)</label>
          <InputMoeda valor={valorEditado} onChangeValor={setValorEditado} className="input" />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={salvando} className="btn-primary text-xs px-3 py-2">
              {salvando ? 'Salvando...' : 'Salvar limite'}
            </button>
            <button type="button" disabled={salvando} onClick={voltarAutomatico}
              className="btn-secondary text-xs px-3 py-2">Automático</button>
          </div>
        </form>
      )}
      {!somenteLeitura && (
        <button type="button" onClick={onGastoRapido}
          className="w-full rounded-lg bg-marca-100 text-marca hover:opacity-80 py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5">
          <Plus size={14} /> Gasto rápido
        </button>
      )}
      {erroLimite && <p role="alert" className="text-xs text-red-600">{erroLimite}</p>}
    </div>
  )
}

// Gasto rápido específico do benefício, isolado do saldo bancário.
function FormGastoRapidoBeneficioHome({ beneficio, saldo, onSalvar, onCancelar, salvando, erro }) {
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const valorNum = Number(valor) || 0
  function enviar(e) {
    e.preventDefault()
    if (salvando || valorNum <= 0 || valorNum > saldo) return
    onSalvar({ beneficio_id: beneficio.id, valor: valorNum, descricao: descricao.trim() })
  }
  return (
    <form onSubmit={enviar} className="space-y-4">
      <p className="text-sm text-gray-600">{beneficio.nome} — saldo disponível: {formatCurrency(saldo)}</p>
      {erro && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg p-2">{erro}</p>}
      <div>
        <label className="label">Valor gasto</label>
        <InputMoeda valor={valor} onChangeValor={setValor} className="input" autoFocus />
      </div>
      <div>
        <label className="label">Descrição (opcional)</label>
        <input className="input" value={descricao} onChange={e => setDescricao(e.target.value)}
          placeholder={beneficio.tipo === 'VR' ? 'Ex.: Almoço' : 'Ex.: Mercado'} />
      </div>
      {valorNum > saldo && <p className="text-xs text-red-600">Saldo insuficiente no benefício.</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-secondary flex-1" disabled={salvando} onClick={onCancelar}>Cancelar</button>
        <button type="submit" className="btn-primary flex-1 flex items-center justify-center gap-2"
          disabled={salvando || valorNum <= 0 || valorNum > saldo}>
          {salvando ? <><Loader2 size={15} className="animate-spin" /> Salvando...</> : 'Confirmar gasto'}
        </button>
      </div>
    </form>
  )
}

// ─── Resumo da projeção: SÓ o card do próximo mês (versão compacta da Home) ───
// A tabela completa dos 12 meses foi movida para TabelaProjecao12Meses, exibida
// num modal via "Ver detalhes". Mesmos valores/cálculos — só a exibição mudou.
function ResumoProjecao({ projecao }) {
  // Próximo mês = índice 1 (índice 0 é o mês atual). Fallback para o atual se só houver 1.
  const proximo = projecao[1] || projecao[0]
  // "Disponível" agora considera a reserva de emergência: Receita − Compromissos − Reserva.
  const dispProx = proximo?.disponivel ?? 0
  const dispPositivo = dispProx >= 0

  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-xs font-medium text-gray-500">
          Resumo de <span className="capitalize font-semibold text-gray-700">{proximo?.mes}</span> (próximo mês)
        </p>
        {!dispPositivo && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded-full flex-shrink-0">
            <AlertTriangle size={12} /> Negativo
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
        <div className="min-w-0">
          <p className="text-xs text-gray-400">Receitas previstas</p>
          <p className="text-sm font-bold text-green-600 break-words">
            {(proximo?.receitas ?? 0) > 0 ? formatCurrency(proximo.receitas) : (
              <span className="text-gray-400 text-xs">Nenhuma</span>
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-gray-400">Compromissos previstos</p>
          <p className="text-sm font-bold text-red-500 break-words">
            {(proximo?.despesas ?? 0) > 0 ? formatCurrency(proximo.despesas) : (
              <span className="text-gray-400 text-xs">Nenhum</span>
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-gray-400">Reserva planejada</p>
          <p className="text-sm font-bold text-amber-600 break-words">
            {(proximo?.reserva ?? 0) > 0 ? formatCurrency(proximo.reserva) : (
              <span className="text-gray-400 text-xs">Nenhuma</span>
            )}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-gray-400">Disponível para gastar</p>
          <p className={`text-sm font-bold break-words ${dispPositivo ? 'text-blue-600' : 'text-red-600'}`}>
            {formatCurrency(dispProx)}
          </p>
        </div>
      </div>
      <p className={`text-sm font-semibold ${dispPositivo ? 'text-blue-600' : 'text-red-600'}`}>
        {dispPositivo
          ? `Você terá ${formatCurrency(dispProx)} livres após a reserva`
          : `Você ficará ${formatCurrency(Math.abs(dispProx))} no negativo após a reserva`}
      </p>
    </div>
  )
}

// (A tabela de 12 meses foi substituída pelo "Horizonte financeiro" — fluxo de
//  caixa diário — em src/components/HorizonteFinanceiro.jsx.)

// Cálculo do limite diário ("Você pode gastar por dia"). FONTE ÚNICA — usada
// pelo card "Quanto posso gastar?" e pela confirmação do gasto rápido, para
// nunca divergirem. Mesma fórmula de sempre: auto = (receita − reserva −
// compromissos)/dias; manual = valor fixo definido pelo usuário.
// Dias de consumo: inclui hoje, exclui o dia da próxima receita.
// Sem receita futura, inclui o último dia do mês.
function calcularLimiteDiario({ reservaPct, baseLivre, ...dados }) {
  return derivarResumoGastar({ ...dados, pct: reservaPct, saldoSeguroHoje: baseLivre }).limiteExibido
}

// Status do orçamento com base no % de comprometimento da renda (educativo, não alarmista) 
function statusOrcamento(receita, disponivel) {
  if (receita <= 0) return null
  const pctComprometido = (receita - disponivel) / receita
  if (disponivel < 0 || pctComprometido >= 1) {
    return { cor: '🔴', texto: 'Orçamento comprometido', classe: 'text-white' }
  }
  if (pctComprometido >= 0.8) {
    return { cor: '🟡', texto: 'Atenção aos gastos', classe: 'text-white' }
  }
  return { cor: '🟢', texto: 'Dentro do orçamento', classe: 'text-white' }
}

// ─── Card "Quanto posso gastar?" — modos Automático e Manual ──────────────────
const OPCOES_RESERVA = [0, 10, 15, 20, 25, 30]

// Deriva os valores de exibição do "Quanto posso gastar?" a partir das MESMAS
// entradas usadas no card detalhado — NÃO é um cálculo novo, apenas a mesma
// fórmula consolidada em um lugar, para o resumo compacto e o detalhado nunca
// divergirem. (auto = (base − reserva); manual = base; limite = disp/dias.)
function derivarResumoGastar({
  modo, receitaMes, compromissosMes, limiteManual, hoje,
  pct, saldoConfigurado, previsaoFimMes,
  saldoSeguroHoje = 0,
  dataProximaReceita = null,
}) {
  const dias = diasPlanejamento(hoje, dataProximaReceita)
  const ehManual = modo === 'manual'
  const pctSeguro = Math.min(100, Math.max(0, Number(pct) || 0))
  // O saldo seguro recebido do motor já desconta compromissos.
  // A reserva de planejamento diário incide sobre essa base livre, uma vez.
  const saldoSeguroNum = Number(saldoSeguroHoje) || 0
  const reserva = saldoConfigurado ? Math.round(Math.max(0, saldoSeguroNum) * pctSeguro) / 100 : 0
  const disponivelReal = saldoConfigurado
    ? Math.round((saldoSeguroNum - reserva) * 100) / 100 : 0

  const saldoSeguroAjustado = Math.max(0, disponivelReal)
  const baseLivre = saldoSeguroAjustado

  const disponivelAuto = baseLivre
  const disponivelMes = baseLivre

  const limiteAuto = saldoConfigurado && dias > 0
    ? Math.floor(Math.round(disponivelAuto * 100) / dias) / 100
    : 0

  const limiteManualNum = Number(limiteManual) || 0

  const limiteExibido = ehManual && saldoConfigurado
    ? Math.max(0, limiteManualNum)
    : limiteAuto

  const status = !saldoConfigurado ? null : disponivelReal < 0
    ? { cor: '🔴', texto: 'Saldo insuficiente no período', classe: 'text-white' }
    : disponivelReal === 0
      ? { cor: '🟡', texto: 'Sem saldo livre para gastos', classe: 'text-white' }
      : { cor: '🟢', texto: 'Saldo livre disponível no período', classe: 'text-white' }
  // Estado do orçamento pelo disponível REAL arredondado (evita "Faltam R$ 0,00"
  // por diferença de centavos): < 0 negativo, == 0 equilibrado, > 0 positivo.
  const estadoOrcamento = !saldoConfigurado
    ? null
    : disponivelReal < 0 ? 'negativo'
    : disponivelReal === 0 ? 'equilibrado'
    : 'positivo'
  const orcamentoNegativo = estadoOrcamento === 'negativo'

  const manualAcimaDoRecomendado =
    ehManual && limiteManualNum > limiteAuto

  return {
    dias,
    ehManual,
    reserva,
    saldoSeguroAjustado,
    disponivelReal,
    estadoOrcamento,
    baseLivre,
    disponivelAuto,
    disponivelMes,
    limiteAuto,
    limiteManualNum,
    limiteExibido,
    status,
    orcamentoNegativo,
    manualAcimaDoRecomendado,
  }
}// (O resumo compacto "Quanto posso gastar?" foi substituído: o essencial do mês
//  vive agora no card azul do limite diário e os detalhes no planejamento completo.)

function CardQuantoPossoGastar({
  carregando, modo, onTrocarModo,
  receitaMes, compromissosMes, limiteManual, onEditarLimite, hoje,
  reservaPercentual, onTrocarReserva,
  reservaAtual = 0, metaReserva = 0, onEditarReservaAtual,
  saldoConfigurado = false,
  previsaoFimMes = 0,
  saldoSeguroHoje = 0,
  saldoAtual = 0,
  dataProximaReceita = null,
  // Tema: passa o modo escuro para adaptar as cores ao tema global do usuário.
  modoEscuro = false,
}) {
  const { ocultar } = useOcultarValores()
  const [personalizando, setPersonalizando] = useState(false)
  const [pctCustom, setPctCustom] = useState('')
  // Usa a preferência efetivamente salva no perfil para não divergir da Home.
  const pctLocal = reservaPercentual != null ? Number(reservaPercentual) : 20
  const salvandoPct = useRef(false)
  const [salvandoReservaPct, setSalvandoReservaPct] = useState(false)
  const [erroSalvar, setErroSalvar] = useState(false)
  const [detalhesLimiteAberto, setDetalhesLimiteAberto] = useState(false)

  async function selecionarPct(valor) {
    if (salvandoPct.current) return
    salvandoPct.current = true
    setSalvandoReservaPct(true)
    setErroSalvar(false)
    try { await onTrocarReserva(valor) }
    catch { setErroSalvar(true) }
    finally { salvandoPct.current = false; setSalvandoReservaPct(false) }
  }

  if (carregando) {
    return (
      <div className="bg-marca-grad rounded-2xl p-5">
        <div className="flex items-center gap-2 text-white/90 mb-3">
          <Sun size={18} />
          <span className="text-sm font-medium">Quanto posso gastar?</span>
        </div>
        <div className="h-9 w-40 bg-black/20 rounded-lg animate-pulse" />
      </div>
    )
  }

  // Reserva de emergência (só afeta o modo automático). Usa o estado local
  // otimista para refletir o clique imediatamente. Padrão 20%.
  const pct = pctLocal
  // Deriva TODOS os valores pela MESMA função do resumo compacto (sem duplicar
  // fórmula). A reserva fica separada e só é descontada no modo automático.
  const {
    dias, ehManual, reserva, saldoSeguroAjustado, limiteAuto, limiteManualNum,
    disponivelMes, limiteExibido, status, orcamentoNegativo, manualAcimaDoRecomendado,
  } = derivarResumoGastar({
    modo,
    receitaMes,
    compromissosMes,
    limiteManual,
    hoje,
    pct,
    saldoConfigurado,
    previsaoFimMes,
    saldoSeguroHoje,
    dataProximaReceita,
  })

  function aplicarCustom(e) {
    e.preventDefault()
    const n = parseFloat(String(pctCustom).replace(',', '.'))
    if (!isNaN(n) && n >= 0 && n <= 100) {
      selecionarPct(n)
      setPersonalizando(false)
      setPctCustom('')
    }
  }

  // ── Paleta tema-responsiva ────────────────────────────────────────────────
  // Claro: fundo branco, textos escuros, destaques vinho.
  // Escuro: fundo vinho escuro, textos claros, destaques rosa-vinho.
  const p = modoEscuro ? {
    // Superfícies
    bg:        '#21121F',        // fundo do card principal
    panel:     '#2B171F',        // painéis internos
    panelHov:  '#3d1528',        // hover de painéis
    border:    '#502838',        // bordas gerais
    borderSub: 'rgba(80,40,56,0.5)', // bordas sutis
    // Textos
    txtPri:    '#FAF7F8',        // texto principal
    txtSec:    '#D4A8B6',        // texto secundário
    txtMuted:  'rgba(212,168,182,0.7)', // texto apagado
    // Destaques
    accent:    '#C4507A',        // vinho rosa escuro
    accentBg:  'rgba(196,80,122,0.18)', // fundo do destaque
    accentBorder: 'rgba(196,80,122,0.35)',
    // Botões de percentual
    btnPct:    'rgba(255,255,255,0.08)',
    btnPctHov: 'rgba(255,255,255,0.14)',
    btnPctAtv: 'rgba(255,255,255,0.92)',
    btnPctAtvTxt: '#801D39',
    // Barra de progresso
    barBg:     'rgba(0,0,0,0.35)',
    barFill:   '#C4507A',
    // Alertas
    alertWarn: 'rgba(250,204,21,0.12)',
    alertWarnTxt: '#FDE68A',
    alertWarnBorder: 'rgba(250,204,21,0.25)',
    alertErr:  'rgba(239,68,68,0.12)',
    alertErrTxt: '#FCA5A5',
    alertErrBorder: 'rgba(239,68,68,0.25)',
    alertOk:   'rgba(34,197,94,0.12)',
    alertOkTxt: '#86EFAC',
    alertOkBorder: 'rgba(34,197,94,0.25)',
  } : {
    // Superfícies
    bg:        '#FFFFFF',
    panel:     '#F8F3F2',        // vinho claríssimo
    panelHov:  '#FFF0F3',
    border:    '#E5BAC4',
    borderSub: 'rgba(229,186,196,0.6)',
    // Textos
    txtPri:    '#25141B',
    txtSec:    '#643F4F',
    txtMuted:  'rgba(100,63,79,0.7)',
    // Destaques
    accent:    '#801D39',
    accentBg:  'rgba(128,29,57,0.08)',
    accentBorder: 'rgba(128,29,57,0.20)',
    // Botões de percentual
    btnPct:    'rgba(128,29,57,0.06)',
    btnPctHov: 'rgba(128,29,57,0.12)',
    btnPctAtv: '#801D39',
    btnPctAtvTxt: '#FFFFFF',
    // Barra de progresso
    barBg:     'rgba(229,186,196,0.35)',
    barFill:   '#801D39',
    // Alertas
    alertWarn: '#FFFBEB',
    alertWarnTxt: '#92400E',
    alertWarnBorder: '#FDE68A',
    alertErr:  '#FEF2F2',
    alertErrTxt: '#991B1B',
    alertErrBorder: '#FECACA',
    alertOk:   '#F0FDF4',
    alertOkTxt: '#166534',
    alertOkBorder: '#BBF7D0',
  }

  // Helper: linha do demonstrativo financeiro
  const LinhaDemo = ({ label, valor, destaque, separador, positivo, negativo }) => (
    <div style={{ borderTop: separador ? `1px solid ${p.borderSub}` : 'none', paddingTop: separador ? 8 : 0 }}
      className="flex justify-between items-center gap-4">
      <span style={{ color: destaque ? p.txtPri : p.txtSec, fontWeight: destaque ? 600 : 400 }}
        className="text-xs sm:text-sm leading-snug">{label}</span>
      <strong style={{ color: negativo ? (modoEscuro ? '#FCA5A5' : '#991B1B') : positivo ? (modoEscuro ? '#86EFAC' : '#166534') : p.txtPri }}
        className="text-xs sm:text-sm tabular-nums text-right break-words min-w-0">{valor}</strong>
    </div>
  )

  return (
    <div className="planejamento-modal-conteudo rounded-2xl space-y-4 p-4 sm:p-5"
      style={{ background: p.bg, border: `1px solid ${p.border}` }}>

      {/* ── 1. Cabeçalho: título + alternador Auto/Manual ── */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Sun size={17} style={{ color: p.accent, flexShrink: 0 }} />
          <span style={{ color: p.txtPri }} className="text-sm font-semibold">Quanto posso gastar?</span>
        </div>
        {/* Alternador Automático / Manual */}
        <div className="flex rounded-lg p-0.5 text-xs font-semibold flex-shrink-0"
          style={{ background: p.panel, border: `1px solid ${p.border}` }}>
          <button onClick={() => onTrocarModo('auto')} type="button"
            style={!ehManual ? { background: p.accent, color: '#FFF' } : { color: p.txtSec }}
            className="px-3 py-1.5 rounded-md transition-colors">
            Automático
          </button>
          <button onClick={() => onTrocarModo('manual')} type="button"
            style={ehManual ? { background: p.accent, color: '#FFF' } : { color: p.txtSec }}
            className="px-3 py-1.5 rounded-md transition-colors">
            Manual
          </button>
        </div>
      </div>

      {/* ── 4. Destaques: limite diário + disponível ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Limite diário */}
        <div className="rounded-xl px-4 py-4"
          style={{ background: 'linear-gradient(135deg,#801D39,#420D1D)', border: `1px solid ${p.accentBorder}` }}>
          <p style={{ color: '#F5DCE5' }} className="text-xs font-medium mb-1">
            {ehManual ? 'Seu limite diário (manual)' : 'Limite diário recomendado'}
          </p>
          <p style={{ color: '#FFFFFF' }} className="text-3xl sm:text-4xl font-extrabold tabular-nums leading-tight break-words">
            {exibirMoeda(Math.max(0, limiteExibido), ocultar)}
            <span style={{ color: '#F5DCE5' }} className="text-sm font-normal"> /dia</span>
          </p>
          {!ehManual && dias > 0 && (
            <p style={{ color: '#F5DCE5' }} className="text-xs mt-1">{dias} {dias === 1 ? 'dia' : 'dias'} restantes</p>
          )}
        </div>
        {/* Disponível no período */}
        <div className="rounded-xl px-4 py-4"
          style={{ background: p.panel, border: `1px solid ${p.border}` }}>
          <p style={{ color: p.txtSec }} className="text-xs font-medium mb-1">{dataProximaReceita ? 'Disponível até a próxima receita' : 'Disponível até o fim do mês'}</p>
          <p style={{ color: disponivelMes > 0 ? p.txtPri : (modoEscuro ? '#FCA5A5' : '#991B1B') }}
            className="text-xl sm:text-2xl font-bold tabular-nums leading-tight break-words">
            {exibirMoeda(disponivelMes, ocultar)}
          </p>
          <p style={{ color: p.txtMuted }} className="text-xs mt-1">Saldo seguro após reserva</p>
        </div>
      </div>


      {/* ── 2. Reserva de emergência (modo automático) ── */}
      {!ehManual && (
        <div className="rounded-xl px-4 py-3 space-y-3"
          style={{ background: p.panel, border: `1px solid ${p.border}` }}>
          <div className="flex items-center justify-between gap-2">
            <p style={{ color: p.txtPri }} className="text-xs font-semibold flex items-center gap-1.5">
              <PiggyBank size={14} style={{ color: p.accent }} />
              Reserva planejada — {pct}%
            </p>
            <p style={{ color: p.accent }} className="text-sm font-bold tabular-nums">{exibirMoeda(reserva, ocultar)}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {OPCOES_RESERVA.map(op => (
              <button key={op} type="button" disabled={salvandoReservaPct} onClick={() => { selecionarPct(op); setPersonalizando(false) }}
                style={!personalizando && pct === op
                  ? { background: p.btnPctAtv, color: p.btnPctAtvTxt }
                  : { background: p.btnPct, color: p.txtSec }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">
                {op}%
              </button>
            ))}
            <button type="button" onClick={() => setPersonalizando(v => !v)}
              style={personalizando || !OPCOES_RESERVA.includes(pct)
                ? { background: p.btnPctAtv, color: p.btnPctAtvTxt }
                : { background: p.btnPct, color: p.txtSec }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors">
              Personalizado
            </button>
          </div>
          {personalizando && (
            <form onSubmit={aplicarCustom} className="flex gap-2">
              <input type="number" min="0" max="100" step="1" value={pctCustom}
                onChange={e => setPctCustom(e.target.value)}
                placeholder="Ex: 18" autoFocus
                style={{ background: p.bg, color: p.txtPri, border: `1px solid ${p.border}` }}
                className="flex-1 rounded-lg px-3 py-1.5 text-sm focus:outline-none" />
              <button type="submit" style={{ background: p.accent, color: '#FFF' }}
                className="text-xs font-semibold px-3 rounded-lg">Aplicar</button>
            </form>
          )}
          <p style={{ color: p.txtMuted }} className="text-xs">
            Percentual sobre o saldo livre após compromissos. Não é uma transferência automática.
          </p>
          {erroSalvar && (
            <p style={{ color: p.alertWarnTxt }} className="text-xs">
              Não foi possível salvar a preferência. Mantivemos o último percentual salvo.
            </p>
          )}
        </div>
      )}

      {/* ── 3. Demonstrativo financeiro ── */}
      <div className="rounded-xl px-4 py-3 space-y-2"
        style={{ background: p.panel, border: `1px solid ${p.border}` }}>
        <p style={{ color: p.txtSec }} className="text-[11px] font-semibold uppercase tracking-wide mb-2">
          Demonstrativo
        </p>
        <LinhaDemo label="Saldo atual" valor={exibirMoeda(saldoAtual, ocultar)} />
        <LinhaDemo
          label="Compromissos pendentes até a próxima receita"
          valor={`− ${exibirMoeda(Math.max(0, saldoAtual - (Number(saldoSeguroHoje) || 0)), ocultar)}`}
          negativo={saldoAtual > (Number(saldoSeguroHoje) || 0)}
        />
        <LinhaDemo
          label="Reserva planejada"
          valor={`− ${exibirMoeda(reserva, ocultar)}`}
          negativo={reserva > 0}
        />
        <LinhaDemo
          label="Saldo seguro disponível"
          valor={exibirMoeda(saldoSeguroAjustado, ocultar)}
          destaque separador
          positivo={saldoSeguroAjustado > 0}
          negativo={saldoSeguroAjustado <= 0 && saldoConfigurado}
        />
        {!dataProximaReceita && <p style={{ color: p.txtMuted }} className="text-xs pt-1">Sem receita futura cadastrada: até o fim do mês, incluindo hoje ({dias} dias).</p>}
        {dataProximaReceita && (
          <p style={{ color: p.txtMuted }} className="text-xs pt-1">
            Período: hoje até antes da receita de {new Date(dataProximaReceita + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} — {dias} {dias === 1 ? 'dia' : 'dias'}
          </p>
        )}
      </div>

      {/* ── 5. Explicação recolhível do cálculo ── */}
      <div className="rounded-xl overflow-hidden" style={{ border: `1px solid ${p.border}` }}>
        <button type="button" aria-expanded={detalhesLimiteAberto}
          onClick={() => setDetalhesLimiteAberto(v => !v)}
          style={{ background: p.panel, color: p.txtPri }}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold transition-colors">
          <span className="flex items-center gap-2">
            <Info size={15} style={{ color: p.accent }} />
            Entenda seu limite diário
          </span>
          <span style={{ color: p.txtSec }} className="text-base" aria-hidden="true">
            {detalhesLimiteAberto ? '−' : '+'}
          </span>
        </button>
        {detalhesLimiteAberto && (
          <div className="px-4 py-3 space-y-2" style={{ borderTop: `1px solid ${p.border}`, background: p.bg }}>
            <LinhaDemo label="Saldo atual informado" valor={exibirMoeda(saldoAtual, ocultar)} />
            <LinhaDemo
              label={`Base segura projetada (compromissos descontados)`}
              valor={exibirMoeda(Number(saldoSeguroHoje) || 0, ocultar)}
            />
            <LinhaDemo
              label={`Reserva planejada (${pct}% do saldo livre)`}
              valor={`− ${exibirMoeda(reserva, ocultar)}`}
            />
            <LinhaDemo
              label="Disponível após reserva"
              valor={exibirMoeda(disponivelMes, ocultar)}
              destaque separador
            />
            <LinhaDemo label="Dias no período" valor={`${dias}`} />
            <LinhaDemo
              label="Fórmula: disponível ÷ dias"
              valor={exibirMoeda(limiteAuto, ocultar)}
              destaque separador
            />
            {ehManual && (
              <p style={{ color: p.txtSec }} className="text-xs pt-1">
                Modo manual: seu limite de {exibirMoeda(limiteManualNum, ocultar)}/dia substitui o cálculo automático.
              </p>
            )}
            {dataProximaReceita ? (
              <p style={{ color: p.txtMuted }} className="text-xs">
                Próxima receita: {new Date(dataProximaReceita + 'T12:00:00').toLocaleDateString('pt-BR')}
              </p>
            ) : (
              <p style={{ color: p.txtMuted }} className="text-xs">
                Sem próxima receita cadastrada — usando fim do mês como referência.
              </p>
            )}
            <p style={{ color: p.txtMuted }} className="text-xs pt-1">
              Reserva já acumulada: <strong style={{ color: p.txtSec }}>{exibirMoeda(reservaAtual, ocultar)}</strong>
              {' '}— patrimônio separado, não entra no disponível para gastar.
            </p>
          </div>
        )}
      </div>

      {/* ── 6. Alertas financeiros ── */}
      {status && (() => {
        const ehOk = status.cor === '🟢'
        const ehAviso = status.cor === '🟡'
        const alerta = ehOk ? p.alertOk : ehAviso ? p.alertWarn : p.alertErr
        const alertaTxt = ehOk ? p.alertOkTxt : ehAviso ? p.alertWarnTxt : p.alertErrTxt
        const alertaBorder = ehOk ? p.alertOkBorder : ehAviso ? p.alertWarnBorder : p.alertErrBorder
        return (
          <div className="flex items-center gap-2.5 rounded-xl px-3 py-2.5"
            style={{ background: alerta, border: `1px solid ${alertaBorder}` }}>
            <span className="text-base flex-shrink-0">{status.cor}</span>
            <span style={{ color: alertaTxt }} className="text-sm font-medium">{status.texto}</span>
          </div>
        )
      })()}

      {orcamentoNegativo && (
        <div className="rounded-xl px-3 py-2.5 flex items-start gap-2"
          style={{ background: p.alertErr, border: `1px solid ${p.alertErrBorder}` }}>
          <AlertTriangle size={15} style={{ color: p.alertErrTxt, flexShrink: 0, marginTop: 1 }} />
          <p style={{ color: p.alertErrTxt }} className="text-xs">
            Os compromissos previstos superam o saldo seguro disponível. Verifique suas despesas e receitas.
          </p>
        </div>
      )}

      {ehManual && manualAcimaDoRecomendado && (
        <div className="rounded-xl px-3 py-2.5 flex items-start gap-2"
          style={{ background: p.alertWarn, border: `1px solid ${p.alertWarnBorder}` }}>
          <AlertTriangle size={15} style={{ color: p.alertWarnTxt, flexShrink: 0, marginTop: 1 }} />
          <p style={{ color: p.alertWarnTxt }} className="text-xs">
            Seu limite manual ({exibirMoeda(limiteManualNum, ocultar)}/dia) está acima do recomendado ({exibirMoeda(limiteAuto, ocultar)}/dia).
          </p>
        </div>
      )}

      {/* ── 7. Ações do modo manual ── */}
      {ehManual && (
        <div className="flex flex-wrap gap-2">
          <button aria-label="Editar" onClick={onEditarLimite} type="button"
            style={{ background: p.accent, color: '#FFF' }}
            className="flex items-center justify-center gap-2 text-sm font-semibold px-4 py-2.5 rounded-xl transition-colors">
            <Pencil size={14} /> {limiteManualNum > 0 ? 'Ajustar limite' : 'Definir limite'}
          </button>
          <button onClick={() => onTrocarModo('auto')} type="button"
            style={{ color: p.txtSec, background: p.panel, border: `1px solid ${p.border}` }}
            className="flex items-center justify-center gap-2 text-sm font-medium px-4 py-2.5 rounded-xl transition-colors">
            Usar cálculo automático
          </button>
        </div>
      )}

      {/* No modo automático: botão discreto para ir ao manual */}
      {!ehManual && (
        <button onClick={() => onTrocarModo('manual')} type="button"
          style={{ color: p.txtSec, background: p.panel, border: `1px solid ${p.border}` }}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg transition-colors">
          <Pencil size={12} /> Ajustar gasto diário manualmente
        </button>
      )}

      {/* ── 8. Reserva acumulada + meta + progresso ── */}
      {(() => {
        const temMeta = metaReserva > 0
        const pctMeta = temMeta ? Math.min(100, (reservaAtual / metaReserva) * 100) : 0
        const faltaAcumular = temMeta ? Math.max(0, metaReserva - reservaAtual) : 0
        const metaAtingida = temMeta && reservaAtual >= metaReserva
        return (
          <div className="rounded-xl px-4 py-3 space-y-2"
            style={{ borderTop: `1px solid ${p.borderSub}`, paddingTop: 16, marginTop: 4 }}>
            <div className="flex items-center justify-between gap-2">
              <p style={{ color: p.txtSec }} className="text-xs font-semibold flex items-center gap-1.5">
                <PiggyBank size={13} style={{ color: p.accent }} />
                Reserva acumulada
              </p>
              <button onClick={onEditarReservaAtual} type="button"
                style={{ color: p.accent, background: p.accentBg, border: `1px solid ${p.accentBorder}` }}
                className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg flex-shrink-0">
                <Pencil size={11} /> Editar
              </button>
            </div>
            <p style={{ color: p.txtPri }} className="text-xl font-bold tabular-nums">
              {exibirMoeda(reservaAtual, ocultar)}
              {temMeta && (
                <span style={{ color: p.txtSec }} className="text-xs font-normal ml-2">
                  de {exibirMoeda(metaReserva, ocultar)} meta
                </span>
              )}
            </p>
            {temMeta && (
              <>
                <div className="w-full rounded-full h-2 overflow-hidden" style={{ background: p.barBg }}>
                  <div className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pctMeta}%`, background: p.barFill }} />
                </div>
                <div className="flex items-center justify-between text-xs" style={{ color: p.txtSec }}>
                  <span>{pctMeta.toFixed(1).replace('.', ',')}% atingido</span>
                  {!metaAtingida && <span>Faltam {exibirMoeda(faltaAcumular, ocultar)}</span>}
                  {metaAtingida && <span style={{ color: modoEscuro ? '#86EFAC' : '#166534' }}>✓ Meta atingida</span>}
                </div>
                {!metaAtingida && receitaMes > 0 && (() => {
                  const aporteMensal = receitaMes * (pct / 100)
                  if (aporteMensal <= 0) return null
                  const mesesParaMeta = Math.ceil(faltaAcumular / aporteMensal)
                  const alvo = new Date()
                  alvo.setMonth(alvo.getMonth() + mesesParaMeta)
                  const mesAno = alvo.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
                  return (
                    <p style={{ color: p.txtMuted }} className="text-xs">
                      Se aportar {exibirMoeda(aporteMensal, ocultar)}/mês, meta em ~{mesesParaMeta} {mesesParaMeta === 1 ? 'mês' : 'meses'}
                      {' '}({mesAno}).
                    </p>
                  )
                })()}
              </>
            )}
          </div>
        )
      })()}
    </div>
  )
}

// ─── Modal para editar o limite diário manual ─────────────────────────────────
function ModalLimiteDiario({ aberto, onFechar, valorAtual, onSalvar, salvando }) {
  const [valor, setValor] = useState(0)

  useEffect(() => {
    if (aberto) setValor(Number(valorAtual) || 0)
  }, [aberto, valorAtual])

  function handleSubmit(e) {
    e.preventDefault()
    if (!valor || valor <= 0) return
    onSalvar(valor)
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Meu limite diário">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Quanto você quer poder gastar por dia?</label>
          <InputMoeda
            valor={valor}
            onChangeValor={setValor}
            className="input"
            autoFocus
          />
          <p className="text-xs text-gray-400 mt-1">
            Esse valor fica salvo e continua o mesmo nos próximos dias até você alterar.
          </p>
        </div>
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onFechar} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={salvando}
            className="btn-primary flex-1 flex items-center justify-center gap-2">
            {salvando ? <><Loader2 size={15} className="animate-spin" /> Salvando...</> : 'Salvar limite'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Modal para informar/atualizar o SALDO ATUAL (dinheiro disponível hoje) ───
function ModalSaldo({ aberto, onFechar, valorAtual, onSalvar, salvando }) {
  const [valor, setValor] = useState(0)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (aberto) { setValor(Number(valorAtual) || 0); setErro('') }
  }, [aberto, valorAtual])

  async function handleSubmit(e) {
    e.preventDefault()
    if (valor < 0) return
    setErro('')
    try {
      await onSalvar(valor)
    } catch (err) {
      setErro(err?.message || 'Não foi possível salvar o saldo. Tente novamente.')
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Saldo atual">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Quanto você tem disponível hoje?</label>
          <InputMoeda
            valor={valor}
            onChangeValor={setValor}
            className="input text-2xl font-bold text-center py-3"
            prefixo={null}
            autoFocus
          />
          <p className="text-xs text-gray-400 mt-1">
            Informe o dinheiro que você possui disponível para utilizar.
            Não inclua sua reserva de emergência.
          </p>
        </div>

        {erro && (
          <p className="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{erro}</p>
        )}
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onFechar} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={salvando}
            className="btn-primary flex-1 flex items-center justify-center gap-2">
            {salvando ? <><Loader2 size={15} className="animate-spin" /> Salvando...</> : 'Salvar saldo'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Modal para editar saldo disponível pela Home ─────────────────────────────
function ModalEditarSaldoHome({ aberto, onFechar, valorAtual, onSalvar, salvando }) {
  const [valor, setValor] = useState(0)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (aberto) { setValor(Number(valorAtual) || 0); setErro('') }
  }, [aberto, valorAtual])

  async function handleSubmit(e) {
    e.preventDefault()
    if (valor < 0) return
    setErro('')
    try {
      await onSalvar(valor)
    } catch (err) {
      setErro(err?.message || 'Não foi possível salvar o saldo.')
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Editar saldo disponível" tamanho="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Novo saldo</label>
          <InputMoeda
            valor={valor}
            onChangeValor={setValor}
            className="input text-xl font-bold text-center py-2.5"
            autoFocus
          />
          <p className="text-xs text-gray-500 mt-1.5">
            Atualize o saldo disponível atual.
          </p>
        </div>

        {erro && (
          <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{erro}</p>
        )}
        
        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={onFechar} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={salvando} className="btn-primary flex-1 flex items-center justify-center gap-2">
            {salvando ? <><Loader2 size={14} className="animate-spin" /> Salvando...</> : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Modal para configurar limite diário (automático ou manual) ────────────────
function ModalConfigurarLimiteHome({ aberto, onFechar, modoAtual, limiteAtual, onSalvar, salvando }) {
  const [modo, setModo] = useState('auto')
  const [limite, setLimite] = useState(0)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (aberto) {
      // Normaliza 'automatico' para 'auto' (compatibilidade)
      const modoNormalizado = modoAtual === 'automatico' ? 'auto' : (modoAtual || 'auto')
      setModo(modoNormalizado)
      setLimite(Number(limiteAtual) || 0)
      setErro('')
    }
  }, [aberto, modoAtual, limiteAtual])

  async function handleSubmit(e) {
    e.preventDefault()
    if (modo === 'manual' && limite <= 0) {
      setErro('Informe um limite diário válido.')
      return
    }
    setErro('')
    try {
      await onSalvar({ modo_limite: modo, limite_diario: modo === 'manual' ? limite : null })
    } catch (err) {
      setErro(err?.message || 'Não foi possível salvar a configuração.')
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Configurar limite diário" tamanho="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-3">
          <label className="flex items-start gap-3 p-3 border-2 rounded-xl cursor-pointer hover:bg-gray-50 transition-colors" style={{borderColor: modo === 'auto' ? '#801D39' : '#e5e7eb'}}>
            <input
              type="radio"
              name="modo"
              value="auto"
              checked={modo === 'auto'}
              onChange={(e) => setModo(e.target.value)}
              className="mt-0.5"
            />
            <div className="flex-1">
              <p className="font-semibold text-gray-900 text-sm">Automático</p>
              <p className="text-xs text-gray-500 mt-0.5">Calculado com base no saldo e compromissos</p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 border-2 rounded-xl cursor-pointer hover:bg-gray-50 transition-colors" style={{borderColor: modo === 'manual' ? '#801D39' : '#e5e7eb'}}>
            <input
              type="radio"
              name="modo"
              value="manual"
              checked={modo === 'manual'}
              onChange={(e) => setModo(e.target.value)}
              className="mt-0.5"
            />
            <div className="flex-1">
              <p className="font-semibold text-gray-900 text-sm">Manual</p>
              <p className="text-xs text-gray-500 mt-0.5">Defina um limite fixo por dia</p>
            </div>
          </label>
        </div>

        {modo === 'manual' && (
          <div>
            <label className="label">Limite diário</label>
            <InputMoeda
              valor={limite}
              onChangeValor={setLimite}
              className="input text-lg font-semibold text-center py-2"
              autoFocus
            />
          </div>
        )}

        {erro && (
          <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{erro}</p>
        )}
        
        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={onFechar} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={salvando} className="btn-primary flex-1 flex items-center justify-center gap-2">
            {salvando ? <><Loader2 size={14} className="animate-spin" /> Salvando...</> : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Modal para editar a reserva de emergência (valor atual + meta) ───────────
function ModalReservaAtual({ aberto, onFechar, valorAtual, metaAtual, onSalvar, salvando }) {
  const [valor, setValor] = useState(0)
  const [meta, setMeta] = useState(0)

  useEffect(() => {
    if (aberto) {
      setValor(Number(valorAtual) || 0)
      setMeta(Number(metaAtual) || 0)
    }
  }, [aberto, valorAtual, metaAtual])

  function handleSubmit(e) {
    e.preventDefault()
    // Ambos aceitam 0 e qualquer valor >= 0.
    onSalvar({ reserva_atual: Math.max(0, valor), meta_reserva: Math.max(0, meta) })
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Reserva de emergência">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Quanto você já tem guardado?</label>
          <InputMoeda valor={valor} onChangeValor={setValor} className="input" autoFocus />
        </div>
        <div>
          <label className="label">Meta da reserva <span className="text-gray-400">(objetivo total)</span></label>
          <InputMoeda valor={meta} onChangeValor={setMeta} className="input" />
          <p className="text-xs text-gray-400 mt-1">
            Esses valores são apenas um registro do seu patrimônio e do seu objetivo.
            Não são somados à renda nem ao disponível para gastar.
          </p>
        </div>
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onFechar} className="btn-secondary flex-1">Cancelar</button>
          <button type="submit" disabled={salvando}
            className="btn-primary flex-1 flex items-center justify-center gap-2">
            {salvando ? <><Loader2 size={15} className="animate-spin" /> Salvando...</> : 'Salvar reserva'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Card "Comece por aqui" (checklist de primeiro uso) ───────────────────────
// Versão compacta por padrão; o checklist completo expande ao tocar "Continuar".
function CardComecePorAqui({ itens, totalConcluidos, onIrPara, onContinuar, onDispensar }) {
  const total = itens.length
  const [expandido, setExpandido] = useState(false)

  // Resumo dos pendentes (labels curtos) para a visão compacta.
  const pendentes = itens.filter(i => !i.concluido)
  const resumoPendentes = pendentes
    .map(i => ({
      renda: 'renda',
      despesas: 'despesas recorrentes',
      parcelas: 'parcelamentos',
      reserva: 'reserva',
    }[i.chave] || i.label.toLowerCase()))
  // Junta com vírgulas e "e" antes do último.
  const textoFaltam = resumoPendentes.length === 1
    ? resumoPendentes[0]
    : resumoPendentes.slice(0, -1).join(', ') + ' e ' + resumoPendentes[resumoPendentes.length - 1]

  return (
    <div className={expandido ? 'card' : 'card !p-4'}>
      {/* Visão COMPACTA (faixa horizontal): título + pendências à esquerda,
          progresso e botão à direita no desktop; empilha no mobile. */}
      {!expandido ? (
        <div className="sm:flex sm:items-center sm:gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base font-semibold text-gray-900 flex items-center gap-2 min-w-0">
              <Rocket size={17} className="text-marca flex-shrink-0" />
              <span className="truncate">Complete sua configuração</span>
              <span className="text-xs font-medium text-gray-500 flex-shrink-0">· {totalConcluidos} de {total}</span>
              {onDispensar && (
                <button
                  type="button"
                  onClick={onDispensar}
                  aria-label="Dispensar"
                  className="ml-auto sm:hidden text-gray-400 hover:text-gray-600 flex-shrink-0"
                >
                  <X size={16} />
                </button>
              )}
            </h2>
            {pendentes.length > 0 && (
              <p className="text-xs sm:text-sm text-gray-500 mt-1 truncate">Faltam: {textoFaltam}</p>
            )}
          </div>
          <div className="flex items-center gap-2 mt-3 sm:mt-0 flex-shrink-0">
            <button
              onClick={() => setExpandido(true)}
              className="btn-primary w-full sm:w-auto flex items-center justify-center gap-2 sm:px-5"
            >
              Continuar <ArrowRight size={16} />
            </button>
            {onDispensar && (
              <button
                type="button"
                onClick={onDispensar}
                aria-label="Dispensar"
                className="hidden sm:inline-flex text-gray-400 hover:text-gray-600 flex-shrink-0 p-1"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>
      ) : (
      <>
      {/* Cabeçalho compacto */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2 min-w-0">
          <Rocket size={18} className="text-marca flex-shrink-0" />
          <span className="truncate">Complete sua configuração</span>
        </h2>
        <span className="text-xs font-medium text-gray-500 flex-shrink-0">
          {totalConcluidos} de {total} concluídos
        </span>
      </div>

      {/* Checklist completo — expande ao tocar "Continuar" */}
      {expandido && (
        <ul className="space-y-2 mt-3">
          {itens.map(item => (
            <li key={item.chave}>
              <button
                type="button"
                onClick={() => !item.concluido && onIrPara(item)}
                disabled={item.concluido}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                  item.concluido
                    ? 'border-green-100 bg-green-50 cursor-default'
                    : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'
                }`}
              >
                {item.concluido
                  ? <CheckCircle2 size={18} className="text-green-600 flex-shrink-0" />
                  : <Circle size={18} className="text-gray-300 flex-shrink-0" />}
                <span className={`text-sm flex-1 ${item.concluido ? 'text-gray-500' : 'text-gray-800 font-medium'}`}>
                  {item.label}
                </span>
                {!item.concluido && <ArrowRight size={15} className="text-gray-400 flex-shrink-0" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Ações (expandido) */}
      <div className="flex gap-3 mt-4">
        <button onClick={() => setExpandido(false)} className="btn-secondary flex-1">
          Recolher
        </button>
        <button onClick={onContinuar} className="btn-primary flex-1 flex items-center justify-center gap-2">
          Continuar configuração <ArrowRight size={16} />
        </button>
      </div>
      </>
      )}
    </div>
  )
}

// ─── Card destaque "Quanto posso gastar hoje?" (foco principal da Home) ───────
// Reaproveita o limite diário (calcularLimiteDiario) e os gastos reais de hoje.
// NÃO recalcula regra nova: limiteHoje e os demais valores vêm da MESMA fonte
// do card detalhado (derivarResumoGastar) — nada é somado/descontado de novo.
//
// Card PRINCIPAL e ÚNICO do limite diário (visual azul). Consolida tudo o que
// o usuário precisa ver sobre "quanto posso gastar hoje", sem repetir cards:
//   • Limite diário (limiteHoje) em destaque.
//   • Anel de progresso com o % do limite JÁ utilizado hoje.
//   • Gasto de HOJE e valor RESTANTE (disponível) de hoje.
//   • Lápis para editar o limite (abre o planejamento com Automático/Personalizado).
//   • Disponível no MÊS + status real do orçamento como apoio.
// Reaproveita os MESMOS cálculos (limiteHoje, gastosHoje, disponivelHoje,
// derivarResumoGastar) — nada é recalculado aqui.
function CardGastoHoje({
  carregando, limiteHoje, onVerCompleto, onEditarLimite,
  gastosHoje = 0, gastosCartaoHoje = 0, disponivelHoje = 0,
  modo, receitaMes, compromissosMes, limiteManual, hoje,
  reservaPercentual, saldoConfigurado = false, previsaoFimMes = 0,
  mostrarCheckin = false, jaFezCheckin = false, onNaoGasteiHoje,
  saldoAtual = 0,
  onEditarSaldo,
  mostrarSaldo = false,
  configIncompleta = false,
}) {
  const { ocultar } = useOcultarValores()
  if (carregando) {
    return (
      <div className="bg-marca-grad rounded-2xl p-5">
        <div className="h-4 w-48 bg-black/20 rounded animate-pulse" />
        <div className="h-10 w-40 bg-black/20 rounded-lg animate-pulse mt-3" />
      </div>
    )
  }

  // Disponível no mês + status — MESMA derivação do card detalhado (sem recalcular
  // regra).
  const pct = reservaPercentual != null ? Number(reservaPercentual) : 20
  const { disponivelMes, disponivelReal, estadoOrcamento, status, orcamentoNegativo } = derivarResumoGastar({
    modo, receitaMes, compromissosMes, limiteManual, hoje,
    pct, saldoConfigurado, previsaoFimMes,
  })
  // Pontinho de status (semântico) legível sobre o azul.
  const corStatus = status?.cor === '🔴' ? 'bg-red-300'
    : status?.cor === '🟡' ? 'bg-amber-300'
    : 'bg-green-300'

  // Sem base financeira (sem renda informada E sem saldo configurado): o limite
  // é R$ 0 e exibimos a orientação para cadastrar a renda. Cobre o estado após
  // "zerar dados" e contas recém-criadas.
  const semBaseFinanceira = (Number(receitaMes) || 0) <= 0 && !saldoConfigurado

  // Anel do limite diário: % JÁ utilizado hoje (satura em 100 no anel, mas o
  // rótulo pode passar de 100% quando estoura o limite).
  const temLimite = limiteHoje > 0
  const pctUsadoReal = temLimite ? (gastosHoje / limiteHoje) * 100 : 0
  const pctAnel = Math.min(100, Math.max(0, pctUsadoReal))
  const pctLabel = Math.min(100, Math.round(pctUsadoReal))
  const statusDiario = !temLimite
  ? null
  : pctUsadoReal >= 100
    ? { cor: '🔴', texto: 'Limite diário ultrapassado' }
    : pctUsadoReal >= 80
      ? { cor: '🟡', texto: 'Atenção aos gastos' }
      : { cor: '🟢', texto: 'Dentro do limite diário' }
  // Cor do anel: branco dentro do planejado; amarelo em atenção; vermelho ao estourar.
  const corAnel =
    pctUsadoReal > 100 ? '#fecaca'          // red-200
    : pctUsadoReal >= 80 ? '#fde68a'        // amber-200
    : 'rgba(255,255,255,0.95)'

  return (
    <div className="af-money-card h-full bg-marca-grad-dark rounded-2xl p-3 sm:p-4 lg:!py-3 lg:shadow-lg lg:shadow-black/5 text-white">
      {/* Versão MOBILE compacta: mesmos dados e ações, sem cálculos paralelos. */}
      <div className="sm:hidden">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/90 mb-2">
          <Wallet size={16} /> Meu dinheiro
        </div>
        <div className="grid grid-cols-2 gap-3 items-start">
          <div className="min-w-0 border-r border-white/20 pr-2">
            <p className="text-[11px] text-white/75">Saldo atual</p>
            <p className="text-xl font-extrabold tabular-nums tracking-tight leading-tight whitespace-nowrap">
              {mostrarSaldo ? exibirMoeda(saldoAtual, ocultar) : '—'}
            </p>
            {onEditarSaldo && mostrarSaldo && (
              <button type="button" onClick={onEditarSaldo} className="mt-1 inline-flex items-center gap-1 text-[11px] text-white/80">
                <Pencil size={11} /> Editar saldo
              </button>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-white/75">Limite para hoje</p>
            <div className="flex items-center gap-1">
              <p className="text-xl font-extrabold tabular-nums tracking-tight leading-tight whitespace-nowrap">
                {exibirMoeda(Math.max(0, limiteHoje), ocultar)}
              </p>
              {onEditarLimite && (
                <button type="button" onClick={onEditarLimite} aria-label="Editar limite diário" className="shrink-0 text-white/80">
                  <Pencil size={12} />
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-white/80">{temLimite ? `${pctLabel}% utilizado hoje` : 'Sem limite definido'}</p>
          </div>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/20" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctAnel}>
          <div className="h-full rounded-full" style={{ width: `${pctAnel}%`, backgroundColor: corAnel }} />
        </div>
      </div>

      {/* Desktop: resumo compacto, sem anel redundante quando o limite é zero.
          Os valores continuam vindo dos cálculos e props existentes. */}
      <div className="hidden sm:grid sm:grid-cols-2 items-start gap-3 lg:gap-5">
        {mostrarSaldo && (
          <div className="min-w-0 sm:border-r sm:border-white/20 sm:pr-4">
            <p className="text-xs font-semibold text-white/90 flex items-center gap-2"><Wallet size={15} /> Meu dinheiro</p>
            <p className="text-xs text-white/75 mt-1">Saldo atual</p>
            <p className="text-2xl sm:text-3xl font-extrabold tabular-nums leading-tight break-words">
              {exibirMoeda(saldoAtual, ocultar)}
            </p>
            {onEditarSaldo && (
              <button type="button" onClick={onEditarSaldo} className="inline-flex items-center gap-1 mt-1 text-xs text-white/85 hover:text-white">
                <Pencil size={12} /> Editar saldo
              </button>
            )}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-xs text-white/80">Limite para gastar hoje</p>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-2xl sm:text-3xl font-bold leading-tight tabular-nums break-words">
              {exibirMoeda(Math.max(0, limiteHoje), ocultar)}
            </p>
            {onEditarLimite && (
              <button type="button" onClick={onEditarLimite} aria-label="Editar limite diário" className="text-white/85 hover:text-white flex-shrink-0">
                <Pencil size={15} />
              </button>
            )}
          </div>
          <button type="button" onClick={onVerCompleto} disabled={!onVerCompleto}
            className="inline-flex items-start gap-1.5 mt-1 text-xs text-white/90 hover:text-white text-left disabled:cursor-default">
            {semBaseFinanceira ? (
              <>Cadastre sua renda para calcular seu limite diário</>
            ) : configIncompleta ? (
              <>Finalize sua configuração para melhorar a estimativa</>
            ) : estadoOrcamento === 'negativo' ? (
              <><AlertTriangle size={14} className="shrink-0 mt-px text-amber-200" /> Orçamento projetado comprometido. Ver detalhes</>
            ) : estadoOrcamento === 'equilibrado' ? (
              <>Sem margem adicional no planejamento. Ver detalhes</>
            ) : estadoOrcamento === 'positivo' ? (
              <>Disponível projetado: {exibirMoeda(disponivelReal, ocultar)}. Ver detalhes</>
            ) : (
              <>Consultar seu planejamento</>
            )}
          </button>
        </div>
      </div>

      {/* Gasto de hoje × restante */}
      <div className="grid grid-cols-2 gap-2 lg:gap-3 mt-2 sm:mt-3">
        <div className="bg-black/15 rounded-xl px-3 py-1.5 lg:px-4 lg:py-2 min-w-0">
          <p className="text-xs lg:text-sm text-white/70">Gasto de hoje</p>
          <p className="text-base sm:text-lg lg:text-xl font-bold leading-tight break-words">{exibirMoeda(gastosHoje, ocultar)}</p>
          {gastosCartaoHoje > 0 && (
            <p className="text-[11px] lg:text-xs text-white/70 flex items-center gap-1 mt-0.5">
              <CreditCard size={11} className="flex-shrink-0" />
              Cartão — {exibirMoeda(gastosCartaoHoje, ocultar)}
            </p>
          )}
        </div>
        <div className="bg-black/15 rounded-xl px-3 py-1.5 lg:px-4 lg:py-2 min-w-0">
          <p className="text-xs lg:text-sm text-white/70">Restante hoje</p>
          <p className={`text-base sm:text-lg lg:text-xl font-bold leading-tight break-words ${disponivelHoje < 0 ? 'text-red-200' : ''}`}>
            {exibirMoeda(Math.max(0, disponivelHoje), ocultar)}
          </p>
        </div>
      </div>

      {/* Aviso discreto: configuração incompleta (faltam dados-base como saldo,
          renda ou despesas recorrentes). O número exibido é uma ESTIMATIVA
          provisória — não um orçamento validado. Não altera nenhum cálculo. */}
      {!semBaseFinanceira && configIncompleta && (
        <div className="mt-2.5 flex items-start gap-2 bg-black/20 rounded-xl px-3 py-2">
          <Info size={14} className="flex-shrink-0 mt-0.5 text-white/80" />
          <p className="text-[11px] lg:text-xs text-white/80 leading-snug">
            <span className="font-semibold text-white">Estimativa provisória.</span>{' '}
            Finalize sua configuração para ver um cálculo mais preciso.
          </p>
        </div>
      )}

      {/* Rodapé do card: "Ver planejamento completo" + (quando aplicável) o
          check-in "Não gastei hoje" alinhado à direita. Mesma função de antes
          (onNaoGasteiHoje/jaFezCheckin), só reposicionado para dentro do card. */}
      {(onVerCompleto || mostrarCheckin) && (
        <div className="mt-2 flex items-center justify-between gap-3">
          {onVerCompleto ? (
            <button
              onClick={onVerCompleto}
              className="inline-flex items-center gap-1 text-xs sm:text-sm lg:text-base font-medium text-white/90 hover:text-white transition-colors"
            >
              Ver planejamento completo <ArrowRight size={14} />
            </button>
          ) : <span />}
          {mostrarCheckin && (
            <button aria-label="Confirmar"
              onClick={onNaoGasteiHoje}
              disabled={jaFezCheckin}
              className={`inline-flex items-center justify-center gap-1.5 font-medium text-xs lg:text-sm px-3 py-1.5 lg:px-4 lg:py-2 rounded-lg border transition-colors flex-shrink-0 ${
                jaFezCheckin
                  ? 'bg-white/10 text-white/50 border-transparent cursor-default'
                  : 'bg-white/10 text-white border-white/30 hover:bg-white/20'
              }`}
            >
              <Check size={14} /> {jaFezCheckin ? 'Dia sem gastos' : 'Não gastei hoje'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Card "Seu dia financeiro" ────────────────────────────────────────────────
// (O antigo "Seu dia financeiro" foi consolidado dentro do card azul do limite
//  diário — anel do % utilizado + gasto de hoje + restante vivem lá agora.)

// ─── Card "Próximos 7 dias" ───────────────────────────────────────────────────
// Compromissos previstos nos próximos 7 dias, a partir dos dados REAIS já
// carregados: despesas com vencimento no período (inclui recorrentes do mês,
// cuja "data" é o vencimento) + faturas de cartão cujo dia_vencimento cai no
// período (valor = fatura do mês do cartão, FONTE ÚNICA, sem duplicar com as
// despesas). Mostra o total e no máximo os 3 primeiros.
function CardProximos7Dias({ total, itens, onVerTodos }) {
  const { ocultar } = useOcultarValores()
  const tem = itens && itens.length > 0
  return (
    <div className="card">
      <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2 min-w-0">
        <CalendarClock size={18} className="text-marca flex-shrink-0" />
        <span className="truncate">Próximos 7 dias</span>
      </h2>

      {!tem ? (
        <p className="text-sm text-gray-500 mt-3">Nenhum compromisso previsto para os próximos 7 dias.</p>
      ) : (
        <>
          {/* Total apresentado de forma clara, não isolado no canto. */}
          <p className="text-sm text-gray-600 mt-1">
            <span className="font-semibold text-gray-900">{exibirMoeda(total, ocultar)}</span> em compromissos previstos
          </p>
          <ul className="mt-3 space-y-2">
            {itens.slice(0, 3).map(item => (
              <li key={item.id} className="flex items-center justify-between gap-3 bg-gray-50 rounded-xl px-3 py-2.5">
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${item.cor || 'bg-gray-300'}`} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{item.descricao}</p>
                    <p className="text-xs text-gray-500">{item.quando}</p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-gray-900 flex-shrink-0 whitespace-nowrap">
                  {exibirMoeda(item.valor, ocultar)}
                </span>
              </li>
            ))}
          </ul>
          {onVerTodos && (
            <button
              onClick={onVerTodos}
              className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-marca hover:text-marca/80"
            >
              Ver todos os compromissos <ArrowRight size={14} />
            </button>
          )}
        </>
      )}
    </div>
  )
}

// Resumo compacto da evolução da Home. Dados já fornecidos por useProjecao.
function EvolucaoFinanceiraHome({ projecao = [], ocultar }) {
  const [aberto, setAberto] = useState(false)
  const [verTodos, setVerTodos] = useState(false)
  const [mesAberto, setMesAberto] = useState(null)
  const meses = Array.isArray(projecao) ? projecao.slice(0, 12) : []
  const atual = meses[0]
  const numero = valor => Number.isFinite(Number(valor)) ? Number(valor) : 0
  // Resultado mensal: receitas menos despesas da projeção (não é saldo bancário).
  const resultado = m => numero(m?.receitas) - numero(m?.despesas)
  const resultadoAtual = atual ? resultado(atual) : null
  const itensVisiveis = verTodos ? meses : meses.slice(0, 4)

  return (
    <section className="af-dash-card min-w-0" aria-label="Evolução financeira">
      <button type="button" onClick={() => setAberto(v => !v)}
        aria-expanded={aberto} aria-controls="af-evolucao-home-detalhes"
        className="flex w-full items-start justify-between gap-3 text-left">
        <span className="flex min-w-0 items-start gap-3">
          <span className="af-dash-icon bg-emerald-50 text-emerald-700 rounded-xl mt-0.5"><TrendingUp size={19} /></span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-slate-900">Evolução financeira</span>
            <span className="block mt-1 text-xs text-slate-500">Resultado previsto do mês</span>
            <span className={`block mt-1 text-xl font-bold break-words ${resultadoAtual == null ? 'text-slate-500' : resultadoAtual < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              {resultadoAtual == null ? 'Sem projeção' : exibirMoeda(resultadoAtual, ocultar)}
            </span>
            <span className="block mt-1 text-xs text-slate-500">Receitas menos compromissos previstos</span>
          </span>
        </span>
        <span className="shrink-0 flex items-center gap-2 text-xs font-semibold text-marca pt-1">
          {aberto ? 'Fechar' : 'Ver detalhes'}
          {aberto ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </span>
      </button>
      {aberto && (
        <div id="af-evolucao-home-detalhes" className="mt-4 pt-4 border-t border-marca/15 space-y-3">
          {atual ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0 rounded-xl bg-emerald-50 p-3">
                <p className="text-xs text-emerald-800">Receitas previstas</p>
                <p className="mt-1 font-semibold text-sm text-emerald-800 break-words">
                  {numero(atual.receitas) > 0 ? exibirMoeda(numero(atual.receitas), ocultar) : (
                    <span className="text-emerald-700/50">Nenhuma</span>
                  )}
                </p>
              </div>
              <div className="min-w-0 rounded-xl bg-rose-50 p-3">
                <p className="text-xs text-rose-700">Despesas previstas</p>
                <p className="mt-1 font-semibold text-sm text-rose-700 break-words">
                  {numero(atual.despesas) > 0 ? exibirMoeda(numero(atual.despesas), ocultar) : (
                    <span className="text-rose-600/50">Nenhuma</span>
                  )}
                </p>
              </div>
            </div>
          ) : <p className="text-sm text-slate-500">Ainda não há dados de projeção.</p>}
          {itensVisiveis.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">Próximos períodos projetados</p>
              {itensVisiveis.map((m, i) => (
                <div key={`${m.mes || 'mes'}-${i}`} className="rounded-xl border border-slate-200 overflow-hidden">
                  <button type="button" onClick={() => setMesAberto(v => v === i ? null : i)}
                    aria-expanded={mesAberto === i}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left">
                    <span className="text-sm text-slate-700 capitalize truncate">{m.mes || `Mês ${i + 1}`}</span>
                    <span className={`ml-auto text-sm font-semibold break-words ${resultado(m) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {exibirMoeda(resultado(m), ocultar)}
                    </span>
                    {mesAberto === i ? <ChevronUp size={15} className="shrink-0 text-marca" /> : <ChevronDown size={15} className="shrink-0 text-marca" />}
                  </button>
                  {mesAberto === i && (
                    <div className="px-3 py-3 border-t border-slate-200 bg-slate-50 space-y-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span>Receitas previstas</span>
                        <strong className="text-emerald-700">
                          {numero(m.receitas) > 0 ? exibirMoeda(numero(m.receitas), ocultar) : '—'}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Despesas previstas</span>
                        <strong className="text-rose-600">
                          {numero(m.despesas) > 0 ? exibirMoeda(numero(m.despesas), ocultar) : '—'}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {meses.length > 4 && (
            <button type="button" onClick={() => setVerTodos(v => !v)} className="w-full py-2 text-xs font-semibold text-marca">
              {verTodos ? 'Mostrar menos' : `Ver todos os ${meses.length} meses`}
            </button>
          )}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">Estimativas, não histórico realizado.</span>
            <Link to="/projecao" className="shrink-0 text-xs font-semibold text-marca">Abrir projeção →</Link>
          </div>
        </div>
      )}
    </section>
  )
}

// Pinta o fundo do <body> com a cor da Home enquanto ela está aberta. Assim a
// área fora do conteúdo (margens laterais e espaço reservado ao menu inferior)
// tem a mesma cor, sem faixa clara no iPhone/PWA. Restaura ao sair da Home.
function FundoCorpoHome({ cor }) {
  useEffect(() => {
    const anterior = document.body.style.backgroundColor
    document.body.style.backgroundColor = cor
    return () => { document.body.style.backgroundColor = anterior }
  }, [cor])
  return null
}

export default function Dashboard() {
  const [abaMovimentacoes, setAbaMovimentacoes] = useState('transacoes');
  const [paginaAtalhos, setPaginaAtalhos] = useState(0)
  const atalhosMobileRef = useRef(null)
  const [diaSelecionadoHome, setDiaSelecionadoHome] = useState(null)
  const { perfil, atualizarPreferenciasLimite, somenteLeitura, usuario, idUsuarioLogado, corTema, recarregarPerfil } = useAuth()
  const { ocultar, alternar } = useOcultarValores()

  // ── Preferência independente do calendário (Configurações → Aparência dos calendários) ──
  const [preferenciaCalHome, setPreferenciaCalHome] = useState('claro')
  const [calDispositivoEscuro, setCalDispositivoEscuro] = useState(false)
  useEffect(() => {
    const chave = `almeida_calendario_estilo_${usuario?.id || 'anon'}`
    const sincronizar = () => {
      try {
        const v = localStorage.getItem(chave)
        setPreferenciaCalHome(['claro', 'escuro', 'automatico'].includes(v) ? v : 'claro')
      } catch { setPreferenciaCalHome('claro') }
    }
    sincronizar()
    window.addEventListener('almeida-calendario-estilo', sincronizar)
    window.addEventListener('storage', sincronizar)
    return () => {
      window.removeEventListener('almeida-calendario-estilo', sincronizar)
      window.removeEventListener('storage', sincronizar)
    }
  }, [usuario?.id])
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const atualizar = () => setCalDispositivoEscuro(mq.matches)
    atualizar()
    mq.addEventListener?.('change', atualizar)
    return () => mq.removeEventListener?.('change', atualizar)
  }, [])
  const calEscuro = preferenciaCalHome === 'escuro' ||
    (preferenciaCalHome === 'automatico' && calDispositivoEscuro)

  // ── Aparência dinâmica dia/noite (só o FUNDO do cabeçalho da Home) ──
  // Preferência por usuário no localStorage (padrão: ativada). Período pelo
  // relógio LOCAL do navegador: dia 06:00–17:59, noite 18:00–05:59. Atualiza ao
  // mudar a hora e ao voltar para a aba (visibilitychange).
  const chaveAparencia = `almeida_aparencia_dinamica_${usuario?.id || 'anon'}`
  const [aparenciaDinamica, setAparenciaDinamica] = useState(() => {
    try { return localStorage.getItem(chaveAparencia) !== '0' } catch { return true }
  })
  useEffect(() => {
    try { setAparenciaDinamica(localStorage.getItem(chaveAparencia) !== '0') } catch { /* ignora */ }
  }, [chaveAparencia])
  const calcPeriodoDiaNoite = () => {
    const h = new Date().getHours()
    return (h >= 6 && h < 18) ? 'dia' : 'noite'
  }
  const [periodoVisual, setPeriodoVisual] = useState(calcPeriodoDiaNoite)
  useEffect(() => {
    const atualizar = () => setPeriodoVisual(calcPeriodoDiaNoite())
    atualizar()
    const timer = setInterval(atualizar, 60 * 1000) // reavalia a cada minuto
    const aoVoltar = () => { if (!document.hidden) atualizar() }
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', atualizar)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', atualizar)
    }
  }, [])
  const ehNoite = aparenciaDinamica && periodoVisual === 'noite'
  const {
    resumoMes, projecao, carregando, receitas, despesas, parcelamentos, criarDespesa,
    // dados brutos para o Horizonte financeiro (fluxo de caixa diário)
    recorrentes, cartoes, comprasCartao, faturasInformadas, reservaPct,
    // antecipação reaproveitada no card "Próximos 7 dias"
    anteciparPagamento,
  } = useProjecao()
  // Fonte completa somente para o calendario; nao afeta useProjecao/orcamento.
  const { receitas: receitasCalendario, carregando: carregandoReceitasCalendario } = useReceitas()
  const { despesas: despesasCalendario, carregando: carregandoDespesasCalendario } = useDespesas()
  // Para gastos no cartão de crédito: grava em compras_cartao (entra na fatura,
  // não desconta do saldo à vista). Demais formas seguem em despesas.
  const { criar: criarCompraCartao } = useComprasCartao()
  // Consultoria — SOMENTE LEITURA aqui, para o card compacto da Home refletir o
  // estado (registrado ou não). O registro de interesse continua acontecendo na
  // página /consultoria (mesma fonte/hook, sem duplicar lógica).
  const { interesses: interessesConsultoria } = useConsultoriaInteresses()
  const jaRegistrouConsultoria = (interessesConsultoria?.length ?? 0) > 0
  // Benefícios (VR/VA) — dados reais do Supabase para os 2 cards compactos da
  // Home. Reutiliza o MESMO hook da aba Benefícios (sem duplicar lógica).
  const { beneficios, saldoDoBeneficio, proximaRecarga, registrarGastoRapido } = useBeneficios()
  const beneficioPorTipo = (tipo) => beneficios.find(b => b.tipo === tipo) || null
  // Patrimônio investido (card "Meu Patrimônio"). Reutiliza o hook da aba
  // Investimentos. NÃO entra no saldo/limite/receitas — é patrimônio separado.
  const { investimentos, patrimonioTotal, reservaVinculada } = useInvestimentos()
  // Metas do usuário — para o card de metas da sidebar (até 2 prioritárias)
  const { metas: metasUsuario } = useMetas()
  // Modo da reserva: 'vinculada' soma reserva_valor dos investimentos; 'manual'
  // usa perfis.reserva_atual (comportamento atual). Default manual.
  const reservaModo = perfil?.reserva_modo === 'vinculada' ? 'vinculada' : 'manual'
  // Mesmo mês controla calendário e resumo; projeção vem do motor existente.
  const [mesCalendarioHome, setMesCalendarioHome] = useState(() => {
    const hoje = new Date()
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1, 12)
  })
  const mesesAFrenteHome = (mesCalendarioHome.getFullYear() - new Date().getFullYear()) * 12
    + mesCalendarioHome.getMonth() - new Date().getMonth()
  const ehMesAtualHome = mesesAFrenteHome === 0
  const projecaoHome = mesesAFrenteHome >= 0 ? projecao?.[mesesAFrenteHome] : null
  const receitaResumoHome = ehMesAtualHome ? resumoMes.receitaTotal : projecaoHome?.receitas
  const despesaResumoHome = ehMesAtualHome ? resumoMes.despesaTotal : projecaoHome?.despesas
  const resultadoResumoHome = ehMesAtualHome ? resumoMes.sobraPrevista
    : (projecaoHome && Number(projecaoHome.receitas || 0) - Number(projecaoHome.despesas || 0))
  const valorResumoHome = valor => valor == null ? 'Sem projeção disponível' : exibirMoeda(valor, ocultar)
  const navigate = useNavigate()

  const [gastoRapidoBeneficio, setGastoRapidoBeneficio] = useState(null)
  const [salvandoGastoBeneficio, setSalvandoGastoBeneficio] = useState(false)
  const [erroGastoBeneficio, setErroGastoBeneficio] = useState('')
  async function salvarGastoBeneficio(dados) {
    if (salvandoGastoBeneficio || somenteLeitura) return
    setSalvandoGastoBeneficio(true)
    setErroGastoBeneficio('')
    try {
      await registrarGastoRapido(dados)
      setGastoRapidoBeneficio(null)
    } catch (err) {
      setErroGastoBeneficio(err?.message || 'Não foi possível registrar o gasto.')
    } finally {
      setSalvandoGastoBeneficio(false)
    }
  }
  const [dataGastoCalendario, setDataGastoCalendario] = useState(null)
  const [modalGasto, setModalGasto] = useState(false)
  const [salvandoGasto, setSalvandoGasto] = useState(false)
  const salvamentoGastoEmAndamento = useRef(false)
  const [erroGasto, setErroGasto] = useState('')
  const [confirmacaoGasto, setConfirmacaoGasto] = useState(null) // { msg, limite }
  const [modalLimite, setModalLimite] = useState(false)
  const [salvandoLimite, setSalvandoLimite] = useState(false)
  const [modalReservaAtual, setModalReservaAtual] = useState(false)
  const [salvandoReservaAtual, setSalvandoReservaAtual] = useState(false)
  const [modalSaldo, setModalSaldo] = useState(false)
  const [salvandoSaldo, setSalvandoSaldo] = useState(false)
  const [modalProjecao, setModalProjecao] = useState(false) // detalhes dos 12 meses
  const [modalPlanejamento, setModalPlanejamento] = useState(false) // "Quanto posso gastar?" completo

  const [modalNotificacoes, setModalNotificacoes] = useState(false) // central de notificações (sino)
  const [filtroNotificacoes, setFiltroNotificacoes] = useState('todas')
  const [notificacoesExpandidas, setNotificacoesExpandidas] = useState({ saldo: true })
  // "Lidas" persistidas em localStorage por usuário — sobrevive ao reload sem precisar de tabela no banco.
  const [notificacoesLidas, setNotificacoesLidas] = useState(() => {
    try {
      const chave = `almeida_notif_lidas_${usuario?.id || 'anon'}`
      const salvas = localStorage.getItem(chave)
      return salvas ? JSON.parse(salvas) : {}
    } catch { return {} }
  })
  function marcarLida(id, lida) {
    setNotificacoesLidas(prev => {
      const novo = { ...prev, [id]: lida }
      try {
        const chave = `almeida_notif_lidas_${usuario?.id || 'anon'}`
        localStorage.setItem(chave, JSON.stringify(novo))
      } catch {}
      return novo
    })
  }
  const [modalCalendario, setModalCalendario] = useState(false) // calendário financeiro (abre pela linha "Calendário")
  const [modalEditarFoto, setModalEditarFoto] = useState(false) // seletor de foto
  const [modalEditarSaldo, setModalEditarSaldo] = useState(false) // editar saldo disponível
  const [modalConfigurarLimite, setModalConfigurarLimite] = useState(false) // configurar limite diário
  const [salvandoSaldoHome, setSalvandoSaldoHome] = useState(false)
  const [salvandoLimiteHome, setSalvandoLimiteHome] = useState(false)
  // Cards móveis: fechados por padrão, cada um expande independentemente.
  const [cardsMobileAbertos, setCardsMobileAbertos] = useState({})
  const alternarCardMobile = (chave) => setCardsMobileAbertos(anterior => ({ ...anterior, [chave]: !anterior[chave] }))
  // Seções recolhíveis do desktop (Cartões, Metas, VR/VA, Evolução).
  // Inicialmente fechadas; o usuário expande ao clicar.
  const [secoesDesk, setSecoesDesk] = useState({})
  const toggleSecao = (id) => setSecoesDesk(p => ({ ...p, [id]: !p[id] }))
  // Antecipação de pagamento a partir do card "Próximos 7 dias".
  const [despesaAntecipar, setDespesaAntecipar] = useState(null)
  const [antecipandoHome, setAntecipandoHome] = useState(false)

  // Atalho do botão "+" (menu inferior mobile): ?novo=gasto|reserva abre o
  // modal JÁ existente desta página. Depois limpa o parâmetro da URL.
  // Atalhos da Home que abrem modais JÁ existentes desta página.
  function abrirModalAtalho(tipo) {
    if (tipo === 'calendario') { setDiaSelecionadoHome(null); setModalCalendario(true) }
    else if (tipo === 'gasto' && !somenteLeitura) { setDataGastoCalendario(null); setModalGasto(true) }
    else if (tipo === 'planejamento') setModalPlanejamento(true)
  }

  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const novo = searchParams.get('novo')
    if (novo === 'gasto') { setModalGasto(true); searchParams.delete('novo'); setSearchParams(searchParams, { replace: true }) }
    else if (novo === 'reserva') { setModalReservaAtual(true); searchParams.delete('novo'); setSearchParams(searchParams, { replace: true }) }
  }, [searchParams, setSearchParams])

  // "Hoje" ancorado no fuso de Brasília (meio-dia local) — usado em dias
  // restantes do mês, competência do cartão e no "hoje" dos cálculos do dia.
  const hoje = hojeDateBrasil()
  // Saudação automática pelo horário de BRASÍLIA (independe do fuso do aparelho).
  // 05–11: Bom dia | 12–17: Boa tarde | 18–04: Boa noite.
  const horaBrasilia = parseInt(
    new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' })
      .format(new Date()), 10) % 24  // normaliza eventual "24" para 0
  const periodo = horaBrasilia >= 5 && horaBrasilia < 12 ? 'Bom dia'
    : horaBrasilia >= 12 && horaBrasilia < 18 ? 'Boa tarde'
    : 'Boa noite'
  const primeiroNome = perfil?.nome ? perfil.nome.split(' ')[0] : ''
  const saudacao = primeiroNome ? `${periodo}, ${primeiroNome}` : periodo
  // Data de HOJE por extenso (pt-BR), SEMPRE no fuso de Brasília e independente
  // do mês selecionado no Dashboard. Ex.: "terça-feira, 06 de outubro de 2026"
  // (a 1ª letra vira maiúscula pelo CSS "capitalize" no parágrafo).
  const dataHojeExtenso = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date())

  // Aviso de projeção zerada: há dados mas nenhum é recorrente
  const temReceitas = receitas.length > 0
  const temReceitasRecorrentes = receitas.some(r => r.recorrente)
  const temDespesas = despesas.length > 0
  const temDespesasRecorrentes = despesas.some(d => d.recorrente)
  const mostrarAvisoProjecao = !carregando && (
    (temReceitas && !temReceitasRecorrentes) ||
    (temDespesas && !temDespesasRecorrentes)
  )

  // ─── Checklist "Comece por aqui" (primeiro uso) ───
  // Cada item apenas VERIFICA dados que já existem e aponta para o fluxo atual.
  // Não há cadastro novo aqui — reutiliza as telas/rotas existentes.
  const temParcelamentos = (parcelamentos?.length ?? 0) > 0
  // Reserva "concluída": o usuário RESPONDEU a etapa (marcador reserva_configurada,
  // válido inclusive para R$ 0,00 informado conscientemente) OU — retrocompat para
  // contas antigas, antes do marcador existir — já tem valor/meta de reserva.
  const temReserva =
    perfil?.reserva_configurada === true ||
    (Number(perfil?.reserva_atual) || 0) > 0 ||
    (Number(perfil?.meta_reserva) || 0) > 0
  // Ordem: 1) Saldo atual, 2) Receitas, 3) Despesas, 4) Reserva.
  const onboardingItens = [
    { chave: 'saldo',       label: 'Saldo atual',                  to: '/',         concluido: resumoMes.saldoConfigurado },
    { chave: 'renda',       label: 'Receitas futuras',             to: '/receitas', concluido: temReceitas },
    { chave: 'despesas',    label: 'Despesas e contas',            to: '/despesas', concluido: temDespesasRecorrentes },
    { chave: 'reserva',     label: 'Reserva de emergência',        to: '/',         concluido: temReserva },
  ]
  const totalConcluidos = onboardingItens.filter(i => i.concluido).length
  const dataProximaReceita = resumoMes.dataProximaReceita
  const primeiroPendente = onboardingItens.find(i => !i.concluido)
  // Dispensa do card (persistida no perfil, não em localStorage). Enquanto a
  // coluna não existir no banco, o estado local (dispensadoLocal) segura a
  // dispensa na sessão e a gravação falha em silêncio (fallback).
  const [dispensadoLocal, setDispensadoLocal] = useState(false)
  const comeceDispensado = perfil?.comece_por_aqui_dispensado === true || dispensadoLocal
  
  // CORREÇÃO: Banner some quando onboarding_concluido = true OU tudo configurado
  const onboardingConcluido = perfil?.onboarding_concluido === true
  const mostrarComecePorAqui = !carregando && !onboardingConcluido && totalConcluidos < onboardingItens.length && !comeceDispensado

  async function handleDispensarComece() {
    setDispensadoLocal(true) // some imediatamente (otimista)
    try {
      await atualizarPreferenciasLimite({ comece_por_aqui_dispensado: true })
    } catch {
      // Coluna ausente ou falha de rede: mantém dispensado só nesta sessão.
    }
  }

  // ─── "Quanto posso gastar?" ───
  // Compromissos do mês = despesas + parcelas + faturas de cartão, SEM duplicar.
  // resumoMes.sobraPrevista = receita − compromissos (já consolidado no useProjecao).
  // Então: compromissosMes = receita − sobraPrevista. A reserva é aplicada no card.
  const receitaMes = resumoMes.receitaTotal
  const compromissosMes = receitaMes - resumoMes.sobraPrevista
  const limiteManual = perfil?.limite_diario ?? null
  const modoLimite = perfil?.modo_limite === 'manual' ? 'manual' : 'auto' // padrão: automático
  const reservaPercentual = perfil?.reserva_percentual ?? 20 // padrão 20%
  // Valor JÁ guardado como reserva (patrimônio). NÃO entra em renda/disponível.
  const reservaAtual = Number(perfil?.reserva_atual) || 0
  // Meta TOTAL da reserva (objetivo). Também apenas informativa.
  const metaReserva = Number(perfil?.meta_reserva) || 0
  // ─── Saldo atual real (derivado no useProjecao) ───
  const saldoConfigurado = resumoMes.saldoConfigurado
  const saldoDisponivelAgora = resumoMes.saldoDisponivelAgora
  // Calendário: usa o mesmo motor de fluxo de caixa do Horizonte Financeiro.
  // Os valores são projetados a partir do saldo atual, sem alterar registros.
  const horizonteCalendario = useMemo(() => {
    if (carregando || carregandoReceitasCalendario || carregandoDespesasCalendario || !resumoMes.saldoConfigurado) return []
    return gerarHorizonte({
      receitas: receitasCalendario, despesas: despesasCalendario, recorrentes, parcelamentos,
      cartoes, comprasCartao, faturasInformadas,
      saldoInicial: Number(saldoDisponivelAgora) || 0,
      reservaPct,
      meses: 12,
    })
  }, [
    carregando, carregandoReceitasCalendario, carregandoDespesasCalendario, resumoMes.saldoConfigurado, saldoDisponivelAgora,
    receitasCalendario, despesasCalendario, recorrentes, parcelamentos,
    cartoes, comprasCartao, faturasInformadas, reservaPct,
  ])
  const previsaoFimMes = resumoMes.previsaoFimMes
  const saldoSeguroHoje = resumoMes.saldoSeguroHoje ?? 0
 const compromissosFuturosMes = resumoMes.compromissosFuturosMes
const carregandoLimite = carregando
  // ─── "Quanto posso gastar hoje?" (card destaque) ───
  const hojeISO = hojeISOBrasil() // 'YYYY-MM-DD' no fuso de Brasília
  // Limite diário de hoje — MESMA fonte do card detalhado (calcularLimiteDiario).
 const limiteHoje = calcularLimiteDiario({
  receitaMes,
  compromissosMes,
  reservaPct: reservaPercentual,
  modo: modoLimite,
  limiteManual,
  hoje,
  // calcularLimiteDiario já deduz a reserva: não subtrair aqui novamente.
  baseLivre: Number(saldoSeguroHoje) || 0,
  saldoConfigurado,
  dataProximaReceita,
})
  // Gastos de HOJE (à vista): despesas não-recorrentes com data de hoje.
  // Usa os dados já em memória — mesmo padrão do saldo disponível.
  const gastosAvistaHoje = despesas
    .filter(d => d.data === hojeISO && !d.recorrente)
    .reduce((acc, d) => acc + (Number(d.valor) || 0), 0)

  // Gastos de HOJE no CARTÃO DE CRÉDITO: compras lançadas em compras_cartao com
  // data_compra = hoje. IMPORTANTE (sem duplicidade e por competência):
  //  - usamos SOMENTE o valor da PARCELA do mês atual (parcelaCompraNoMes), não
  //    o valor total. Assim, uma compra de R$1.200 em 12x entra como ~R$100 hoje,
  //    e não R$1.200. À vista entra pelo valor cheio.
  //  - isto é apenas o reflexo em "Gastos de hoje"/"Disponível hoje". A compra
  //    continua projetada na fatura/orçamento do mês pela MESMA fonte única
  //    (faturasNoMes/totalFaturaComOverride), que já evita a dupla contagem
  //    entre compra e fatura. Não tocamos no saldo bancário (saldo_base).
  const anoHojeNum = hoje.getFullYear()
  const mesHojeNum = hoje.getMonth() + 1
  const gastosCartaoHoje = (comprasCartao || [])
    .filter(c => c.data_compra === hojeISO)
    .reduce((acc, c) => {
      const cartao = (cartoes || []).find(ct => ct.id === c.cartao_id)
      if (!cartao) return acc
      const p = parcelaCompraNoMes(c, cartao.dia_fechamento, anoHojeNum, mesHojeNum)
      return acc + (p ? p.valor : 0)
    }, 0)

  // Total exibido em "Gastos de hoje" = à vista + cartão de crédito de hoje.
  const gastosDeHoje = gastosAvistaHoje + gastosCartaoHoje
  const disponivelHoje = limiteHoje - gastosDeHoje

  // Notificação da manhã: publica o MESMO valor exibido no card "Disponível
  // hoje". Só com cálculo completo, nunca no modo consultoria.
  const limiteNotificacaoPronto = !carregando && saldoConfigurado && !somenteLeitura && !!idUsuarioLogado
  useEffect(() => {
    if (!limiteNotificacaoPronto) return
    registrarLimiteDoDia(supabase, {
      uid: idUsuarioLogado, dia: hojeISO,
      limite: Math.max(0, disponivelHoje),
      previsaoNegativa: Number(previsaoFimMes) < 0,
    }).catch(() => {})
  }, [limiteNotificacaoPronto, idUsuarioLogado, hojeISO, disponivelHoje, previsaoFimMes])

  // Check-in "Não gastei hoje": registro LOCAL por data (não cria despesa).
  const CHAVE_CHECKIN = 'almeida_checkin_sem_gasto'
  const [checkinData, setCheckinData] = useState(() => {
    try { return localStorage.getItem(CHAVE_CHECKIN) || '' } catch { return '' }
  })
  const jaFezCheckin = checkinData === hojeISO
  function marcarNaoGasteiHoje() {
    try { localStorage.setItem(CHAVE_CHECKIN, hojeISO) } catch { /* ignora */ }
    setCheckinData(hojeISO)
    setConfirmacaoGasto({
      msg: '✓ Dia sem gastos registrado. Continue assim!',
      limite: Math.max(0, limiteHoje),
    })
  }

  // ─── Próximos vencimentos ───
  // Despesas com data futura próxima (amanhã até +7 dias), dentro do que já foi
  // carregado do mês. Rótulo "Vence amanhã" / "Vence em X dias" / data.
  // ─── "Próximos 7 dias" (card da Home) ───
  // Compromissos previstos nos próximos 7 dias a partir dos dados REAIS, SEM
  // duplicar. Duas fontes complementares, que não se sobrepõem:
  //   (1) despesas com vencimento (data) em [hoje+1 .. hoje+7] — inclui as
  //       recorrentes do mês (a "data" é o vencimento). Despesas pagas via
  //       cartão de crédito NÃO entram em "despesas", então não há sobreposição
  //       com a fatura abaixo.
  //   (2) faturas de cartão: para cada cartão, se o dia_vencimento cair no
  //       período, uma linha com o SALDO PENDENTE da fatura do mês (fonte única
  //       totalFaturaPendente — desconta pagamentos já registrados).
  const proximos7Dias = (() => {
    const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
    const limiteDias = 7
    const rotuloQuando = (diffDias) =>
      diffDias === 1 ? 'Amanhã' : `Em ${diffDias} dias`

    // (1) Despesas por vencimento
    const deDespesas = (despesas || [])
      .map(d => {
        if (!d.data || d.pago_em) return null
        const dt = new Date(d.data + 'T12:00:00')
        const dataDia = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate())
        const diffDias = Math.round((dataDia - base) / 86400000)
        if (diffDias < 1 || diffDias > limiteDias) return null
        return {
          id: `desp-${d.id}`,
          descricao: d.descricao || 'Despesa',
          valor: Number(d.valor) || 0,
          diffDias,
          quando: rotuloQuando(diffDias),
          dataVencimento: dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }),
          tipoLancamento: 'Despesa',
          cor: 'bg-red-400',
          // Despesa à vista é antecipável: carrega o registro cru para o modal.
          antecipavel: true,
          despesa: d,
        }
      })
      .filter(Boolean)

    // (2) Faturas de cartão por dia_vencimento dentro do período
    const deFaturas = (cartoes || [])
      .map(c => {
        const diaVenc = Number(c.dia_vencimento)
        if (!(diaVenc >= 1 && diaVenc <= 31)) return null
        // Próxima ocorrência do dia de vencimento a partir de amanhã.
        let venc = dataNoMes(base.getFullYear(), base.getMonth(), diaVenc)
        if (venc <= base) venc = dataNoMes(base.getFullYear(), base.getMonth() + 1, diaVenc)
        const diffDias = Math.round((venc - base) / 86400000)
        if (diffDias < 1 || diffDias > limiteDias) return null
        const comprasDoCartao = (comprasCartao || []).filter(cp => cp.cartao_id === c.id)
        const parcelamentosDoCartao = (parcelamentos || []).filter(p => p.cartao_id === c.id)
        // Fatura referente à competência do mês de vencimento.
        const total = totalFaturaPendente(
          comprasDoCartao, parcelamentosDoCartao, faturasInformadas,
          c.id, c.dia_fechamento, venc.getFullYear(), venc.getMonth() + 1
        )
        if (total <= 0) return null
        return {
          id: `fat-${c.id}`,
          descricao: `Cartão de crédito${c.nome ? ` — ${c.nome}` : ''}`,
          valor: total,
          diffDias,
          quando: rotuloQuando(diffDias),
          dataVencimento: venc.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }),
          tipoLancamento: 'Fatura',
          cor: 'bg-blue-400',
        }
      })
      .filter(Boolean)

    return [...deDespesas, ...deFaturas].sort((a, b) => a.diffDias - b.diffDias)
  })()
  const totalProximos7 = proximos7Dias.reduce((acc, i) => acc + (Number(i.valor) || 0), 0)

  // ─── Últimas transações (Home) ───
  // 3 lançamentos mais recentes: une receitas + despesas JÁ carregadas (sem
  // nova consulta), normaliza para { tipo, descricao, valor, data } e ordena da
  // data mais recente para a mais antiga. Rótulo "quando" em dd/mm.
  const ultimasTransacoes = (() => {
    const norm = (arr, tipo) => (arr || []).map(x => ({
      id: `${tipo}-${x.id}`,
      tipo,
      descricao: x.descricao || (tipo === 'receita' ? 'Receita' : 'Despesa'),
      valor: Number(x.valor) || 0,
      data: x.data || '',
    }))
    const fmtQuando = (iso) => {
      if (!iso) return ''
      const [a, m, d] = iso.split('-')
      return d && m ? `${d}/${m}` : iso
    }
    return [...norm(receitas, 'receita'), ...norm(despesas, 'despesa')]
      .filter(t => t.data)
      .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
      .slice(0, 3)
      .map(t => ({ ...t, quando: fmtQuando(t.data) }))
  })()

  // ─── Handler do Gasto rápido ───
  async function handleSalvarGasto(dados, categoriaNome) {
    // Ref impede dois inserts mesmo em cliques feitos antes do próximo render.
    if (salvamentoGastoEmAndamento.current) return
    salvamentoGastoEmAndamento.current = true
    setSalvandoGasto(true)
    setErroGasto('')
    try {
      // Guarda-chuva: sem sessão/escrita (ou em modo consultoria somente leitura)
      // o insert falharia de forma silenciosa. Dá um erro claro em vez disso.
      if (somenteLeitura) {
        throw new Error('Modo consultoria é somente leitura — não é possível registrar gastos.')
      }
      if (!idUsuarioLogado) {
        throw new Error('Sessão expirada. Entre novamente para registrar o gasto.')
      }
      const valorGasto = Number(dados.valor)
      if (!Number.isFinite(valorGasto) || valorGasto <= 0) {
        throw new Error('Informe um valor maior que zero.')
      }
      if (dados.forma_pagamento === 'cartao_credito' && !dados.cartao_id) {
        throw new Error('Selecione o cartão de crédito para registrar esta compra.')
      }
      // Benefícios são movimentos separados: nunca lançá-los em despesas bancárias.
      if (dados.tipo_beneficio) {
        const beneficio = beneficios.find(b => String(b.id) === String(dados.beneficio_id))
        if (!beneficio || String(beneficio.tipo).toUpperCase() !== dados.tipo_beneficio) {
          throw new Error('Selecione um benefício VR/VA válido.')
        }
        await registrarGastoRapido({
          beneficio_id: dados.beneficio_id,
          valor: valorGasto,
          descricao: dados.descricao,
        })
        setModalGasto(false)
        setConfirmacaoGasto({
          msg: `✓ ${formatCurrency(valorGasto)} descontado do ${dados.tipo_beneficio}`,
          limite: Math.max(0, limiteHoje),
        })
        return
      }
      const noCartaoCredito = dados.forma_pagamento === 'cartao_credito' 

      if (noCartaoCredito) {
        // ── Gasto no CARTÃO DE CRÉDITO ──
        // Grava como compra à vista (1x) em compras_cartao. A fatura é projetada
        // pela regra de fechamento (faturaCartao). NÃO entra em "despesas", logo
        // NÃO desconta do saldo disponível agora — evita lançamento duplicado.
        await criarCompraCartao({
          cartao_id: dados.cartao_id,
          descricao: dados.descricao,
          valor_total: valorGasto,
          data_compra: dados.data, // hoje
          numero_parcelas: 1,
          categoria_id: dados.categoria_id || null,
          subcategoria_id: dados.subcategoria_id || null,
        })
        // Sucesso: fecha o modal e mostra o banner de confirmação na Home
        // (feedback visível + modal não fica "preso" aberto).
        setModalGasto(false)
        setConfirmacaoGasto({
          msg: `✓ ${formatCurrency(valorGasto)} lançado na fatura do cartão`,
          limite: Math.max(0, limiteHoje),
        })
        return
      }

      // ── Demais formas (Pix, dinheiro, débito, boleto, etc.) ──
      // Fluxo atual: grava em despesas (à vista, hoje) e desconta do saldo.
      // Remove campos que não são colunas de "despesas".
      const { cartao_id, beneficio_id, tipo_beneficio, ...despesa } = dados
      await criarDespesa(despesa)   // atualiza o estado interno → indicadores recalculam
      // Sucesso: fecha o modal e mostra o banner de confirmação na Home.
      setModalGasto(false)
      setConfirmacaoGasto({
        msg: `✓ ${formatCurrency(valorGasto)} registrado em ${categoriaNome}`,
        limite: Math.max(0, disponivelHoje - valorGasto),
      })
    } catch (err) {
      // Mostra o MOTIVO real do Supabase (coluna/constraint/RLS) em vez de uma
      // mensagem genérica, para o erro deixar de ser silencioso. Log no console
      // ajuda no diagnóstico; a UI exibe o texto do erro quando houver.
      console.error('[gasto rápido] falha ao salvar:', err)
      const motivo = err?.message || err?.hint || err?.details
      setErroGasto(motivo ? `Erro ao salvar o gasto: ${motivo}` : 'Erro ao salvar o gasto. Tente novamente.')
    } finally {
      salvamentoGastoEmAndamento.current = false
      setSalvandoGasto(false)
    }
  }

  // Lançamento iniciado pelo calendário: reutiliza o fluxo de criação da Home.
  // Receitas e compras parceladas usam as telas próprias, sem gravação paralela.
  function adicionarPeloCalendario({ tipo, data }) {
    if (somenteLeitura) return
    setModalCalendario(false)
    if (tipo === 'despesa') {
      setDataGastoCalendario(data)
      setErroGasto('')
      setModalGasto(true)
      return
    }
    if (tipo === 'receita') {
      navigate(`/receitas?novo=1&data=${encodeURIComponent(data)}`)
      return
    }
    if (tipo === 'cartao') {
      navigate(`/cartoes?novo=1&data=${encodeURIComponent(data)}`)
    }
  }

  // Abre o cadastro COMPLETO de despesas (todos os campos avançados já existentes).
  function handleMaisOpcoes() {
    setModalGasto(false)
    navigate('/despesas?novo=1')
  }

  // ─── Antecipar pagamento a partir do card "Próximos 7 dias" (Home) ───
  // Reaproveita anteciparPagamento (mesma instância de useDespesas do
  // useProjecao), então os indicadores da Home recalculam sozinhos. Não cria
  // nova despesa nem duplica: apenas marca pago_em (ver useProjecao).
  async function handleConfirmarAntecipacaoHome({ pago_em, forma_pagamento }) {
    if (!despesaAntecipar) return
    setAntecipandoHome(true)
    try {
      await anteciparPagamento(despesaAntecipar.id, { pago_em, forma_pagamento })
      setDespesaAntecipar(null)
    } catch {
      // mantém o modal aberto; o usuário pode tentar de novo
    } finally {
      setAntecipandoHome(false)
    }
  }

  // A confirmação do gasto rápido some sozinha após alguns segundos.
  useEffect(() => {
    if (!confirmacaoGasto) return
    const t = setTimeout(() => setConfirmacaoGasto(null), 5000)
    return () => clearTimeout(t)
  }, [confirmacaoGasto])

  // ─── Handlers do limite / modo / reserva ───
  async function handleTrocarModo(novoModo) {
    try {
      await atualizarPreferenciasLimite({ modo_limite: novoModo })
    } catch {
      // silencioso para não quebrar o layout
    }
  }

  async function handleTrocarReserva(pct) {
    // Propaga o erro para o card tratar (ex: coluna ausente no banco).
    // A UI já atualiza de forma otimista no próprio card.
    await atualizarPreferenciasLimite({ reserva_percentual: pct })
  }

  async function handleSalvarLimite(valor) {
    setSalvandoLimite(true)
    setErroGasto('')
    try {
      // Salvar um limite manual também fixa o modo em "manual"
      await atualizarPreferenciasLimite({ limite_diario: valor, modo_limite: 'manual' })
      setModalLimite(false)
    } catch {
      // Mostra o erro (em vez de falhar em silêncio): o motivo mais provável é
      // o banco ainda não ter as colunas limite_diario / modo_limite.
      setModalLimite(false)
      setErroGasto('Não foi possível salvar seu gasto diário. Verifique se o banco tem as colunas "limite_diario" e "modo_limite".')
    } finally {
      setSalvandoLimite(false)
    }
  }

  // Salva o saldo atual informado pelo usuário. Grava o valor E a data de hoje
  // como novo marco (reconciliação), evitando reaplicar histórico anterior.
  async function handleSalvarSaldo(valor) {
    setSalvandoSaldo(true)
    try {
      await atualizarPreferenciasLimite({
        saldo_base: valor,
        saldo_base_data: hojeISOBrasil(),
      })
      setModalSaldo(false) // fecha só em caso de sucesso
    } catch (err) {
      // Relança para o ModalSaldo exibir a mensagem (ex.: coluna ausente).
      throw err
    } finally {
      setSalvandoSaldo(false)
    }
  }

  // Salva saldo disponível pela Home (reutiliza a mesma lógica)
  async function handleSalvarSaldoHome(valor) {
    setSalvandoSaldoHome(true)
    try {
      await atualizarPreferenciasLimite({
        saldo_base: valor,
        saldo_base_data: hojeISOBrasil(),
      })
      setModalEditarSaldo(false)
    } catch (err) {
      throw err
    } finally {
      setSalvandoSaldoHome(false)
    }
  }

  // Salva preferências de limite diário (modo automático ou manual)
  async function handleSalvarLimiteHome({ modo_limite, limite_diario }) {
    setSalvandoLimiteHome(true)
    try {
      await atualizarPreferenciasLimite({ modo_limite, limite_diario })
      setModalConfigurarLimite(false)
    } catch (err) {
      throw err
    } finally {
      setSalvandoLimiteHome(false)
    }
  }

  // Salva o valor JÁ guardado e a META da reserva (ambos patrimônio/objetivo).
  // Não afetam nenhum cálculo financeiro — são apenas informativos.
  async function handleSalvarReservaAtual({ reserva_atual, meta_reserva }) {
    setSalvandoReservaAtual(true)
    try {
      await atualizarPreferenciasLimite({ reserva_atual, meta_reserva })
      setModalReservaAtual(false)
    } catch {
      // mantém o modal aberto; erro silencioso para não quebrar o layout
    } finally {
      setSalvandoReservaAtual(false)
    }
  }

  // Reabre o onboarding (mesmo fluxo do 1º acesso) na etapa pendente escolhida.
  // Não cria dados novos: grava a flag que o AreaAutenticada (App.jsx) observa e
  // abre o <Onboarding/> — e informa em qual etapa começar. Reutiliza o mesmo
  // mecanismo de "Refazer configuração" das Configurações, sem duplicar lógica.
  function continuarConfiguracao(chave) {
    try {
      localStorage.setItem(CHAVE_REFAZER, '1')
      if (chave) localStorage.setItem(CHAVE_ETAPA_ONBOARDING, chave)
      else localStorage.removeItem(CHAVE_ETAPA_ONBOARDING)
    } catch { /* ignora indisponibilidade do localStorage */ }
    // Dispara o 'storage' manualmente nesta mesma aba (o evento nativo só chega
    // em OUTRAS abas) para o AreaAutenticada reagir imediatamente.
    try { window.dispatchEvent(new Event('almeida-refazer-onboarding')) } catch { /* ignora */ }
    navigate('/')
  }

  // ─── Resumo do Horizonte Financeiro (reaproveita o MESMO motor do Horizonte,
  // gerarHorizonte — sem cálculo paralelo). Deriva: saldo atual, saldo no fim do
  // mês, saldo no próximo mês e a 1ª data (nos próximos 30 dias) em que o saldo
  // projetado fica negativo, se houver. */
  const horizonteResumo = (() => {
    if (carregando || carregandoReceitasCalendario || carregandoDespesasCalendario) return null
    const saldoInicial = resumoMes.saldoConfigurado ? resumoMes.saldoDisponivelAgora : 0
    const meses = gerarHorizonte({
      receitas: receitasCalendario, despesas: despesasCalendario, recorrentes, parcelamentos,
      cartoes, comprasCartao, faturasInformadas,
      saldoInicial, reservaPct, meses: 3,
    })
    if (!meses.length) return null
    const saldoAtual = meses[0].saldoInicial
    const fimDoMes = meses[0].saldoFinal
    const proximoMes = meses[1]?.saldoFinal ?? fimDoMes

    // Primeiro dia (de hoje até +30 dias) com saldo projetado negativo.
    const hojeData = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
    const limite = new Date(hojeData); limite.setDate(limite.getDate() + 30)
    let dataNegativa = null
    let saldoNaDataNegativa = null
    for (const m of meses) {
      for (const d of m.dias) {
        const dataDia = new Date(m.ano, m.mes - 1, d.dia)
        if (dataDia < hojeData || dataDia > limite) continue
        if (d.saldo < 0) { dataNegativa = dataDia; saldoNaDataNegativa = d.saldo; break }
      }
      if (dataNegativa) break
    }
    return { saldoAtual, fimDoMes, proximoMes, dataNegativa, saldoNaDataNegativa }
  })()
  const fmtDiaMes = (d) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`

  // Notificação pendente (ponto vermelho do sininho): sinais REAIS já derivados,
  // sem inventar backend — configuração incompleta OU risco de saldo negativo
  // nos próximos 30 dias (Horizonte). No modo consultoria (somente leitura),
  // não notifica. Clicar no sininho abre o Horizonte para ver o detalhe.
  const temNotificacao = !somenteLeitura && (
    (mostrarComecePorAqui) || Boolean(horizonteResumo?.dataNegativa)
  )

  // ── Paleta vinho — adapta ao tema escolhido pelo usuário ──────────────────
  // modoEscuro é derivado do corTema (reativo a qualquer mudança).
  // Para 'automatico', usa hook de mídia para ser reativo a mudanças do SO.
  const [prefereEscuroSO, setPrefereEscuroSO] = React.useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches
  )
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e) => setPrefereEscuroSO(e.matches)
    mq.addEventListener?.('change', handler)
    return () => mq.removeEventListener?.('change', handler)
  }, [])

  const modoEscuro = corTema === 'escuro' ||
    (corTema === 'automatico' && prefereEscuroSO)

  const headerBg = 'linear-gradient(135deg, #5a1224 0%, #3d0a18 50%, #250610 100%)'

  const paletaHome = modoEscuro ? {
    fundo:     '#140B10',
    claro:     '#21121F',
    borda:     '#502838',
    principal: '#C4507A',
    escuro:    '#3d0a18',
    painel:    '#2B171F',
    suave:     '#3d1528',
    text:      '#FAF7F8',
    muted:     '#D4A8B6',
  } : {
    fundo:     '#F8F3F2',
    claro:     '#FFFFFF',
    borda:     '#E5BAC4',
    principal: '#801D39',
    escuro:    '#5a1224',
    painel:    '#FFF5F7',
    suave:     '#FFF0F3',
    text:      '#25141B',
    muted:     '#643F4F',
  }

  const variaveisHome = {
    '--af-home-bg':      paletaHome.fundo,
    '--af-home-light':   paletaHome.claro,
    '--af-home-border':  paletaHome.borda,
    '--af-home-primary': paletaHome.principal,
    '--af-home-dark':    paletaHome.escuro,
    '--af-home-panel':   paletaHome.painel,
    '--af-home-soft':    paletaHome.suave,
    '--af-home-suave':   paletaHome.suave,
    '--af-home-text':    paletaHome.text,
    '--af-home-muted':   paletaHome.muted,
  }

  return (
    <div className="af-home-premium w-full max-w-none min-w-0 flex flex-col gap-0 md:pb-0" style={variaveisHome}>
      <FundoCorpoHome cor={variaveisHome['--af-home-bg']} />
      <style>{`
        /* Home instalada: distribuir o conteúdo até a navegação, sem alterar o Safari. */
        @media (display-mode: standalone) and (max-width: 767px) {
          .af-app-layout:has(.af-home-premium) main {
            display: flex;
            flex-direction: column;
          }
          .af-home-premium {
            flex: 1 0 auto;
            min-height: calc(100dvh - env(safe-area-inset-top, 0px) - 24px - var(--af-nav-h, calc(80px + env(safe-area-inset-bottom, 0px))) - 12px);
          }
          .af-home-premium .af-home-hero {
            padding-top: 12px;
            padding-bottom: 12px;
          }
          .af-home-premium .af-home-mobile {
            flex: 1 0 auto;
            justify-content: space-between;
            gap: 14px;
          }
          .af-home-premium .af-home-calendar-mobile button.af-home-calendar-day {
            min-height: clamp(38px, 5.3dvh, 46px);
          }
          .af-home-premium .af-home-decisoes > .af-home-decision-row {
            padding-left: 0;
            padding-right: 0;
          }
          .af-home-premium .af-home-decisoes .af-home-decision-row > button {
            min-width: 0;
            min-height: 88px;
            justify-content: center;
          }
        }
        @media (min-width: 768px) {
          .af-home-premium .af-home-hero { position: relative; isolation: isolate; border-radius: 18px; margin-bottom: 12px; padding: 14px 18px; background: linear-gradient(115deg, var(--af-home-light) 45%, var(--af-home-panel) 100%); border: 1px solid var(--af-home-border); }
          .af-home-premium .af-home-hero::before { content: ''; position: absolute; z-index: -1; pointer-events: none; inset: 0; border-radius: inherit; background: radial-gradient(ellipse at 100% -110%, var(--af-home-primary) 0%, transparent 57%); }
          .af-home-premium .af-home-greeting { font-size: 21px; color: var(--af-home-text) !important; }
          .af-home-premium .af-home-welcome { color: var(--af-home-muted); margin-top: 3px; }
          .af-home-premium .af-home-desktop { gap: 16px !important; width: 100%; max-width: none !important; padding: 0 !important; margin: 0 !important; }
          .af-home-premium .af-home-desktop .af-section-spacing { margin-top: 0 !important; margin-bottom: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; }
          .af-home-premium .af-home-desktop .af-summary-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px !important; }
          .af-home-premium .af-home-desktop .af-grid-2col { display: grid; grid-template-columns: minmax(0,1fr); gap: 16px !important; align-items: start; }
          .af-home-premium .af-home-desktop .af-hcard, .af-home-premium .af-home-desktop .af-hcard-accent, .af-home-premium .af-home-desktop .af-side-section, .af-home-premium .af-home-desktop .af-cal-home { border-radius: 16px; padding: 16px; box-shadow: 0 5px 18px rgba(60,10,25,.07); min-width: 0; }
          .af-home-premium .af-home-desktop .af-hcard, .af-home-premium .af-home-desktop .af-hcard-accent { min-height: 112px; }
          .af-home-premium .af-home-desktop .af-hcard p.text-xl, .af-home-premium .af-home-desktop .af-hcard-accent p.text-xl { font-size: clamp(18px,1.6vw,26px); line-height: 1.25; overflow-wrap: anywhere; }
          .af-home-premium .af-home-desktop .af-hcard.af-home-balance { background: linear-gradient(135deg,var(--af-home-primary),var(--af-home-dark)) !important; border-color: transparent !important; color: white !important; }
          .af-home-premium .af-home-desktop .af-home-balance .af-ht2, .af-home-premium .af-home-desktop .af-home-balance p, .af-home-premium .af-home-desktop .af-home-balance button { color: white !important; }
          .af-home-premium .af-home-desktop .af-side-section span[class*="D4A8B6"], .af-home-premium .af-home-desktop .af-side-section p[class*="D4A8B6"] { color: var(--af-home-muted) !important; }
          .af-home-premium .af-home-desktop .af-home-month-balance { background: linear-gradient(135deg,var(--af-home-primary),var(--af-home-dark)); border-radius: 10px; padding: 10px 12px; margin-top: 8px; }
          .af-home-premium .af-home-desktop .af-home-month-balance span, .af-home-premium .af-home-desktop .af-home-month-balance strong { color: #fff !important; }
          .af-home-premium .af-home-desktop .af-home-goal-cta { display: inline-block; background: var(--af-home-primary); color: white !important; padding: 9px 15px; border-radius: 10px; font-weight: 600; }
          .af-home-premium .af-home-desktop .af-home-shortcuts { margin: 0 !important; min-width: 0; }
          .af-home-premium .af-home-desktop .af-cal-home .af-cal-day { border-radius: 9px; }
        }
        @media (min-width: 1200px) {
          .af-home-premium .af-home-desktop .af-summary-grid { grid-template-columns: repeat(4,minmax(0,1fr)); }
          .af-home-premium .af-home-desktop .af-grid-2col { grid-template-columns: minmax(0,2fr) minmax(0,1fr); }
        }
      `}</style>

      
      {/* HEADER COMPACTO - Foto + Saudação + Sino */}
      <div className="af-home-hero px-4 pt-3 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative w-14 h-14 flex-shrink-0">
            <button
              onClick={() => !somenteLeitura && setModalEditarFoto(true)}
              className={`w-full h-full ${!somenteLeitura ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
              disabled={somenteLeitura}
              aria-label="Editar foto de perfil"
            >
              <FotoPerfil 
                perfil={perfil} 
                usuario={usuario}
                tamanho="md"
                className="!w-14 !h-14 !text-xl"
              />
            </button>
            

          </div>
          
          <div className="min-w-0">
            <p className="af-home-greeting text-base font-semibold text-gray-900">
              {saudacao || `${periodo}, ${perfil?.nome?.split(' ')[0] || usuario?.email?.split('@')[0] || 'Usuário'}`}
            </p>
            <p className="af-home-welcome hidden md:block text-sm">Acompanhe suas finanças e planeje seus próximos passos.</p>
            <SeletorAmbiente compacto />
          </div>
        </div>
        
        <button 
          onClick={() => setModalNotificacoes(true)} 
          aria-label={temNotificacao ? 'Você tem notificações' : 'Notificações'}
          className="relative"
        >
          <Bell size={24} className="text-gray-700" />
          {temNotificacao && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500" />
          )}
        </button>
      </div>

      {!somenteLeitura && <ExperienciaMobile />}
      {mostrarComecePorAqui && !somenteLeitura && (
        <div className="mb-2"><CardComecePorAqui itens={onboardingItens} totalConcluidos={totalConcluidos} onIrPara={(item) => continuarConfiguracao(item?.chave)} onContinuar={() => continuarConfiguracao(primeiroPendente?.chave)} onDispensar={handleDispensarComece} /></div>
      )}
      {erroGasto && <p className="text-sm text-red-400 bg-red-900/30 rounded-xl px-4 py-2 mb-2">{erroGasto}</p>}
      {confirmacaoGasto && (
        <div className="bg-emerald-900/30 border border-emerald-700/40 rounded-xl px-4 py-3 mb-2">
          <p className="text-sm font-medium text-emerald-300">{confirmacaoGasto.msg}</p>
          <p className="text-xs text-emerald-400 mt-0.5">Você ainda pode gastar {exibirMoeda(confirmacaoGasto.limite, ocultar)} hoje.</p>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          LAYOUT MOBILE — Preservado (design aprovado)
          ══════════════════════════════════════════════════════════════════════ */}
      <div className="af-home-mobile md:hidden flex flex-col gap-2.5 px-4">
        {/* Card vinho único - Saldo disponível + Limite diário */}
        <div className="rounded-2xl p-4" style={{background: 'linear-gradient(135deg, #8B1538 0%, #6B0F2A 100%)'}}>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[11px] font-medium text-white/70">Saldo disponível</p>
                {!somenteLeitura && (
                  <button
                    onClick={() => setModalEditarSaldo(true)}
                    className="text-white/60 hover:text-white transition-colors"
                    aria-label="Editar saldo"
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </div>
              <p className="text-xl font-bold text-white leading-tight">
                {carregando ? '...' : saldoConfigurado ? exibirMoeda(saldoDisponivelAgora, ocultar) : 'R$ 0,00'}
              </p>
            </div>
            
            <div className="w-px h-12 bg-white/20"></div>
            
            <div className="text-right">
              <div className="flex items-center justify-end gap-1.5 mb-1.5">
                <p className="text-[11px] font-medium text-white/70">Posso gastar hoje?</p>
                {!somenteLeitura && (
                  <button
                    onClick={() => setModalConfigurarLimite(true)}
                    className="text-white/60 hover:text-white transition-colors"
                    aria-label="Configurar limite"
                  >
                    <Settings size={12} />
                  </button>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                <p className="text-xl font-bold text-white leading-tight">
                  {exibirMoeda(Math.max(0, limiteHoje), ocultar)}
                </p>
                <button type="button" aria-label="Mostrar ou ocultar valores" onClick={alternar} className="text-white/80 hover:text-white">
                  {ocultar ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Calendário mensal - estilo limpo */}
        {(() => {
          const ano = mesCalendarioHome.getFullYear(), mes = mesCalendarioHome.getMonth()
          const hoje2 = new Date(); hoje2.setHours(0,0,0,0)
          const nomeMes = mesCalendarioHome.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})
          const offset = (new Date(ano,mes,1).getDay()+6)%7
          const totalDias = new Date(ano,mes+1,0).getDate()
          const dotsMapa = {}
          const addDot = (iso,cor) => { if(!dotsMapa[iso]) dotsMapa[iso]=new Set(); dotsMapa[iso].add(cor) }
          ;(receitasCalendario||[]).forEach(r=>r.data&&addDot(r.data,'#22c55e'))
          ;(despesasCalendario||[]).forEach(d=>d.data&&addDot(d.data,'#ef4444'))
          ;(cartoes||[]).forEach(c=>{ if(!c.dia_vencimento) return; addDot(isoLocal(dataNoMes(ano,mes,c.dia_vencimento)),'#eab308') })
          ;(proximos7Dias||[]).forEach(p=>{ if(p.diffDias>=1){const d=new Date(hoje2);d.setDate(d.getDate()+p.diffDias);addDot(isoLocal(d),'#a855f7')} })
          const hojeISO2=isoLocal(hoje2), prev=new Date(ano,mes,0).getDate()
          const cels=[]; for(let i=offset-1;i>=0;i--) cels.push({dia:prev-i,outro:true,iso:isoLocal(new Date(ano,mes-1,prev-i))})
          for(let i=1;i<=totalDias;i++) cels.push({dia:i,outro:false,iso:`${String(ano).padStart(4,'0')}-${String(mes+1).padStart(2,'0')}-${String(i).padStart(2,'0')}`})
          const resto=(7-(cels.length%7))%7; for(let i=1;i<=resto;i++) cels.push({dia:i,outro:true,iso:isoLocal(new Date(ano,mes+1,i))})
          return (
            <div className="af-home-calendar-mobile bg-white rounded-2xl p-3 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <CalendarDays size={18} style={{color: '#801D39'}} />
                  <span className="font-semibold text-sm text-gray-900">Calendário financeiro</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={()=>setMesCalendarioHome(new Date(ano,mes-1,1,12))} className="text-marca hover:opacity-70">
                    <ChevronLeft size={18}/>
                  </button>
                  <span className="text-xs font-medium capitalize min-w-[120px] text-center" style={{color: '#801D39'}}>
                    {nomeMes.split(' ')[0]} de {ano}
                  </span>
                  <button type="button" onClick={()=>setMesCalendarioHome(new Date(ano,mes+1,1,12))} className="text-marca hover:opacity-70">
                    <ChevronRight size={18}/>
                  </button>
                </div>
              </div>
              
              <div className="grid grid-cols-7 gap-0.5 mb-1.5">
                {['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(d=>(
                  <div key={d} className="text-center text-[10px] font-medium text-gray-500 py-0.5">{d}</div>
                ))}
              </div>
              
              <div className="grid grid-cols-7 gap-0.5">
                {cels.map((c,i)=>{
                  const isHoje=c.iso===hojeISO2, dots=dotsMapa[c.iso]?[...dotsMapa[c.iso]]:[]
                  return (
                    <button 
                      key={i} 
                      type="button" 
                      onClick={()=>{if(!c.outro){navigate('/calendario')}}}
                      className={`
                        af-home-calendar-day min-h-[38px] rounded-lg flex flex-col items-center justify-center gap-0.5 py-1
                        ${isHoje ? 'font-bold text-white' : c.outro ? 'text-gray-300' : 'text-gray-900 hover:bg-gray-50'}
                      `}
                      style={isHoje ? {background: '#801D39'} : {}}
                    >
                      <span className="text-xs">{c.dia}</span>
                      {dots.length>0&&(
                        <div className="flex gap-0.5">
                          {dots.slice(0,4).map((cor,di)=>(
                            <span key={di} className="w-1 h-1 rounded-full" style={{background:cor}}/>
                          ))}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
              
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-3 pt-3 border-t border-gray-100">
                {[['#22c55e','Receita'],['#ef4444','Despesa'],['#eab308','Fatura'],['#a855f7','Planejado']].map(([cor,label])=>(
                  <span key={label} className="flex items-center gap-1.5 text-xs text-gray-600">
                    <span className="w-2 h-2 rounded-full" style={{background:cor}}/>
                    {label}
                  </span>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Atalhos — carrossel horizontal */}
        <AtalhosHome onAbrirModal={abrirModalAtalho} somenteLeitura={somenteLeitura} sangria />
        
        {/* PLANEJE SUAS DECISÕES */}
        <div className="af-home-decisoes py-2 pb-4">
          <div className="af-home-decision-row flex items-center justify-between mb-2 px-4">
            <h2 className="text-base font-bold text-gray-900">Planeje suas decisões</h2>
            <button 
              onClick={() => navigate('/projecao')}
              className="text-xs font-semibold flex items-center gap-0.5"
              style={{color: '#801D39'}}
            >
              Ver todos <ChevronRight size={14} />
            </button>
          </div>
          
          <div className="af-home-decision-row grid grid-cols-3 gap-2.5 px-4">
            <button
              onClick={() => navigate('/e-se')}
              className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 flex flex-col items-center gap-1.5 hover:shadow-md transition-shadow"
            >
              <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{background: '#FFF5F7'}}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#801D39" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="4" y1="21" x2="4" y2="14"></line>
                  <line x1="4" y1="10" x2="4" y2="3"></line>
                  <line x1="12" y1="21" x2="12" y2="12"></line>
                  <line x1="12" y1="8" x2="12" y2="3"></line>
                  <line x1="20" y1="21" x2="20" y2="16"></line>
                  <line x1="20" y1="12" x2="20" y2="3"></line>
                  <line x1="1" y1="14" x2="7" y2="14"></line>
                  <line x1="9" y1="8" x2="15" y2="8"></line>
                  <line x1="17" y1="16" x2="23" y2="16"></line>
                </svg>
              </div>
              <span className="text-[11px] font-bold text-gray-900 text-center leading-tight">E SE?</span>
            </button>
            
            <button
              onClick={() => navigate('/posso-comprar')}
              className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 flex flex-col items-center gap-1.5 hover:shadow-md transition-shadow"
            >
              <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{background: '#FFF5F7'}}>
                <ShoppingCart size={20} style={{color: '#801D39'}} />
              </div>
              <span className="text-[11px] font-bold text-gray-900 text-center leading-tight">Simular compra</span>
            </button>
            
            <button
              onClick={() => navigate('/custo-de-vida')}
              className="bg-white rounded-xl p-3 shadow-sm border border-gray-100 flex flex-col items-center gap-1.5 hover:shadow-md transition-shadow"
            >
              <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{background: '#FFF5F7'}}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#801D39" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                  <polyline points="9 22 9 12 15 12 15 22"></polyline>
                </svg>
              </div>
              <span className="text-[11px] font-bold text-gray-900 text-center leading-tight">Custo de vida</span>
            </button>
          </div>
          
          {/* Indicador de páginas */}
          <div className="flex items-center justify-center gap-1.5 mt-4">
            <div className="w-2 h-2 rounded-full" style={{background: '#801D39'}}></div>
            <div className="w-2 h-2 rounded-full bg-gray-300"></div>
          </div>
        </div>
      </div>

      {/* DESKTOP */}
      {/* ══════════════════════════════════════════════════════════════════════
          LAYOUT DESKTOP — Melhorado para telas grandes
          Grid responsivo: 4 cols summary, 2 cols calendário+resumo, sidebar info
          ══════════════════════════════════════════════════════════════════════ */}
      <div className="hidden md:flex md:flex-col gap-3 af-container af-home-desktop">
        {/* Atalhos — mesma faixa do mobile, com setas quando houver conteúdo oculto */}
        <div className="af-home-shortcuts"><AtalhosHome onAbrirModal={abrirModalAtalho} somenteLeitura={somenteLeitura} modo="grade" /></div>
        
        {/* 4 cards responsivos de resumo — usa novo grid system */}
        <div className="af-summary-grid af-section-spacing">
          <div className="af-hcard af-home-balance">
            <div className="flex items-center justify-between mb-2"><span className="af-ht2 flex items-center gap-2"><Wallet size={18}/> Saldo disponível</span>
              <div className="flex items-center gap-2"><button type="button" aria-label="Mostrar ou ocultar valores" onClick={alternar} className="text-[#D4A8B6]">{ocultar?<EyeOff size={14}/>:<Eye size={14}/>}</button>{!somenteLeitura&&<button type="button" onClick={()=>setModalSaldo(true)} className="text-[#C4507A]"><Pencil size={13}/></button>}</div>
            </div>
            <p className="text-xl font-bold text-white">{carregando?'...':saldoConfigurado?exibirMoeda(saldoDisponivelAgora,ocultar):'Não configurado'}</p>
          </div>
          <div className="af-hcard">
            <div className="flex items-center justify-between mb-2"><span className="af-ht2">Receitas (mês)</span><TrendingUp size={16} className="text-emerald-400"/></div>
            <p className="text-xl font-bold text-white">{exibirMoeda(receitaMes,ocultar)}</p>
            <button type="button" onClick={()=>navigate('/receitas')} className="af-hlink mt-2 block">Ver receitas →</button>
          </div>
          <div className="af-hcard">
            <div className="flex items-center justify-between mb-2"><span className="af-ht2">Compromissos (mês)</span><TrendingDown size={16} className="text-rose-400"/></div>
            <p className="text-xl font-bold text-white">{exibirMoeda(compromissosMes,ocultar)}</p>
            <button type="button" onClick={()=>navigate('/despesas')} className="af-hlink mt-2 block">Ver despesas →</button>
          </div>
          {(() => {
            const pct=limiteHoje>0?Math.min(100,Math.max(0,(gastosDeHoje/limiteHoje)*100)):0
            const corAnel=pct>=100?'#ef4444':pct>=70?'#f97316':'#C4507A'
            const circ=60,r=24,stroke=5,circunf=2*Math.PI*r,preenchido=(pct/100)*circunf
            return (
              <button type="button" onClick={()=>setModalPlanejamento(true)} className="af-hcard-accent flex items-center justify-between gap-3 w-full text-left">
                <div className="min-w-0"><span className="af-ht2 block mb-1">Limite diário recomendado</span><p className="text-xl font-bold text-white">{exibirMoeda(Math.max(0,limiteHoje),ocultar)}</p></div>
                <div className="flex-shrink-0 relative" style={{width:circ,height:circ}}>
                  <svg width={circ} height={circ} style={{transform:'rotate(-90deg)'}}>
                    <circle cx={circ/2} cy={circ/2} r={r} fill="none" stroke="#3d1528" strokeWidth={stroke}/>
                    <circle cx={circ/2} cy={circ/2} r={r} fill="none" stroke={corAnel} strokeWidth={stroke} strokeDasharray={`${preenchido} ${circunf-preenchido}`} strokeLinecap="round"/>
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-white font-bold text-sm leading-none">{Math.round(pct)}%</span>
                    <span className="text-[8px] text-[#D4A8B6] text-center leading-tight">Utilizado<br/>do limite</span>
                  </div>
                </div>
              </button>
            )
          })()}
        </div>

        {/* Grid 2 colunas: Calendário (esquerda, maior) + Resumo lateral (direita) */}
        <div className="af-grid-2col af-section-spacing">
          {/* Calendário */}
          {(() => {
            const ano=mesCalendarioHome.getFullYear(),mes=mesCalendarioHome.getMonth()
            const hoje2=new Date();hoje2.setHours(0,0,0,0)
            const nomeMes=mesCalendarioHome.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})
            const offset=(new Date(ano,mes,1).getDay()+6)%7,totalDias=new Date(ano,mes+1,0).getDate()
            const dotsMapa={}; const addDot=(iso,cor)=>{if(!dotsMapa[iso])dotsMapa[iso]=new Set();dotsMapa[iso].add(cor)}
            ;(receitasCalendario||[]).forEach(r=>r.data&&addDot(r.data,'#22c55e'))
            ;(despesasCalendario||[]).forEach(d=>d.data&&addDot(d.data,'#ef4444'))
            ;(cartoes||[]).forEach(c=>{if(!c.dia_vencimento)return;addDot(isoLocal(dataNoMes(ano,mes,c.dia_vencimento)),'#eab308')})
            ;(proximos7Dias||[]).forEach(p=>{if(p.diffDias>=1){const d=new Date(hoje2);d.setDate(d.getDate()+p.diffDias);addDot(isoLocal(d),'#a855f7')}})
            const hojeISO2=isoLocal(hoje2),prev=new Date(ano,mes,0).getDate()
            const cels=[];for(let i=offset-1;i>=0;i--)cels.push({dia:prev-i,outro:true,iso:isoLocal(new Date(ano,mes-1,prev-i))})
            for(let i=1;i<=totalDias;i++)cels.push({dia:i,outro:false,iso:`${String(ano).padStart(4,'0')}-${String(mes+1).padStart(2,'0')}-${String(i).padStart(2,'0')}`})
            const resto=(7-(cels.length%7))%7;for(let i=1;i<=resto;i++)cels.push({dia:i,outro:true,iso:isoLocal(new Date(ano,mes+1,i))})
            return (
              <div className="af-cal-home af-calendar-wrapper flex flex-col" style={{minHeight:'clamp(340px, 46vh, 460px)',...(calEscuro ? {'--af-home-light':'#21121F','--af-home-panel':'#2B171F','--af-home-border':'#502838'} : {'--af-home-light':'#FFFFFF','--af-home-panel':'#FFF5F7','--af-home-border':'#E5BAC4'})}}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2"><CalendarDays size={18} className="text-[#C4507A]"/><span className={`font-semibold ${calEscuro ? 'text-white' : 'text-[#25141B]'}`}>Calendário financeiro</span></div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={()=>setMesCalendarioHome(new Date(ano,mes-1,1,12))} className={`w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[#3d1528] ${calEscuro?'text-[#D4A8B6]':'text-[#643F4F]'}`}><ChevronLeft size={16}/></button>
                    <span className={`text-sm capitalize min-w-[140px] text-center ${calEscuro?'text-[#D4A8B6]':'text-[#643F4F]'}`}>{nomeMes}</span>
                    <button type="button" onClick={()=>setMesCalendarioHome(new Date(ano,mes+1,1,12))} className={`w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[#3d1528] ${calEscuro?'text-[#D4A8B6]':'text-[#643F4F]'}`}><ChevronRight size={16}/></button>
                    {!somenteLeitura&&<button type="button" onClick={()=>{setDataGastoCalendario(null);setModalGasto(true)}} className="ml-2 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold text-white" style={{background:'#C4507A'}}><Plus size={14}/> Adicionar</button>}
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 mb-1">{['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(d=><span key={d} className={`text-center text-xs ${calEscuro?'text-[#D4A8B6]':'text-[#643F4F]'}`}>{d}</span>)}</div>
                <div className="grid grid-cols-7 gap-1 flex-1">
                  {cels.map((c,i)=>{
                    const isHoje=c.iso===hojeISO2,dots=dotsMapa[c.iso]?[...dotsMapa[c.iso]]:[]
                    return <button key={i} type="button" onClick={()=>!c.outro&&setModalCalendario(true)} className={`af-cal-day${isHoje?' hoje':''}${c.outro?' outro-mes':''}`} style={{minHeight:52}}>
                      <span className={`text-sm font-semibold ${isHoje?'text-white':c.outro?'text-[#6b3050]':calEscuro?'text-[#FAF7F8]':'text-[#25141B]'}`}>{c.dia}</span>
                      {dots.length>0&&<div className="af-cal-dots mt-1">{dots.slice(0,4).map((cor,di)=><span key={di} className="af-cal-dot" style={{background:cor}}/>)}</div>}
                    </button>
                  })}
                </div>
                <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 pt-3 border-t ${calEscuro?'border-[#3d1528]':'border-[#E5BAC4]'}`}>
                  {[['#22c55e','Receita'],['#ef4444','Despesa'],['#eab308','Fatura'],['#a855f7','Planejado']].map(([cor,label])=>(
                    <span key={label} className={`flex items-center gap-1.5 text-xs ${calEscuro?'text-[#D4A8B6]':'text-[#643F4F]'}`}><span className="w-2.5 h-2.5 rounded-full" style={{background:cor}}/>{label}</span>
                  ))}
                </div>
              </div>
            )
          })()}

          {/* Coluna lateral */}
          <div className="flex flex-col gap-3">
            <div className="af-side-section">
              <div className="flex items-center gap-2 mb-3"><BarChart2 size={16} className="text-[#C4507A]"/><span className="font-semibold text-white text-sm">Resumo do mês</span></div>
              <div className="af-side-item"><span className="flex items-center gap-2 text-sm text-[#D4A8B6]"><TrendingUp size={13} className="text-emerald-400"/> Receitas</span><strong className="text-sm text-emerald-400">{exibirMoeda(receitaMes,ocultar)}</strong></div>
              <div className="af-side-item"><span className="flex items-center gap-2 text-sm text-[#D4A8B6]"><TrendingDown size={13} className="text-rose-400"/> Despesas</span><strong className="text-sm text-rose-400">{exibirMoeda(compromissosMes,ocultar)}</strong></div>
              <div className="af-side-item af-home-month-balance"><span className="text-sm text-[#D4A8B6]">Saldo do mês</span><strong className={`text-sm ${(receitaMes-compromissosMes)>=0?'text-white':'text-rose-400'}`}>{exibirMoeda(receitaMes-compromissosMes,ocultar)}</strong></div>
            </div>
            <div className="af-side-section">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2"><CalendarClock size={16} className="text-[#C4507A]"/><span className="font-semibold text-white text-sm">Próximos lançamentos</span></div>
                <button type="button" onClick={()=>navigate('/projecao')} className="af-hlink">Ver todos →</button>
              </div>
              {proximos7Dias.length===0?<p className="text-xs text-[#D4A8B6]">Nenhum lançamento nos próximos 7 dias.</p>
                :proximos7Dias.slice(0,4).map(item=>(
                  <div key={item.id} className="af-side-item">
                    <div className="min-w-0"><p className="text-sm text-white truncate">{item.descricao}</p><p className="text-xs text-[#D4A8B6]">{item.dataVencimento}</p></div>
                    <strong className="text-sm text-white shrink-0">{exibirMoeda(item.valor,ocultar)}</strong>
                  </div>
                ))}
            </div>
            {/* Metas financeiras — até 2 prioritárias com barras de progresso */}
            <div className="af-side-section">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2"><Target size={16} className="text-[#C4507A]"/><span className="font-semibold text-white text-sm">Minhas metas</span></div>
                <button type="button" onClick={()=>navigate('/metas')} className="af-hlink">Ver metas →</button>
              </div>
              {metasUsuario && metasUsuario.length > 0 ? (
                <div className="space-y-3">
                  {metasUsuario.slice(0, 2).map(m => {
                    // Coluna real da tabela metas é valor_desejado (valor_alvo é das
                    // metas da família); antes o card mostrava sempre 0%.
                    const progresso = Math.round(progressoMeta(m.valor_atual, m.valor_desejado).percentual)
                    return (
                      <div key={m.id}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm text-[#D4A8B6]">{m.nome}</span>
                          <strong className="text-sm text-white">{exibirMoeda(m.valor_atual, ocultar)}</strong>
                        </div>
                        <div className="af-progress-bar"><div className="af-progress-fill" style={{width:`${progresso}%`}}/></div>
                        <p className="text-xs text-[#D4A8B6] mt-1">{progresso}% de {exibirMoeda(m.valor_desejado, ocultar)}</p>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="text-center py-2">
                  <p className="text-xs text-[#D4A8B6] mb-2">Nenhuma meta configurada.</p>
                  <button type="button" onClick={()=>navigate('/metas')} className="text-xs af-hlink af-home-goal-cta">Criar minha primeira meta</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Calendário financeiro (preservado, mas não aberto pelo card da Home). Reutiliza o MESMO componente e os mesmos dados —
          nenhum cálculo novo, nada removido. */}
      <Modal aberto={modalCalendario} onFechar={() => setModalCalendario(false)} titulo="Calendário financeiro" tamanho="xl">
        {!carregando && (
          <CalendarioFinanceiroHome
            receitas={receitasCalendario}
            despesas={despesasCalendario}
            mesVisivel={mesCalendarioHome}
            onMudarMes={setMesCalendarioHome}
            horizonte={horizonteCalendario}
            onAdicionarMovimentacao={somenteLeitura ? undefined : adicionarPeloCalendario}
          />
        )}
      </Modal>

      {/* Modal: planejamento completo "Quanto posso gastar?" — todos os detalhes
          (modos, reserva, renda/compromissos/disponível, ajuste diário, meta,
          progresso e previsão) ficam aqui, fora da visão principal da Home.
          Reutiliza o MESMO componente/cálculos — nada foi removido. */}
      {/* Amplia somente a janela Planejamento, sem alterar outros modais do app. */}
      <style>{`
        @media (min-width: 640px) {
          .max-w-md:has(.planejamento-modal-conteudo),
          .max-w-lg:has(.planejamento-modal-conteudo),
          .max-w-xl:has(.planejamento-modal-conteudo),
          .max-w-sm:has(.planejamento-modal-conteudo),
          .max-w-2xl:has(.planejamento-modal-conteudo) {
            width: min(920px, calc(100vw - 32px)) !important;
            max-width: min(920px, calc(100vw - 32px)) !important;
          }
        }
        @media (max-width: 639px) {
          .planejamento-modal-conteudo { padding: 14px; }
        }
      `}</style>
      <Modal aberto={modalPlanejamento} onFechar={() => setModalPlanejamento(false)} titulo="Planejamento completo" tamanho="lg">
        <CardQuantoPossoGastar
          carregando={carregandoLimite}
          modo={modoLimite}
          onTrocarModo={handleTrocarModo}
          receitaMes={receitaMes}
          compromissosMes={compromissosMes}
          limiteManual={limiteManual}
          onEditarLimite={() => setModalLimite(true)}
          hoje={hoje}
          reservaPercentual={reservaPercentual}
          reservaAtual={reservaAtual}
          metaReserva={metaReserva}
          onEditarReservaAtual={() => setModalReservaAtual(true)}
          onTrocarReserva={handleTrocarReserva}
          saldoConfigurado={saldoConfigurado}
          previsaoFimMes={previsaoFimMes}
          saldoSeguroHoje={saldoSeguroHoje}
          saldoAtual={saldoDisponivelAgora}
          dataProximaReceita={dataProximaReceita}
          modoEscuro={modoEscuro}
        />
      </Modal>

      {/* Alertas derivados dos dados reais do app. Nada é inventado no painel. */}
      <Modal aberto={modalNotificacoes} onFechar={() => setModalNotificacoes(false)} titulo="Notificações">
        {(() => {
          const itens = []
          if (horizonteResumo?.dataNegativa) itens.push({
            id: 'saldo', tipo: 'risco', titulo: 'Risco de saldo negativo',
            texto: `Seu saldo pode ficar negativo em ${fmtDiaMes(horizonteResumo.dataNegativa)}.`,
            data: horizonteResumo.dataNegativa,
            valor: horizonteResumo.saldoNaDataNegativa,
          })
          if (mostrarComecePorAqui) itens.push({
            id: 'config', tipo: 'configuracao', titulo: 'Conclua sua configuração inicial',
            texto: 'Existem informações pendentes para completar seu planejamento.',
          })
          // Aba ativa: 'pendentes' ou 'historico' (codificado no filtroNotificacoes).
          const aba = filtroNotificacoes.startsWith('hist') ? 'historico' : 'pendentes'
          const catFiltro = aba === 'historico'
            ? filtroNotificacoes.replace('hist:', '') || 'todas'
            : filtroNotificacoes
          const pendentes = itens.filter(i => !notificacoesLidas[i.id])
          const historico  = itens.filter(i =>  notificacoesLidas[i.id])
          const fonte    = aba === 'historico' ? historico : pendentes
          const exibidos = catFiltro === 'todas' ? fonte : fonte.filter(i => i.tipo === catFiltro)
          const cats = [
            { id: 'todas', titulo: 'Todas' },
            { id: 'risco', titulo: 'Risco' },
            { id: 'configuracao', titulo: 'Configuração' },
          ]
          return (
            <div className="space-y-3">
              {/* Abas Pendentes / Histórico */}
              <div className="flex gap-0 border-b border-gray-200">
                {[
                  { id: 'pendentes', titulo: `Pendentes (${pendentes.length})` },
                  { id: 'historico', titulo: `Histórico (${historico.length})` },
                ].map(a => (
                  <button key={a.id} type="button"
                    onClick={() => setFiltroNotificacoes(a.id === 'historico' ? 'hist:todas' : 'todas')}
                    className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${aba === a.id ? 'border-marca text-marca' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                    {a.titulo}
                  </button>
                ))}
              </div>
              {/* Filtros de categoria dentro da aba */}
              <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filtrar por categoria">
                {cats.map(f => {
                  const fid = aba === 'historico' ? `hist:${f.id}` : f.id
                  const ativo = filtroNotificacoes === fid || (filtroNotificacoes === 'hist:todas' && fid === 'hist:todas')
                  return (
                    <button key={fid} type="button" onClick={() => setFiltroNotificacoes(fid)}
                      aria-pressed={ativo}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${ativo ? 'bg-marca text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                      {f.titulo}
                    </button>
                  )
                })}
              </div>
              {exibidos.length === 0 ? (
                <div className="text-center py-6">
                  <Bell size={26} className="text-gray-300 mx-auto mb-2" />
                  <p className="text-sm text-gray-500">
                    {aba === 'historico' ? 'Nenhuma notificação no histórico.' : 'Nenhuma notificação pendente.'}
                  </p>
                </div>
              ) : exibidos.map(n => {
                const aberta = Boolean(notificacoesExpandidas[n.id])
                const lida   = Boolean(notificacoesLidas[n.id])
                const risco  = n.tipo === 'risco'
                return (
                  <div key={n.id} className={`rounded-2xl border p-3 sm:p-4 ${risco && !lida ? 'border-red-200 bg-red-50/40' : 'border-gray-200 bg-white'}`}>
                    <button type="button" onClick={() => setNotificacoesExpandidas(prev => ({...prev, [n.id]: !prev[n.id]}))}
                      aria-expanded={aberta} className="w-full flex items-start gap-3 text-left">
                      <span className={`mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0 ${lida ? 'bg-gray-300' : risco ? 'bg-red-500' : 'bg-amber-400'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-gray-900">{n.titulo}</span>
                        <span className="block text-xs text-gray-600 mt-1">{n.texto}</span>
                      </span>
                      <ChevronDown size={18} className={`text-gray-500 flex-shrink-0 transition-transform ${aberta ? 'rotate-180' : ''}`} />
                    </button>
                    {aberta && (
                      <div className="mt-3 pt-3 border-t border-gray-200 space-y-3">
                        {risco && (
                          <>
                            {Number.isFinite(Number(n.valor)) && (
                              <div className="rounded-xl bg-white px-3 py-3">
                                <p className="text-xs text-gray-500">Saldo projetado em {fmtDiaMes(n.data)}</p>
                                <p className="font-bold text-lg text-red-600">{formatCurrency(n.valor)}</p>
                              </div>
                            )}
                            <p className="text-xs text-gray-600">Confira as receitas, despesas e faturas previstas na Previsão do seu dinheiro. O alerta é uma previsão, não uma cobrança.</p>
                            <button type="button" className="w-full sm:w-auto btn-primary px-4 py-2 text-sm inline-flex items-center justify-center gap-2"
                              onClick={() => { setModalNotificacoes(false); setModalProjecao(true) }}>
                              Ver a previsão <ArrowRight size={15} />
                            </button>
                          </>
                        )}
                        {!risco && <button type="button" className="text-marca text-sm font-semibold"
                          onClick={() => { setModalNotificacoes(false); navigate('/configuracoes') }}>
                          Ir para Configurações <ArrowRight size={14} className="inline" />
                        </button>}
                        {/* Marcar como lida: atualiza imediatamente e persiste em localStorage por usuário */}
                        <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                          <input type="checkbox" checked={lida}
                            onChange={e => marcarLida(n.id, e.target.checked)} />
                          {lida ? 'Mover de volta para Pendentes' : 'Marcar como lida (mover para Histórico)'}
                        </label>
                      </div>
                    )}
                  </div>
                )
              })}
              <p className="text-[11px] text-gray-400">Alertas calculados a partir dos seus dados. "Marcar como lida" move para o Histórico e não altera lançamentos. Persistido neste dispositivo.</p>
            </div>
          )
        })()}
      </Modal>

      {/* Modal: Horizonte financeiro (fluxo de caixa diário) — abre pelo "Ver detalhes".
          Painel mais largo (tamanho="lg") para os 5 indicadores do resumo caberem
          lado a lado no desktop sem sobreposição. */}
      <Modal aberto={modalProjecao} onFechar={() => setModalProjecao(false)} titulo="Previsão do seu dinheiro" tamanho="lg">
        <HorizonteFinanceiro
          receitas={receitas}
          despesas={despesas}
          recorrentes={recorrentes}
          parcelamentos={parcelamentos}
          cartoes={cartoes}
          comprasCartao={comprasCartao}
          faturasInformadas={faturasInformadas}
          reservaPct={reservaPct}
     saldoInicial={resumoMes.saldoConfigurado ? resumoMes.saldoDisponivelAgora : 0}
dataReferencia={hojeISO}
        />
      </Modal>

      {/* Gasto rápido exclusivo de VR/VA: não registra despesa bancária */}
      <Modal aberto={!!gastoRapidoBeneficio}
        onFechar={() => { if (!salvandoGastoBeneficio) setGastoRapidoBeneficio(null) }}
        titulo={gastoRapidoBeneficio ? `Gasto rápido — ${gastoRapidoBeneficio.tipo}` : 'Gasto rápido VR/VA'}>
        {gastoRapidoBeneficio && (
          <FormGastoRapidoBeneficioHome key={gastoRapidoBeneficio.id}
            beneficio={gastoRapidoBeneficio}
            saldo={saldoDoBeneficio(gastoRapidoBeneficio.id)}
            onSalvar={salvarGastoBeneficio}
            onCancelar={() => setGastoRapidoBeneficio(null)}
            salvando={salvandoGastoBeneficio} erro={erroGastoBeneficio} />
        )}
      </Modal>

      {/* Modal de Gasto rápido */}
      <Modal aberto={modalGasto} onFechar={() => setModalGasto(false)} titulo="Gasto rápido">
        <FormGastoRapido
          key={dataGastoCalendario || "gasto-rapido"}
          dataInicial={dataGastoCalendario}
          onSalvar={handleSalvarGasto}
          beneficios={beneficios}
          onCancelar={() => setModalGasto(false)}
          carregando={salvandoGasto}
          onMaisOpcoes={handleMaisOpcoes}
          erro={erroGasto}
        />
      </Modal>

      {/* Antecipar pagamento a partir do card "Próximos 7 dias" (mesmo modal
          compartilhado usado na página Despesas). */}
      <ModalAnteciparPagamento
        aberto={!!despesaAntecipar}
        despesa={despesaAntecipar}
        onConfirmar={handleConfirmarAntecipacaoHome}
        onFechar={() => setDespesaAntecipar(null)}
        salvando={antecipandoHome}
      />

      {/* Modal de edição do limite diário */}
      <ModalLimiteDiario
        aberto={modalLimite}
        onFechar={() => setModalLimite(false)}
        valorAtual={limiteManual}
        onSalvar={handleSalvarLimite}
        salvando={salvandoLimite}
      />

      <ModalReservaAtual
        aberto={modalReservaAtual}
        onFechar={() => setModalReservaAtual(false)}
        valorAtual={reservaAtual}
        metaAtual={metaReserva}
        onSalvar={handleSalvarReservaAtual}
        salvando={salvandoReservaAtual}
      />

      <ModalSaldo
        aberto={modalSaldo}
        onFechar={() => setModalSaldo(false)}
        valorAtual={perfil?.saldo_base}
        onSalvar={handleSalvarSaldo}
        salvando={salvandoSaldo}
      />

      {/* Seletor possui seu próprio modal. Portal evita recorte e sobreposição da Home. */}
      {modalEditarFoto && !somenteLeitura && createPortal(
        <SeletorFotoPerfil
          usuario={usuario}
          perfil={perfil}
          onAtualizar={async () => {
            if (recarregarPerfil) await recarregarPerfil()
          }}
          onFechar={() => setModalEditarFoto(false)}
        />,
        document.body
      )}

      {/* Modal de editar saldo pela Home */}
      <ModalEditarSaldoHome
        aberto={modalEditarSaldo}
        onFechar={() => setModalEditarSaldo(false)}
        valorAtual={perfil?.saldo_base}
        onSalvar={handleSalvarSaldoHome}
        salvando={salvandoSaldoHome}
      />

      {/* Modal de configurar limite diário */}
      <ModalConfigurarLimiteHome
        aberto={modalConfigurarLimite}
        onFechar={() => setModalConfigurarLimite(false)}
        modoAtual={perfil?.modo_limite}
        limiteAtual={perfil?.limite_diario}
        onSalvar={handleSalvarLimiteHome}
        salvando={salvandoLimiteHome}
      />

    </div>
  )
}

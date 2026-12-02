import React, { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Sparkles, Wallet, TrendingDown, CheckCircle2,
  ArrowRight, ArrowLeft, Plus, X, Loader2, Check, CreditCard
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { invalidarDados } from '../lib/cacheDados'
import { competenciaPrimeiraParcela, anoMesChave } from '../lib/faturaCartao'
import { hojeISO } from '../lib/utils'
import { calcularSaldoDisponivel } from '../lib/saldoDisponivel'
import { OBJETIVOS_FINANCEIROS, alternarObjetivo } from '../lib/onboardingFluxo'
import {
  TOTAL_ETAPAS, rascunhoVazio, lerRascunho, gravarRascunho, apagarRascunho,
  novoUid, definirItem, removerItem, prepararRenda, proximaDataAlvo, lerValor,
  ehCampoVazio, normalizarDia, prepararCartao, AVISO_RENDA_SEM_VALOR,
  acaoGravacao, registrarCriado, removerRegistro, itensParaRemover,
  itensGravados, limiteHojeDisponivel
} from '../lib/onboardingRascunho'

/**
 * Onboarding simplificado - 4 etapas
 * 1. Boas-vindas   2. Seu dinheiro   3. Seus compromissos   4. Tudo pronto
 *
 * Estado inteiro vive no Rascunho (onboardingRascunho.js), com autosave em
 * localStorage por usuário. As etapas 2-4 abaixo são provisórias (ver STUB)
 * e serão substituídas pelas tarefas 5, 6, 7.1 e 8.1.
 */

const TITULOS = ['Boas-vindas', 'Seu dinheiro', 'Seus compromissos', 'Tudo pronto']
const DEBOUNCE_MS = 300

// Máscara monetária local: o estado continua em reais, nunca em centavos.
function formatarSaldoOnboarding(valor) {
  if (valor == null || valor === '') return ''
  if (valor === '-') return '-'
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return ''
  return numero.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function interpretarSaldoOnboarding(texto, permitirNegativo = false) {
  const negativo = permitirNegativo && texto.trim().startsWith('-')
  const digitos = texto.replace(/\D/g, '')
  if (!digitos) return negativo ? '-' : ''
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
        onBlur={() => { if (valor === '-') onChangeValor('') }}
      />
    </div>
  )
}

// Lista editável simples (STUB das etapas 2 e 3): descrição, valor e dia.
function ListaItens({ itens, rotuloAdd, placeholderDesc, aoAlterar, aoAdicionar, aoRemover }) {
  return (
    <div className="space-y-3">
      {itens.map((item) => (
        <div key={item.uid} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
          <div className="flex-1 space-y-2 min-w-0">
            <input
              type="text"
              value={item.descricao ?? ''}
              onChange={(e) => aoAlterar(item.uid, { descricao: e.target.value })}
              placeholder={placeholderDesc}
              aria-label="Descrição"
              className="input text-sm"
            />
            <div className="flex gap-2">
              <InputMoeda
                valor={item.valor}
                onChangeValor={(v) => aoAlterar(item.uid, { valor: v })}
                className="input text-sm"
                placeholder="R$ 0,00"
                aria-label="Valor em reais"
              />
              <input
                type="number" min="1" max="31" inputMode="numeric"
                value={item.dia ?? ''}
                onChange={(e) => aoAlterar(item.uid, { dia: e.target.value })}
                placeholder="Dia"
                aria-label="Dia do mês (1 a 31)"
                className="input text-sm !w-24 shrink-0"
              />
            </div>
          </div>
          <button
            type="button" onClick={() => aoRemover(item.uid)}
            aria-label="Remover item"
            className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
          >
            <X size={18} />
          </button>
        </div>
      ))}
      <button aria-label="Adicionar" type="button" onClick={aoAdicionar} className="btn-secondary w-full flex items-center justify-center gap-2">
        <Plus size={18} />
        {rotuloAdd}
      </button>
    </div>
  )
}

// Botão "Não utilizo": alterna a seção sem apagar o que foi digitado.
function BotaoNaoUtilizo({ ativo, aoAlternar }) {
  return (
    <button
      type="button" onClick={aoAlternar} aria-pressed={ativo}
      className={`shrink-0 text-sm font-medium px-3 py-2 rounded-lg border-2 transition-all ${ativo ? 'border-marca bg-marca/5 text-marca' : 'border-gray-300 text-gray-700 hover:border-gray-400'}`}
    >
      {ativo ? 'Não utilizo ✓' : 'Não utilizo'}
    </button>
  )
}

export default function OnboardingNovo6Etapas({ aoConcluir }) {
  const { usuario, perfilProprio, modoConsultoria, atualizarPreferenciasLimite,
    marcarOnboardingConcluido, atualizarPerfilOpcional } = useAuth()
  const [r, setR] = useState(() => rascunhoVazio())
  const [carregado, setCarregado] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const navigate = useNavigate()
  const rRef = useRef(r)
  rRef.current = r

  // Restaura o Rascunho do usuário (inválido/ausente => Etapa 1 vazia).
  useEffect(() => {
    if (!usuario?.id) return
    const salvo = lerRascunho(usuario.id)
    if (salvo) setR(salvo)
    setCarregado(true)
  }, [usuario?.id])

  // Autosave com debounce, só depois da restauração (não sobrescreve o salvo).
  useEffect(() => {
    if (!usuario?.id || !carregado) return undefined
    const t = setTimeout(() => gravarRascunho(usuario.id, r), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [r, usuario?.id, carregado])

  // Saldo já cadastrado no banco: exibido e nunca sobrescrito pelo onboarding.
  const saldoExistente = perfilProprio?.saldo_base_data && perfilProprio?.saldo_base != null
    ? Number(perfilProprio.saldo_base).toFixed(2) : null

  function alterarRenda(uid, campos) {
    const c = { ...campos }
    if ('dia' in c) {
      const bruto = String(c.dia ?? '').trim()
      const ok = normalizarDia(bruto)
      if (bruto !== '' && ok === '') return // fora de 1-31: ignora a digitação
      c.dia = ok
    }
    setR(a => ({ ...a, rendas: definirItem(a.rendas, uid, c) }))
  }

  function alterarCartao(uid, campos) {
    const c = { ...campos }
    for (const k of ['diaFechamento', 'diaVencimento']) {
      if (k in c) {
        const bruto = String(c[k] ?? '').trim()
        const ok = normalizarDia(bruto)
        if (bruto !== '' && ok === '') return
        c[k] = ok
      }
    }
    setR(a => ({ ...a, cartoes: definirItem(a.cartoes, uid, c) }))
  }

  function removerCartao(uid) {
    setR(a => ({
      ...a,
      cartoes: removerItem(a.cartoes, uid),
      faturas: a.faturas.filter(f => f.cartaoUid !== uid),
    }))
  }

  // Uma fatura por cartão: uid derivado do cartão, valor opcional.
  function alterarFatura(cartaoUid, valor) {
    setR(a => ({ ...a, faturas: definirItem(a.faturas, `f_${cartaoUid}`, { cartaoUid, valor }) }))
  }

  const atualizar = (patch) => setR(atual => ({ ...atual, ...patch }))
  const etapa = r.etapa
  const percentual = Math.round((etapa / TOTAL_ETAPAS) * 100)

  function irPara(n) {
    setErro('')
    atualizar({ etapa: Math.min(TOTAL_ETAPAS, Math.max(1, n)) })
  }

  // Etapa 1: avanço nunca é bloqueado; falha ao gravar objetivos é absorvida.
  async function avancarDaEtapa1() {
    irPara(2)
    try {
      await atualizarPerfilOpcional?.({ objetivos_financeiros: rRef.current.objetivos })
    } catch (err) {
      console.warn('Objetivos não gravados no perfil (mantidos no rascunho):', err)
    }
  }

  const listaOps = (chave) => ({
    aoAlterar: (uid, campos) => setR(a => ({ ...a, [chave]: definirItem(a[chave], uid, campos) })),
    aoAdicionar: () => setR(a => ({ ...a, [chave]: definirItem(a[chave], novoUid(), { descricao: '', valor: '', dia: '' }) })),
    aoRemover: (uid) => setR(a => ({ ...a, [chave]: removerItem(a[chave], uid) })),
  })

  // Gravação_Final idempotente (tarefa 7.1). Persiste registrosCriados no
  // Rascunho após cada escrita, atualiza itens editados e remove os excluídos.
  // Não conclui o onboarding nem navega.
  async function executarGravacaoFinal() {
    if (!usuario?.id) throw new Error('Sessão inválida')
    if (modoConsultoria) throw new Error('Modo consultoria: edição bloqueada')
    const uid = usuario.id
    const hoje = hojeISO()
    const dados = rRef.current
    let reg = dados.registrosCriados || {}
    const ids = {} // uid do item -> id no banco (criado, conhecido ou já existente)
    const GRUPO_CACHE = { receitas: 'receitas', despesas: 'despesas', cartoes: 'cartoes', faturas_cartao: 'cartoes' }

    const persistir = () => {
      gravarRascunho(uid, { ...rRef.current, registrosCriados: reg })
      const atual = reg
      setR(a => ({ ...a, registrosCriados: atual }))
    }
    const aposEscrita = (tabela) => invalidarDados(uid, GRUPO_CACHE[tabela])

    // Saldo: só se ainda não existe no banco e o campo foi informado ("0,00" conta).
    const { data: perfilAtual, error: erroPerfil } = await supabase
      .from('perfis').select('saldo_base_data').eq('id', uid).single()
    if (erroPerfil) throw erroPerfil
    if (!perfilAtual.saldo_base_data && !ehCampoVazio(dados.saldo)) {
      const valor = lerValor(dados.saldo)
      if (valor === null) throw new Error('Saldo inválido')
      await atualizarPreferenciasLimite({ saldo_base: valor, saldo_base_data: hoje })
    }

    const buscarExistentes = async (tabela, campo) => {
      let consulta = supabase.from(tabela).select(`id, ${campo}`).eq('usuario_id', uid)
      if (tabela === 'receitas' || tabela === 'despesas') consulta = consulta.eq('recorrente', true)
      const { data, error } = await consulta
      if (error) throw error
      return new Map((data || []).map(x => [String(x[campo] ?? '').trim().toLowerCase(), x.id]))
    }

    const removerExcluidos = async (tabela, lista) => {
      for (const item of itensParaRemover(lista, reg, tabela)) {
        const { error } = await supabase.from(tabela).delete().eq('id', item.idBanco).eq('usuario_id', uid)
        if (error) throw error
        reg = removerRegistro(reg, item.uid)
        persistir()
        aposEscrita(tabela)
      }
    }

    // montar(item) devolve o payload ou null (item incompleto: nada é gravado).
    const sincronizar = async (tabela, lista, montar, campoNome) => {
      await removerExcluidos(tabela, lista)
      let existentes = null
      for (const item of lista) {
        const payload = montar(item)
        if (!payload) continue
        const acao = acaoGravacao(item, reg)
        if (acao.tipo === 'pular') {
          ids[item.uid] = acao.idBanco
        } else if (acao.tipo === 'atualizar') {
          const { error } = await supabase.from(tabela).update(payload)
            .eq('id', acao.idBanco).eq('usuario_id', uid)
          if (error) throw error
          reg = registrarCriado(reg, item, tabela, acao.idBanco)
          ids[item.uid] = acao.idBanco
          persistir()
          aposEscrita(tabela)
        } else if (acao.tipo === 'criar') {
          if (campoNome) {
            if (!existentes) existentes = await buscarExistentes(tabela, campoNome)
            const achado = existentes.get(String(payload[campoNome]).trim().toLowerCase())
            if (achado) { ids[item.uid] = achado; continue } // já cadastrado: não duplica
          }
          const linha = { ...payload, usuario_id: uid }
          // Cartão pré-existente reaproveitado: nunca altera fatura existente (só insere se não houver).
          const cartaoCriadoAqui = tabela !== 'faturas_cartao' || Boolean(reg[item.cartaoUid])
          if (!cartaoCriadoAqui) {
            const { data: jaExiste, error: erroFat } = await supabase.from(tabela).select('id')
              .eq('usuario_id', uid).eq('cartao_id', payload.cartao_id).eq('ano_mes', payload.ano_mes).limit(1)
            if (erroFat) throw erroFat
            if (jaExiste && jaExiste.length > 0) { ids[item.uid] = jaExiste[0].id; continue }
          }
          const consulta = tabela === 'faturas_cartao' && cartaoCriadoAqui
            ? supabase.from(tabela).upsert(linha, { onConflict: 'cartao_id,ano_mes' })
            : supabase.from(tabela).insert([linha])
          const { data, error } = await consulta.select('id').single()
          if (error) throw error
          reg = registrarCriado(reg, item, tabela, data.id)
          ids[item.uid] = data.id
          persistir()
          aposEscrita(tabela)
        }
      }
    }

    const rendas = dados.naoTenhoRenda ? [] : dados.rendas
    await sincronizar('receitas', rendas, (i) => {
      const p = prepararRenda(i, hoje)
      if (!p.gravar || !p.payload.data) return null
      return { descricao: p.payload.descricao, valor: p.payload.valor, data: p.payload.data, recorrente: true, frequencia: 'mensal' }
    }, 'descricao')

    const despesas = dados.naoTenhoDespesa ? [] : dados.despesas
    await sincronizar('despesas', despesas, (i) => {
      const valor = lerValor(i.valor)
      const data = proximaDataAlvo(i.dia, hoje)?.data
      if (ehCampoVazio(i.descricao) || valor === null || !data) return null
      return { descricao: String(i.descricao).trim(), valor, data, recorrente: true, frequencia: 'mensal', tipo_despesa: 'fixa' }
    }, 'descricao')

    const cartoes = dados.naoTenhoCartao ? [] : dados.cartoes
    const cartoesValidos = cartoes.filter(c => prepararCartao(c).gravar)
    const faturasPossiveis = dados.naoTenhoFatura ? [] : dados.faturas.filter(f =>
      cartoesValidos.some(c => c.uid === f.cartaoUid) && lerValor(f.valor) !== null && lerValor(f.valor) >= 0)
    // Faturas excluídas saem antes dos cartões (evita violar a FK ao remover o cartão).
    await removerExcluidos('faturas_cartao', faturasPossiveis)
    await sincronizar('cartoes', cartoes, (c) => {
      const p = prepararCartao(c)
      return p.gravar ? { ...p.payload, cor: '#6366f1' } : null
    }, 'nome')

    const faturas = faturasPossiveis
      .filter(f => ids[f.cartaoUid])
      .map(f => {
        const c = cartoesValidos.find(x => x.uid === f.cartaoUid)
        const comp = competenciaPrimeiraParcela(hoje, Number(c.diaFechamento))
        return { ...f, cartaoId: ids[f.cartaoUid], anoMes: anoMesChave(comp.ano, comp.mes), vencimentoDia: Number(c.diaVencimento) }
      })
    await sincronizar('faturas_cartao', faturas, (f) => ({
      cartao_id: f.cartaoId, ano_mes: f.anoMes, valor_total: lerValor(f.valor), vencimento_dia: f.vencimentoDia,
    }))
  }

  // STUB da conclusão (tarefa 8.1): chama a gravação e marca o onboarding concluído.
  const gravandoRef = useRef(false)
  async function concluir() {
    if (!usuario?.id || gravandoRef.current) return
    gravandoRef.current = true
    setSalvando(true)
    setErro('')
    try {
      await executarGravacaoFinal()
      // Navega ANTES de liberar o app: o onboarding ainda está montado, então a Home nunca aparece.
      navigate('/calendario', { replace: true })
      await marcarOnboardingConcluido()
      apagarRascunho(usuario.id)
      if (aoConcluir) await aoConcluir()
    } catch (err) {
      console.error('Erro ao concluir onboarding:', err)
      setErro('Não foi possível salvar agora. ' + (err?.message || '') + ' Tente novamente.')
    } finally {
      gravandoRef.current = false
      setSalvando(false)
    }
  }

  // Resumo da Etapa 4: só itens completos, com as mesmas regras da gravação.
  const hojeStr = hojeISO()
  const saldoResumo = saldoExistente ?? r.saldo
  const rendasOk = r.naoTenhoRenda ? [] : r.rendas.filter(i => { const p = prepararRenda(i, hojeStr); return p.gravar && p.payload.data })
  const despesasOk = r.naoTenhoDespesa ? [] : r.despesas.filter(i => !ehCampoVazio(i.descricao) && lerValor(i.valor) !== null && proximaDataAlvo(i.dia, hojeStr)?.data)
  const cartoesOk = r.naoTenhoCartao ? [] : r.cartoes.filter(c => prepararCartao(c).gravar)
  const faturasOk = r.naoTenhoFatura ? [] : r.faturas.filter(f => cartoesOk.some(c => c.uid === f.cartaoUid) && lerValor(f.valor) !== null && lerValor(f.valor) >= 0)
  const resumo = itensGravados({ saldo: saldoResumo, rendas: rendasOk, despesas: despesasOk, cartoes: cartoesOk, faturas: faturasOk })
  const textoResumo = (it) => {
    const n = it.quantidade
    const nomes = { renda: ['renda', 'rendas'], despesa: ['despesa recorrente', 'despesas recorrentes'], cartao: ['cartão', 'cartões'], fatura: ['fatura atual', 'faturas atuais'] }
    if (it.tipo === 'saldo') return 'Saldo atual: ' + Number(it.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    return n + ' ' + nomes[it.tipo][n === 1 ? 0 : 1]
  }
  // Limite de hoje: regra única de saldo do app (calcularSaldoDisponivel), sem fórmula nova.
  // Rendas/despesas do onboarding são datadas após hoje, então não entram no saldo de hoje.
  const limiteHoje = limiteHojeDisponivel({ saldoInformado: saldoResumo, rendasGravadas: rendasOk })
    ? calcularSaldoDisponivel({ saldoBase: lerValor(saldoResumo), marco: hojeStr, hoje: hojeStr }).saldo
    : null

  const Navegacao = ({ aoAvancar, rotulo = 'Continuar', desabilitado = false }) => (
    <div className="flex gap-3">
      {etapa > 1 && (
        <button type="button" onClick={() => irPara(etapa - 1)}
          className="btn-secondary flex-1 flex items-center justify-center gap-2 !py-4">
          <ArrowLeft size={18} />
          Voltar
        </button>
      )}
      <button type="button" onClick={aoAvancar} disabled={desabilitado}
        className="btn-primary flex-1 flex items-center justify-center gap-2 !py-4 disabled:opacity-60">
        {desabilitado ? <Loader2 size={18} className="animate-spin" /> : null}
        {rotulo}
        {!desabilitado && <ArrowRight size={18} />}
      </button>
    </div>
  )

  return (
    <div
      className="min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-gradient-to-br from-marca/10 to-white flex flex-col"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      <div className="bg-white border-b border-gray-200 py-4 px-4">
        <div className="max-w-4xl w-full mx-auto">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-lg font-bold text-gray-900">{TITULOS[etapa - 1]}</h1>
            <span className="text-sm text-gray-500">Etapa {etapa} de {TOTAL_ETAPAS}</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2" role="progressbar"
            aria-valuemin={1} aria-valuemax={TOTAL_ETAPAS} aria-valuenow={etapa}>
            <div className="bg-marca h-2 rounded-full transition-all duration-300"
              style={{ width: `${percentual}%` }} />
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col py-6 sm:py-10 px-4 sm:px-8">
        <div className="max-w-4xl w-full mx-auto my-auto space-y-4">
          {/* ETAPA 1: Boas-vindas */}
          {etapa === 1 && (
            <>
              <div className="card space-y-6 !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center">
                  <div className="w-20 h-20 bg-marca rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Sparkles size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                    Bem-vindo ao Almeida Finance
                  </h2>
                  <p className="text-sm text-gray-500">
                    Em poucos passos você vê quanto pode gastar hoje. Tudo é opcional e você pode ajustar depois.
                  </p>
                </div>
                <div>
                  <p className="label">O que você quer alcançar? (opcional)</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {OBJETIVOS_FINANCEIROS.map(o => {
                      const ativo = r.objetivos.includes(o.id)
                      return (
                        <button
                          key={o.id} type="button" aria-pressed={ativo}
                          onClick={() => atualizar({ objetivos: alternarObjetivo(r.objetivos, o.id) })}
                          className={`flex items-center justify-between gap-3 p-4 border-2 rounded-xl text-left transition-all ${ativo ? 'border-marca bg-marca/5' : 'border-gray-200 hover:border-gray-300'}`}
                        >
                          <span className="font-medium text-gray-900">{o.label}</span>
                          {ativo && <Check size={18} className="text-marca shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
              <Navegacao aoAvancar={avancarDaEtapa1} />
            </>
          )}

          {/* ETAPA 2: saldo e rendas */}
          {etapa === 2 && (
            <>
              <div className="card space-y-5 !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center">
                  <div className="w-20 h-20 bg-marca rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Wallet size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2">Seu dinheiro</h2>
                  <p className="text-sm text-gray-500">Saldo atual e rendas. Pode deixar em branco.</p>
                </div>
                <div>
                  <label className="label" htmlFor="ob-saldo">Saldo atual (R$)</label>
                  <InputMoeda
                    id="ob-saldo"
                    valor={saldoExistente ?? r.saldo} permitirNegativo
                    onChangeValor={(v) => { if (saldoExistente === null) atualizar({ saldo: v }) }}
                    disabled={saldoExistente !== null}
                    className="input !text-2xl font-bold text-center !py-4"
                    aria-label="Saldo bancário atual em reais"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {saldoExistente !== null
                      ? 'Seu saldo já está cadastrado e não será alterado aqui.'
                      : 'Se não souber agora, deixe em branco e informe depois.'}
                  </p>
                </div>
                <label className="flex items-center gap-3 p-3 rounded-xl border-2 border-gray-200 text-sm font-medium text-gray-800 cursor-pointer">
                  <input type="checkbox" className="w-5 h-5" checked={r.naoTenhoRenda}
                    onChange={(e) => atualizar({ naoTenhoRenda: e.target.checked })} />
                  Não possuo renda fixa
                </label>
                <div className={r.naoTenhoRenda ? 'opacity-50' : ''} aria-disabled={r.naoTenhoRenda}>
                  <div className="space-y-3">
                    {r.rendas.map((item) => {
                      const semValor = !ehCampoVazio(item.descricao) && lerValor(item.valor) === null
                      return (
                        <div key={item.uid} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
                          <div className="flex-1 space-y-2 min-w-0">
                            <input
                              type="text" value={item.descricao ?? ''} disabled={r.naoTenhoRenda}
                              onChange={(e) => alterarRenda(item.uid, { descricao: e.target.value })}
                              placeholder="Ex: Salário" aria-label="Descrição da renda"
                              className="input text-sm"
                            />
                            <div className="flex gap-2">
                              <InputMoeda
                                valor={item.valor} disabled={r.naoTenhoRenda}
                                onChangeValor={(v) => alterarRenda(item.uid, { valor: v })}
                                className="input text-sm" aria-label="Valor da renda em reais"
                              />
                              <input
                                type="number" min="1" max="31" inputMode="numeric"
                                value={item.dia ?? ''} disabled={r.naoTenhoRenda}
                                onChange={(e) => alterarRenda(item.uid, { dia: e.target.value })}
                                placeholder="Dia" aria-label="Dia de recebimento (1 a 31)"
                                className="input text-sm !w-24 shrink-0"
                              />
                            </div>
                            {semValor && !r.naoTenhoRenda && (
                              <p role="alert" className="text-xs text-amber-600">{AVISO_RENDA_SEM_VALOR}</p>
                            )}
                          </div>
                          <button
                            type="button" disabled={r.naoTenhoRenda}
                            onClick={() => setR(a => ({ ...a, rendas: removerItem(a.rendas, item.uid) }))}
                            aria-label="Remover renda"
                            className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                          >
                            <X size={18} />
                          </button>
                        </div>
                      )
                    })}
                    <button
                      type="button" disabled={r.naoTenhoRenda}
                      onClick={() => setR(a => ({ ...a, rendas: definirItem(a.rendas, novoUid(), { descricao: '', valor: '', dia: '' }) }))}
                      className="btn-secondary w-full flex items-center justify-center gap-2"
                    >
                      <Plus size={18} />
                      Adicionar renda
                    </button>
                  </div>
                </div>
              </div>
              <Navegacao aoAvancar={() => irPara(3)} />
            </>
          )}

          {/* ETAPA 3 (STUB — tarefas 6 e 7.1): despesas; cartões/faturas virão depois */}
          {etapa === 3 && (
            <>
              <div className="card space-y-5 !p-6 sm:!p-10 !rounded-3xl shadow-lg">
                <div className="text-center">
                  <div className="w-20 h-20 bg-red-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <TrendingDown size={32} className="text-white" />
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2">Seus compromissos</h2>
                  <p className="text-sm text-gray-500">
                    Tudo aqui é opcional. Você pode configurar depois em Despesas e Cartões.
                  </p>
                </div>

                {/* Despesas recorrentes */}
                <section className="space-y-3" aria-label="Despesas recorrentes">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold text-gray-900">Despesas recorrentes</h3>
                    <BotaoNaoUtilizo ativo={r.naoTenhoDespesa}
                      aoAlternar={() => atualizar({ naoTenhoDespesa: !r.naoTenhoDespesa })} />
                  </div>
                  {r.naoTenhoDespesa ? (
                    <p className="text-xs text-gray-500">Marcado como não utilizo. O que você digitou fica guardado.</p>
                  ) : (
                    <ListaItens itens={r.despesas} rotuloAdd="Adicionar despesa"
                      placeholderDesc="Ex: Aluguel" {...listaOps('despesas')} />
                  )}
                </section>

                {/* Cartões de crédito */}
                <section className="space-y-3" aria-label="Cartões de crédito">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                      <CreditCard size={18} /> Cartões de crédito
                    </h3>
                    <BotaoNaoUtilizo ativo={r.naoTenhoCartao}
                      aoAlternar={() => atualizar({ naoTenhoCartao: !r.naoTenhoCartao })} />
                  </div>
                  {r.naoTenhoCartao ? (
                    <p className="text-xs text-gray-500">Marcado como não utilizo. O que você digitou fica guardado.</p>
                  ) : (
                    <div className="space-y-3">
                      {r.cartoes.map((c) => {
                        const prep = prepararCartao(c)
                        return (
                          <div key={c.uid} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
                            <div className="flex-1 space-y-2 min-w-0">
                              <input
                                type="text" value={c.nome ?? ''}
                                onChange={(e) => alterarCartao(c.uid, { nome: e.target.value })}
                                placeholder="Nome do cartão (ex: Nubank)" aria-label="Nome do cartão"
                                className="input text-sm"
                              />
                              <div className="flex gap-2">
                                <input
                                  type="number" min="1" max="31" inputMode="numeric"
                                  value={c.diaFechamento ?? ''}
                                  onChange={(e) => alterarCartao(c.uid, { diaFechamento: e.target.value })}
                                  placeholder="Fecha dia" aria-label="Dia de fechamento (1 a 31)"
                                  className="input text-sm"
                                />
                                <input
                                  type="number" min="1" max="31" inputMode="numeric"
                                  value={c.diaVencimento ?? ''}
                                  onChange={(e) => alterarCartao(c.uid, { diaVencimento: e.target.value })}
                                  placeholder="Vence dia" aria-label="Dia de vencimento (1 a 31)"
                                  className="input text-sm"
                                />
                              </div>
                              <InputMoeda
                                valor={c.limite}
                                onChangeValor={(v) => alterarCartao(c.uid, { limite: v })}
                                className="input text-sm" placeholder="R$ 0,00"
                                aria-label="Limite do cartão em reais (opcional)"
                              />
                              <p className="text-xs text-gray-500">Limite é opcional.</p>
                              {!prep.gravar && (
                                <p role="alert" className="text-xs text-amber-600">{prep.aviso}</p>
                              )}
                            </div>
                            <button
                              type="button" onClick={() => removerCartao(c.uid)}
                              aria-label="Remover cartão"
                              className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                            >
                              <X size={18} />
                            </button>
                          </div>
                        )
                      })}
                      <button
                        type="button"
                        onClick={() => setR(a => ({ ...a, cartoes: definirItem(a.cartoes, novoUid(), { nome: '', diaFechamento: '', diaVencimento: '', limite: '' }) }))}
                        className="btn-secondary w-full flex items-center justify-center gap-2"
                      >
                        <Plus size={18} />
                        Adicionar cartão
                      </button>
                    </div>
                  )}
                </section>

                {/* Faturas atuais (por cartão) */}
                <section className="space-y-3" aria-label="Faturas atuais">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold text-gray-900">Faturas atuais</h3>
                    <BotaoNaoUtilizo ativo={r.naoTenhoFatura}
                      aoAlternar={() => atualizar({ naoTenhoFatura: !r.naoTenhoFatura })} />
                  </div>
                  {r.naoTenhoFatura ? (
                    <p className="text-xs text-gray-500">Marcado como não utilizo. O que você digitou fica guardado.</p>
                  ) : r.naoTenhoCartao || !r.cartoes.some(c => !ehCampoVazio(c.nome)) ? (
                    <p className="text-xs text-gray-500">Adicione um cartão acima para informar o valor da fatura atual.</p>
                  ) : (
                    <div className="space-y-2">
                      {r.cartoes.filter(c => !ehCampoVazio(c.nome)).map((c) => {
                        const f = r.faturas.find(x => x.cartaoUid === c.uid)
                        return (
                          <div key={c.uid} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                            <span className="flex-1 min-w-0 truncate text-sm font-medium text-gray-800">{c.nome}</span>
                            <div className="w-40 shrink-0">
                              <InputMoeda
                                valor={f?.valor ?? ''}
                                onChangeValor={(v) => alterarFatura(c.uid, v)}
                                className="input text-sm" placeholder="R$ 0,00"
                                aria-label={`Valor da fatura atual de ${c.nome} (opcional)`}
                              />
                            </div>
                          </div>
                        )
                      })}
                      <p className="text-xs text-gray-500">Valor da fatura é opcional.</p>
                    </div>
                  )}
                </section>
              </div>
              <Navegacao aoAvancar={() => irPara(4)} />
            </>
          )}

          {/* ETAPA 4: Tudo pronto */}
          {etapa === 4 && (
            <>
              <div className="card space-y-5 !p-6 sm:!p-10 !rounded-3xl shadow-lg text-center">
                <div className="w-20 h-20 bg-green-500 rounded-2xl flex items-center justify-center mx-auto">
                  <CheckCircle2 size={32} className="text-white" />
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-gray-900">Tudo pronto</h2>
                {resumo.length === 0 ? (
                  <p className="text-sm text-gray-500">Nada foi cadastrado por enquanto. Você pode cadastrar ou ajustar seus dados quando quiser.</p>
                ) : (
                  <ul className="text-left space-y-2 max-w-sm mx-auto" aria-label="Resumo do que será cadastrado">
                    {resumo.map(it => (
                      <li key={it.tipo} className="flex items-center gap-2 text-sm text-gray-800">
                        <Check size={16} className="text-green-600 shrink-0" />
                        {textoResumo(it)}
                      </li>
                    ))}
                  </ul>
                )}
                {limiteHoje !== null ? (
                  <div className="rounded-2xl bg-marca/5 p-4">
                    <p className="text-sm text-gray-600">Saldo disponível hoje</p>
                    <p className="text-3xl font-bold text-gray-900 tabular-nums">
                      {limiteHoje.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">O limite para gastar hoje, já descontando seus compromissos, aparece na tela inicial.</p>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">Informe seu saldo e uma renda para ver quanto pode gastar hoje. Você pode fazer isso depois.</p>
                )}
                {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
              </div>
              <Navegacao aoAvancar={concluir} rotulo="Começar a usar" desabilitado={salvando} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

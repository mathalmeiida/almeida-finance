import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Wallet, TrendingUp, TrendingDown, Gift, CreditCard, PiggyBank } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useEtapasAparelho } from '../hooks/useEtapasAparelho'
import CardProgressivo from './CardProgressivo'

/**
 * "Configure seu Almeida Finance" (Home Individual).
 *
 * Mostra uma etapa pendente por vez, na ordem abaixo. Cada etapa só avança
 * quando o dado existe de fato (consultado no banco ao voltar para a Home) ou
 * quando o usuário registra uma decisão: "Não possuo" (persistida) ou
 * "Mais tarde" (vale até fechar o app; em notificações e instalação, fica
 * guardada no aparelho). Some quando todas as etapas aplicáveis estão resolvidas.
 *
 * Progresso preservado: "Não possuo" antigo em perfis.preferencias.configuracao_inicial
 * continua valendo, e configuracao_inicial.completado = true mantém o card oculto.
 */
const ETAPAS = [
  { id: 'saldo', titulo: 'Informar saldo atual', descricao: 'Quanto você tem disponível hoje. Pode ser R$ 0,00.', icone: Wallet, acao: 'Informar saldo' },
  { id: 'receitas', titulo: 'Cadastrar receitas', descricao: 'Salário e outras entradas do mês.', icone: TrendingUp, rota: '/receitas?novo=1', podeNaoPossuir: true },
  { id: 'despesas', titulo: 'Cadastrar despesas', descricao: 'Contas fixas e gastos do mês.', icone: TrendingDown, rota: '/despesas?novo=1', podeNaoPossuir: true },
  { id: 'beneficios', titulo: 'Configurar VR e VA', descricao: 'Vale-refeição e vale-alimentação.', icone: Gift, rota: '/beneficios?novo=1', podeNaoPossuir: true },
  { id: 'cartoes', titulo: 'Cadastrar cartões', descricao: 'Limite, fechamento e vencimento.', icone: CreditCard, rota: '/cartoes?novo=1', podeNaoPossuir: true },
  { id: 'reserva', titulo: 'Configurar reserva financeira', descricao: 'Defina quanto guardar para emergências.', icone: PiggyBank, rota: '/metas?configurar=reserva#reserva-emergencia' },
]
const chaveNaoPossui = uid => `af-config-inicial:${uid}`
const chaveSessao = uid => `af-config-adiadas:${uid}`
function lerJSON(armazenamento, chave) {
  try { return JSON.parse(armazenamento.getItem(chave) || '{}') || {} } catch { return {} }
}

export default function CardConfiguracaoInicial({ onInformarSaldo }) {
  const { usuario, perfil, atualizarPreferenciasLimite, somenteLeitura } = useAuth()
  const navigate = useNavigate()
  const uid = usuario?.id
  const aparelho = useEtapasAparelho(uid)
  const [contagens, setContagens] = useState(null)
  const [naoPossuiLocal, setNaoPossuiLocal] = useState({})
  const [adiadasSessao, setAdiadasSessao] = useState({})
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!uid) return
    setNaoPossuiLocal(lerJSON(localStorage, chaveNaoPossui(uid)))
    setAdiadasSessao(lerJSON(sessionStorage, chaveSessao(uid)))
  }, [uid])

  useEffect(() => {
    if (!uid) return undefined
    let vivo = true
    async function verificar() {
      try {
        const contar = tabela => supabase.from(tabela).select('id', { count: 'exact', head: true }).eq('usuario_id', uid).limit(1)
        const r = await Promise.all(['receitas', 'despesas', 'beneficios', 'cartoes', 'investimentos'].map(contar))
        if (r.some(x => x.error)) return // sem confirmação do banco, não marca nada
        const [receitas, despesas, beneficios, cartoes, investimentos] = r.map(x => (x.count || 0) > 0)
        if (vivo) setContagens({ receitas, despesas, beneficios, cartoes, investimentos })
      } catch { /* mantém o último estado conhecido */ }
    }
    verificar()
    const aoVoltar = () => { if (document.visibilityState === 'visible') verificar() }
    window.addEventListener('focus', aoVoltar)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => { vivo = false; window.removeEventListener('focus', aoVoltar); document.removeEventListener('visibilitychange', aoVoltar) }
  }, [uid])

  const cfgBanco = perfil?.preferencias?.configuracao_inicial || {}
  const naoPossui = { ...(cfgBanco.nao_possui || {}), ...naoPossuiLocal }

  const estado = useMemo(() => {
    if (!contagens || !perfil) return null
    const feita = {
      saldo: perfil.saldo_base != null,
      receitas: contagens.receitas,
      despesas: contagens.despesas,
      beneficios: contagens.beneficios,
      cartoes: contagens.cartoes,
      reserva: contagens.investimentos || perfil.preferencias?.percentual_reserva_emergencia != null,
    }
    const dados = ETAPAS.map(e => ({ ...e, resolvida: feita[e.id] || (e.podeNaoPossuir && !!naoPossui[e.id]) }))
    const disp = aparelho.etapas.filter(e => e.aplicavel || e.feita).map(e => ({ ...e, resolvida: e.feita || e.adiada }))
    const todas = [...dados, ...disp]
    const resolvidas = todas.filter(e => e.resolvida).length
    const atual = todas.find(e => !e.resolvida && !adiadasSessao[e.id]) || null
    return { atual, percentual: Math.round((resolvidas / todas.length) * 100), pendentes: todas.length - resolvidas }
  }, [contagens, perfil, naoPossui, aparelho.etapas, adiadasSessao])

  // Progresso real gravado no perfil: preservado entre aparelhos e lido pela
  // Gestão de usuários (no lugar do antigo onboarding_concluido).
  const percentualAtual = estado?.percentual
  useEffect(() => {
    if (percentualAtual == null || somenteLeitura || !perfil || !atualizarPreferenciasLimite) return
    const cfg = perfil.preferencias?.configuracao_inicial || {}
    if (cfg.progresso === percentualAtual) return
    const preferencias = { ...(perfil.preferencias || {}), configuracao_inicial: { ...cfg, progresso: percentualAtual, progresso_em: new Date().toISOString() } }
    atualizarPreferenciasLimite({ preferencias }).catch(() => { /* tenta de novo na próxima visita */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [percentualAtual])

  if (!uid || !perfil || cfgBanco.completado || !estado || estado.pendentes === 0 || !estado.atual) return null
  const etapa = estado.atual

  function maisTarde() {
    setErro('')
    if (etapa.maisTarde) return aparelho.adiar(etapa.id) // notificações/instalação: decisão do aparelho
    const novo = { ...adiadasSessao, [etapa.id]: true }
    try { sessionStorage.setItem(chaveSessao(uid), JSON.stringify(novo)) } catch { /* ignora */ }
    setAdiadasSessao(novo)
  }
  async function naoPossuo() {
    setErro('')
    const id = etapa.id
    // Grava no perfil (vale em qualquer aparelho e após novo login) e mantém
    // a cópia local como reserva quando estiver sem conexão.
    if (!somenteLeitura && atualizarPreferenciasLimite) {
      setOcupado(true)
      try {
        const cfg = perfil.preferencias?.configuracao_inicial || {}
        const preferencias = { ...(perfil.preferencias || {}), configuracao_inicial: { ...cfg, nao_possui: { ...(cfg.nao_possui || {}), [id]: true } } }
        await atualizarPreferenciasLimite({ preferencias })
      } catch { /* decisão continua registrada neste aparelho */ } finally { setOcupado(false) }
    }
    const novo = { ...naoPossuiLocal, [id]: true }
    try { localStorage.setItem(chaveNaoPossui(uid), JSON.stringify(novo)) } catch { /* ignora */ }
    setNaoPossuiLocal(novo)
  }
  async function configurar() {
    setErro('')
    if (etapa.id === 'saldo') return onInformarSaldo ? onInformarSaldo() : navigate('/projecao')
    if (etapa.rota) return navigate(etapa.rota)
    if (!etapa.executar) return
    setOcupado(true)
    try { await etapa.executar() } catch (e) { setErro(e?.message || 'Não foi possível concluir agora.') } finally { setOcupado(false) }
  }

  return (
    <CardProgressivo
      testId="card-configuracao-inicial"
      titulo="Configure seu Almeida Finance"
      percentual={estado.percentual}
      etapa={etapa}
      ocupado={ocupado}
      erro={erro || (etapa.id === 'notificacoes' ? aparelho.erro : '')}
      onAcao={configurar}
      onNaoPossuo={etapa.podeNaoPossuir ? naoPossuo : undefined}
      onMaisTarde={maisTarde}
    />
  )
}

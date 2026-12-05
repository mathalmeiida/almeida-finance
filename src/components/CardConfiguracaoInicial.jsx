import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2, Circle, Bell, Wallet, TrendingUp, TrendingDown,
  CreditCard, Gift, PiggyBank, ChevronRight, ChevronDown
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

/**
 * Card de configuração inicial compacto.
 * 
 * Substitui o onboarding obrigatório por um card opcional que:
 * - Aparece na Home para usuários com dados essenciais faltantes
 * - Rastreia progresso automaticamente baseado nos dados existentes
 * - Desaparece quando todas as etapas aplicáveis forem concluídas
 * - Preserva dados de usuários existentes
 * - Reutiliza fluxos e componentes existentes
 * - Sempre inicia recolhido (título, subtítulo, progresso e seta); a seta expande
 *   as oito etapas. O estado aberto/fechado não é persistido.
 * 
 * Estado persistido em perfis.preferencias.configuracao_inicial:
 * {
 *   nao_possui: {                  // usuário marcou que não possui
 *     receitas: boolean,
 *     despesas: boolean,
 *     beneficios: boolean,
 *     cartoes: boolean
 *   },
 *   completado: boolean            // todas etapas aplicáveis concluídas
 * }
 */

// Etapas da configuração inicial
const ETAPAS = [
  {
    id: 'pwa',
    titulo: 'Adicionar à tela inicial',
    icone: Bell,
    rota: null,
    essencial: false,
    incentivado: true,
    verificar: (dados) => dados.pwaInstalado,
  },
  {
    id: 'notificacoes',
    titulo: 'Ativar notificações',
    icone: Bell,
    rota: null,
    essencial: false,
    incentivado: true,
    verificar: (dados) => dados.notificacoesAtivadas,
  },
  {
    id: 'saldo',
    titulo: 'Informar saldo atual',
    icone: Wallet,
    rota: '/configuracoes',
    essencial: true,
    verificar: (dados) => dados.temSaldo,
  },
  {
    id: 'receitas',
    titulo: 'Cadastrar receitas',
    icone: TrendingUp,
    rota: '/receitas',
    essencial: true,
    podeNaoPossuir: true,
    verificar: (dados, naoPossui) => naoPossui.receitas || dados.temReceitas,
  },
  {
    id: 'despesas',
    titulo: 'Cadastrar despesas',
    icone: TrendingDown,
    rota: '/despesas',
    essencial: true,
    podeNaoPossuir: true,
    verificar: (dados, naoPossui) => naoPossui.despesas || dados.temDespesas,
  },
  {
    id: 'beneficios',
    titulo: 'Configurar VR e VA',
    icone: Gift,
    rota: '/beneficios',
    essencial: false,
    podeNaoPossuir: true,
    verificar: (dados, naoPossui) => naoPossui.beneficios || dados.temBeneficios,
  },
  {
    id: 'cartoes',
    titulo: 'Cadastrar cartões',
    icone: CreditCard,
    rota: '/cartoes',
    essencial: false,
    podeNaoPossuir: true,
    verificar: (dados, naoPossui) => naoPossui.cartoes || dados.temCartoes,
  },
  {
    id: 'reserva',
    titulo: 'Configurar reserva financeira',
    icone: PiggyBank,
    rota: '/metas#reserva-emergencia',
    essencial: false,
    verificar: (dados) => dados.temReserva,
  },
]

export default function CardConfiguracaoInicial({ ambiente = 'pessoal' }) {
  const { usuario, perfil, atualizarPerfilOpcional } = useAuth()
  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  // Sempre inicia recolhido ao abrir a Home; só a seta expande. Não é persistido.
  const [recolhido, setRecolhido] = useState(true)

  const config = perfil?.preferencias?.configuracao_inicial || {
    nao_possui: {},
    completado: false,
  }

  useEffect(() => {
    if (!usuario?.id) return

    async function verificarDados() {
      try {
        // head: true não devolve linhas (data = null): a detecção usa o count.
        const [
          { count: receitas },
          { count: despesas },
          { count: beneficios },
          { count: cartoes },
          { count: investimentos },
        ] = await Promise.all([
          supabase.from('receitas').select('id', { count: 'exact', head: true }).eq('usuario_id', usuario.id).limit(1),
          supabase.from('despesas').select('id', { count: 'exact', head: true }).eq('usuario_id', usuario.id).limit(1),
          supabase.from('beneficios').select('id', { count: 'exact', head: true }).eq('usuario_id', usuario.id).limit(1),
          supabase.from('cartoes').select('id', { count: 'exact', head: true }).eq('usuario_id', usuario.id).limit(1),
          supabase.from('investimentos').select('id', { count: 'exact', head: true }).eq('usuario_id', usuario.id).limit(1),
        ])

        const pwaInstalado = window.matchMedia('(display-mode: standalone)').matches ||
          window.navigator.standalone === true

        const notificacoesAtivadas = 'Notification' in window &&
          Notification.permission === 'granted'

        setDados({
          temSaldo: perfil?.saldo_base != null,
          temReceitas: (receitas || 0) > 0,
          temDespesas: (despesas || 0) > 0,
          temBeneficios: (beneficios || 0) > 0,
          temCartoes: (cartoes || 0) > 0,
          temReserva: (investimentos || 0) > 0 || (perfil?.preferencias?.percentual_reserva_emergencia != null),
          pwaInstalado,
          notificacoesAtivadas,
        })
      } catch (error) {
        console.error('[CardConfiguracaoInicial] Erro ao verificar dados:', error)
      } finally {
        setCarregando(false)
      }
    }

    verificarDados()
    // Progresso atualizado ao voltar para a aba/janela (cadastros feitos em
    // outra tela ou dispositivo), sem recarregar a página.
    const aoVoltar = () => { if (document.visibilityState === 'visible') verificarDados() }
    window.addEventListener('focus', aoVoltar)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      window.removeEventListener('focus', aoVoltar)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [usuario?.id, perfil])

  const progresso = useMemo(() => {
    if (!dados) return { total: 0, concluidas: 0, percentual: 0, faltamEssenciais: false }

    const naoPossui = config.nao_possui || {}
    // "Não possuo" conta como etapa respondida: total fixo nas oito etapas,
    // para o percentual nunca passar de 100%.
    const aplicaveis = ETAPAS
    const concluidas = ETAPAS.filter(e => e.verificar(dados, naoPossui))
    const faltamEssenciais = ETAPAS.some(e => e.essencial && !e.verificar(dados, naoPossui))

    return {
      total: aplicaveis.length,
      concluidas: concluidas.length,
      percentual: aplicaveis.length > 0 ? Math.round((concluidas.length / aplicaveis.length) * 100) : 100,
      etapasConcluidas: concluidas.map(e => e.id),
      faltamEssenciais,
    }
  }, [dados, config.nao_possui])

  useEffect(() => {
    if (!dados || salvando || config.completado) return
    if (progresso.percentual === 100 && progresso.total > 0) {
      salvarConfig({ completado: true })
    }
  }, [progresso, dados, config.completado, salvando])

  async function salvarConfig(atualizacoes) {
    if (salvando) return
    setSalvando(true)

    try {
      const novaConfig = { ...config, ...atualizacoes }
      await atualizarPerfilOpcional({
        preferencias: {
          ...perfil?.preferencias,
          configuracao_inicial: novaConfig,
        },
      })
    } catch (error) {
      console.error('[CardConfiguracaoInicial] Erro ao salvar:', error)
    } finally {
      setSalvando(false)
    }
  }

  async function marcarNaoPossui(etapaId) {
    await salvarConfig({
      nao_possui: {
        ...config.nao_possui,
        [etapaId]: true,
      },
    })
  }

  async function desmarcarNaoPossui(etapaId) {
    const { [etapaId]: _, ...resto } = config.nao_possui || {}
    await salvarConfig({ nao_possui: resto })
  }

  function alternarRecolhido() {
    setRecolhido(r => !r)
  }

  async function solicitarNotificacoes() {
    if (!('Notification' in window)) {
      alert('Seu navegador não suporta notificações.')
      return
    }

    if (Notification.permission === 'granted') return

    try {
      const permission = await Notification.requestPermission()
      if (permission === 'granted') {
        setDados(d => ({ ...d, notificacoesAtivadas: true }))
      }
    } catch (error) {
      console.error('[CardConfiguracaoInicial] Erro ao solicitar notificações:', error)
    }
  }

  function solicitarPWA() {
    alert('Para adicionar à tela inicial:\n\niOS: Toque em "Compartilhar" e depois "Adicionar à Tela de Início"\n\nAndroid/Chrome: Toque no menu (⋮) e depois "Instalar app" ou "Adicionar à tela inicial"')
  }

  if (!usuario || !perfil || carregando || config.completado) {
    return null
  }

  // Oculta quando as etapas essenciais (saldo — inclusive R$ 0,00 —, receitas e
  // despesas, ou "Não possuo") estiverem concluídas.
  if (dados && !progresso.faltamEssenciais) {
    return null
  }

  const naoPossui = config.nao_possui || {}
  const { faltamEssenciais } = progresso

  return (
    <div className="card bg-gradient-to-br from-marca/5 to-marca/10 border-2 border-marca/20" data-testid="card-configuracao-inicial">
      {/* Cabeçalho sempre visível: título, subtítulo, progresso e seta */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-gray-900 mb-1">
            Configure seu Almeida Finance
          </h3>
          <p className="text-sm text-gray-600">
            {faltamEssenciais
              ? 'Complete as informações essenciais para cálculos precisos'
              : `${progresso.concluidas} de ${progresso.total} etapas concluídas`}
          </p>
        </div>
        <button
          type="button"
          onClick={alternarRecolhido}
          className="p-1 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-white/50 flex-shrink-0"
          aria-label={recolhido ? 'Expandir configuração inicial' : 'Recolher configuração inicial'}
          aria-expanded={!recolhido}
          aria-controls="config-inicial-etapas"
        >
          <ChevronDown size={18} className="transition-transform duration-300" style={{ transform: recolhido ? 'rotate(0deg)' : 'rotate(180deg)' }} />
        </button>
      </div>

      <div className="mt-3">
        <div className="h-2 bg-gray-200 rounded-full overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progresso.percentual} aria-label="Progresso da configuração inicial">
          <div
            className="h-full bg-marca transition-all duration-500"
            style={{ width: `${progresso.percentual}%` }}
          />
        </div>
        <p className="text-xs text-gray-500 mt-1 text-right">
          {progresso.percentual}% concluído
        </p>
      </div>

      {/* Etapas: expansão suave (grid 0fr → 1fr); fora da árvore de foco quando recolhido */}
      <div
        id="config-inicial-etapas"
        className="grid transition-[grid-template-rows] duration-300 ease-out"
        style={{ gridTemplateRows: recolhido ? '0fr' : '1fr' }}
        aria-hidden={recolhido}
        inert={recolhido ? '' : undefined}
      >
        <div className="overflow-hidden min-h-0">
          <div className="space-y-2 pt-2">
            {ETAPAS.map((etapa) => {
              const concluida = etapa.verificar(dados, naoPossui)
              const marcadaNaoPossui = naoPossui[etapa.id]
              const Icone = etapa.icone

              return (
                <div
                  key={etapa.id}
                  className={`flex items-center gap-3 p-3 rounded-lg transition-all ${
                    concluida
                      ? 'bg-green-50 border border-green-200'
                      : marcadaNaoPossui
                      ? 'bg-gray-50 border border-gray-200 opacity-60'
                      : 'bg-white border border-gray-200 hover:border-marca/30'
                  }`}
                >
                  <div className="flex-shrink-0">
                    {concluida ? (
                      <CheckCircle2 size={20} className="text-green-600" />
                    ) : (
                      <Circle size={20} className="text-gray-300" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Icone size={16} className="text-marca flex-shrink-0" />
                      <span className={`text-sm font-medium ${
                        concluida ? 'text-green-700' : 'text-gray-700'
                      }`}>
                        {etapa.titulo}
                      </span>
                      {etapa.essencial && !concluida && (
                        <span className="text-xs text-red-600 font-medium">
                          essencial
                        </span>
                      )}
                      {etapa.incentivado && !concluida && (
                        <span className="text-xs text-blue-600 font-medium">
                          recomendado
                        </span>
                      )}
                    </div>

                    {/* "Não possuo" marca a etapa como respondida; "Desfazer" fica
                        visível enquanto a marcação existir */}
                    {etapa.podeNaoPossuir && (marcadaNaoPossui || !concluida) && (
                      <button
                        type="button"
                        onClick={() => marcadaNaoPossui ? desmarcarNaoPossui(etapa.id) : marcarNaoPossui(etapa.id)}
                        className="text-xs text-marca hover:underline mt-1"
                      >
                        {marcadaNaoPossui ? '↻ Desfazer' : 'Não possuo'}
                      </button>
                    )}
                  </div>

                  {!concluida && !marcadaNaoPossui && (
                    <div className="flex-shrink-0">
                      {etapa.rota ? (
                        <Link
                          to={etapa.rota}
                          className="p-2 text-marca hover:bg-marca/10 rounded-lg transition-colors"
                          aria-label={`Ir para ${etapa.titulo}`}
                        >
                          <ChevronRight size={18} />
                        </Link>
                      ) : etapa.id === 'notificacoes' ? (
                        <button
                          type="button"
                          onClick={solicitarNotificacoes}
                          className="text-xs text-marca font-medium px-3 py-1 rounded-lg border border-marca hover:bg-marca/5"
                        >
                          Ativar
                        </button>
                      ) : etapa.id === 'pwa' ? (
                        <button
                          type="button"
                          onClick={solicitarPWA}
                          className="text-xs text-marca font-medium px-3 py-1 rounded-lg border border-marca hover:bg-marca/5"
                        >
                          Instalar
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {faltamEssenciais && (
            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-800">
                ⚠️ Enquanto faltarem informações essenciais, os cálculos financeiros estarão incompletos.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

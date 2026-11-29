import React, { useState, useEffect, useCallback, useMemo } from 'react'

import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'

import { guardarConvite, lerConvite, limparConvite } from './lib/conviteDestino'
import { AuthProvider, useAuth } from './contexts/AuthContext'

import { OcultarValoresProvider } from './contexts/OcultarValoresContext'
import { NotificacaoProvider } from './contexts/NotificacaoContext'
import { DesfazerProvider } from './contexts/DesfazerContext'

import { useOnboarding } from './hooks/useOnboarding'

import Layout from './components/Layout'

import Onboarding from './pages/Onboarding'
import OnboardingNovo6Etapas from './pages/OnboardingNovo6Etapas'
import OnboardingNovo from './pages/OnboardingNovo'
import ApresentacaoNova from './pages/ApresentacaoNova'
import RegistrarRapido from './pages/RegistrarRapido'
import Calendario from './pages/Calendario'

import ErrorBoundary from './components/ErrorBoundary'

import ErroCarregamento from './components/ErroCarregamento'

import Splash from './components/Splash'

import SolicitacaoConsultoria from './components/SolicitacaoConsultoria'

import { useConsultoriaAcessos } from './hooks/useConsultoriaAcessos'

// Páginas autenticadas

import Dashboard from './pages/Dashboard'

import PaginaCenarios from './pages/PaginaCenarios'
import MinhaEvolucao from './pages/MinhaEvolucao'

import Receitas from './pages/Receitas'

import Despesas from './pages/Despesas'

import Cartoes from './pages/Cartoes'

import Beneficios from './pages/Beneficios'

import Projecao from './pages/Projecao'

import PossoComprar from './pages/PossoCComprar'

import Metas from './pages/Metas'

import Mais from './pages/Mais'

// Subpáginas do menu Mais
import PerfilPage from './pages/mais/Perfil'
import FuncionalidadesPage from './pages/mais/Funcionalidades'
import AjudaFeedbackPage from './pages/mais/AjudaFeedback'
import SobreAppPage from './pages/mais/SobreApp'

import Consultoria from './pages/Consultoria'

import Configuracoes from './pages/Configuracoes'

import ReverApresentacao from './pages/ReverApresentacao'

import Investimentos from './pages/Investimentos'

import CustoDeVida from './pages/CustoDeVida'
import SaudeFinanceira from './pages/SaudeFinanceira'
import AlertasFinanceiros from './pages/AlertasFinanceiros'
import AssinaturasPage from './pages/AssinaturasPage'
import ReservaEmergenciaPage from './pages/ReservaEmergenciaPage'
import FechamentoMensal from './pages/FechamentoMensal'
import PlanejadorDividas from './pages/PlanejadorDividas'

import AlmeidaFamilia from './pages/AlmeidaFamilia'
import GrupoFamiliar from './pages/GrupoFamiliar'
import Planos from './pages/Planos'
import Acessos from './pages/Acessos'
import Ambientes from './pages/Ambientes'
import AdminPlanos from './pages/admin/AdminPlanos'

import ImportacaoInteligente from './pages/ImportacaoInteligente'
import CentralImportacao from './pages/CentralImportacao'
import ExportarDados from './pages/ExportarDados'

import Admin from './pages/Admin'
import AdminWhatsApp from './pages/admin/AdminWhatsApp'

// Páginas públicas (autenticação)

import Login from './pages/auth/Login'

import Cadastro from './pages/auth/Cadastro'

import RecuperarSenha from './pages/auth/RecuperarSenha'

import RedefinirSenha from './pages/auth/RedefinirSenha'

import ConfirmarEmail from './pages/auth/ConfirmarEmail'

// Tela de carregamento enquanto verifica a sessão

function Carregando() {

  return (

    <div className="min-h-[100dvh] flex items-center justify-center bg-gray-50">

      <div className="flex flex-col items-center gap-3">

        <div className="w-10 h-10 border-4 border-marca border-t-transparent rounded-full animate-spin" />

        <p className="text-sm text-gray-500">Carregando...</p>

      </div>

    </div>

  )

}

// Guarda de rota: redireciona para /login se não autenticado

function RotaPrivada({ children }) {

  const { autenticado, carregando, erroCarregamento, tentarNovamente } = useAuth()

  if (carregando) return <Carregando />
  
  if (erroCarregamento) {
    return <ErroCarregamento 
      mensagem={erroCarregamento.mensagem} 
      onTentarNovamente={tentarNovamente} 
    />
  }

  if (!autenticado) { guardarConvite(window.location.pathname, window.location.search); return <Navigate to="/login" replace /> }

  return children

}

// Tela exibida quando a conta foi desativada por um administrador.

// O usuário não acessa o app (e a RLS já bloqueia os dados no banco).

function ContaDesativada() {

  const { sair } = useAuth()

  return (

    <div className="min-h-[100dvh] flex items-center justify-center bg-gray-50 p-4">

      <div className="card max-w-md w-full text-center">

        <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">

          <span className="text-3xl">🔒</span>

        </div>

        <h1 className="text-xl font-bold text-gray-900 mb-2">Conta desativada</h1>

        <p className="text-sm text-gray-500 mb-6">

          Sua conta foi desativada e o acesso ao Almeida Finance está suspenso no momento.

          Seus dados foram preservados. Se achar que isso é um engano, entre em contato com o

          administrador.

        </p>

        <button onClick={() => sair()} className="btn-secondary w-full">Sair</button>

      </div>

    </div>

  )

}

// Gatilho de "refazer configuração financeira": a tela de Configurações (e o

// card "Complete sua configuração" da Home) gravam esta flag no localStorage e

// redirecionam para a Home; aqui o onboarding é reaberto mesmo que a conta já

// tenha dados (não depende de conta vazia).

const CHAVE_REFAZER = 'almeida_refazer_onboarding'

// Etapa onde o onboarding deve começar quando reaberto pelo card da Home

// (ex.: 'renda', 'despesas', 'reserva'). Vazio = começa do início.

const CHAVE_ETAPA_ONBOARDING = 'almeida_onboarding_etapa'

// Flag que indica que o usuário está em modo de configuração (acessando módulos
// durante o onboarding). Permite acesso às páginas sem concluir o onboarding.
const CHAVE_CONFIGURANDO = 'almeida_configurando_onboarding'

// Decide, para o usuário já autenticado, entre: conta desativada, onboarding

// (primeiro acesso OU refazer) ou o app normal.

function AreaAutenticada({ children }) {

  const { usuario, perfil, contaDesativada, modoConsultoria } = useAuth()

  const { verificando, precisaOnboarding, concluir } = useOnboarding()
  
  const location = useLocation()

  // Solicitações de consultoria direcionadas a ESTE usuário (como cliente).

  const { pendentesParaMim, autorizar, recusar } = useConsultoriaAcessos()

  const [respondendoConsultoria, setRespondendoConsultoria] = useState(false)

  // Responde (autoriza/recusa) a solicitação de consultoria pendente mais recente.

  const responderConsultoria = useCallback(async (status) => {

    const alvo = pendentesParaMim[0]

    if (!alvo) return

    setRespondendoConsultoria(true)

    try {

      if (status === 'autorizado') await autorizar(alvo.id)

      else await recusar(alvo.id)

    } finally {

      setRespondendoConsultoria(false)

    }

  }, [pendentesParaMim, autorizar, recusar])

  // Flag de "refazer" lida do localStorage (setada em Configurações ou no card

  // "Complete sua configuração" da Home).

  const [refazer, setRefazer] = useState(() => {

    try { return localStorage.getItem(CHAVE_REFAZER) === '1' } catch { return false }

  })

  // Etapa inicial do onboarding (quando aberto pelo card da Home apontando para

  // um item pendente específico). Vazio = começa do início.

  const [etapaInicial, setEtapaInicial] = useState(() => {

    try { return localStorage.getItem(CHAVE_ETAPA_ONBOARDING) || '' } catch { return '' }

  })

  // Reage caso a flag seja alterada em outra aba/fluxo (evento nativo 'storage')

  // ou na MESMA aba (evento customizado disparado pelo card da Home).

  useEffect(() => {

    function sync() {

      try {

        setRefazer(localStorage.getItem(CHAVE_REFAZER) === '1')

        setEtapaInicial(localStorage.getItem(CHAVE_ETAPA_ONBOARDING) || '')

      } catch { /* ignore */ }

    }

    window.addEventListener('storage', sync)

    window.addEventListener('almeida-refazer-onboarding', sync)

    return () => {

      window.removeEventListener('storage', sync)

      window.removeEventListener('almeida-refazer-onboarding', sync)

    }

  }, [])

  const encerrarOnboarding = useCallback(async () => {

    try {

      localStorage.removeItem(CHAVE_REFAZER)

      localStorage.removeItem(CHAVE_ETAPA_ONBOARDING)

      localStorage.removeItem(CHAVE_CONFIGURANDO)

    } catch { /* ignore */ }

    setRefazer(false)

    setEtapaInicial('')

    await concluir() // grava onboarding_concluido = true

  }, [concluir])

  // Calcular valores para onboarding ANTES dos returns condicionais
  const ROTAS_CONFIGURACAO = ['/receitas', '/despesas', '/cartoes', '/beneficios', '/investimentos']
  
  const estaConfigurando = useMemo(() => {
    try { return localStorage.getItem(CHAVE_CONFIGURANDO) === '1' }
    catch { return false }
  }, [])
  
  const rotaPermitida = useMemo(() => 
    ROTAS_CONFIGURACAO.includes(location.pathname),
    [location.pathname]
  )
  
  const deveBloquear = useMemo(() => 
    (precisaOnboarding || refazer) && !(estaConfigurando && rotaPermitida),
    [precisaOnboarding, refazer, estaConfigurando, rotaPermitida]
  )
  
  const [emOnboarding, setEmOnboarding] = useState(false)
  
  useEffect(() => {
    if (deveBloquear) {
      setEmOnboarding(true)
    } else if (!precisaOnboarding && !refazer) {
      setEmOnboarding(false)
    }
  }, [deveBloquear, precisaOnboarding, refazer])

  // Returns condicionais DEPOIS de todos os hooks
  if (usuario && perfil == null) return <Carregando />

  if (contaDesativada) return <ContaDesativada />

  if (verificando) return <Carregando />
  
  if (emOnboarding) {
    return <OnboardingNovo6Etapas aoConcluir={encerrarOnboarding} etapaInicial={etapaInicial} />
  }

  const destinoPendente = !modoConsultoria && lerConvite()
  if (destinoPendente) {
    if (location.pathname + location.search === destinoPendente) limparConvite()
    else return <Navigate to={destinoPendente} replace />
  }
  // consultoria (visualizando outra conta) — ali ele é o consultor, não o alvo.

  if (!modoConsultoria && pendentesParaMim.length > 0) {

    return (

      <SolicitacaoConsultoria

        solicitacao={pendentesParaMim[0]}

        aoResponder={responderConsultoria}

        processando={respondendoConsultoria}

      />

    )

  }

  return children

}

// Guarda de rota de administrador. A segurança real está no banco (RLS +

// função e_admin); aqui apenas evitamos exibir a página a quem não é admin,

// inclusive se digitar /admin na URL — nesse caso redireciona para a Início.

function RotaAdmin({ children }) {

  const { usuario, perfil, ehAdmin, modoConsultoria } = useAuth()

  // Perfil ainda carregando (usuário autenticado mas perfil não chegou).

  if (usuario && perfil == null) return <Carregando />

  if (!ehAdmin || modoConsultoria) return <Navigate to="/" replace />

  return children

}

// Guarda de rota pública: redireciona para / se já autenticado

function RotaPublica({ children, destino = "/" }) {

  const { autenticado, carregando } = useAuth()

  if (carregando) return <Carregando />

  if (autenticado) return <Navigate to={lerConvite() || destino} replace />

  return children

}

function Rotas() {

  return (

    <Routes>

      {/* Rotas públicas */}
      <Route path="/apresentacao-inicial" element={<RotaPublica><ApresentacaoNova /></RotaPublica>} />
      <Route path="/onboarding-novo" element={<RotaPrivada><OnboardingNovo /></RotaPrivada>} />
      <Route path="/login" element={<RotaPublica destino="/ambientes"><Login /></RotaPublica>} />

      <Route path="/cadastro" element={<RotaPublica><Cadastro /></RotaPublica>} />

      <Route path="/recuperar-senha" element={<RotaPublica><RecuperarSenha /></RotaPublica>} />

      {/* Redefinir senha: rota independente — o usuário chega com sessão de recuperação

          vinda do link do e-mail, então NÃO passa por RotaPublica/RotaPrivada */}

      <Route path="/redefinir-senha" element={<RedefinirSenha />} />

      {/* Confirmação de e-mail: destino do link "Confirmar cadastro". Rota

          independente — processa o retorno do Supabase (code/#access_token) na

          MESMA aba, mostra a mensagem e redireciona. Não passa pelos guards

          para o redirect automático não interromper o processamento. */}

      <Route path="/auth/callback" element={<ConfirmarEmail />} />

      {/* Rotas privadas — todas dentro do Layout */}

      <Route

        path="/*"

        element={

          <RotaPrivada>

            <AreaAutenticada>

            <Routes>

              {/* Rever apresentação: fullscreen, FORA do Layout (sem menu em
                  volta), como no 1º acesso. Não reinicia o onboarding. */}
              <Route path="/apresentacao" element={<ReverApresentacao />} />
              <Route path="/admin" element={<RotaAdmin><Admin /></RotaAdmin>} />
              <Route path="/admin/planos" element={<RotaAdmin><AdminPlanos /></RotaAdmin>} />
              <Route path="/ambientes" element={<Ambientes />} />

              <Route path="/*" element={

            <Layout>

              <Routes>

                <Route path="/" element={<Dashboard />} />
                <Route path="/registrar" element={<RegistrarRapido />} />
                <Route path="/calendario" element={<Calendario />} />
                <Route path="/e-se" element={<PaginaCenarios />} />

                <Route path="/receitas" element={<Receitas />} />

                <Route path="/despesas" element={<Despesas />} />

                {/* Parcelamentos foi integrado à tela de Despesas (aba "Parceladas") */}

                <Route path="/parcelamentos" element={<Navigate to="/despesas" replace />} />

                <Route path="/cartoes" element={<Cartoes />} />

                <Route path="/beneficios" element={<Beneficios />} />

                <Route path="/investimentos" element={<Investimentos />} />

                {/* Custo de Vida */}
                <Route path="/custo-de-vida" element={<CustoDeVida />} />

                {/* Novas funcionalidades */}
                <Route path="/saude-financeira" element={<SaudeFinanceira />} />
                <Route path="/alertas" element={<AlertasFinanceiros />} />
                <Route path="/assinaturas" element={<AssinaturasPage />} />
                <Route path="/reserva-emergencia" element={<ReservaEmergenciaPage />} />
                <Route path="/fechamento" element={<FechamentoMensal />} />
                <Route path="/planejador-dividas" element={<PlanejadorDividas />} />

                <Route path="/familia" element={<AlmeidaFamilia />} />
                <Route path="/familia/:id" element={<GrupoFamiliar />} />
                <Route path="/planos" element={<Planos />} />
                <Route path="/acessos" element={<Acessos />} />

                {/* Central de Importação unificada */}
                <Route path="/central-importacao" element={<CentralImportacao />} />
                {/* Redirect legado */}
                <Route path="/importacao" element={<Navigate to="/central-importacao" replace />} />

                {/* Exportação de dados */}
                <Route path="/exportar-dados" element={<ExportarDados />} />

                <Route path="/projecao" element={<Projecao />} />
                <Route path="/minha-evolucao" element={<MinhaEvolucao />} />

                <Route path="/posso-comprar" element={<PossoComprar />} />

                <Route path="/metas" element={<Metas />} />

                <Route path="/mais" element={<Mais />} />

                {/* Subpáginas do menu Mais */}
                <Route path="/mais/perfil" element={<PerfilPage />} />
                <Route path="/mais/funcionalidades" element={<FuncionalidadesPage />} />
                <Route path="/mais/ajuda" element={<AjudaFeedbackPage />} />
                <Route path="/mais/sobre" element={<SobreAppPage />} />

                <Route path="/consultoria" element={<Consultoria />} />

                <Route path="/configuracoes" element={<Configuracoes />} />


                <Route path="/admin/whatsapp" element={<RotaAdmin><AdminWhatsApp /></RotaAdmin>} />

                <Route path="*" element={<Navigate to="/" replace />} />

              </Routes>

            </Layout>

              } />

            </Routes>

            </AreaAutenticada>

          </RotaPrivada>

        }

      />

    </Routes>

  )

}

export default function App() {

  // Splash de abertura (\\~2s no total). O AuthProvider e as rotas ficam montados

  // por baixo, então a sessão carrega durante a splash e, quando ela some, o app

  // cai direto em Login ou Home sem piscar.

  //  - fade-in da logo: \\~0,6s (no CSS .animate-splash-logo)

  //  - permanece visível até \\~1,5s

  //  - fade-out suave de 0,5s (1,5s → 2,0s)

  //  - remove a splash em \\~2,0s

  const [mostrarSplash, setMostrarSplash] = useState(true)

  const [saindoSplash, setSaindoSplash] = useState(false)

  useEffect(() => {

    const tFadeOut = setTimeout(() => setSaindoSplash(true), 1500)

    const tRemover = setTimeout(() => setMostrarSplash(false), 2000)

    return () => {

      clearTimeout(tFadeOut)

      clearTimeout(tRemover)

    }

  }, [])

  return (

    <ErrorBoundary>

      {mostrarSplash && <Splash saindo={saindoSplash} />}

      <BrowserRouter>

        <AuthProvider>

          <OcultarValoresProvider>

            <NotificacaoProvider>

              <DesfazerProvider>

                <Rotas />

              </DesfazerProvider>

            </NotificacaoProvider>

          </OcultarValoresProvider>

        </AuthProvider>

      </BrowserRouter>

    </ErrorBoundary>

  )

}

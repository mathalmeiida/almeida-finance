import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCircle2, Loader2, GraduationCap, BadgeCheck, BriefcaseBusiness, Wallet, Compass, Target,
  TrendingDown, ShieldCheck, PiggyBank, BookOpen, Landmark, ChevronDown, ArrowRight, CalendarDays, Video, Smartphone, UserRound, FileText,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useConsultoriaInteresses } from '../hooks/useConsultoria'
import { useAgendamentos } from '../hooks/useAgendamentos'
import AgendarConsultoria from '../components/consultoria/AgendarConsultoria'
import { mascararTelefone, somenteDigitosTelefone, telefoneValido } from '../lib/utils'
import './Consultoria.css'

// Foto ORIGINAL do aplicativo. Não substituir nem editar este arquivo de imagem.
const fotoMatheus = '/images/foto%20perfil.png'

const DESTAQUES = [
  { icon: BriefcaseBusiness, titulo: '7+ anos', texto: 'Experiência no mercado financeiro.' },
  { icon: GraduationCap, titulo: 'Engenharia de Produção', texto: 'Formação superior.' },
  { icon: BadgeCheck, titulo: 'CPA e C-Pro R', texto: 'Certificações ANBIMA.' },
]

// Conteúdo educacional e de planejamento: sem promessas de rentabilidade nem
// recomendação individual de ativos.
const AJUDAS = [
  { icon: Wallet, titulo: 'Organização financeira', texto: 'Tenha controle sobre suas receitas, despesas e compromissos.' },
  { icon: Compass, titulo: 'Planejamento financeiro', texto: 'Construa uma estratégia adequada à sua realidade.' },
  { icon: Target, titulo: 'Metas e objetivos', texto: 'Transforme seus planos em objetivos financeiros alcançáveis.' },
  { icon: TrendingDown, titulo: 'Redução de dívidas', texto: 'Organize seus compromissos e desenvolva estratégias para recuperar sua estabilidade financeira.' },
  { icon: ShieldCheck, titulo: 'Segurança financeira', texto: 'Proteja seu orçamento de imprevistos e mantenha seus compromissos em dia.' },
  { icon: PiggyBank, titulo: 'Reserva de emergência', texto: 'Defina quanto guardar e acompanhe a formação da sua reserva.' },
  { icon: BookOpen, titulo: 'Educação sobre investimentos', texto: 'Compreenda suas possibilidades e tome decisões financeiras mais conscientes.' },
  { icon: Landmark, titulo: 'Planejamento de grandes decisões financeiras', texto: 'Planeje compras, financiamentos e outros compromissos importantes.' },
]

const ETAPAS = [
  'Agende seu atendimento.',
  'Entenda sua situação financeira.',
  'Receba seu plano financeiro personalizado.',
  'Acompanhe sua evolução pelo Almeida Finance.',
]

const BENEFICIOS = [
  { icon: UserRound, texto: 'Atendimento personalizado' },
  { icon: FileText, texto: 'Plano financeiro individual' },
  { icon: Smartphone, texto: 'Acompanhamento pelo aplicativo' },
  { icon: Video, texto: 'Videochamada integrada, quando disponível' },
]

const superficie = 'af-cons-superficie bg-white'

export default function Consultoria() {
  const { usuario, perfil, somenteLeitura } = useAuth()
  const { interesses, criarInteresse } = useConsultoriaInteresses()
  const ag = useAgendamentos()
  const navigate = useNavigate()

  const [agendarAberto, setAgendarAberto] = useState(false)
  const [mostrarHistoria, setMostrarHistoria] = useState(false)
  // Contato por WhatsApp (registro de interesse existente), discreto e opcional.
  const [mostrarContato, setMostrarContato] = useState(false)
  const [nome, setNome] = useState(perfil?.nome || usuario?.email?.split('@')[0] || '')
  const [whatsapp, setWhatsapp] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [registrado, setRegistrado] = useState(false)
  const jaRegistrou = registrado || (interesses?.length || 0) > 0

  const abrirCentral = () => navigate('/consultoria/agendar')

  async function registrarInteresse(e) {
    e.preventDefault()
    if (salvando || jaRegistrou) return
    setErro('')
    if (!nome.trim()) { setErro('Informe seu nome.'); return }
    if (!telefoneValido(whatsapp)) { setErro('Informe um WhatsApp válido com DDD.'); return }
    setSalvando(true)
    try {
      await criarInteresse({ nome: nome.trim(), whatsapp: somenteDigitosTelefone(whatsapp) })
      setRegistrado(true)
    } catch {
      setErro('Não foi possível registrar seu interesse agora. Tente novamente.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="w-full min-w-0 max-w-5xl mx-auto space-y-5 pb-mobilenav md:pb-4 text-gray-900 overflow-x-hidden">

      {/* 1. Cabeçalho */}
      <header className="af-cons-vinho rounded-3xl px-5 py-8 sm:px-10 sm:py-12">
        <p className="af-cons-ouro-texto text-xs font-semibold uppercase tracking-[0.18em]">Almeida Consultoria</p>
        <h1 className="mt-3 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">Transforme sua vida financeira.</h1>
        <div className="af-cons-ouro-linha mt-4" aria-hidden="true" />
        <p className="mt-4 max-w-2xl text-sm leading-6 text-white/80 sm:text-base sm:leading-7">
          Planejamento personalizado para organizar suas finanças, tomar decisões conscientes e conquistar seus objetivos.
        </p>
      </header>

      {/* 2. Especialista — foto original, sem moldura circular */}
      <section className={`${superficie} p-5 sm:p-8`} aria-labelledby="cons-especialista">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:gap-10">
          <div className="order-1 flex justify-center md:order-2">
            <img src={fotoMatheus} alt="Foto profissional de Matheus Almeida" decoding="async"
              className="af-cons-foto block h-auto w-full max-w-[280px] object-contain sm:max-w-[320px] md:max-w-[380px]" />
          </div>
          <div className="order-2 min-w-0 md:order-1">
            <p id="cons-especialista" className="text-xs font-semibold uppercase tracking-[0.14em] text-marca">Conheça seu especialista</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">Matheus Almeida</h2>
            <p className="mt-4 text-sm leading-6 text-gray-600 sm:text-base sm:leading-7">
              Engenheiro de Produção, certificado pela ANBIMA (CPA e C-Pro R), com mais de 7 anos de experiência no mercado financeiro.
            </p>
            <p className="mt-3 text-sm leading-6 text-gray-600 sm:text-base sm:leading-7">
              Uno conhecimento financeiro, capacidade analítica e tecnologia para ajudar você a organizar suas finanças, tomar decisões mais conscientes e construir um futuro financeiro sólido.
            </p>

            <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {DESTAQUES.map(({ icon: Icon, titulo, texto }) => (
                <li key={titulo} className="flex min-w-0 items-start gap-3 sm:flex-col sm:gap-2">
                  <span className="af-cons-icone af-cons-icone-ouro h-9 w-9"><Icon size={18} /></span>
                  <span className="min-w-0">
                    <strong className="block text-sm font-semibold text-gray-900">{titulo}</strong>
                    <span className="block text-xs leading-5 text-gray-500">{texto}</span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-6 border-t border-gray-100 pt-4">
              <button type="button" onClick={() => setMostrarHistoria(v => !v)} aria-expanded={mostrarHistoria} aria-controls="cons-historia"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-marca hover:opacity-80">
                Minha história
                <ChevronDown size={16} className={`transition-transform ${mostrarHistoria ? 'rotate-180' : ''}`} />
              </button>
              {mostrarHistoria && (
                <div id="cons-historia" className="mt-3 space-y-3 text-sm leading-6 text-gray-600">
                  <p>O Almeida Finance nasceu de uma percepção: organizar o dinheiro não deveria ser complicado.</p>
                  <p>Ao longo da minha experiência no mercado financeiro, percebi a necessidade de soluções práticas para ajudar as pessoas a transformar objetivos em decisões mais conscientes.</p>
                  <p>Foi assim que surgiu o Almeida Finance, combinando tecnologia, planejamento e educação financeira.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Como posso ajudar */}
      <section className={`${superficie} p-5 sm:p-8`} aria-labelledby="cons-ajuda">
        <h2 id="cons-ajuda" className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">Como posso ajudar</h2>
        <ul className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          {AJUDAS.map(({ icon: Icon, titulo, texto }) => (
            <li key={titulo} className="flex min-w-0 items-start gap-3">
              <span className="af-cons-icone h-9 w-9"><Icon size={18} /></span>
              <span className="min-w-0">
                <strong className="block text-sm font-semibold text-gray-900">{titulo}</strong>
                <span className="mt-0.5 block text-sm leading-5 text-gray-500">{texto}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-xs leading-5 text-gray-400">Orientação de caráter educacional e de planejamento. Não há promessa de rentabilidade nem recomendação individual de ativos.</p>
      </section>

      {/* 4. Como funciona */}
      <section className={`${superficie} p-5 sm:p-8`} aria-labelledby="cons-como">
        <h2 id="cons-como" className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">Como funciona a consultoria</h2>
        <ol className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ETAPAS.map((texto, i) => (
            <li key={texto} className="flex min-w-0 items-center gap-3 lg:flex-col lg:items-start">
              <span className="af-cons-numero">{i + 1}</span>
              <span className="text-sm font-medium leading-5 text-gray-700">{texto}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* 5. Agendamento — único botão de agendar da página */}
      <section className="af-cons-vinho rounded-3xl px-5 py-8 sm:px-10 sm:py-10" aria-labelledby="cons-agendar">
        <h2 id="cons-agendar" className="text-2xl font-bold tracking-tight sm:text-3xl">Vamos planejar seu futuro?</h2>
        <p className="mt-3 max-w-xl text-sm leading-6 text-white/80 sm:text-base">Um atendimento individual, personalizado e focado na sua realidade financeira.</p>
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {BENEFICIOS.map(({ icon: Icon, texto }) => (
            <li key={texto} className="flex items-center gap-2.5 text-sm text-white/90">
              <Icon size={17} className="af-cons-ouro-texto shrink-0" /> {texto}
            </li>
          ))}
        </ul>
        {!somenteLeitura && (
          <button type="button" onClick={() => setAgendarAberto(true)}
            className="af-cons-botao-ouro mt-7 inline-flex w-full items-center justify-center gap-2 px-6 py-3.5 text-base sm:w-auto">
            <CalendarDays size={19} /> Agendar consultoria
          </button>
        )}
      </section>

      {/* 6. Central do Cliente */}
      <section className={`${superficie} p-5 sm:p-8`} aria-labelledby="cons-cliente">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 id="cons-cliente" className="text-lg font-bold tracking-tight text-gray-900">Já sou cliente</h2>
            <p className="mt-1 text-sm leading-6 text-gray-500">Acesse seu plano financeiro, acompanhe seus atendimentos e consulte seus próximos agendamentos.</p>
          </div>
          <button type="button" onClick={abrirCentral} className="btn-secondary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 font-semibold">
            Acessar Central do Cliente <ArrowRight size={16} />
          </button>
        </div>

        {!somenteLeitura && (
          <div className="mt-5 border-t border-gray-100 pt-4">
            {jaRegistrou ? (
              <p className="flex items-start gap-2 text-sm text-gray-500"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" /> Seu contato já foi registrado. Retornaremos pelo WhatsApp.</p>
            ) : (
              <>
                <button type="button" onClick={() => setMostrarContato(v => !v)} aria-expanded={mostrarContato} aria-controls="cons-contato"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-700">
                  Prefere conversar antes? Deixe seu WhatsApp
                  <ChevronDown size={15} className={`transition-transform ${mostrarContato ? 'rotate-180' : ''}`} />
                </button>
                {mostrarContato && (
                  <form id="cons-contato" onSubmit={registrarInteresse} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                    <label className="block text-sm font-medium text-gray-700">Nome
                      <input className="input mt-1 w-full" value={nome} onChange={e => setNome(e.target.value)} placeholder="Seu nome" required />
                    </label>
                    <label className="block text-sm font-medium text-gray-700">WhatsApp
                      <input className="input mt-1 w-full" inputMode="numeric" value={mascararTelefone(whatsapp)} onChange={e => setWhatsapp(e.target.value)} placeholder="(11) 99999-9999" required />
                    </label>
                    <button type="submit" disabled={salvando} className="btn-secondary inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold disabled:opacity-60">
                      {salvando ? <><Loader2 size={16} className="animate-spin" /> Enviando…</> : 'Enviar'}
                    </button>
                    {erro && <p role="alert" className="text-sm text-red-600 sm:col-span-3">{erro}</p>}
                  </form>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* Fluxo de agendamento existente (disponibilidade, horários e confirmação) */}
      {agendarAberto && <AgendarConsultoria aberto onFechar={() => setAgendarAberto(false)} agendar={ag.agendar} />}
    </div>
  )
}

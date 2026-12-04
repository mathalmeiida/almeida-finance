import React, { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Calendar, Clock, Video, FileText, History, Plus, CheckCircle2,
  AlertCircle, XCircle, Sparkles, MessageCircle
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useAgendamentos } from '../hooks/useAgendamentos'
import Modal from '../components/Modal'
import AgendarConsultoria from '../components/consultoria/AgendarConsultoria'
import DetalhesAgendamento from '../components/consultoria/DetalhesAgendamento'

const fotoMatheus = '/images/foto%20perfil.png'

const OBJETIVOS = {
  organizacao_financeira: 'Organização financeira',
  sair_dividas: 'Sair das dívidas',
  planejamento_investimentos: 'Planejamento de investimentos',
  planejamento_familiar: 'Planejamento familiar',
  gestao_empresarial: 'Gestão financeira empresarial',
  outros: 'Outros assuntos',
}

const STATUS_CONFIG = {
  pendente: { label: 'Aguardando confirmação', icon: Clock, cor: 'text-amber-600', bg: 'bg-amber-50' },
  confirmado: { label: 'Confirmado', icon: CheckCircle2, cor: 'text-green-600', bg: 'bg-green-50' },
  em_andamento: { label: 'Em andamento', icon: Video, cor: 'text-blue-600', bg: 'bg-blue-50' },
  concluido: { label: 'Concluído', icon: CheckCircle2, cor: 'text-gray-600', bg: 'bg-gray-50' },
  cancelado: { label: 'Cancelado', icon: XCircle, cor: 'text-red-600', bg: 'bg-red-50' },
  reagendado: { label: 'Reagendado', icon: Clock, cor: 'text-purple-600', bg: 'bg-purple-50' },
}

export default function ConsultoriaCliente() {
  const { usuario, perfil } = useAuth()
  const { agendamentos, carregando } = useAgendamentos()
  const [modalAgendar, setModalAgendar] = useState(false)
  const [agendamentoSelecionado, setAgendamentoSelecionado] = useState(null)

  // Filtra agendamentos por status
  const { proximo, pendentes, confirmados, historico } = useMemo(() => {
    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)

    const ativos = agendamentos.filter(a => 
      !['cancelado', 'reagendado', 'concluido'].includes(a.status)
    )

    const futuros = ativos.filter(a => {
      const dataAgendamento = new Date(a.data + 'T' + a.horario)
      return dataAgendamento >= hoje
    }).sort((a, b) => {
      const dataA = new Date(a.data + 'T' + a.horario)
      const dataB = new Date(b.data + 'T' + b.horario)
      return dataA - dataB
    })

    return {
      proximo: futuros[0] || null,
      pendentes: agendamentos.filter(a => a.status === 'pendente'),
      confirmados: futuros.filter(a => a.status === 'confirmado'),
      historico: agendamentos.filter(a => 
        ['concluido', 'cancelado'].includes(a.status)
      ).sort((a, b) => {
        const dataA = new Date(a.data + 'T' + a.horario)
        const dataB = new Date(b.data + 'T' + b.horario)
        return dataB - dataA
      }),
    }
  }, [agendamentos])

  function abrirDetalhes(agendamento) {
    setAgendamentoSelecionado(agendamento)
  }

  return (
    <div className="w-full max-w-4xl mx-auto space-y-5 pb-mobilenav md:pb-4">
      {/* Header */}
      <div className="card bg-gradient-to-br from-marca/5 to-marca/10 border-2 border-marca/20">
        <div className="flex items-start gap-4">
          <img
            src={fotoMatheus}
            alt="Matheus Almeida"
            className="w-20 h-20 rounded-full border-2 border-marca shadow-lg flex-shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-900 mb-1 flex items-center gap-2">
              <Sparkles size={20} className="text-marca" />
              Almeida Consultoria
            </h1>
            <p className="text-sm text-gray-600 mb-3">
              Consultoria financeira personalizada para ajudar você a alcançar seus objetivos
            </p>
            <button
              onClick={() => setModalAgendar(true)}
              className="btn-primary flex items-center gap-2"
            >
              <Calendar size={18} />
              Agendar consultoria
            </button>
          </div>
        </div>
      </div>

      {/* Próximo atendimento */}
      {proximo && (
        <div className="card bg-blue-50 border-2 border-blue-200">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-base font-bold text-gray-900 mb-1">
                Próximo atendimento
              </h2>
              <p className="text-sm text-gray-600">
                {OBJETIVOS[proximo.objetivo] || 'Consultoria'}
              </p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-medium ${STATUS_CONFIG[proximo.status].bg} ${STATUS_CONFIG[proximo.status].cor}`}>
              {STATUS_CONFIG[proximo.status].label}
            </span>
          </div>

          <div className="flex items-center gap-4 mb-3">
            <div className="flex items-center gap-2 text-sm text-gray-700">
              <Calendar size={16} />
              {formatarData(proximo.data)}
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-700">
              <Clock size={16} />
              {formatarHora(proximo.horario)}
            </div>
          </div>

          <button
            onClick={() => abrirDetalhes(proximo)}
            className="btn-primary w-full"
          >
            Ver detalhes
          </button>
        </div>
      )}

      {/* Meus agendamentos */}
      {confirmados.length > 0 && (
        <div className="card">
          <h2 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
            <Calendar size={18} className="text-marca" />
            Meus agendamentos
          </h2>
          <div className="space-y-2">
            {confirmados.map(agendamento => (
              <AgendamentoCard
                key={agendamento.id}
                agendamento={agendamento}
                onClick={() => abrirDetalhes(agendamento)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Aguardando confirmação */}
      {pendentes.length > 0 && (
        <div className="card">
          <h2 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
            <Clock size={18} className="text-amber-600" />
            Aguardando confirmação
          </h2>
          <div className="space-y-2">
            {pendentes.map(agendamento => (
              <AgendamentoCard
                key={agendamento.id}
                agendamento={agendamento}
                onClick={() => abrirDetalhes(agendamento)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Histórico */}
      {historico.length > 0 && (
        <div className="card">
          <h2 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
            <History size={18} className="text-gray-600" />
            Histórico de consultorias
          </h2>
          <div className="space-y-2">
            {historico.map(agendamento => (
              <AgendamentoCard
                key={agendamento.id}
                agendamento={agendamento}
                onClick={() => abrirDetalhes(agendamento)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Estado vazio */}
      {!carregando && agendamentos.length === 0 && (
        <div className="card text-center py-8">
          <MessageCircle size={48} className="text-gray-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-gray-900 mb-2">
            Nenhuma consultoria agendada
          </h3>
          <p className="text-sm text-gray-600 mb-4">
            Agende sua primeira consultoria e receba orientação financeira personalizada
          </p>
          <button
            onClick={() => setModalAgendar(true)}
            className="btn-primary inline-flex items-center gap-2"
          >
            <Plus size={18} />
            Agendar consultoria
          </button>
        </div>
      )}

      {/* Modals */}
      {modalAgendar && (
        <AgendarConsultoria
          aberto={modalAgendar}
          onFechar={() => setModalAgendar(false)}
        />
      )}

      {agendamentoSelecionado && (
        <DetalhesAgendamento
          agendamento={agendamentoSelecionado}
          aberto={!!agendamentoSelecionado}
          onFechar={() => setAgendamentoSelecionado(null)}
        />
      )}
    </div>
  )
}

function AgendamentoCard({ agendamento, onClick }) {
  const config = STATUS_CONFIG[agendamento.status]
  const Icone = config.icon

  return (
    <button
      onClick={onClick}
      className="w-full text-left p-3 rounded-lg border border-gray-200 hover:border-marca/30 hover:bg-gray-50 transition-all"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate">
            {OBJETIVOS[agendamento.objetivo] || 'Consultoria'}
          </p>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-xs text-gray-500">
              {formatarData(agendamento.data)}
            </span>
            <span className="text-xs text-gray-500">
              {formatarHora(agendamento.horario)}
            </span>
          </div>
        </div>
        <span className={`px-2 py-1 rounded-full text-xs font-medium flex items-center gap-1 ${config.bg} ${config.cor} flex-shrink-0`}>
          <Icone size={12} />
          {config.label}
        </span>
      </div>

      {agendamento.observacoes && (
        <p className="text-xs text-gray-500 truncate">
          {agendamento.observacoes}
        </p>
      )}
    </button>
  )
}

function formatarData(data) {
  if (!data) return ''
  const [ano, mes, dia] = data.split('-')
  return `${dia}/${mes}/${ano}`
}

function formatarHora(hora) {
  if (!hora) return ''
  return hora.substring(0, 5)
}

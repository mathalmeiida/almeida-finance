import React, { useState } from 'react'
import {
  Calendar, Clock, AlertCircle, XCircle, Video, MessageCircle, Loader2, CheckCircle2
} from 'lucide-react'
import { useAgendamentos } from '../../hooks/useAgendamentos'
import Modal from '../Modal'
import { traduzirErro } from '../../lib/errosAmigaveis'

const OBJETIVOS = {
  organizacao_financeira: 'Organização financeira',
  sair_dividas: 'Sair das dívidas',
  planejamento_investimentos: 'Planejamento de investimentos',
  planejamento_familiar: 'Planejamento familiar',
  gestao_empresarial: 'Gestão financeira empresarial',
  outros: 'Outros assuntos',
}

const STATUS_CONFIG = {
  pendente: { label: 'Aguardando confirmação', cor: 'text-amber-600', bg: 'bg-amber-50' },
  confirmado: { label: 'Confirmado', cor: 'text-green-600', bg: 'bg-green-50' },
  em_andamento: { label: 'Em andamento', cor: 'text-blue-600', bg: 'bg-blue-50' },
  concluido: { label: 'Concluído', cor: 'text-gray-600', bg: 'bg-gray-50' },
  cancelado: { label: 'Cancelado', cor: 'text-red-600', bg: 'bg-red-50' },
  reagendado: { label: 'Reagendado', cor: 'text-purple-600', bg: 'bg-purple-50' },
}

export default function DetalhesAgendamento({ agendamento, aberto, onFechar }) {
  const { cancelarAgendamento } = useAgendamentos()
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState(false)
  const [motivoCancelamento, setMotivoCancelamento] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  if (!agendamento) return null

  const statusConfig = STATUS_CONFIG[agendamento.status]
  const podeEntrar = agendamento.status === 'confirmado' && agendamento.sala_video_url
  const podeCancelar = ['pendente', 'confirmado'].includes(agendamento.status)

  async function handleCancelar() {
    if (!motivoCancelamento.trim()) {
      setErro('Informe o motivo do cancelamento')
      return
    }

    if (salvando) return

    setErro('')
    setSalvando(true)

    try {
      await cancelarAgendamento(agendamento.id, motivoCancelamento.trim())
      onFechar()
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  if (confirmandoCancelamento) {
    return (
      <Modal
        aberto={aberto}
        onFechar={() => setConfirmandoCancelamento(false)}
        titulo="Cancelar consultoria"
      >
        <div className="space-y-4">
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
            <p className="text-sm text-amber-800">
              Tem certeza que deseja cancelar esta consultoria?
            </p>
          </div>

          <div>
            <label className="label">Motivo do cancelamento</label>
            <textarea
              value={motivoCancelamento}
              onChange={(e) => setMotivoCancelamento(e.target.value)}
              className="input resize-none"
              rows={3}
              placeholder="Informe o motivo do cancelamento..."
              autoFocus
            />
          </div>

          {erro && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
              <AlertCircle size={16} className="text-red-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-800">{erro}</p>
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setConfirmandoCancelamento(false)}
              disabled={salvando}
              className="btn-secondary flex-1"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={handleCancelar}
              disabled={salvando}
              className="btn-danger flex-1 flex items-center justify-center gap-2"
            >
              {salvando ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Cancelando...
                </>
              ) : (
                <>
                  <XCircle size={16} />
                  Confirmar cancelamento
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      aberto={aberto}
      onFechar={onFechar}
      titulo="Detalhes da consultoria"
      tamanho="lg"
    >
      <div className="space-y-6">
        {/* Status */}
        <div className="flex items-center justify-between">
          <span className={`px-4 py-2 rounded-full text-sm font-medium ${statusConfig.bg} ${statusConfig.cor}`}>
            {statusConfig.label}
          </span>
          
          {agendamento.confirmado && agendamento.status === 'confirmado' && (
            <div className="flex items-center gap-2 text-sm text-green-600">
              <CheckCircle2 size={16} />
              Confirmado
            </div>
          )}
        </div>

        {/* Informações */}
        <div className="space-y-4">
          <div>
            <p className="text-xs text-gray-500 mb-1">Objetivo</p>
            <p className="text-base font-semibold text-gray-900">
              {OBJETIVOS[agendamento.objetivo] || 'Consultoria'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-gray-500 mb-1">Data</p>
              <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                <Calendar size={16} />
                {formatarData(agendamento.data)}
              </div>
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-1">Horário</p>
              <div className="flex items-center gap-2 text-sm font-medium text-gray-900">
                <Clock size={16} />
                {formatarHora(agendamento.horario)}
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs text-gray-500 mb-1">Duração</p>
            <p className="text-sm font-medium text-gray-900">
              {agendamento.duracao_minutos || 60} minutos
            </p>
          </div>

          {agendamento.observacoes && (
            <div>
              <p className="text-xs text-gray-500 mb-1">Observações</p>
              <p className="text-sm text-gray-700">{agendamento.observacoes}</p>
            </div>
          )}

          {agendamento.motivo_cancelamento && (
            <div>
              <p className="text-xs text-gray-500 mb-1">Motivo do cancelamento</p>
              <p className="text-sm text-gray-700">{agendamento.motivo_cancelamento}</p>
            </div>
          )}
        </div>

        {/* Orientações */}
        {agendamento.status === 'confirmado' && (
          <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
            <p className="text-sm font-medium text-blue-900">Orientações de preparação:</p>
            <ul className="text-sm text-blue-800 space-y-1 list-disc list-inside">
              <li>Mantenha seus dados financeiros atualizados no app</li>
              <li>Prepare suas dúvidas e objetivos principais</li>
              <li>Esteja em um local tranquilo com boa conexão de internet</li>
              <li>Teste sua câmera e microfone antes do horário</li>
            </ul>
          </div>
        )}

        {/* Botões */}
        <div className="space-y-2">
          {podeEntrar && (
            <button
              type="button"
              className="btn-primary w-full flex items-center justify-center gap-2"
              onClick={() => window.open(agendamento.sala_video_url, '_blank')}
            >
              <Video size={18} />
              Entrar na consultoria
            </button>
          )}

          {agendamento.status === 'pendente' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-sm text-amber-800">
                Aguardando confirmação do consultor. Você receberá uma notificação assim que for confirmado.
              </p>
            </div>
          )}

          {podeCancelar && (
            <button
              type="button"
              onClick={() => setConfirmandoCancelamento(true)}
              className="w-full text-center text-sm text-red-600 hover:text-red-700 font-medium py-2"
            >
              Cancelar consultoria
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

function formatarData(data) {
  if (!data) return ''
  const [ano, mes, dia] = data.split('-')
  const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
  return `${dia} de ${meses[parseInt(mes) - 1]} de ${ano}`
}

function formatarHora(hora) {
  if (!hora) return ''
  return hora.substring(0, 5)
}

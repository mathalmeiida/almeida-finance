import React, { useState, useMemo } from 'react'
import {
  Calendar, Clock, Settings, Users, CheckCircle2, XCircle, AlertCircle,
  Plus, Trash2, Edit2, Video, Eye, ChevronLeft, ChevronRight
} from 'lucide-react'
import { useAgendamentos, useDisponibilidade, useBloqueios } from '../../hooks/useAgendamentos'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../../components/Modal'
import ReagendarConsultoria from '../../components/consultoria/ReagendarConsultoria'
import { traduzirErro } from '../../lib/errosAmigaveis'

const OBJETIVOS = {
  organizacao_financeira: 'Organização financeira',
  sair_dividas: 'Sair das dívidas',
  planejamento_investimentos: 'Planejamento de investimentos',
  planejamento_familiar: 'Planejamento familiar',
  gestao_empresarial: 'Gestão empresarial',
  outros: 'Outros',
}

const STATUS_CONFIG = {
  pendente: { label: 'Pendente', cor: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
  confirmado: { label: 'Confirmado', cor: 'text-green-600', bg: 'bg-green-50', border: 'border-green-200' },
  em_andamento: { label: 'Em andamento', cor: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
  concluido: { label: 'Concluído', cor: 'text-gray-600', bg: 'bg-gray-50', border: 'border-gray-200' },
  cancelado: { label: 'Cancelado', cor: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
  reagendado: { label: 'Reagendado', cor: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
}

const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

export default function AdminAgenda() {
  const { ehAdmin } = useAuth()
  const { agendamentos, confirmarAgendamento, cancelarAgendamento, reagendarAgendamento, iniciarConsultoria, finalizarConsultoria } = useAgendamentos()
  const [aba, setAba] = useState('agendamentos') // agendamentos, disponibilidade, bloqueios
  const [filtroStatus, setFiltroStatus] = useState('todos')
  const [mesAtual, setMesAtual] = useState(() => {
    const hoje = new Date()
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  })

  if (!ehAdmin) {
    return (
      <div className="card">
        <p className="text-sm text-red-600">Acesso restrito a administradores</p>
      </div>
    )
  }

  const agendamentosFiltrados = useMemo(() => {
    if (filtroStatus === 'todos') return agendamentos

    return agendamentos.filter(a => {
      if (filtroStatus === 'ativos') {
        return ['pendente', 'confirmado'].includes(a.status)
      }
      return a.status === filtroStatus
    })
  }, [agendamentos, filtroStatus])

  const estatisticas = useMemo(() => {
    return {
      pendentes: agendamentos.filter(a => a.status === 'pendente').length,
      confirmados: agendamentos.filter(a => a.status === 'confirmado').length,
      realizados: agendamentos.filter(a => a.status === 'concluido').length,
      cancelados: agendamentos.filter(a => a.status === 'cancelado').length,
    }
  }, [agendamentos])

  return (
    <div className="max-w-6xl mx-auto space-y-4 pb-mobilenav">
      {/* Header */}
      <div className="card">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Agenda Administrativa</h1>
            <p className="text-sm text-gray-600 mt-1">
              Gerenciamento de agendamentos e disponibilidade
            </p>
          </div>
        </div>

        {/* Estatísticas */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
            <p className="text-xs text-amber-700 mb-1">Pendentes</p>
            <p className="text-2xl font-bold text-amber-900">{estatisticas.pendentes}</p>
          </div>
          <div className="p-3 bg-green-50 rounded-lg border border-green-200">
            <p className="text-xs text-green-700 mb-1">Confirmados</p>
            <p className="text-2xl font-bold text-green-900">{estatisticas.confirmados}</p>
          </div>
          <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
            <p className="text-xs text-gray-700 mb-1">Realizados</p>
            <p className="text-2xl font-bold text-gray-900">{estatisticas.realizados}</p>
          </div>
          <div className="p-3 bg-red-50 rounded-lg border border-red-200">
            <p className="text-xs text-red-700 mb-1">Cancelados</p>
            <p className="text-2xl font-bold text-red-900">{estatisticas.cancelados}</p>
          </div>
        </div>
      </div>

      {/* Abas */}
      <div className="card !p-0">
        <div className="flex border-b border-gray-200">
          <button
            onClick={() => setAba('agendamentos')}
            className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
              aba === 'agendamentos'
                ? 'text-marca border-b-2 border-marca'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Calendar size={16} className="inline mr-2" />
            Agendamentos
          </button>
          <button
            onClick={() => setAba('disponibilidade')}
            className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
              aba === 'disponibilidade'
                ? 'text-marca border-b-2 border-marca'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Clock size={16} className="inline mr-2" />
            Disponibilidade
          </button>
          <button
            onClick={() => setAba('bloqueios')}
            className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
              aba === 'bloqueios'
                ? 'text-marca border-b-2 border-marca'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Settings size={16} className="inline mr-2" />
            Bloqueios
          </button>
        </div>

        <div className="p-4">
          {aba === 'agendamentos' && (
            <AbaAgendamentos
              agendamentos={agendamentosFiltrados}
              filtroStatus={filtroStatus}
              onFiltroChange={setFiltroStatus}
              onConfirmar={confirmarAgendamento}
              onCancelar={cancelarAgendamento}
              onReagendar={reagendarAgendamento}
              onIniciar={iniciarConsultoria}
              onFinalizar={finalizarConsultoria}
            />
          )}

          {aba === 'disponibilidade' && <AbaDisponibilidade />}

          {aba === 'bloqueios' && <AbaBloqueios />}
        </div>
      </div>
    </div>
  )
}

function AbaAgendamentos({ agendamentos, filtroStatus, onFiltroChange, onConfirmar, onCancelar, onReagendar, onIniciar, onFinalizar }) {
  const [agendamentoSelecionado, setAgendamentoSelecionado] = useState(null)

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <div className="flex flex-wrap gap-2">
        {[
          { value: 'todos', label: 'Todos' },
          { value: 'ativos', label: 'Ativos' },
          { value: 'pendente', label: 'Pendentes' },
          { value: 'confirmado', label: 'Confirmados' },
          { value: 'concluido', label: 'Concluídos' },
          { value: 'cancelado', label: 'Cancelados' },
        ].map(filtro => (
          <button
            key={filtro.value}
            onClick={() => onFiltroChange(filtro.value)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              filtroStatus === filtro.value
                ? 'bg-marca text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {filtro.label}
          </button>
        ))}
      </div>

      {/* Lista */}
      {agendamentos.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <Calendar size={48} className="mx-auto mb-3 text-gray-300" />
          <p className="text-sm">Nenhum agendamento encontrado</p>
        </div>
      ) : (
        <div className="space-y-2">
          {agendamentos.map(agendamento => (
            <AgendamentoCardAdmin
              key={agendamento.id}
              agendamento={agendamento}
              onClick={() => setAgendamentoSelecionado(agendamento)}
            />
          ))}
        </div>
      )}

      {agendamentoSelecionado && (
        <ModalAgendamentoAdmin
          agendamento={agendamentoSelecionado}
          aberto={!!agendamentoSelecionado}
          onFechar={() => setAgendamentoSelecionado(null)}
          onConfirmar={onConfirmar}
          onCancelar={onCancelar}
          onReagendar={onReagendar}
          onIniciar={onIniciar}
          onFinalizar={onFinalizar}
        />
      )}
    </div>
  )
}

function AgendamentoCardAdmin({ agendamento, onClick }) {
  const config = STATUS_CONFIG[agendamento.status]

  return (
    <button
      onClick={onClick}
      className={`w-full text-left p-4 rounded-lg border-2 hover:shadow-md transition-all ${config.border} ${config.bg}`}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900 mb-1">
            {agendamento.nome}
          </p>
          <p className="text-xs text-gray-600">
            {OBJETIVOS[agendamento.objetivo] || 'Consultoria'}
          </p>
        </div>
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${config.bg} ${config.cor} border ${config.border}`}>
          {config.label}
        </span>
      </div>

      <div className="flex items-center gap-4 text-xs text-gray-600">
        <span className="flex items-center gap-1">
          <Calendar size={12} />
          {formatarData(agendamento.data)}
        </span>
        <span className="flex items-center gap-1">
          <Clock size={12} />
          {formatarHora(agendamento.horario)}
        </span>
        {agendamento.duracao_minutos && (
          <span>{agendamento.duracao_minutos}min</span>
        )}
      </div>
    </button>
  )
}

function ModalAgendamentoAdmin({ agendamento, aberto, onFechar, onConfirmar, onCancelar, onReagendar, onIniciar, onFinalizar }) {
  const [acao, setAcao] = useState(null) // 'confirmar', 'cancelar', 'reagendar', 'iniciar', 'finalizar'
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function handleConfirmar() {
    setSalvando(true)
    setErro('')
    try {
      await onConfirmar(agendamento.id)
      onFechar()
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function handleCancelar() {
    if (!motivo.trim()) {
      setErro('Informe o motivo do cancelamento')
      return
    }

    setSalvando(true)
    setErro('')
    try {
      await onCancelar(agendamento.id, motivo.trim())
      onFechar()
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function handleIniciar() {
    setSalvando(true)
    setErro('')
    try {
      await onIniciar(agendamento.id)
      onFechar()
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function handleFinalizar() {
    setSalvando(true)
    setErro('')
    try {
      await onFinalizar(agendamento.id)
      onFechar()
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  if (acao === 'cancelar') {
    return (
      <Modal aberto={aberto} onFechar={() => setAcao(null)} titulo="Cancelar agendamento">
        <div className="space-y-4">
          <div>
            <label className="label">Motivo do cancelamento</label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="input resize-none"
              rows={3}
              placeholder="Informe o motivo..."
            />
          </div>

          {erro && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              {erro}
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={() => setAcao(null)} disabled={salvando} className="btn-secondary flex-1">
              Voltar
            </button>
            <button onClick={handleCancelar} disabled={salvando} className="btn-danger flex-1">
              {salvando ? 'Cancelando...' : 'Confirmar cancelamento'}
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  if (acao === 'reagendar') {
    return (
      <ReagendarConsultoria
        agendamento={agendamento}
        aberto={aberto}
        onFechar={() => setAcao(null)}
        onConfirmar={onReagendar}
      />
    )
  }

  const config = STATUS_CONFIG[agendamento.status]

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Detalhes do agendamento" tamanho="lg">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span className={`px-4 py-2 rounded-full text-sm font-medium ${config.bg} ${config.cor} border ${config.border}`}>
            {config.label}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-gray-500 mb-1">Cliente</p>
            <p className="text-sm font-semibold text-gray-900">{agendamento.nome}</p>
          </div>

          <div>
            <p className="text-xs text-gray-500 mb-1">WhatsApp</p>
            <p className="text-sm text-gray-700">{agendamento.whatsapp || '—'}</p>
          </div>

          <div>
            <p className="text-xs text-gray-500 mb-1">Data</p>
            <p className="text-sm font-medium text-gray-900">{formatarData(agendamento.data)}</p>
          </div>

          <div>
            <p className="text-xs text-gray-500 mb-1">Horário</p>
            <p className="text-sm font-medium text-gray-900">{formatarHora(agendamento.horario)}</p>
          </div>

          <div className="col-span-2">
            <p className="text-xs text-gray-500 mb-1">Objetivo</p>
            <p className="text-sm text-gray-700">{OBJETIVOS[agendamento.objetivo] || '—'}</p>
          </div>

          {agendamento.observacoes && (
            <div className="col-span-2">
              <p className="text-xs text-gray-500 mb-1">Observações</p>
              <p className="text-sm text-gray-700">{agendamento.observacoes}</p>
            </div>
          )}
        </div>

        {erro && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {erro}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {agendamento.status === 'pendente' && (
            <>
              <button onClick={handleConfirmar} disabled={salvando} className="btn-primary flex-1">
                <CheckCircle2 size={16} className="inline mr-2" />
                Confirmar
              </button>
              <button onClick={() => setAcao('cancelar')} disabled={salvando} className="btn-danger flex-1">
                <XCircle size={16} className="inline mr-2" />
                Cancelar
              </button>
            </>
          )}

          {agendamento.status === 'confirmado' && (
            <>
              <button onClick={handleIniciar} disabled={salvando} className="btn-primary flex-1">
                <Video size={16} className="inline mr-2" />
                Iniciar consultoria
              </button>
              <button onClick={() => setAcao('reagendar')} disabled={salvando} className="btn-secondary">
                Reagendar
              </button>
              <button onClick={() => setAcao('cancelar')} disabled={salvando} className="btn-secondary">
                Cancelar
              </button>
            </>
          )}

          {agendamento.status === 'em_andamento' && (
            <button onClick={handleFinalizar} disabled={salvando} className="btn-primary w-full">
              <CheckCircle2 size={16} className="inline mr-2" />
              Finalizar consultoria
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

function AbaDisponibilidade() {
  const { disponibilidade, criarDisponibilidade, removerDisponibilidade } = useDisponibilidade()
  const [modalAberto, setModalAberto] = useState(false)
  const [form, setForm] = useState({ dia_semana: 1, hora_inicio: '09:00', hora_fim: '18:00' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function handleSalvar() {
    setSalvando(true)
    setErro('')
    try {
      await criarDisponibilidade({
        dia_semana: parseInt(form.dia_semana),
        hora_inicio: form.hora_inicio + ':00',
        hora_fim: form.hora_fim + ':00',
        ativo: true,
      })
      setModalAberto(false)
      setForm({ dia_semana: 1, hora_inicio: '09:00', hora_fim: '18:00' })
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function handleRemover(id) {
    if (!confirm('Remover este horário?')) return
    try {
      await removerDisponibilidade(id)
    } catch (err) {
      alert(traduzirErro(err))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600">Configure os horários disponíveis para agendamento</p>
        <button onClick={() => setModalAberto(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} />
          Adicionar horário
        </button>
      </div>

      {disponibilidade.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <Clock size={48} className="mx-auto mb-3 text-gray-300" />
          <p className="text-sm">Nenhum horário configurado</p>
        </div>
      ) : (
        <div className="space-y-2">
          {disponibilidade.map(d => (
            <div key={d.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div>
                <p className="text-sm font-medium text-gray-900">{DIAS_SEMANA[d.dia_semana]}</p>
                <p className="text-xs text-gray-600">
                  {formatarHora(d.hora_inicio)} às {formatarHora(d.hora_fim)}
                </p>
              </div>
              <button
                onClick={() => handleRemover(d.id)}
                className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {modalAberto && (
        <Modal aberto={modalAberto} onFechar={() => setModalAberto(false)} titulo="Adicionar horário">
          <div className="space-y-4">
            <div>
              <label className="label">Dia da semana</label>
              <select
                value={form.dia_semana}
                onChange={(e) => setForm({ ...form, dia_semana: e.target.value })}
                className="input"
              >
                {DIAS_SEMANA.map((dia, i) => (
                  <option key={i} value={i}>{dia}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Horário início</label>
                <input
                  type="time"
                  value={form.hora_inicio}
                  onChange={(e) => setForm({ ...form, hora_inicio: e.target.value })}
                  className="input"
                />
              </div>
              <div>
                <label className="label">Horário fim</label>
                <input
                  type="time"
                  value={form.hora_fim}
                  onChange={(e) => setForm({ ...form, hora_fim: e.target.value })}
                  className="input"
                />
              </div>
            </div>

            {erro && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                {erro}
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setModalAberto(false)} disabled={salvando} className="btn-secondary flex-1">
                Cancelar
              </button>
              <button onClick={handleSalvar} disabled={salvando} className="btn-primary flex-1">
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function AbaBloqueios() {
  const { bloqueios, criarBloqueio, removerBloqueio } = useBloqueios()
  const [modalAberto, setModalAberto] = useState(false)
  const [form, setForm] = useState({
    data_inicio: '',
    data_fim: '',
    hora_inicio: '',
    hora_fim: '',
    motivo: '',
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function handleSalvar() {
    if (!form.data_inicio || !form.data_fim) {
      setErro('Informe o período')
      return
    }

    setSalvando(true)
    setErro('')
    try {
      await criarBloqueio({
        data_inicio: form.data_inicio,
        data_fim: form.data_fim,
        hora_inicio: form.hora_inicio ? form.hora_inicio + ':00' : null,
        hora_fim: form.hora_fim ? form.hora_fim + ':00' : null,
        motivo: form.motivo.trim() || null,
      })
      setModalAberto(false)
      setForm({ data_inicio: '', data_fim: '', hora_inicio: '', hora_fim: '', motivo: '' })
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function handleRemover(id) {
    if (!confirm('Remover este bloqueio?')) return
    try {
      await removerBloqueio(id)
    } catch (err) {
      alert(traduzirErro(err))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600">Bloqueie períodos indisponíveis (férias, feriados)</p>
        <button onClick={() => setModalAberto(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} />
          Adicionar bloqueio
        </button>
      </div>

      {bloqueios.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <Settings size={48} className="mx-auto mb-3 text-gray-300" />
          <p className="text-sm">Nenhum bloqueio configurado</p>
        </div>
      ) : (
        <div className="space-y-2">
          {bloqueios.map(b => (
            <div key={b.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div>
                <p className="text-sm font-medium text-gray-900">
                  {formatarData(b.data_inicio)} até {formatarData(b.data_fim)}
                </p>
                {b.hora_inicio && b.hora_fim && (
                  <p className="text-xs text-gray-600">
                    {formatarHora(b.hora_inicio)} às {formatarHora(b.hora_fim)}
                  </p>
                )}
                {b.motivo && (
                  <p className="text-xs text-gray-500 mt-1">{b.motivo}</p>
                )}
              </div>
              <button
                onClick={() => handleRemover(b.id)}
                className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {modalAberto && (
        <Modal aberto={modalAberto} onFechar={() => setModalAberto(false)} titulo="Adicionar bloqueio">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Data início</label>
                <input
                  type="date"
                  value={form.data_inicio}
                  onChange={(e) => setForm({ ...form, data_inicio: e.target.value })}
                  className="input"
                />
              </div>
              <div>
                <label className="label">Data fim</label>
                <input
                  type="date"
                  value={form.data_fim}
                  onChange={(e) => setForm({ ...form, data_fim: e.target.value })}
                  className="input"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Horário início (opcional)</label>
                <input
                  type="time"
                  value={form.hora_inicio}
                  onChange={(e) => setForm({ ...form, hora_inicio: e.target.value })}
                  className="input"
                />
              </div>
              <div>
                <label className="label">Horário fim (opcional)</label>
                <input
                  type="time"
                  value={form.hora_fim}
                  onChange={(e) => setForm({ ...form, hora_fim: e.target.value })}
                  className="input"
                />
              </div>
            </div>

            <div>
              <label className="label">Motivo (opcional)</label>
              <input
                type="text"
                value={form.motivo}
                onChange={(e) => setForm({ ...form, motivo: e.target.value })}
                className="input"
                placeholder="Ex.: Férias, feriado..."
              />
            </div>

            {erro && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                {erro}
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setModalAberto(false)} disabled={salvando} className="btn-secondary flex-1">
                Cancelar
              </button>
              <button onClick={handleSalvar} disabled={salvando} className="btn-primary flex-1">
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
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

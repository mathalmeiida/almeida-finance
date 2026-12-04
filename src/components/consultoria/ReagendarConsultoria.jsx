import React, { useState, useEffect } from 'react'
import { Calendar, Clock, Loader2, AlertCircle } from 'lucide-react'
import { buscarDatasDisponiveis, buscarHorariosDisponiveis } from '../../lib/disponibilidadeAgenda'
import Modal from '../Modal'
import { traduzirErro } from '../../lib/errosAmigaveis'

export default function ReagendarConsultoria({ agendamento, aberto, onFechar, onConfirmar }) {
  const [form, setForm] = useState({ data: '', horario: '' })
  const [datasDisponiveis, setDatasDisponiveis] = useState([])
  const [horariosDisponiveis, setHorariosDisponiveis] = useState([])
  const [carregandoDatas, setCarregandoDatas] = useState(false)
  const [carregandoHorarios, setCarregandoHorarios] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (aberto) {
      setCarregandoDatas(true)
      buscarDatasDisponiveis(60).then(datas => {
        setDatasDisponiveis(datas)
        setCarregandoDatas(false)
      })
    }
  }, [aberto])

  useEffect(() => {
    if (form.data) {
      setCarregandoHorarios(true)
      buscarHorariosDisponiveis(form.data, agendamento.duracao_minutos || 60).then(horarios => {
        setHorariosDisponiveis(horarios)
        setCarregandoHorarios(false)
      })
    } else {
      setHorariosDisponiveis([])
    }
  }, [form.data, agendamento.duracao_minutos])

  async function handleConfirmar() {
    if (!form.data || !form.horario) {
      setErro('Selecione data e horário')
      return
    }

    setSalvando(true)
    setErro('')

    try {
      await onConfirmar(agendamento.id, {
        objetivo: agendamento.objetivo,
        data: form.data,
        horario: form.horario,
        nome: agendamento.nome,
        whatsapp: agendamento.whatsapp,
        cliente_id: agendamento.cliente_id,
        observacoes: agendamento.observacoes,
        duracao_minutos: agendamento.duracao_minutos,
      })
      onFechar()
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Reagendar consultoria" tamanho="lg">
      <div className="space-y-4">
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm">
          <p className="text-blue-900">
            <strong>Agendamento atual:</strong> {formatarData(agendamento.data)} às {formatarHora(agendamento.horario)}
          </p>
        </div>

        {/* Data */}
        <div>
          <label className="label">Nova data</label>
          {carregandoDatas ? (
            <div className="text-center py-4">
              <Loader2 size={24} className="animate-spin text-marca mx-auto" />
            </div>
          ) : datasDisponiveis.length === 0 ? (
            <div className="text-center py-4 text-amber-600">
              <AlertCircle size={24} className="mx-auto mb-1" />
              <p className="text-sm">Nenhuma data disponível</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {datasDisponiveis.map((data) => (
                <button
                  key={data.iso}
                  type="button"
                  onClick={() => setForm({ data: data.iso, horario: '' })}
                  className={`p-2 rounded-lg border-2 text-left transition-all ${
                    form.data === data.iso
                      ? 'border-marca bg-marca/5'
                      : 'border-gray-200 hover:border-marca/30'
                  }`}
                >
                  <p className="text-xs text-gray-500">{data.diaSemana}</p>
                  <p className="text-sm font-medium text-gray-900">{data.label}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Horário */}
        {form.data && (
          <div>
            <label className="label">Novo horário</label>
            {carregandoHorarios ? (
              <div className="text-center py-4">
                <Loader2 size={24} className="animate-spin text-marca mx-auto" />
              </div>
            ) : horariosDisponiveis.length === 0 ? (
              <div className="text-center py-4 text-amber-600">
                <AlertCircle size={24} className="mx-auto mb-1" />
                <p className="text-sm">Nenhum horário disponível</p>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {horariosDisponiveis.map((horario) => (
                  <button
                    key={horario.value}
                    type="button"
                    onClick={() => setForm({ ...form, horario: horario.value })}
                    className={`p-2 rounded-lg border-2 font-medium transition-all ${
                      form.horario === horario.value
                        ? 'border-marca bg-marca/5 text-marca'
                        : 'border-gray-200 hover:border-marca/30 text-gray-700'
                    }`}
                  >
                    {horario.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {erro && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {erro}
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onFechar}
            disabled={salvando}
            className="btn-secondary flex-1"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmar}
            disabled={salvando || !form.data || !form.horario}
            className="btn-primary flex-1"
          >
            {salvando ? 'Reagendando...' : 'Confirmar reagendamento'}
          </button>
        </div>
      </div>
    </Modal>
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

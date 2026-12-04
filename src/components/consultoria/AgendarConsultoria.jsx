import React, { useState, useMemo, useEffect } from 'react'
import { Calendar, Clock, MessageCircle, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useAgendamentos } from '../../hooks/useAgendamentos'
import { buscarDatasDisponiveis, buscarHorariosDisponiveis } from '../../lib/disponibilidadeAgenda'
import Modal from '../Modal'
import { traduzirErro } from '../../lib/errosAmigaveis'

const OBJETIVOS = [
  { value: 'organizacao_financeira', label: 'Organização financeira', descricao: 'Organizar receitas, despesas e controle financeiro' },
  { value: 'sair_dividas', label: 'Sair das dívidas', descricao: 'Estratégias para quitar dívidas e recuperar saúde financeira' },
  { value: 'planejamento_investimentos', label: 'Planejamento de investimentos', descricao: 'Orientação sobre diversificação e objetivos de investimento' },
  { value: 'planejamento_familiar', label: 'Planejamento familiar', descricao: 'Gestão financeira compartilhada e objetivos familiares' },
  { value: 'gestao_empresarial', label: 'Gestão financeira empresarial', descricao: 'Fluxo de caixa, custos e planejamento empresarial' },
  { value: 'outros', label: 'Outros assuntos', descricao: 'Temas financeiros específicos' },
]

export default function AgendarConsultoria({ aberto, onFechar, onSucesso }) {
  const { usuario, perfil } = useAuth()
  const { criarAgendamento } = useAgendamentos()
  const [etapa, setEtapa] = useState(1)
  const [form, setForm] = useState({
    objetivo: '',
    data: '',
    horario: '',
    observacoes: '',
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState(false)

  // Carrega datas e horários baseados na configuração real
  const [datasDisponiveis, setDatasDisponiveis] = useState([])
  const [horariosDisponiveis, setHorariosDisponiveis] = useState([])
  const [carregandoDatas, setCarregandoDatas] = useState(false)
  const [carregandoHorarios, setCarregandoHorarios] = useState(false)

  // Carrega datas disponíveis ao abrir
  useEffect(() => {
    if (aberto && etapa === 2) {
      setCarregandoDatas(true)
      buscarDatasDisponiveis(60).then(datas => {
        setDatasDisponiveis(datas)
        setCarregandoDatas(false)
      })
    }
  }, [aberto, etapa])

  // Carrega horários quando data é selecionada
  useEffect(() => {
    if (form.data) {
      setCarregandoHorarios(true)
      buscarHorariosDisponiveis(form.data, 60).then(horarios => {
        setHorariosDisponiveis(horarios)
        setCarregandoHorarios(false)
      })
    } else {
      setHorariosDisponiveis([])
    }
  }, [form.data])

  function handleProximaEtapa() {
    setErro('')

    if (etapa === 1 && !form.objetivo) {
      setErro('Selecione o objetivo da consultoria')
      return
    }

    if (etapa === 2 && !form.data) {
      setErro('Selecione uma data')
      return
    }

    if (etapa === 3 && !form.horario) {
      setErro('Selecione um horário')
      return
    }

    setEtapa(etapa + 1)
  }

  async function handleConfirmar() {
    if (salvando) return

    setErro('')
    setSalvando(true)

    try {
      await criarAgendamento({
        objetivo: form.objetivo,
        data: form.data,
        horario: form.horario,
        observacoes: form.observacoes.trim() || null,
        nome: perfil?.nome || usuario?.email?.split('@')[0] || 'Cliente',
        whatsapp: perfil?.whatsapp || null,
        status: 'pendente',
        duracao_minutos: 60,
      })

      setSucesso(true)
      
      setTimeout(() => {
        onSucesso?.()
        onFechar()
      }, 2000)
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setSalvando(false)
    }
  }

  function handleVoltar() {
    setErro('')
    setEtapa(etapa - 1)
  }

  const objetivoSelecionado = OBJETIVOS.find(o => o.value === form.objetivo)
  const dataSelecionada = datasDisponiveis.find(d => d.iso === form.data)
  const horarioSelecionado = horariosDisponiveis.find(h => h.value === form.horario)

  if (sucesso) {
    return (
      <Modal aberto={aberto} onFechar={onFechar} titulo="Agendamento realizado">
        <div className="text-center py-6">
          <CheckCircle2 size={64} className="text-green-600 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-gray-900 mb-2">
            Consultoria agendada com sucesso!
          </h3>
          <p className="text-sm text-gray-600">
            Você receberá uma confirmação em breve
          </p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      aberto={aberto}
      onFechar={onFechar}
      titulo="Agendar consultoria"
      tamanho="lg"
    >
      <div className="space-y-6">
        {/* Progress */}
        <div className="flex items-center justify-between">
          {[1, 2, 3, 4].map((num) => (
            <div key={num} className="flex items-center flex-1">
              <div className={`flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium ${
                num <= etapa
                  ? 'bg-marca text-white'
                  : 'bg-gray-200 text-gray-500'
              }`}>
                {num}
              </div>
              {num < 4 && (
                <div className={`flex-1 h-1 mx-2 ${
                  num < etapa ? 'bg-marca' : 'bg-gray-200'
                }`} />
              )}
            </div>
          ))}
        </div>

        {/* Etapa 1: Objetivo */}
        {etapa === 1 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-gray-900 mb-2">
                Qual o objetivo da consultoria?
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                Selecione o assunto principal que gostaria de discutir
              </p>
            </div>

            <div className="space-y-2">
              {OBJETIVOS.map((objetivo) => (
                <label
                  key={objetivo.value}
                  className={`block p-4 rounded-lg border-2 cursor-pointer transition-all ${
                    form.objetivo === objetivo.value
                      ? 'border-marca bg-marca/5'
                      : 'border-gray-200 hover:border-marca/30'
                  }`}
                >
                  <input
                    type="radio"
                    name="objetivo"
                    value={objetivo.value}
                    checked={form.objetivo === objetivo.value}
                    onChange={(e) => setForm({ ...form, objetivo: e.target.value })}
                    className="sr-only"
                  />
                  <div className="flex items-start gap-3">
                    <div className={`w-5 h-5 rounded-full border-2 flex-shrink-0 mt-0.5 ${
                      form.objetivo === objetivo.value
                        ? 'border-marca bg-marca'
                        : 'border-gray-300'
                    }`}>
                      {form.objetivo === objetivo.value && (
                        <div className="w-full h-full flex items-center justify-center">
                          <div className="w-2 h-2 rounded-full bg-white" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">
                        {objetivo.label}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {objetivo.descricao}
                      </p>
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Etapa 2: Data */}
        {etapa === 2 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-gray-900 mb-2">
                Escolha uma data
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                Selecione um dia disponível para o atendimento
              </p>
            </div>

            {carregandoDatas ? (
              <div className="text-center py-8">
                <Loader2 size={32} className="animate-spin text-marca mx-auto mb-2" />
                <p className="text-sm text-gray-500">Carregando datas disponíveis...</p>
              </div>
            ) : datasDisponiveis.length === 0 ? (
              <div className="text-center py-8 text-amber-600">
                <AlertCircle size={32} className="mx-auto mb-2" />
                <p className="text-sm">Nenhuma data disponível no momento</p>
                <p className="text-xs text-gray-500 mt-1">O administrador precisa configurar a disponibilidade</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-96 overflow-y-auto">
                {datasDisponiveis.map((data) => (
                  <button
                    key={data.iso}
                    type="button"
                    onClick={() => setForm({ ...form, data: data.iso, horario: '' })}
                    className={`p-3 rounded-lg border-2 text-left transition-all ${
                      form.data === data.iso
                        ? 'border-marca bg-marca/5'
                        : 'border-gray-200 hover:border-marca/30'
                    }`}
                  >
                    <p className="text-xs text-gray-500 mb-1">{data.diaSemana}</p>
                    <p className="text-sm font-medium text-gray-900">{data.label}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Etapa 3: Horário */}
        {etapa === 3 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-gray-900 mb-2">
                Escolha um horário
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                Atendimentos de 60 minutos
              </p>
            </div>

            {carregandoHorarios ? (
              <div className="text-center py-8">
                <Loader2 size={32} className="animate-spin text-marca mx-auto mb-2" />
                <p className="text-sm text-gray-500">Carregando horários disponíveis...</p>
              </div>
            ) : horariosDisponiveis.length === 0 ? (
              <div className="text-center py-8 text-amber-600">
                <AlertCircle size={32} className="mx-auto mb-2" />
                <p className="text-sm">Nenhum horário disponível nesta data</p>
                <button
                  type="button"
                  onClick={() => setEtapa(2)}
                  className="text-marca text-sm underline mt-2"
                >
                  Escolher outra data
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {horariosDisponiveis.map((horario) => (
                    <button
                      key={horario.value}
                      type="button"
                      onClick={() => setForm({ ...form, horario: horario.value })}
                      className={`p-3 rounded-lg border-2 font-medium transition-all ${
                        form.horario === horario.value
                          ? 'border-marca bg-marca/5 text-marca'
                          : 'border-gray-200 hover:border-marca/30 text-gray-700'
                      }`}
                    >
                      {horario.label}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="label">Observações (opcional)</label>
                  <textarea
                    value={form.observacoes}
                    onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                    className="input resize-none"
                    rows={3}
                    placeholder="Informações adicionais sobre o atendimento..."
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* Etapa 4: Confirmação */}
        {etapa === 4 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-gray-900 mb-2">
                Confirme seu agendamento
              </h3>
              <p className="text-sm text-gray-600 mb-4">
                Revise as informações antes de confirmar
              </p>
            </div>

            <div className="space-y-3 p-4 bg-gray-50 rounded-lg">
              <div>
                <p className="text-xs text-gray-500 mb-1">Objetivo</p>
                <p className="text-sm font-medium text-gray-900">
                  {objetivoSelecionado?.label}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-gray-500 mb-1">Data</p>
                  <p className="text-sm font-medium text-gray-900 flex items-center gap-2">
                    <Calendar size={14} />
                    {dataSelecionada?.label}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500 mb-1">Horário</p>
                  <p className="text-sm font-medium text-gray-900 flex items-center gap-2">
                    <Clock size={14} />
                    {horarioSelecionado?.label}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs text-gray-500 mb-1">Duração</p>
                <p className="text-sm font-medium text-gray-900">60 minutos</p>
              </div>

              {form.observacoes && (
                <div>
                  <p className="text-xs text-gray-500 mb-1">Observações</p>
                  <p className="text-sm text-gray-700">{form.observacoes}</p>
                </div>
              )}
            </div>

            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-800">
                <strong>Preparação:</strong> Tenha em mãos seus dados financeiros atualizados no Almeida Finance para melhor aproveitamento da consultoria.
              </p>
            </div>
          </div>
        )}

        {/* Erro */}
        {erro && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
            <AlertCircle size={16} className="text-red-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-800">{erro}</p>
          </div>
        )}

        {/* Botões */}
        <div className="flex gap-3">
          {etapa > 1 && (
            <button
              type="button"
              onClick={handleVoltar}
              disabled={salvando}
              className="btn-secondary flex-1"
            >
              Voltar
            </button>
          )}

          {etapa < 4 ? (
            <button
              type="button"
              onClick={handleProximaEtapa}
              className="btn-primary flex-1"
            >
              Próximo
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirmar}
              disabled={salvando}
              className="btn-primary flex-1 flex items-center justify-center gap-2"
            >
              {salvando ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Confirmando...
                </>
              ) : (
                'Confirmar agendamento'
              )}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

function formatarDataCompleta(data) {
  const dia = data.getDate().toString().padStart(2, '0')
  const mes = (data.getMonth() + 1).toString().padStart(2, '0')
  return `${dia}/${mes}`
}

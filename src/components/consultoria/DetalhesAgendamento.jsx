import React, { useState } from 'react'
import { CalendarClock, Clock, Loader2, Target, Video, XCircle } from 'lucide-react'
import Modal from '../Modal'
import ReagendarConsultoria from './ReagendarConsultoria'
import { Aviso, Campo, ChipStatus, botaoPerigo } from './ui'
import { ROTULO_OBJETIVO, formatarDataLonga, formatarHora, podeAlterar, situacaoSala, tempoAte, inicioAgendamento } from '../../lib/consultoria'
import { traduzirErro } from '../../lib/errosAmigaveis'

// Detalhes de um agendamento do cliente: preparo, entrar, reagendar, cancelar.
export default function DetalhesAgendamento({ agendamento, aberto, onFechar, onCancelar, onReagendar, onEntrar, somenteLeitura = false }) {
  const [modo, setModo] = useState('ver') // ver | cancelar | reagendar
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  if (!agendamento) return null
  const agora = new Date()
  const sala = situacaoSala(agendamento, agora)
  const alteravel = !somenteLeitura && podeAlterar(agendamento, agora)

  async function cancelar() {
    if (!motivo.trim()) return setErro('Conte rapidamente o motivo do cancelamento.')
    setSalvando(true); setErro('')
    try { await onCancelar(agendamento.id, motivo.trim()); onFechar() }
    catch (e) { setErro(traduzirErro(e)) }
    finally { setSalvando(false) }
  }

  if (modo === 'reagendar') {
    return <ReagendarConsultoria agendamento={agendamento} aberto={aberto} onFechar={() => setModo('ver')}
      onConfirmar={async (d, h) => { await onReagendar(agendamento.id, d, h); onFechar() }} />
  }

  if (modo === 'cancelar') {
    return (
      <Modal aberto={aberto} onFechar={() => setModo('ver')} titulo="Cancelar consultoria">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">O horário será liberado e o consultor será avisado. Se preferir, você pode reagendar.</p>
          <div>
            <label htmlFor="motivo-cancelamento" className="label">Motivo</label>
            <textarea id="motivo-cancelamento" className="input resize-none" rows={3} maxLength={500} autoFocus
              value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: surgiu um compromisso no trabalho." />
          </div>
          {erro && <Aviso>{erro}</Aviso>}
          <div className="flex gap-3">
            <button type="button" className="btn-secondary flex-1" disabled={salvando} onClick={() => setModo('ver')}>Voltar</button>
            <button type="button" className={`${botaoPerigo} flex-1`} disabled={salvando} onClick={cancelar}>
              {salvando ? <Loader2 size={16} className="animate-spin" /> : <XCircle size={16} />} Cancelar consultoria
            </button>
          </div>
        </div>
      </Modal>
    )
  }

  const concluido = agendamento.status === 'concluido'
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Detalhes da consultoria" tamanho="lg">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <ChipStatus status={agendamento.status} />
          {['pendente', 'confirmado'].includes(agendamento.status) && <span className="text-xs text-gray-500">{tempoAte(inicioAgendamento(agendamento), agora)}</span>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Campo rotulo="Objetivo" valor={<span className="inline-flex items-center gap-1.5"><Target size={14} />{ROTULO_OBJETIVO[agendamento.objetivo] || 'Consultoria'}</span>} />
          <Campo rotulo="Data" valor={<span className="capitalize">{formatarDataLonga(agendamento.data)}</span>} />
          <Campo rotulo="Horário" valor={<span className="inline-flex items-center gap-1.5"><Clock size={14} />{formatarHora(agendamento.horario)} · {agendamento.duracao_minutos || 60} min</span>} />
        </div>

        {agendamento.observacoes && <Campo rotulo="O que você pediu para tratar" valor={<span className="font-normal text-gray-700">{agendamento.observacoes}</span>} />}

        {agendamento.status === 'cancelado' && agendamento.motivo_cancelamento && (
          <Aviso tipo="alerta">Cancelada {agendamento.cancelado_por === 'cliente' ? 'por você' : 'pelo consultor'}: {agendamento.motivo_cancelamento}</Aviso>
        )}

        {concluido && (agendamento.resumo_cliente || agendamento.proximos_passos) && (
          <div className="space-y-3 rounded-xl bg-gray-50 p-4">
            {agendamento.resumo_cliente && <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Resumo do atendimento</p><p className="mt-1 whitespace-pre-line text-sm text-gray-800">{agendamento.resumo_cliente}</p></div>}
            {agendamento.proximos_passos && <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Próximos passos</p><p className="mt-1 whitespace-pre-line text-sm text-gray-800">{agendamento.proximos_passos}</p></div>}
          </div>
        )}

        {agendamento.status === 'pendente' && <Aviso tipo="info">O consultor ainda vai confirmar este horário. Você recebe um aviso assim que for confirmado.</Aviso>}

        {['confirmado', 'em_andamento'].includes(agendamento.status) && (
          <div className="rounded-xl border border-marca/15 bg-marca-100/40 p-4">
            <p className="text-sm font-semibold text-gray-900">Como se preparar</p>
            <ul className="mt-2 space-y-1 text-sm text-gray-700">
              <li>• Atualize receitas, despesas e cartões no app.</li>
              <li>• Anote suas dúvidas e o que deseja alcançar.</li>
              <li>• A sala abre 15 minutos antes, aqui na Central do Cliente.</li>
            </ul>
          </div>
        )}

        <div className="space-y-2">
          {!somenteLeitura && ['confirmado', 'em_andamento'].includes(agendamento.status) && (
            sala.podeEntrar
              ? <button type="button" className="btn-primary flex w-full items-center justify-center gap-2" onClick={() => onEntrar(agendamento)}><Video size={18} /> Entrar na consultoria</button>
              : sala.motivo && <p className="rounded-xl bg-gray-50 p-3 text-center text-sm text-gray-600">{sala.motivo}</p>
          )}
          {alteravel && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-secondary inline-flex items-center justify-center gap-2" onClick={() => { setErro(''); setModo('reagendar') }}><CalendarClock size={16} /> Reagendar</button>
              <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50" onClick={() => { setErro(''); setModo('cancelar') }}><XCircle size={16} /> Cancelar</button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

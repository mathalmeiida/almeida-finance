import React, { useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from '../Modal'
import SeletorHorario from './SeletorHorario'
import { Aviso } from './ui'
import { formatarDataLonga, formatarHora } from '../../lib/consultoria'
import { traduzirErro } from '../../lib/errosAmigaveis'

// Reagendamento (cliente ou consultor). onConfirmar(data, horario) chama
// af_cons_reagendar: o horário antigo é liberado e o novo é validado no banco.
export default function ReagendarConsultoria({ agendamento, aberto, onFechar, onConfirmar, porConsultor = false }) {
  const [escolha, setEscolha] = useState({ data: '', horario: '' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function confirmar() {
    if (!escolha.data || !escolha.horario) return setErro('Selecione a nova data e o horário.')
    setSalvando(true); setErro('')
    try {
      await onConfirmar(escolha.data, escolha.horario)
      onFechar()
    } catch (e) {
      setErro(traduzirErro(e))
      setEscolha(v => ({ ...v, horario: '' }))
    } finally { setSalvando(false) }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Reagendar consultoria" tamanho="lg">
      <div className="space-y-4">
        <Aviso tipo="info">
          Horário atual: <strong className="capitalize">{formatarDataLonga(agendamento.data)}</strong>, às <strong>{formatarHora(agendamento.horario)}</strong>.
          {porConsultor ? ' O cliente será avisado do novo horário.' : ' O novo horário volta a aguardar a confirmação do consultor.'}
        </Aviso>
        <SeletorHorario valor={escolha} onChange={setEscolha} duracao={agendamento.duracao_minutos || 60} />
        {erro && <Aviso>{erro}</Aviso>}
        <div className="flex gap-3">
          <button type="button" className="btn-secondary flex-1" disabled={salvando} onClick={onFechar}>Voltar</button>
          <button type="button" className="btn-primary flex flex-1 items-center justify-center gap-2" disabled={salvando || !escolha.horario} onClick={confirmar}>
            {salvando ? <><Loader2 size={16} className="animate-spin" /> Reagendando...</> : 'Confirmar novo horário'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

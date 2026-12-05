import React, { useState } from 'react'
import { Calendar, CheckCircle2, Clock, Loader2, Target } from 'lucide-react'
import Modal from '../Modal'
import SeletorHorario from './SeletorHorario'
import { Aviso, Campo } from './ui'
import { OBJETIVOS, ROTULO_OBJETIVO, formatarDataLonga } from '../../lib/consultoria'
import { traduzirErro } from '../../lib/errosAmigaveis'

const ETAPAS = ['Objetivo', 'Data e horário', 'Confirmação']

// Agendamento em 3 etapas. A gravação passa por af_cons_agendar (o banco
// confere se o horário continua livre no momento da confirmação).
export default function AgendarConsultoria({ aberto, onFechar, agendar, onSucesso }) {
  const [etapa, setEtapa] = useState(0)
  const [form, setForm] = useState({ objetivo: '', data: '', horario: '', observacoes: '' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState(false)

  function avancar() {
    setErro('')
    if (etapa === 0 && !form.objetivo) return setErro('Selecione o objetivo da consultoria.')
    if (etapa === 1 && (!form.data || !form.horario)) return setErro('Selecione a data e o horário.')
    setEtapa(e => e + 1)
  }

  async function confirmar() {
    if (salvando) return
    setErro(''); setSalvando(true)
    try {
      await agendar({ objetivo: form.objetivo, data: form.data, horario: form.horario, observacoes: form.observacoes.trim() })
      setSucesso(true)
      onSucesso?.()
    } catch (e) {
      const msg = traduzirErro(e)
      setErro(msg)
      // Horário tomado por outra pessoa: volta à escolha de horário.
      if (/horário/i.test(msg)) { setForm(f => ({ ...f, horario: '' })); setEtapa(1) }
    } finally { setSalvando(false) }
  }

  if (sucesso) {
    return (
      <Modal aberto={aberto} onFechar={onFechar} titulo="Pedido enviado">
        <div className="py-4 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><CheckCircle2 size={30} /></span>
          <p className="text-base font-bold text-gray-900">Consultoria solicitada</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-600">
            {formatarDataLonga(form.data)}, às {form.horario}. Você receberá um aviso assim que o consultor confirmar.
          </p>
          <button type="button" className="btn-primary mt-5 w-full" onClick={onFechar}>Entendi</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Agendar consultoria" tamanho="lg">
      <div className="space-y-5">
        <ol className="grid grid-cols-3 gap-2" aria-label="Etapas">
          {ETAPAS.map((nome, i) => (
            <li key={nome} className="min-w-0">
              <div className={`h-1 rounded-full ${i <= etapa ? 'bg-marca' : 'bg-gray-200'}`} />
              <p className={`mt-1.5 truncate text-xs font-medium ${i === etapa ? 'text-marca' : 'text-gray-500'}`} aria-current={i === etapa ? 'step' : undefined}>{i + 1}. {nome}</p>
            </li>
          ))}
        </ol>

        {etapa === 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm text-gray-600">Qual é o assunto principal do atendimento?</legend>
            {OBJETIVOS.map(o => {
              const ativo = form.objetivo === o.value
              return (
                <label key={o.value} className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 transition-colors ${ativo ? 'border-marca bg-marca-100/50' : 'border-gray-200 hover:border-marca/40'}`}>
                  <input type="radio" name="objetivo" value={o.value} checked={ativo} onChange={() => setForm(f => ({ ...f, objetivo: o.value }))} className="mt-1 accent-[rgb(var(--marca))]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900">{o.label}</span>
                    <span className="block text-xs text-gray-500">{o.descricao}</span>
                  </span>
                </label>
              )
            })}
          </fieldset>
        )}

        {etapa === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-gray-600">Atendimento online de 60 minutos, por videochamada dentro do app.</p>
            <SeletorHorario valor={form} onChange={v => setForm(f => ({ ...f, ...v }))} />
          </div>
        )}

        {etapa === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 rounded-xl bg-gray-50 p-4 sm:grid-cols-3">
              <Campo rotulo="Objetivo" valor={<span className="inline-flex items-center gap-1.5"><Target size={14} />{ROTULO_OBJETIVO[form.objetivo]}</span>} />
              <Campo rotulo="Data" valor={<span className="inline-flex items-center gap-1.5 capitalize"><Calendar size={14} />{formatarDataLonga(form.data)}</span>} />
              <Campo rotulo="Horário" valor={<span className="inline-flex items-center gap-1.5"><Clock size={14} />{form.horario} (60 min)</span>} />
            </div>
            <div>
              <label htmlFor="obs-agendamento" className="label">O que você gostaria de tratar? (opcional)</label>
              <textarea id="obs-agendamento" className="input resize-none" rows={3} maxLength={1000}
                value={form.observacoes} onChange={e => setForm(f => ({ ...f, observacoes: e.target.value }))}
                placeholder="Ex.: quero organizar as dívidas do cartão e começar uma reserva." />
              <p className="mt-1 text-right text-xs text-gray-400">{form.observacoes.length}/1000</p>
            </div>
            <Aviso tipo="info">Deixe receitas, despesas e cartões atualizados no app: o consultor usa esses dados no atendimento (somente com a sua autorização).</Aviso>
          </div>
        )}

        {erro && <Aviso>{erro}</Aviso>}

        <div className="flex gap-3">
          {etapa > 0 && <button type="button" className="btn-secondary flex-1" disabled={salvando} onClick={() => { setErro(''); setEtapa(e => e - 1) }}>Voltar</button>}
          {etapa < 2
            ? <button type="button" className="btn-primary flex-1" onClick={avancar}>Continuar</button>
            : <button type="button" className="btn-primary flex flex-1 items-center justify-center gap-2" disabled={salvando} onClick={confirmar}>
                {salvando ? <><Loader2 size={16} className="animate-spin" /> Enviando...</> : 'Confirmar agendamento'}
              </button>}
        </div>
      </div>
    </Modal>
  )
}

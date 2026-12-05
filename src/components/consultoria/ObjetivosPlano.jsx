import React, { useState } from 'react'
import { CheckCircle2, Circle, Flag, Loader2, MessageSquare, RotateCcw } from 'lucide-react'
import { SITUACOES, TIPOS_OBJETIVO } from '../../lib/progressoPlano'
import { CATEGORIAS_CUSTO } from '../../lib/custoDeVida'
import { formatarDataCurta } from '../../lib/consultoria'
import { formatCurrency } from '../../lib/utils'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { Aviso, Chip } from './ui'

const PRIORIDADE = { alta: 'Prioridade alta', media: 'Prioridade média', baixa: 'Prioridade baixa' }
const nomeCategoria = id => CATEGORIAS_CUSTO.find(c => c.id === id)?.nome || 'Categoria'

function Valores({ objetivo, progresso }) {
  const { atual, alvo, percentual, restante } = progresso
  if (atual == null || alvo == null) return null
  const limite = TIPOS_OBJETIVO[objetivo.tipo]?.sentido === 'limite'
  return (
    <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-3 text-center">
      <div><dt className="text-[11px] text-gray-500">{limite ? 'Gasto no mês' : 'Atual'}</dt><dd className="text-sm font-bold text-gray-900">{formatCurrency(atual)}</dd></div>
      <div><dt className="text-[11px] text-gray-500">{limite ? 'Limite' : 'Objetivo'}</dt><dd className="text-sm font-bold text-gray-900">{formatCurrency(alvo)}</dd></div>
      <div><dt className="text-[11px] text-gray-500">{limite ? (restante >= 0 ? 'Ainda pode' : 'Excedeu') : 'Falta'}</dt>
        <dd className={`text-sm font-bold ${limite && restante < 0 ? 'text-red-700' : 'text-gray-900'}`}>
          {limite ? formatCurrency(Math.abs(restante)) : (percentual >= 100 ? '—' : formatCurrency(Math.max(0, restante || 0)))}
        </dd></div>
    </dl>
  )
}

// Lista de objetivos com o progresso calculado. O cliente conclui tarefas e
// registra observações; nos demais o progresso vem dos dados do app.
export default function ObjetivosPlano({ itens, onAtualizar, somenteLeitura = false }) {
  const [abertoId, setAbertoId] = useState(null)
  const [obs, setObs] = useState('')
  const [salvandoId, setSalvandoId] = useState(null)
  const [erro, setErro] = useState('')

  async function salvar(objetivo, concluido) {
    setSalvandoId(objetivo.id); setErro('')
    try {
      await onAtualizar(objetivo.id, { concluido, observacao: obs.trim() || null })
      setAbertoId(null); setObs('')
    } catch (e) { setErro(traduzirErro(e)) } finally { setSalvandoId(null) }
  }

  return (
    <ol className="space-y-3">
      {itens.map(({ objetivo: o, progresso: p }, i) => {
        const sit = SITUACOES[p.situacao] || SITUACOES.pendente
        const tarefa = o.tipo === 'tarefa'
        const feito = ['concluido', 'em_dia'].includes(p.situacao)
        const aberto = abertoId === o.id
        return (
          <li key={o.id} className="rounded-2xl border border-gray-100 bg-white p-4">
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${feito ? 'bg-emerald-50 text-emerald-700' : 'bg-marca-100 text-marca'}`}>
                {feito ? <CheckCircle2 size={16} /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 text-sm font-semibold text-gray-900">{o.titulo}</p>
                  <Chip classe={sit.classe}>{p.percentual != null && !tarefa && p.situacao !== 'sem_dados' ? `${Math.min(p.percentual, 999)}% · ` : ''}{sit.label}</Chip>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">
                  {TIPOS_OBJETIVO[o.tipo]?.label}
                  {o.tipo === 'gasto_categoria' && ` · ${nomeCategoria(o.vinculo_id)}`}
                  {p.texto && o.tipo === 'meta' ? ` · ${p.texto}` : ''}
                  {o.prazo && ` · até ${formatarDataCurta(o.prazo)}`}
                  {o.prioridade === 'alta' && <span className="ml-1 inline-flex items-center gap-0.5 text-amber-700"><Flag size={11} /> {PRIORIDADE.alta}</span>}
                </p>
                {o.orientacao && <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{o.orientacao}</p>}
                <Valores objetivo={o} progresso={p} />
                {p.situacao === 'sem_dados' && p.texto && <p className="mt-2 text-xs text-gray-500">{p.texto}</p>}
                {o.observacoes_cliente && (
                  <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-gray-50 p-2 text-xs text-gray-600"><MessageSquare size={13} className="mt-0.5 shrink-0" /> {o.observacoes_cliente}</p>
                )}

                {!somenteLeitura && (
                  aberto ? (
                    <div className="mt-3 space-y-2">
                      <label htmlFor={`obs-${o.id}`} className="label">{tarefa && !o.concluido_em ? 'Como foi? (opcional)' : 'Observação para o consultor'}</label>
                      <textarea id={`obs-${o.id}`} className="input resize-none" rows={2} maxLength={1000} value={obs} onChange={e => setObs(e.target.value)} />
                      {erro && <Aviso>{erro}</Aviso>}
                      <div className="flex flex-wrap gap-2">
                        {tarefa && !o.concluido_em && (
                          <button type="button" className="btn-primary inline-flex items-center gap-2" disabled={salvandoId === o.id} onClick={() => salvar(o, true)}>
                            {salvandoId === o.id ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Marcar como concluída
                          </button>
                        )}
                        {(!tarefa || o.concluido_em) && (
                          <button type="button" className="btn-primary" disabled={salvandoId === o.id || !obs.trim()} onClick={() => salvar(o, null)}>Salvar observação</button>
                        )}
                        <button type="button" className="btn-secondary" onClick={() => { setAbertoId(null); setObs(''); setErro('') }}>Fechar</button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {tarefa && !o.concluido_em && (
                        <button type="button" className="inline-flex items-center gap-1.5 rounded-xl bg-marca-100 px-3 py-2 text-sm font-semibold text-marca" onClick={() => { setAbertoId(o.id); setObs('') }}>
                          <Circle size={15} /> Concluir tarefa
                        </button>
                      )}
                      {tarefa && o.concluido_em && (
                        <button type="button" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50" disabled={salvandoId === o.id} onClick={() => salvar(o, false)}>
                          <RotateCcw size={14} /> Reabrir
                        </button>
                      )}
                      <button type="button" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50" onClick={() => { setAbertoId(o.id); setObs(o.observacoes_cliente || '') }}>
                        <MessageSquare size={14} /> Observação
                      </button>
                    </div>
                  )
                )}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

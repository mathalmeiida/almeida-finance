import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Shield, Pencil, ChevronDown, ChevronUp, Loader2, Info, ChevronRight } from 'lucide-react'
import Modal from './Modal'
import InputMoeda from './InputMoeda'
import { useReservaEmergencia } from '../hooks/useReservaEmergencia'
import { labelCategoriaInvestimento } from '../hooks/useInvestimentos'
import { formatCurrency } from '../lib/utils'

const STATUS = {
  a_calcular: { texto: 'A calcular', classe: 'bg-gray-100 text-gray-600' },
  nao_informada: { texto: 'Não informada', classe: 'bg-gray-100 text-gray-600' },
  zerada: { texto: 'Sem reserva', classe: 'bg-red-50 text-red-700' },
  em_construcao: { texto: 'Em construção', classe: 'bg-amber-50 text-amber-700' },
  minima: { texto: 'Meta mínima atingida', classe: 'bg-emerald-50 text-emerald-700' },
  completa: { texto: 'Completa', classe: 'bg-emerald-50 text-emerald-700' },
}
const numero = v => Number(v) || 0
const meses = m => `${m.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${m === 1 ? 'mês' : 'meses'}`

function Valor({ rotulo, children }) {
  return (
    <div className="min-w-0 rounded-xl bg-gray-50 px-3 py-2">
      <p className="text-[11px] text-gray-500">{rotulo}</p>
      <p className="text-sm font-bold text-gray-900 break-words sm:text-base">{children}</p>
    </div>
  )
}

/**
 * Card prioritário da Reserva de emergência na página Metas.
 * Recebe os investimentos e a função de atualização da MESMA instância usada
 * na página, para que vínculos de metas e da reserva fiquem sempre coerentes.
 * `alocadoEmMetas(id)`: quanto do investimento já está vinculado a metas.
 */
export default function CardReservaEmergencia({ investimentos, atualizarInvestimento, alocadoEmMetas, metas = [], abertoInicial = false, editarInicial = false }) {
  const r = useReservaEmergencia(investimentos)
  const [detalhes, setDetalhes] = useState(false)
  const [editando, setEditando] = useState(false)
  useEffect(() => { if (abertoInicial) setDetalhes(true) }, [abertoInicial])
  // Card "Configure seu Almeida Finance": abre direto a configuração da reserva.
  useEffect(() => { if (editarInicial) setEditando(true) }, [editarInicial])

  const s = r.situacao
  const st = STATUS[s.aCalcular ? 'a_calcular' : s.status] || STATUS.a_calcular
  // Meta chamada "reserva" é acompanhada à parte e não é somada aqui (evita contar duas vezes).
  const metaComNomeReserva = metas.find(m => /reserva|emerg/i.test(m.nome || ''))

  let linhaFalta
  if (s.aCalcular) {
    linhaFalta = <>Cadastre despesas essenciais (moradia, alimentação, contas) para calcular as metas. <Link to="/despesas" className="font-semibold text-marca">Cadastrar despesas</Link></>
  } else if (!r.informada) {
    linhaFalta = <>Informe quanto você já tem guardado para ver os meses de proteção.</>
  } else if (s.faltaMinimo > 0) {
    linhaFalta = <>Faltam <strong className="text-gray-900">{formatCurrency(s.faltaMinimo)}</strong> para a meta mínima de 3 meses{s.mesesParaMinimo ? <> · cerca de {s.mesesParaMinimo} {s.mesesParaMinimo === 1 ? 'mês' : 'meses'} guardando a sobra de {formatCurrency(s.sobraMensal)}</> : null}.</>
  } else if (s.faltaReferencia > 0) {
    linhaFalta = <>Meta mínima atingida. Faltam <strong className="text-gray-900">{formatCurrency(s.faltaReferencia)}</strong> para a referência de 6 meses.</>
  } else {
    linhaFalta = <>Reserva completa: cobre 6 meses ou mais das despesas essenciais.</>
  }

  return (
    <section id="reserva-emergencia" aria-label="Reserva de emergência" className="card !p-4 sm:!p-5 space-y-3 border-marca/20 scroll-mt-20">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca-100">
            <Shield size={20} className="text-marca" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-gray-900">Reserva de emergência</h2>
            <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.classe}`}>{st.texto}</span>
          </div>
        </div>
        {!r.somenteLeitura && (
          <button type="button" onClick={() => setEditando(true)} className="btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm">
            <Pencil size={14} /> {r.informada ? 'Atualizar' : 'Informar'}
          </button>
        )}
      </div>

      {r.carregando ? (
        <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={15} className="animate-spin text-marca" /> Calculando...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Valor rotulo="Valor protegido">{r.informada ? formatCurrency(r.valor) : 'Não informado'}</Valor>
            <Valor rotulo="Meses de proteção">{s.aCalcular ? 'A calcular' : r.informada ? meses(s.mesesProtecao) : '—'}</Valor>
            <Valor rotulo="Meta mínima (3 meses)">{s.aCalcular ? 'A calcular' : formatCurrency(s.metaMinima)}</Valor>
            <Valor rotulo="Referência (6 meses)">{s.aCalcular ? 'A calcular' : formatCurrency(s.metaReferencia)}</Valor>
          </div>
          <p className="text-sm text-gray-600">{linhaFalta}</p>
        </>
      )}

      <button type="button" onClick={() => setDetalhes(d => !d)} aria-expanded={detalhes}
        className="inline-flex items-center gap-1 text-xs font-semibold text-marca">
        {detalhes ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {detalhes ? 'Ocultar detalhes' : 'Ver detalhes'}
      </button>

      {detalhes && (
        <div className="space-y-2 border-t border-gray-100 pt-3 text-xs text-gray-600">
          <p><strong className="text-gray-800">Origem do valor:</strong> {r.modo === 'vinculada'
            ? `investimentos vinculados (${r.vinculados.length})`
            : 'valor informado por você'}</p>
          {r.modo === 'vinculada' && r.vinculados.length > 0 && (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
              {r.vinculados.map(i => (
                <li key={i.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="min-w-0 truncate">{i.nome} · {labelCategoriaInvestimento(i.categoria)}</span>
                  <strong className="shrink-0 text-gray-900">{formatCurrency(numero(i.reserva_valor))}</strong>
                </li>
              ))}
            </ul>
          )}
          {!s.aCalcular && <p><strong className="text-gray-800">Base de cálculo:</strong> despesas essenciais do mês atual, {formatCurrency(s.custoEssencial)}.</p>}
          {metaComNomeReserva && (
            <p>A meta “{metaComNomeReserva.nome}” é acompanhada separadamente e não é somada a este valor, para não contar o mesmo dinheiro duas vezes.</p>
          )}
          <p className="flex items-start gap-1.5"><Info size={13} className="mt-0.5 shrink-0" /> O valor guardado é patrimônio: não entra nem é descontado do “Quanto posso gastar hoje”.</p>
          <Link to="/investimentos" className="inline-flex items-center gap-0.5 font-semibold text-marca">Ver investimentos <ChevronRight size={13} /></Link>
        </div>
      )}

      <Modal aberto={editando} onFechar={() => setEditando(false)} titulo="Reserva de emergência">
        {editando && (
          <FormReserva r={r} investimentos={investimentos} atualizarInvestimento={atualizarInvestimento}
            alocadoEmMetas={alocadoEmMetas} onFechar={() => setEditando(false)} />
        )}
      </Modal>
    </section>
  )
}

function FormReserva({ r, investimentos, atualizarInvestimento, alocadoEmMetas, onFechar }) {
  const [origem, setOrigem] = useState(r.modo)
  const [manual, setManual] = useState(r.reservaManual)
  const [partes, setPartes] = useState(() => Object.fromEntries((investimentos || []).map(i => [i.id, numero(i.reserva_valor)])))
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  // Máximo por investimento: saldo atual menos o que já está vinculado a metas
  // (mesma regra do banco: reserva + metas nunca passam do saldo da posição).
  const maximo = i => Math.max(0, numero(i.valor_atual) - (typeof alocadoEmMetas === 'function' ? alocadoEmMetas(i.id) : 0))
  const excedidos = (investimentos || []).filter(i => numero(partes[i.id]) > maximo(i) + 0.001)
  const totalVinculado = (investimentos || []).reduce((s, i) => s + Math.min(numero(partes[i.id]), numero(i.valor_atual)), 0)

  async function salvar(e) {
    e.preventDefault()
    if (salvando) return
    setErro('')
    if (origem === 'vinculada' && excedidos.length) { setErro('Um ou mais valores passam do saldo disponível do investimento.'); return }
    setSalvando(true)
    try {
      if (origem === 'manual') {
        await r.salvarManual(manual)
      } else {
        for (const i of investimentos || []) {
          const novo = Math.round(numero(partes[i.id]) * 100) / 100
          if (Math.abs(novo - numero(i.reserva_valor)) > 0.004) await atualizarInvestimento(i.id, { reserva_valor: novo })
        }
        if (r.modo !== 'vinculada') await r.usarVinculados()
      }
      onFechar()
    } catch (err) {
      setErro(err?.message || 'Não foi possível salvar a reserva.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-4">
      {r.podeVincular && (
        <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <legend className="label">De onde vem o valor da reserva?</legend>
          {[{ v: 'manual', t: 'Valor informado', d: 'Você digita quanto tem guardado.' },
            { v: 'vinculada', t: 'Investimentos vinculados', d: 'Soma a parte de cada investimento destinada à reserva.' }].map(op => (
            <label key={op.v} className={`cursor-pointer rounded-xl border p-3 text-sm ${origem === op.v ? 'border-marca bg-marca-100/50' : 'border-gray-200'}`}>
              <input type="radio" name="origem-reserva" value={op.v} checked={origem === op.v} onChange={() => setOrigem(op.v)} className="mr-2" />
              <strong className="text-gray-900">{op.t}</strong>
              <span className="mt-0.5 block text-xs text-gray-500">{op.d}</span>
            </label>
          ))}
        </fieldset>
      )}

      {origem === 'manual' ? (
        <div>
          <label className="label" htmlFor="reserva-valor-manual">Quanto você tem guardado para emergências?</label>
          <InputMoeda id="reserva-valor-manual" valor={manual} onChangeValor={setManual} className="input" autoFocus />
          <p className="mt-1 text-xs text-gray-500">R$ 0,00 é aceito e significa que você ainda não tem reserva.</p>
        </div>
      ) : (investimentos || []).length === 0 ? (
        <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">
          Você ainda não cadastrou investimentos. <Link to="/investimentos" className="font-semibold text-marca">Cadastrar investimento</Link>
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-gray-500">Informe quanto de cada investimento compõe a reserva. A parte já vinculada a metas não pode ser usada.</p>
          <ul className="space-y-2">
            {investimentos.map(i => {
              const max = maximo(i)
              const acima = numero(partes[i.id]) > max + 0.001
              return (
                <li key={i.id} className="rounded-xl border border-gray-100 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">{i.nome}</p>
                      <p className="text-[11px] text-gray-500">Disponível para a reserva: {formatCurrency(max)}</p>
                    </div>
                    <div className="w-36">
                      <InputMoeda aria-label={`Parte de ${i.nome} na reserva`} valor={partes[i.id]} onChangeValor={v => setPartes(p => ({ ...p, [i.id]: v }))} className="input !py-1.5 text-sm" />
                    </div>
                  </div>
                  {acima && <p className="mt-1 text-xs text-red-600">Acima do disponível deste investimento.</p>}
                </li>
              )
            })}
          </ul>
          <p className="text-sm text-gray-700">Total da reserva: <strong>{formatCurrency(totalVinculado)}</strong></p>
          {r.reservaManual > 0 && <p className="text-xs text-gray-500">O valor informado antes ({formatCurrency(r.reservaManual)}) fica guardado e não é somado.</p>}
        </div>
      )}

      {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
      <div className="flex gap-3">
        <button type="button" className="btn-secondary flex-1" onClick={onFechar}>Cancelar</button>
        <button type="submit" disabled={salvando} className="btn-primary flex flex-1 items-center justify-center gap-2">
          {salvando && <Loader2 size={15} className="animate-spin" />} Salvar reserva
        </button>
      </div>
    </form>
  )
}

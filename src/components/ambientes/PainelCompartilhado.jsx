import React, { useMemo, useState } from 'react'
import InputMoeda from '../InputMoeda'
import { simularCompra, simularCenario } from '../../lib/financasCompartilhadas'

// Blocos reutilizados pelas Homes do Almeida Família e do Almeida Empresas.
// Recebem apenas dados reais já calculados (centavos) e a função de moeda.
const mesBR = chave => { const [a, m] = chave.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }) }

export function LinhaValor({ rotulo, valor, destaque = false, cor = '' }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-gray-600">{rotulo}</span>
      <strong className={`tabular-nums ${destaque ? 'text-base' : ''} ${cor}`}>{valor}</strong>
    </div>
  )
}

export function Vazio({ children }) {
  return <p className="text-sm text-gray-500">{children}</p>
}

export function ProjecaoMeses({ fluxo = [], moeda, meses = 6 }) {
  if (!fluxo.length) return <Vazio>Sem dados para projetar.</Vazio>
  // Sem gráficos: saldo de cada mês e a diferença em relação ao mês anterior.
  const lista = fluxo.slice(0, meses)
  return (
    <ul className="divide-y divide-gray-100" aria-label="Saldo projetado por mês">
      {lista.map((f, i) => {
        const dif = i > 0 ? f.saldoProjetado - lista[i - 1].saldoProjetado : null
        return (
          <li key={f.mes} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="text-gray-600 capitalize">{mesBR(f.mes)}</span>
            <span className="text-right">
              <strong className={`block tabular-nums ${f.saldoProjetado < 0 ? 'text-red-600' : 'text-gray-900'}`}>{moeda(f.saldoProjetado)}</strong>
              {dif != null && <span className={`text-xs tabular-nums ${dif < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{dif < 0 ? '−' : '+'}{moeda(Math.abs(dif))} no mês</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export function FluxoTabela({ fluxo = [], moeda, meses = 6 }) {
  if (!fluxo.length) return <Vazio>Sem movimentações registradas.</Vazio>
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-xs min-w-[420px]">
        <thead><tr className="text-gray-500 text-left"><th className="py-1 px-1">Mês</th><th className="px-1 text-right">Entradas</th><th className="px-1 text-right">Saídas</th><th className="px-1 text-right">Saldo projetado</th></tr></thead>
        <tbody>
          {fluxo.slice(0, meses).map(f => (
            <tr key={f.mes} className="border-t border-gray-100">
              <td className="py-1.5 px-1 capitalize">{mesBR(f.mes)}</td>
              <td className="px-1 text-right tabular-nums text-emerald-700">{moeda(f.entradasRealizadas + f.entradasPrevistas)}</td>
              <td className="px-1 text-right tabular-nums text-rose-700">{moeda(f.saidasRealizadas + f.saidasPrevistas)}</td>
              <td className={`px-1 text-right tabular-nums font-semibold ${f.saldoProjetado < 0 ? 'text-red-600' : ''}`}>{moeda(f.saldoProjetado)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PossoComprar({ fluxo = [], reservaCentavos = 0, moeda, sujeito = 'você' }) {
  const [valor, setValor] = useState(0)
  const [parcelas, setParcelas] = useState(1)
  const r = useMemo(() => simularCompra({ fluxo, valorCentavos: Math.round((Number(valor) || 0) * 100), parcelas, reservaCentavos }), [fluxo, valor, parcelas, reservaCentavos])
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_96px] gap-2">
        <label className="label">Valor da compra<InputMoeda valor={valor} onChangeValor={setValor} className="input mt-1" /></label>
        <label className="label">Parcelas<select className="input mt-1" value={parcelas} onChange={e => setParcelas(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map(n => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}</select></label>
      </div>
      {r && (
        <div role="status" className={`rounded-xl p-3 text-sm ${r.status === 'pode' ? 'bg-emerald-50 text-emerald-800' : r.status === 'atencao' ? 'bg-amber-50 text-amber-800' : 'bg-red-50 text-red-700'}`}>
          <strong className="block">{r.status === 'pode' ? `Sim, ${sujeito} pode comprar.` : r.status === 'atencao' ? 'Possível, mas consome a reserva.' : 'Não recomendado agora.'}</strong>
          {r.parcelas > 1 && <span className="block">{r.parcelas}x de {moeda(r.parcela)}</span>}
          <span className="block">Menor saldo projetado: {moeda(r.piorSaldo)}{r.mesCritico ? ` (${mesBR(r.mesCritico)})` : ''}</span>
        </div>
      )}
      {!fluxo.length && <Vazio>Registre movimentações para simular.</Vazio>}
    </div>
  )
}

export function SimulacaoESe({ fluxo = [], moeda }) {
  const [receita, setReceita] = useState(0), [despesa, setDespesa] = useState(0), [variacao, setVariacao] = useState(0)
  const cen = useMemo(() => simularCenario({ fluxo, receitaExtra: Math.round(receita * 100), despesaExtra: Math.round(despesa * 100), variacaoReceitaPct: variacao }), [fluxo, receita, despesa, variacao])
  const final = cen[Math.min(cen.length, 6) - 1]
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="label">E se entrar a mais por mês<InputMoeda valor={receita} onChangeValor={setReceita} className="input mt-1" /></label>
        <label className="label">E se sair a mais por mês<InputMoeda valor={despesa} onChangeValor={setDespesa} className="input mt-1" /></label>
        <label className="label">Variação das receitas (%)<input className="input mt-1" type="number" min="-100" max="200" step="1" value={variacao} onChange={e => setVariacao(Math.max(-100, Math.min(200, Number(e.target.value) || 0)))} /></label>
      </div>
      {final ? (
        <div className="rounded-xl bg-gray-50 p-3 text-sm">
          <LinhaValor rotulo={`Saldo em ${mesBR(final.mes)} hoje`} valor={moeda(final.original)} />
          <LinhaValor rotulo="Com a simulação" valor={moeda(final.simulado)} destaque cor={final.simulado < 0 ? 'text-red-600' : 'text-emerald-700'} />
        </div>
      ) : <Vazio>Registre movimentações para simular.</Vazio>}
    </div>
  )
}

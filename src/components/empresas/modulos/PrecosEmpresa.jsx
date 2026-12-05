import React, { useMemo, useState } from 'react'
import InputMoeda from '../../InputMoeda'
import { precoDeVenda, margens, pontoEquilibrio, estruturaDeCustos } from '../../../lib/empresaGestao'
import { LinhaValor } from '../../ambientes/PainelCompartilhado'
import { Numero, Vazio } from './comum'

const pct = v => `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
function CampoPct({ rotulo, valor, onChange, ajuda }) {
  return (
    <label className="label block">{rotulo}
      <input className="input mt-1" type="number" inputMode="decimal" min="0" max="99" step="0.1" value={valor} onChange={e => onChange(e.target.value === '' ? '' : Math.max(0, Math.min(99.9, Number(e.target.value))))} />
      {ajuda && <span className="block text-[11px] font-normal text-gray-500 mt-0.5">{ajuda}</span>}
    </label>
  )
}

// Formação de preço, margens e ponto de equilíbrio. Calculadoras locais:
// nada é gravado. O ponto de equilíbrio sugere valores a partir dos lançamentos.
export default function PrecosEmpresa({ painel, moeda }) {
  const [p, setP] = useState({ custo: 0, variaveis: 10, fixas: 15, lucro: 20 })
  const [t, setT] = useState({ preco: 0, custo: 0, variaveis: 10, fixas: 15 })
  const real = useMemo(() => estruturaDeCustos({ lancamentos: painel.lancamentos, movimentos: painel.movimentos }), [painel.lancamentos, painel.movimentos])
  const [pe, setPe] = useState(null)
  const peForm = pe || { fixos: (real.fixosMedia || 0) / 100, mc: real.margemContribuicaoPct ?? 40 }
  const rPreco = precoDeVenda({ custoCentavos: Math.round(p.custo * 100), variaveisPct: p.variaveis, fixasPct: p.fixas, lucroPct: p.lucro })
  const rTeste = margens({ precoCentavos: Math.round(t.preco * 100), custoCentavos: Math.round(t.custo * 100), variaveisPct: t.variaveis, fixasPct: t.fixas })
  const rPe = pontoEquilibrio({ custosFixosCentavos: Math.round(peForm.fixos * 100), margemContribuicaoPct: peForm.mc })

  return (
    <div className="space-y-3">
      <section className="card space-y-3" aria-label="Formar preço de venda">
        <h2 className="text-sm font-semibold text-gray-900">Quanto cobrar</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="label block">Custo do produto ou serviço<InputMoeda className="input mt-1" aria-label="Custo unitário" valor={p.custo} onChangeValor={v => setP(x => ({ ...x, custo: v }))} /></label>
          <CampoPct rotulo="Impostos, taxas e comissões (%)" valor={p.variaveis} onChange={v => setP(x => ({ ...x, variaveis: v }))} ajuda="O que sai a cada venda." />
          <CampoPct rotulo="Despesas fixas (%)" valor={p.fixas} onChange={v => setP(x => ({ ...x, fixas: v }))} ajuda="Aluguel, folha etc. divididos pelas vendas." />
          <CampoPct rotulo="Lucro desejado (%)" valor={p.lucro} onChange={v => setP(x => ({ ...x, lucro: v }))} />
        </div>
        {!p.custo ? <Vazio>Informe o custo para calcular o preço.</Vazio> : rPreco.erro ? <p className="text-sm text-red-600" role="alert">{rPreco.erro}</p> : (
          <div className="rounded-xl bg-gray-50 p-3" data-testid="resultado-preco">
            <LinhaValor rotulo="Preço de venda sugerido" valor={moeda(rPreco.precoCentavos)} destaque />
            <LinhaValor rotulo="Markup (multiplicador do custo)" valor={rPreco.markup.toLocaleString('pt-BR')} />
            <LinhaValor rotulo="Margem de contribuição" valor={`${moeda(rPreco.contribuicaoCentavos)} (${pct(rPreco.contribuicaoPct)})`} />
            <LinhaValor rotulo="Lucro por venda" valor={`${moeda(rPreco.lucroCentavos)} (${pct(rPreco.lucroPct)})`} cor="text-emerald-700" />
          </div>
        )}
      </section>

      <section className="card space-y-3" aria-label="Testar um preço">
        <h2 className="text-sm font-semibold text-gray-900">Meu preço dá lucro?</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="label block">Preço de venda<InputMoeda className="input mt-1" aria-label="Preço praticado" valor={t.preco} onChangeValor={v => setT(x => ({ ...x, preco: v }))} /></label>
          <label className="label block">Custo<InputMoeda className="input mt-1" aria-label="Custo do preço praticado" valor={t.custo} onChangeValor={v => setT(x => ({ ...x, custo: v }))} /></label>
          <CampoPct rotulo="Impostos, taxas e comissões (%)" valor={t.variaveis} onChange={v => setT(x => ({ ...x, variaveis: v }))} />
          <CampoPct rotulo="Despesas fixas (%)" valor={t.fixas} onChange={v => setT(x => ({ ...x, fixas: v }))} />
        </div>
        {!t.preco ? <Vazio>Informe o preço que você cobra hoje.</Vazio> : rTeste.erro ? <p className="text-sm text-red-600">{rTeste.erro}</p> : (
          <div className={`rounded-xl p-3 ${rTeste.prejuizo ? 'bg-red-50' : 'bg-emerald-50'}`} data-testid="resultado-margem">
            <LinhaValor rotulo="Margem de contribuição" valor={`${moeda(rTeste.contribuicaoCentavos)} (${pct(rTeste.contribuicaoPct)})`} />
            <LinhaValor rotulo="Margem de lucro" valor={`${moeda(rTeste.lucroCentavos)} (${pct(rTeste.lucroPct)})`} destaque cor={rTeste.prejuizo ? 'text-red-600' : 'text-emerald-700'} />
            <p className="text-xs text-gray-600">{rTeste.prejuizo ? 'Com esse preço, cada venda dá prejuízo. Revise o preço ou os custos.' : 'Esse preço cobre os custos e ainda sobra lucro.'}</p>
          </div>
        )}
      </section>

      <section className="card space-y-3" aria-label="Ponto de equilíbrio">
        <h2 className="text-sm font-semibold text-gray-900">Quanto preciso vender por mês</h2>
        {real.meses ? (
          <div className="grid grid-cols-3 gap-2">
            <Numero rotulo="Vendas (média)" valor={moeda(real.receitaMedia)} detalhe={`${real.meses} mês(es)`} />
            <Numero rotulo="Custos variáveis" valor={moeda(real.variaveisMedia)} detalhe="fornecedores e impostos" />
            <Numero rotulo="Custos fixos" valor={moeda(real.fixosMedia)} detalhe="demais despesas" />
          </div>
        ) : <Vazio>Sem meses fechados com lançamentos: preencha os valores abaixo.</Vazio>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="label block">Custos fixos do mês<InputMoeda className="input mt-1" aria-label="Custos fixos do mês" valor={peForm.fixos} onChangeValor={v => setPe({ ...peForm, fixos: v })} /></label>
          <CampoPct rotulo="Margem de contribuição (%)" valor={peForm.mc} onChange={v => setPe({ ...peForm, mc: v })} ajuda="Quanto sobra de cada venda depois dos custos variáveis." />
        </div>
        {rPe.erro ? <p className="text-sm text-amber-700">{rPe.erro}</p> : (
          <div className="rounded-xl bg-gray-50 p-3" data-testid="resultado-equilibrio">
            <LinhaValor rotulo="Ponto de equilíbrio" valor={moeda(rPe.faturamentoCentavos)} destaque />
            {real.receitaMedia > 0 && <p className="text-xs text-gray-600">{real.receitaMedia >= rPe.faturamentoCentavos ? `As vendas médias ficam ${moeda(real.receitaMedia - rPe.faturamentoCentavos)} acima do ponto de equilíbrio.` : `Faltam ${moeda(rPe.faturamentoCentavos - real.receitaMedia)} por mês, em média, para cobrir os custos.`}</p>}
          </div>
        )}
      </section>
    </div>
  )
}

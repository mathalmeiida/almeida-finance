// Regressão (auditoria 2026-12): o planejador mostrava "R$ NaN" (campos inexistentes) e uma
// "economia" inventada. Agora usa os campos reais dos parcelamentos e só informa prazo economizado.
import { readFileSync } from 'node:fs'
import { montarDividas, simularQuitacao, compararComSemExtra, ordenarPorEstrategia } from '../src/lib/planejadorDividas.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}

const parcs = [
  { id: 1, descricao: 'Geladeira', ativo: true, parcelasRestantes: 6, valorRestante: 600, valorParcelaBase: 100, valor_parcela: 100 },
  { id: 2, descricao: 'Celular', ativo: true, parcelasRestantes: 3, valorRestante: 300, valorParcelaBase: 100, valor_parcela: 100 },
  { id: 3, descricao: 'Quitado', ativo: false, parcelasRestantes: 0, valorRestante: 0 },
  { id: 4, descricao: 'Sem parcelas restantes', ativo: true, parcelasRestantes: 0, valorRestante: 0 },
  { id: 5, descricao: 'Financiamento', ativo: true, parcelasRestantes: 12, valorRestante: 1200, valorParcelaBase: 100, taxa_mensal: 1.5 },
]
const d = montarDividas(parcs)
igual('só dívidas ativas com parcelas a pagar', d.map(x => x.descricao), ['Geladeira', 'Celular', 'Financiamento'])
igual('total restante usa o valor real (sem NaN)', d.reduce((s, x) => s + x.totalRestante, 0), 2100)
igual('nenhum NaN nos campos', d.every(x => Object.values(x).every(v => typeof v !== 'number' || Number.isFinite(v))), true)
igual('lista vazia / sem dados', [montarDividas([]), montarDividas(undefined)], [[], []])

// Sem extra: termina quando a dívida mais longa acaba
igual('sem extra: 12 meses (financiamento mais longo)', simularQuitacao(d, 0, 'bola-de-neve').meses, 12)
igual('sem extra: total pago = total devido', simularQuitacao(d, 0, 'bola-de-neve').totalPago, 2100)

// Com extra de 100/mês: encurta o prazo e continua pagando o mesmo total
const c = compararComSemExtra(d, 100, 'bola-de-neve')
igual('extra encurta o prazo', c.mesesParaQuitar < c.mesesSemExtra, true)
igual('meses economizados = diferença', c.mesesEconomizados, c.mesesSemExtra - c.mesesParaQuitar)
igual('total pago continua igual ao devido (sem juros inventados)', c.totalPago, 2100)
igual('toda dívida aparece na ordem de quitação', c.ordemQuitacao.length, 3)
igual('não há campo de "economia de juros" inventada', 'economiaJuros' in c, false)

// Estratégias
igual('bola de neve: menor saldo primeiro', ordenarPorEstrategia(d, 'bola-de-neve').map(x => x.descricao), ['Celular', 'Geladeira', 'Financiamento'])
igual('maior juros primeiro: financiamento (1,5% a.m.) na frente', ordenarPorEstrategia(d, 'avalanche')[0].descricao, 'Financiamento')
igual('sem juros informados, avalanche = menor saldo', ordenarPorEstrategia(d.filter(x => !x.taxaMensal), 'avalanche').map(x => x.descricao), ['Celular', 'Geladeira'])

// Centavos: sem resíduo de ponto flutuante
const centavos = montarDividas([{ id: 9, descricao: 'X', ativo: true, parcelasRestantes: 3, valorRestante: 100, valorParcelaBase: 33.33 }])
igual('3x de 33,33 + última 33,34: quita em 3 meses pagando 100,00', [simularQuitacao(centavos, 0, 'bola-de-neve').meses, simularQuitacao(centavos, 0, 'bola-de-neve').totalPago], [3, 100])

const pagina = readFileSync(new URL('../src/pages/PlanejadorDividas.jsx', import.meta.url), 'utf8')
for (const proibido of ['numero_total_parcelas', 'numero_parcelas_pagas', 'p.quitado', 'economiaJuros']) igual(`página não usa "${proibido}"`, pagina.includes(proibido), false)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

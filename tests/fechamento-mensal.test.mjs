// Regressão (auditoria 2026-12): o Fechamento Mensal lia colunas que não existem
// (data_recebimento, data_vencimento, valor_investido) e mostrava sempre R$ 0.
// Agora usa o motor do Custo de vida; estas funções puras montam o resumo.
import { readFileSync } from 'node:fs'
import { listarMeses, mesAnteriorDe, variacaoPercentual, montarResumoFechamento } from '../src/lib/fechamentoMensal.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}

// Meses: sem duplicar nem pular (o setMonth antigo falhava nos dias 29-31)
const meses = listarMeses(2026, 12, 12).map(m => m.chave)
igual('12 meses terminando em dez/2026', [meses[0], meses[1], meses[11]], ['2026-12', '2026-11', '2026-1'])
igual('virada de ano: 3 meses terminando em jan/2027', listarMeses(2027, 1, 3).map(m => m.chave), ['2027-1', '2026-12', '2026-11'])
igual('sem meses repetidos', new Set(meses).size, 12)
igual('mês anterior de janeiro', mesAnteriorDe(2027, 1), { ano: 2026, mes: 12 })
igual('mês anterior de março', mesAnteriorDe(2026, 3), { ano: 2026, mes: 2 })

// Variação
igual('variação +50%', variacaoPercentual(150, 100), 50)
igual('variação -20%', variacaoPercentual(80, 100), -20)
igual('sem base anterior não há variação', variacaoPercentual(100, 0), null)
igual('anterior ausente não há variação', variacaoPercentual(100, undefined), null)

// Resumo
const custo = { renda: 5000, total: 3200, temDados: true, categorias: [
  { nome: 'Moradia', total: 2000, itens: [1, 2] },
  { nome: 'Mercado', total: 1000, itens: [1, 2, 3] },
  { nome: 'Lazer', total: 200, itens: [1] },
  { nome: 'Vazia', total: 0, itens: [] },
] }
const r = montarResumoFechamento(custo, { renda: 5000, total: 4000 }, 500)
igual('saldo = renda - despesas', r.saldo, 1800)
igual('economia e taxa', [r.economia, r.taxaEconomia], [500, 10])
igual('categoria vazia é ignorada e ordem preservada', r.categorias.map(c => c.nome), ['Moradia', 'Mercado', 'Lazer'])
igual('percentuais somam 100', Math.round(r.categorias.reduce((s, c) => s + c.percentual, 0)), 100)
igual('quantidade de gastos', r.quantidadeDespesas, 6)
igual('despesas caíram 20% vs mês anterior', r.variacaoDespesas, -20)
igual('receita igual: variação 0', r.variacaoReceitas, 0)
const vazio = montarResumoFechamento(null, null, 0)
igual('sem dados: tudo zerado e sem NaN', [vazio.totalReceitas, vazio.totalDespesas, vazio.saldo, vazio.taxaEconomia, vazio.temDados], [0, 0, 0, 0, false])
igual('saldo negativo (gastou mais que ganhou)', montarResumoFechamento({ renda: 1000, total: 1500.5 }, null, 0).saldo, -500.5)

// Guarda contra regressão: a página não pode voltar a usar colunas inexistentes.
const pagina = readFileSync(new URL('../src/pages/FechamentoMensal.jsx', import.meta.url), 'utf8')
for (const proibido of ['data_recebimento', 'data_vencimento', 'data_aporte', 'valor_investido']) {
  igual(`página não usa a coluna inexistente "${proibido}"`, pagina.includes(proibido), false)
}

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

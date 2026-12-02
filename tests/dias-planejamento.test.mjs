// Regressão (auditoria 2026-12): "dias para planejar" é única para Home e Posso Comprar.
import { diasPlanejamento } from '../src/lib/utils.js'
let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = obtido === esperado
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${obtido}, esperado ${esperado}`}`)
}
const d = (a, m, dia) => new Date(a, m - 1, dia, 12)
igual('sem receita futura: dia 1 de nov/2026 (30 dias) = 30', diasPlanejamento(d(2026, 11, 1), null), 30)
igual('sem receita futura: último dia do mês = 1', diasPlanejamento(d(2026, 11, 30), null), 1)
igual('virada de ano: 31/12 sem receita = 1', diasPlanejamento(d(2026, 12, 31), null), 1)
igual('virada de ano: 20/12 sem receita = 12', diasPlanejamento(d(2026, 12, 20), null), 12)
igual('fev bissexto 2028: dia 1 = 29', diasPlanejamento(d(2028, 2, 1), null), 29)
igual('próxima receita dia 5 (hoje dia 1) = 4 dias (1,2,3,4)', diasPlanejamento(d(2026, 11, 1), '2026-11-05'), 4)
igual('receita cruza o mês: hoje 28/12, receita 05/01 = 8', diasPlanejamento(d(2026, 12, 28), '2027-01-05'), 8)
igual('receita hoje (não é futura) cai no fim do mês', diasPlanejamento(d(2026, 11, 10), '2026-11-10'), 21)
igual('receita no passado é ignorada', diasPlanejamento(d(2026, 11, 10), '2026-11-02'), 21)
igual('data inválida é ignorada', diasPlanejamento(d(2026, 11, 10), 'amanhã'), 21)
igual('nunca menor que 1', diasPlanejamento(d(2026, 11, 30), '2026-11-30'), 1)
if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

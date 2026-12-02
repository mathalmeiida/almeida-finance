// Regressão (auditoria 2026-12): a pontuação lia campos inexistentes e dívida virava NaN.
import { readFileSync } from 'node:fs'
import { calcularSaudeFinanceira, nivelDaPontuacao } from '../src/lib/saudeFinanceira.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}
const base = { temDados: true, receitaMensal: 5000, custoMensal: 3000, reservaAtual: 18000, totalDividas: 0, totalInvestido: 1000 }

igual('sem dados', calcularSaudeFinanceira({ ...base, temDados: false }).temDados, false)
const otima = calcularSaudeFinanceira(base)
igual('situação ótima = 100 (60% da renda, 6 meses de reserva, sem dívida, investindo)', otima.pontuacao, 100)
igual('nível excelente', otima.nivelTexto, 'Excelente')

const dividaNormal = calcularSaudeFinanceira({ ...base, totalDividas: 1000 }) // 20% da renda
igual('dívida de 20% da renda: bom (15 de 20)', dividaNormal.indicadores.find(i => i.categoria === 'Endividamento').pontos, 15)
const dividaAlta = calcularSaudeFinanceira({ ...base, totalDividas: 4000 }) // 80%
igual('dívida alta: crítico e alerta', [dividaAlta.indicadores.find(i => i.categoria === 'Endividamento').status, dividaAlta.alertas.length > 0], ['critico', true])
igual('qualquer dívida real não vira NaN', Number.isFinite(calcularSaudeFinanceira({ ...base, totalDividas: 123.45 }).pontuacao), true)

const gastaMais = calcularSaudeFinanceira({ ...base, custoMensal: 6000 })
igual('gastando mais do que ganha: crítico', gastaMais.indicadores.find(i => i.categoria === 'Controle de gastos').status, 'critico')
igual('fronteira 70% = excelente / 85% = bom', [
  calcularSaudeFinanceira({ ...base, custoMensal: 3500 }).indicadores[0].pontos,
  calcularSaudeFinanceira({ ...base, custoMensal: 4250 }).indicadores[0].pontos], [25, 15])

const semReserva = calcularSaudeFinanceira({ ...base, reservaAtual: 0 })
igual('sem reserva: crítico com 0 pontos', semReserva.indicadores.find(i => i.categoria === 'Reserva de emergência').pontos, 0)
const reservaMeio = calcularSaudeFinanceira({ ...base, reservaAtual: 1500 })
igual('meio mês de reserva: 5 pontos', reservaMeio.indicadores.find(i => i.categoria === 'Reserva de emergência').pontos, 5)

// Sem receita: não penaliza por falta de dado (o indicador não entra no máximo)
const semReceita = calcularSaudeFinanceira({ ...base, receitaMensal: 0 })
igual('sem receita: controle de gastos neutro e fora do cálculo', semReceita.indicadores[0].status, 'neutro')
igual('sem receita: pontuação continua entre 0 e 100', semReceita.pontuacao >= 0 && semReceita.pontuacao <= 100, true)
// Sem custo cadastrado: reserva não é medida
const semCusto = calcularSaudeFinanceira({ ...base, custoMensal: 0 })
igual('sem despesas: reserva neutra', semCusto.indicadores.find(i => i.categoria === 'Reserva de emergência').status, 'neutro')

// Pontuação é proporcional ao máximo medido
igual('pontuação nunca passa de 100 nem fica negativa', [otima, gastaMais, semReserva, semReceita, semCusto].every(r => r.pontuacao >= 0 && r.pontuacao <= 100), true)
igual('no máximo 5 recomendações', calcularSaudeFinanceira({ ...base, custoMensal: 6000, reservaAtual: 0, totalDividas: 9000, totalInvestido: 0 }).recomendacoes.length <= 5, true)
igual('níveis', [nivelDaPontuacao(90).nivel, nivelDaPontuacao(70).nivel, nivelDaPontuacao(50).nivel, nivelDaPontuacao(49).nivel], ['excelente', 'boa', 'regular', 'atencao'])

const hook = readFileSync(new URL('../src/hooks/useSaudeFinanceira.js', import.meta.url), 'utf8')
for (const proibido of ['data_vencimento', 'numero_total_parcelas', 'numero_parcelas_pagas', 'valor_investido', 'receitaMes', 'compromissosMes', 'p.quitado', 'd.pago ']) igual(`hook não usa "${proibido}"`, hook.includes(proibido), false)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

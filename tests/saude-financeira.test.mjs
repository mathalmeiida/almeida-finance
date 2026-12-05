// Diagnóstico de saúde financeira (integrado ao Custo de vida e à Consultoria).
// Regressões: pontuação "25/20" (máximo fixo errado na tela), pesos que somavam 80,
// avaliação dada sem dados, ausência de parcelamentos tratada como "sem dívidas".
import { readFileSync, existsSync } from 'node:fs'
import { calcularSaudeFinanceira, nivelDaPontuacao, PESOS } from '../src/lib/saudeFinanceira.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}
const ind = (r, id) => r.indicadores.find(i => i.id === id)
const ler = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

// Conta completa: renda 5.000, custo 3.000 (2.000 essenciais), reserva 12.000 (6 meses),
// parcelas de 300 (6%), investimentos fora da reserva.
const completa = {
  receitaMensal: 5000, custoMensal: 3000, custoEssencial: 2000,
  reserva: { valor: 12000, informada: true },
  parcelamentos: { ativos: 1, parcelaMensal: 300 },
  investimentos: { cadastrados: 2, valorForaDaReserva: 5000 },
}

// Pesos
igual('pesos somam 100', Object.values(PESOS).reduce((a, b) => a + b, 0), 100)
const otima = calcularSaudeFinanceira(completa)
igual('conta completa e saudável = 100 e não parcial', [otima.pontuacao, otima.parcial, otima.nivelTexto], [100, false, 'Excelente'])
igual('cada indicador mostra o próprio máximo (sem 25/20)', otima.indicadores.map(i => [i.id, i.pontos, i.maximo]),
  [['gastos', 35, 35], ['reserva', 35, 35], ['parcelamentos', 20, 20], ['investimentos', 10, 10]])
igual('nenhum indicador passa do próprio máximo', otima.indicadores.every(i => i.pontos === null || (i.pontos >= 0 && i.pontos <= i.maximo)), true)

// Conta nova / sem despesas / saldo zero: sem diagnóstico
const nova = calcularSaudeFinanceira({})
igual('conta nova: sem nota e sem avaliação', [nova.temDados, nova.pontuacao, nova.nivel], [false, null, 'insuficiente'])
igual('conta nova: pendências com atalhos de renda, despesas e reserva', nova.pendencias.map(p => [p.id, p.acao.link]),
  [['renda', '/receitas'], ['despesas', '/despesas'], ['reserva', '/metas#reserva-emergencia']])
igual('conta nova: nenhuma recomendação inventada', nova.recomendacoes.length, 0)
const semDespesas = calcularSaudeFinanceira({ ...completa, custoMensal: 0, custoEssencial: 0 })
igual('sem despesas: sem nota', [semDespesas.temDados, semDespesas.pontuacao], [false, null])
const semRenda = calcularSaudeFinanceira({ ...completa, receitaMensal: 0 })
igual('sem renda: sem nota e gastos pendente', [semRenda.pontuacao, ind(semRenda, 'gastos').status], [null, 'pendente'])

// Reserva: ausente x zerada x a calcular
const naoInformada = calcularSaudeFinanceira({ ...completa, reserva: { valor: 0, informada: false } })
igual('reserva não informada: pendente, fora da nota', [ind(naoInformada, 'reserva').status, ind(naoInformada, 'reserva').pontos, naoInformada.parcial], ['pendente', null, true])
const zerada = calcularSaudeFinanceira({ ...completa, reserva: { valor: 0, informada: true } })
igual('reserva informada como R$ 0,00: avaliada com 0', [ind(zerada, 'reserva').status, ind(zerada, 'reserva').pontos], ['critico', 0])
const semEssenciais = calcularSaudeFinanceira({ ...completa, custoEssencial: 0 })
igual('sem despesas essenciais: reserva a calcular', [ind(semEssenciais, 'reserva').status, ind(semEssenciais, 'reserva').pontos], ['pendente', null])
igual('reserva usa despesas essenciais (3.000 / 2.000 = 1,5 mês)', calcularSaudeFinanceira({ ...completa, reserva: { valor: 3000, informada: true } }).metricas.mesesReserva, 1.5)
igual('meses truncados, nunca arredondados para cima', calcularSaudeFinanceira({ ...completa, reserva: { valor: 5980, informada: true } }).metricas.mesesReserva, 2.9)
igual('faixas da reserva', [12000, 6000, 2000, 1, 0].map(v => ind(calcularSaudeFinanceira({ ...completa, reserva: { valor: v, informada: true } }), 'reserva').pontos), [35, 25, 12, 5, 0])

// Parcelamentos: ausência não prova ausência de dívidas
const semParc = calcularSaudeFinanceira({ ...completa, parcelamentos: { ativos: 0, parcelaMensal: 0 } })
igual('sem parcelamentos: não avaliado (sem pontos positivos)', [ind(semParc, 'parcelamentos').status, ind(semParc, 'parcelamentos').pontos], ['nao_avaliado', null])
igual('sem parcelamentos: texto não afirma ausência de dívidas', /não confirma/.test(ind(semParc, 'parcelamentos').descricao), true)
igual('faixas de parcelas (% da renda)', [500, 1000, 1500, 2000].map(v => ind(calcularSaudeFinanceira({ ...completa, parcelamentos: { ativos: 1, parcelaMensal: v } }), 'parcelamentos').pontos), [20, 14, 7, 0])

// Investimentos
igual('sem investimentos: não avaliado', ind(calcularSaudeFinanceira({ ...completa, investimentos: { cadastrados: 0, valorForaDaReserva: 0 } }), 'investimentos').status, 'nao_avaliado')
igual('investimentos todos na reserva: 5 de 10 (não conta duas vezes)', ind(calcularSaudeFinanceira({ ...completa, investimentos: { cadastrados: 1, valorForaDaReserva: 0 } }), 'investimentos').pontos, 5)

// Gastos
igual('faixas de comprometimento', [3500, 4250, 5000, 6000].map(c => ind(calcularSaudeFinanceira({ ...completa, custoMensal: c }), 'gastos').pontos), [35, 22, 10, 0])

// Nota sempre entre 0 e 100, inclusive parcial
const pior = calcularSaudeFinanceira({ ...completa, custoMensal: 9000, reserva: { valor: 0, informada: true }, parcelamentos: { ativos: 2, parcelaMensal: 4000 }, investimentos: { cadastrados: 0 } })
igual('pior caso = 0', pior.pontuacao, 0)
const casos = [otima, naoInformada, zerada, semEssenciais, semParc, pior]
igual('pontuação sempre entre 0 e 100', casos.every(r => r.pontuacao >= 0 && r.pontuacao <= 100), true)
igual('nota parcial proporcional (sem parcelas: 80/80 = 100)', [semParc.pontuacao, semParc.parcial, semParc.avaliados], [100, true, 3])

// Recomendações com dados reais
const apertada = calcularSaudeFinanceira({ ...completa, custoMensal: 4500, reserva: { valor: 1000, informada: true }, maiorNaoEssencial: { nome: 'Lazer e entretenimento', total: 800 } })
igual('recomendação cita quanto falta para a meta mínima', apertada.recomendacoes.some(r => /meta mínima de 3 meses/.test(r.texto) && r.acao?.link === '/metas#reserva-emergencia'), true)
igual('recomendação cita a maior categoria não essencial', apertada.recomendacoes.some(r => r.texto.includes('Lazer e entretenimento')), true)
igual('no máximo 4 recomendações', pior.recomendacoes.length <= 4, true)
igual('níveis', [nivelDaPontuacao(90).nivel, nivelDaPontuacao(70).nivel, nivelDaPontuacao(50).nivel, nivelDaPontuacao(49).nivel, nivelDaPontuacao(null).nivel], ['excelente', 'boa', 'regular', 'atencao', 'insuficiente'])

// Integração: páginas exclusivas removidas, mesmo diagnóstico no Custo de vida e na Consultoria
igual('página exclusiva de Saúde financeira removida', existsSync(new URL('../src/pages/SaudeFinanceira.jsx', import.meta.url)), false)
igual('Custo de vida mostra o diagnóstico', /CardDiagnosticoFinanceiro/.test(ler('src/pages/CustoDeVida.jsx')), true)
igual('Consultoria usa o mesmo hook e as mesmas listas', (s => /useSaudeFinanceira/.test(s) && /DiagnosticoIndicadores/.test(s))(ler('src/components/consultoria/DiagnosticoFinanceiro.jsx')), true)
igual('link antigo redireciona para o Custo de vida', /path="\/saude-financeira" element=\{<Navigate to="\/custo-de-vida#diagnostico"/.test(ler('src/App.jsx')), true)
igual('menu principal sem acesso exclusivo', /to: '\/saude-financeira'|to: '\/reserva-emergencia'/.test(ler('src/components/Layout.jsx')), false)
igual('Custo de vida sem "Voltar" duplicado', /Voltar ao início/.test(ler('src/pages/CustoDeVida.jsx')), false)
const hook = ler('src/hooks/useSaudeFinanceira.js')
for (const proibido of ['data_vencimento', 'numero_total_parcelas', 'valor_investido', 'receitaMes', 'compromissosMes']) igual(`hook não usa "${proibido}"`, hook.includes(proibido), false)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

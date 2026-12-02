// Pontuação de saúde financeira (0 a 100): funções puras.
// Antes o hook lia campos inexistentes (resumoMes.receitaMes/compromissosMes, data_vencimento,
// numero_total_parcelas, valor_investido): a pontuação era praticamente fixa e uma dívida qualquer
// virava NaN e disparava "dívidas altas". Agora os números vêm do motor do Custo de vida.
//
// Mudança de regra (para decisão do produto): o indicador "Contas em dia" foi retirado da pontuação,
// porque o app não registra contas "vencidas" (despesa com data passada é considerada paga). Os
// quatro indicadores mensuráveis valem 80 pontos e a nota é proporcional (pontos / 80 * 100).

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const MAX = { gastos: 25, reserva: 25, dividas: 20, economia: 10 }

export function nivelDaPontuacao(p) {
  if (p >= 85) return { nivel: 'excelente', nivelTexto: 'Excelente', cor: '#10b981' }
  if (p >= 70) return { nivel: 'boa', nivelTexto: 'Boa', cor: '#3b82f6' }
  if (p >= 50) return { nivel: 'regular', nivelTexto: 'Regular', cor: '#f59e0b' }
  return { nivel: 'atencao', nivelTexto: 'Precisa de atenção', cor: '#ef4444' }
}

export function calcularSaudeFinanceira({ temDados, receitaMensal, custoMensal, reservaAtual, totalDividas, totalInvestido }) {
  if (!temDados) {
    return { pontuacao: 0, nivel: 'insuficiente', indicadores: [], recomendacoes: ['Cadastre suas receitas e despesas para começar'], alertas: [], temDados: false }
  }
  const receita = num(receitaMensal), custo = num(custoMensal), reserva = num(reservaAtual)
  const dividas = num(totalDividas), investido = num(totalInvestido)
  const indicadores = [], recomendacoes = [], alertas = []
  let pontos = 0, maximo = 0

  // 1. Controle de gastos (25)
  const pctComprometido = receita > 0 ? (custo / receita) * 100 : null
  if (pctComprometido === null) {
    indicadores.push({ categoria: 'Controle de gastos', status: 'neutro', pontos: 0, descricao: 'Sem receita cadastrada' })
    recomendacoes.push('Cadastre sua renda para medir o controle de gastos')
  } else {
    maximo += MAX.gastos
    const pct = Math.round(pctComprometido)
    if (pctComprometido <= 70) { pontos += 25; indicadores.push({ categoria: 'Controle de gastos', status: 'excelente', pontos: 25, descricao: `${pct}% da renda comprometida` }) }
    else if (pctComprometido <= 85) { pontos += 15; indicadores.push({ categoria: 'Controle de gastos', status: 'bom', pontos: 15, descricao: `${pct}% da renda comprometida` }); recomendacoes.push('Busque reduzir gastos não essenciais') }
    else if (pctComprometido <= 100) { pontos += 8; indicadores.push({ categoria: 'Controle de gastos', status: 'atencao', pontos: 8, descricao: `${pct}% da renda comprometida` }); alertas.push('Seus gastos estão consumindo quase toda a sua renda'); recomendacoes.push('Revise seus gastos com urgência') }
    else { indicadores.push({ categoria: 'Controle de gastos', status: 'critico', pontos: 0, descricao: 'Gastando mais do que ganha' }); alertas.push('Você está gastando mais do que ganha'); recomendacoes.push('Corte gastos para evitar endividamento') }
  }

  // 2. Reserva de emergência (25) — só mede quando há custo mensal registrado
  const mesesCobertos = custo > 0 ? reserva / custo : null
  if (mesesCobertos === null) {
    indicadores.push({ categoria: 'Reserva de emergência', status: 'neutro', pontos: 0, descricao: 'Cadastre suas despesas para medir' })
  } else {
    maximo += MAX.reserva
    if (mesesCobertos >= 6) { pontos += 25; indicadores.push({ categoria: 'Reserva de emergência', status: 'excelente', pontos: 25, descricao: `${Math.floor(mesesCobertos)} meses de reserva` }) }
    else if (mesesCobertos >= 3) { pontos += 18; indicadores.push({ categoria: 'Reserva de emergência', status: 'bom', pontos: 18, descricao: `${Math.floor(mesesCobertos)} meses de reserva` }); recomendacoes.push('Continue guardando até chegar a 6 meses de reserva') }
    else if (mesesCobertos >= 1) { pontos += 10; indicadores.push({ categoria: 'Reserva de emergência', status: 'atencao', pontos: 10, descricao: `${mesesCobertos.toFixed(1).replace('.', ',')} mês de reserva` }); alertas.push('Sua reserva de emergência está abaixo do recomendado'); recomendacoes.push('Priorize uma reserva de 3 a 6 meses') }
    else if (reserva > 0) { pontos += 5; indicadores.push({ categoria: 'Reserva de emergência', status: 'critico', pontos: 5, descricao: 'Menos de 1 mês de reserva' }); alertas.push('Reserva de emergência insuficiente'); recomendacoes.push('Comece a guardar dinheiro para imprevistos') }
    else { indicadores.push({ categoria: 'Reserva de emergência', status: 'critico', pontos: 0, descricao: 'Sem reserva de emergência' }); alertas.push('Você ainda não tem reserva de emergência'); recomendacoes.push('Crie uma reserva de emergência') }
  }

  // 3. Endividamento (20): total que falta pagar nos parcelamentos, comparado a uma renda mensal
  const pctDividas = receita > 0 ? (dividas / receita) * 100 : null
  maximo += MAX.dividas
  if (dividas <= 0) { pontos += 20; indicadores.push({ categoria: 'Endividamento', status: 'excelente', pontos: 20, descricao: 'Sem parcelamentos em aberto' }) }
  else if (pctDividas !== null && pctDividas <= 30) { pontos += 15; indicadores.push({ categoria: 'Endividamento', status: 'bom', pontos: 15, descricao: 'Parcelamentos sob controle' }) }
  else if (pctDividas !== null && pctDividas <= 50) { pontos += 8; indicadores.push({ categoria: 'Endividamento', status: 'atencao', pontos: 8, descricao: 'Parcelamentos em nível moderado' }); recomendacoes.push('Evite novos parcelamentos') }
  else { indicadores.push({ categoria: 'Endividamento', status: 'critico', pontos: 0, descricao: pctDividas === null ? 'Parcelamentos em aberto e sem renda cadastrada' : 'Parcelamentos em nível alto' }); alertas.push('O que falta pagar nos parcelamentos é maior que metade da sua renda mensal'); recomendacoes.push('Concentre esforços em quitar parcelamentos') }

  // 4. Capacidade de economizar (10)
  maximo += MAX.economia
  if (investido > 0) { pontos += 10; indicadores.push({ categoria: 'Capacidade de economizar', status: 'excelente', pontos: 10, descricao: 'Tem dinheiro investido' }) }
  else if (custo > 0 && reserva > custo) { pontos += 5; indicadores.push({ categoria: 'Capacidade de economizar', status: 'bom', pontos: 5, descricao: 'Conseguindo guardar dinheiro' }); recomendacoes.push('Considere começar a investir') }
  else { indicadores.push({ categoria: 'Capacidade de economizar', status: 'atencao', pontos: 0, descricao: 'Ainda sem dinheiro guardado' }); recomendacoes.push('Busque formas de reduzir gastos e guardar um pouco todo mês') }

  const pontuacao = maximo > 0 ? Math.round((pontos / maximo) * 100) : 0
  return {
    pontuacao, ...nivelDaPontuacao(pontuacao), indicadores, recomendacoes: recomendacoes.slice(0, 5), alertas, temDados: true,
    metricas: {
      pctComprometido: pctComprometido === null ? 0 : Math.round(pctComprometido),
      mesesReserva: mesesCobertos === null ? 0 : Math.floor(mesesCobertos),
      totalDividas: dividas, totalInvestido: investido,
    },
  }
}

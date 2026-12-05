// Diagnóstico de saúde financeira (0 a 100): funções puras, sem React nem banco.
//
// Pesos (somam 100; cada indicador mostra os próprios pontos de 0 até o seu máximo):
//   Comprometimento da renda ... 35   custo do mês ÷ renda do mês (Custo de vida)
//   Reserva de emergência ...... 35   valor protegido ÷ despesas essenciais do mês
//   Parcelamentos .............. 20   parcelas do mês ÷ renda do mês
//   Investimentos .............. 10   patrimônio investido fora da reserva
//
// Regras de dados:
//  - Sem renda E custo do mês não há diagnóstico (nem nota, nem avaliação positiva/negativa).
//  - Indicador sem dado fica "pendente" ou "não avaliado" e sai do cálculo; a nota é
//    proporcional aos indicadores avaliados (sempre entre 0 e 100) e marcada como parcial.
//  - Reserva não informada é diferente de reserva informada como R$ 0,00.
//  - Nenhum parcelamento cadastrado NÃO prova ausência de dívidas: o indicador não é avaliado.
//  - Nenhum investimento cadastrado também não é avaliado (não penaliza nem premia).

export const PESOS = { gastos: 35, reserva: 35, parcelamentos: 20, investimentos: 10 }

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const brl = (v) => num(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pctTexto = (v) => `${(Math.round(v * 10) / 10).toLocaleString('pt-BR')}%`
const mesesTexto = (m) => `${m.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${m === 1 ? 'mês' : 'meses'}`

const LINK_RESERVA = '/metas#reserva-emergencia'

export function nivelDaPontuacao(p) {
  if (p == null) return { nivel: 'insuficiente', nivelTexto: 'Dados insuficientes', cor: '#6b7280' }
  if (p >= 85) return { nivel: 'excelente', nivelTexto: 'Excelente', cor: '#10b981' }
  if (p >= 70) return { nivel: 'boa', nivelTexto: 'Boa', cor: '#3b82f6' }
  if (p >= 50) return { nivel: 'regular', nivelTexto: 'Regular', cor: '#f59e0b' }
  return { nivel: 'atencao', nivelTexto: 'Precisa de atenção', cor: '#ef4444' }
}

/**
 * @param {object} d
 * @param {number} d.receitaMensal   renda do mês (Custo de vida)
 * @param {number} d.custoMensal     custo total do mês (Custo de vida)
 * @param {number} d.custoEssencial  parte essencial do custo do mês
 * @param {{nome:string,total:number}} [d.maiorNaoEssencial]
 * @param {{valor:number, informada:boolean}} d.reserva  valor protegido (fonte única)
 * @param {{ativos:number, parcelaMensal:number}} d.parcelamentos
 * @param {{cadastrados:number, valorForaDaReserva:number}} d.investimentos
 */
export function calcularSaudeFinanceira(d = {}) {
  const receita = Math.max(0, num(d.receitaMensal))
  const custo = Math.max(0, num(d.custoMensal))
  const essencial = Math.max(0, num(d.custoEssencial))
  const reservaValor = Math.max(0, num(d.reserva?.valor))
  const reservaInformada = !!d.reserva?.informada
  const parcAtivos = Math.max(0, num(d.parcelamentos?.ativos))
  const parcMensal = Math.max(0, num(d.parcelamentos?.parcelaMensal))
  const invCadastrados = Math.max(0, num(d.investimentos?.cadastrados))
  const invFora = Math.max(0, num(d.investimentos?.valorForaDaReserva))

  const temRenda = receita > 0
  const temCusto = custo > 0
  const temDados = temRenda && temCusto

  const indicadores = []
  const pendencias = []
  const recomendacoes = []

  // 1. Comprometimento da renda
  const pctComprometido = temDados ? (custo / receita) * 100 : null
  {
    const base = { id: 'gastos', categoria: 'Comprometimento da renda', maximo: PESOS.gastos }
    if (!temRenda) pendencias.push({ id: 'renda', texto: 'Cadastre suas receitas do mês', acao: { texto: 'Cadastrar receitas', link: '/receitas' } })
    if (!temCusto) pendencias.push({ id: 'despesas', texto: 'Cadastre suas despesas do mês', acao: { texto: 'Cadastrar despesas', link: '/despesas' } })
    if (pctComprometido === null) {
      indicadores.push({ ...base, status: 'pendente', pontos: null, descricao: 'Precisa de renda e despesas do mês' })
    } else {
      const p = pctComprometido
      const [status, pontos] = p <= 70 ? ['excelente', 35] : p <= 85 ? ['bom', 22] : p <= 100 ? ['atencao', 10] : ['critico', 0]
      indicadores.push({ ...base, status, pontos, descricao: p > 100 ? `Despesas superam a renda (${pctTexto(p)})` : `${pctTexto(p)} da renda comprometida` })
      if (p > 100) {
        recomendacoes.push({ texto: `As despesas do mês (${brl(custo)}) superam a renda (${brl(receita)}) em ${brl(custo - receita)}.`, acao: { texto: 'Ver despesas', link: '/despesas' } })
      } else if (p > 70) {
        recomendacoes.push({ texto: `Para comprometer no máximo 70% da renda, as despesas precisam cair ${brl(custo - receita * 0.7)} por mês.`, acao: { texto: 'Ver despesas', link: '/despesas' } })
      }
      const ne = d.maiorNaoEssencial
      if (p > 70 && ne && num(ne.total) > 0) {
        recomendacoes.push({ texto: `Seu maior gasto não essencial do mês é ${ne.nome} (${brl(ne.total)}).` })
      }
    }
  }

  // 2. Reserva de emergência (base: despesas essenciais)
  let mesesReserva = null
  {
    const base = { id: 'reserva', categoria: 'Reserva de emergência', maximo: PESOS.reserva }
    if (!reservaInformada) {
      indicadores.push({ ...base, status: 'pendente', pontos: null, descricao: 'Valor guardado ainda não informado' })
      pendencias.push({ id: 'reserva', texto: 'Informe quanto você tem guardado para emergências', acao: { texto: 'Informar reserva', link: LINK_RESERVA } })
    } else if (!(essencial > 0)) {
      indicadores.push({ ...base, status: 'pendente', pontos: null, descricao: 'A calcular: nenhuma despesa essencial no mês' })
      pendencias.push({ id: 'essenciais', texto: 'Cadastre despesas essenciais (moradia, alimentação, contas) para medir a reserva', acao: { texto: 'Cadastrar despesas', link: '/despesas' } })
    } else {
      mesesReserva = Math.floor((reservaValor / essencial) * 10) / 10
      const m = mesesReserva
      const [status, pontos] = m >= 6 ? ['excelente', 35] : m >= 3 ? ['bom', 25] : m >= 1 ? ['atencao', 12] : reservaValor > 0 ? ['critico', 5] : ['critico', 0]
      indicadores.push({ ...base, status, pontos, descricao: reservaValor > 0 ? `${mesesTexto(m)} de despesas essenciais protegidos` : 'Reserva informada como R$ 0,00' })
      const metaMin = essencial * 3, metaRef = essencial * 6
      if (reservaValor < metaMin) {
        recomendacoes.push({ texto: `Faltam ${brl(metaMin - reservaValor)} para a meta mínima de 3 meses (${brl(metaMin)}).`, acao: { texto: 'Ver reserva', link: LINK_RESERVA } })
        const sobra = receita - custo
        if (temDados && sobra > 0) {
          const meses = Math.ceil((metaMin - reservaValor) / sobra)
          recomendacoes.push({ texto: `Guardando a sobra atual de ${brl(sobra)} por mês, a meta mínima chega em cerca de ${meses} ${meses === 1 ? 'mês' : 'meses'}.` })
        }
      } else if (reservaValor < metaRef) {
        recomendacoes.push({ texto: `Meta mínima atingida. Faltam ${brl(metaRef - reservaValor)} para a referência de 6 meses.`, acao: { texto: 'Ver reserva', link: LINK_RESERVA } })
      }
    }
  }

  // 3. Parcelamentos (não prova ausência de outras dívidas)
  {
    const base = { id: 'parcelamentos', categoria: 'Parcelamentos', maximo: PESOS.parcelamentos }
    if (parcAtivos <= 0) {
      indicadores.push({ ...base, status: 'nao_avaliado', pontos: null, descricao: 'Nenhum parcelamento ativo cadastrado. Isso não confirma que não há dívidas.', acao: { texto: 'Cadastrar parcelamento', link: '/despesas' } })
    } else if (!temRenda) {
      indicadores.push({ ...base, status: 'pendente', pontos: null, descricao: `${brl(parcMensal)} em parcelas no mês; cadastre a renda para comparar` })
    } else {
      const p = (parcMensal / receita) * 100
      const [status, pontos] = p <= 10 ? ['excelente', 20] : p <= 20 ? ['bom', 14] : p <= 30 ? ['atencao', 7] : ['critico', 0]
      indicadores.push({ ...base, status, pontos, descricao: `Parcelas de ${brl(parcMensal)} no mês (${pctTexto(p)} da renda)` })
      if (p > 20) recomendacoes.push({ texto: `As parcelas somam ${brl(parcMensal)} por mês (${pctTexto(p)} da renda). Evite novos parcelamentos até reduzir esse valor.`, acao: { texto: 'Planejar dívidas', link: '/planejador-dividas' } })
    }
  }

  // 4. Investimentos fora da reserva (o que já conta na reserva não conta de novo)
  {
    const base = { id: 'investimentos', categoria: 'Investimentos', maximo: PESOS.investimentos }
    if (invCadastrados <= 0) {
      indicadores.push({ ...base, status: 'nao_avaliado', pontos: null, descricao: 'Nenhum investimento cadastrado', acao: { texto: 'Cadastrar investimento', link: '/investimentos' } })
    } else if (invFora > 0) {
      indicadores.push({ ...base, status: 'excelente', pontos: 10, descricao: `${brl(invFora)} investidos além da reserva` })
    } else {
      indicadores.push({ ...base, status: 'bom', pontos: 5, descricao: 'Todo o valor investido está destinado à reserva' })
      if (mesesReserva !== null && mesesReserva >= 3 && temDados && receita > custo) {
        recomendacoes.push({ texto: 'Com a meta mínima da reserva formada, considere investir parte da sobra mensal em outros objetivos.', acao: { texto: 'Ver metas', link: '/metas' } })
      }
    }
  }

  if (!temDados) {
    return {
      temDados: false, pontuacao: null, parcial: false, avaliados: 0, ...nivelDaPontuacao(null),
      indicadores, pendencias, recomendacoes: [], metricas: metricas(),
    }
  }

  const avaliados = indicadores.filter(i => i.pontos !== null)
  const pontos = avaliados.reduce((s, i) => s + i.pontos, 0)
  const maximo = avaliados.reduce((s, i) => s + i.maximo, 0)
  const pontuacao = Math.max(0, Math.min(100, Math.round((pontos / maximo) * 100)))

  return {
    temDados: true, pontuacao, parcial: avaliados.length < indicadores.length, avaliados: avaliados.length,
    ...nivelDaPontuacao(pontuacao), indicadores, pendencias, recomendacoes: recomendacoes.slice(0, 4), metricas: metricas(),
  }

  function metricas() {
    return {
      pctComprometido: pctComprometido === null ? null : Math.round(pctComprometido),
      mesesReserva, renda: receita, custo, custoEssencial: essencial, reserva: reservaValor,
    }
  }
}

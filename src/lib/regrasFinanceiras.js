// Regras financeiras simples e compartilhadas entre páginas.
// Funções puras, em centavos inteiros, para o mesmo conceito dar o mesmo
// valor em qualquer tela.

const centavos = v => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

// Limite que ainda pode ser usado no cartão. Nunca negativo: se as compras
// passaram do limite, o disponível é zero (o excesso aparece em `excedente`).
export function limiteDisponivel(limiteTotal, comprometido) {
  const livre = centavos(limiteTotal) - centavos(comprometido)
  return Math.max(0, livre) / 100
}

export function limiteExcedido(limiteTotal, comprometido) {
  return Math.max(0, centavos(comprometido) - centavos(limiteTotal)) / 100
}

// Reserva de emergência: quantos meses de custo de vida o valor guardado cobre,
// metas de 3 e 6 meses e tempo estimado guardando a sobra do mês.
export function situacaoReserva({ reservaAtual, custoMensal, sobraMensal }) {
  const reserva = Math.max(0, centavos(reservaAtual))
  const custo = Math.max(0, centavos(custoMensal))
  const sobra = centavos(sobraMensal)
  const metaMinima = custo * 3
  const metaIdeal = custo * 6
  const faltaMinimo = Math.max(0, metaMinima - reserva)
  const faltaIdeal = Math.max(0, metaIdeal - reserva)
  return {
    reservaAtual: reserva / 100,
    custoMensal: custo / 100,
    sobraMensal: sobra / 100,
    // Sem custo cadastrado não há como medir a cobertura.
    mesesCobertos: custo > 0 ? reserva / custo : 0,
    metaMinima: metaMinima / 100,
    metaIdeal: metaIdeal / 100,
    percentualIdeal: metaIdeal > 0 ? Math.min(100, reserva * 100 / metaIdeal) : 0,
    faltaMinimo: faltaMinimo / 100,
    faltaIdeal: faltaIdeal / 100,
    mesesParaMinimo: sobra > 0 ? Math.ceil(faltaMinimo / sobra) : null,
    mesesParaIdeal: sobra > 0 ? Math.ceil(faltaIdeal / sobra) : null,
  }
}

// Progresso de uma meta: percentual (0 a 100) e quanto falta.
export function progressoMeta(acumulado, objetivo) {
  const alvo = centavos(objetivo)
  const atual = Math.max(0, centavos(acumulado))
  if (alvo <= 0) return { percentual: 0, restante: 0, concluida: false }
  return {
    percentual: Math.min(100, atual * 100 / alvo),
    restante: Math.max(0, alvo - atual) / 100,
    concluida: atual >= alvo
  }
}

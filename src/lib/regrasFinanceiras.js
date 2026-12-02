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

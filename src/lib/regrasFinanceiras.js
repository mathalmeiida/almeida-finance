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

// ── Reserva de emergência (fonte única para Metas, Home, Saúde financeira e alertas) ──
//
// O valor protegido vem de UMA fonte por vez, conforme perfis.reserva_modo:
//  - 'manual'    → perfis.reserva_atual (valor informado pelo usuário);
//  - 'vinculada' → soma de investimentos.reserva_valor (parte de cada posição
//                  destinada à reserva; o banco garante reserva_valor <= valor_atual
//                  e que a mesma parte não esteja vinculada a uma meta).
// As duas fontes nunca são somadas: isso contaria o mesmo dinheiro duas vezes.
export function modoReserva(perfil) {
  return perfil?.reserva_modo === 'vinculada' ? 'vinculada' : 'manual'
}

export function valorReservaEfetivo({ modo, reservaManual, investimentos } = {}) {
  if (modo === 'vinculada') {
    const total = (Array.isArray(investimentos) ? investimentos : []).reduce((soma, i) => {
      const parte = Math.min(Math.max(0, centavos(i?.reserva_valor)), Math.max(0, centavos(i?.valor_atual)))
      return soma + parte
    }, 0)
    return total / 100
  }
  return Math.max(0, centavos(reservaManual)) / 100
}

// A reserva foi informada? Diferencia "nunca respondeu" de "informou R$ 0,00".
export function reservaFoiInformada(perfil) {
  if (!perfil) return false
  return perfil.reserva_configurada === true
    || perfil.reserva_modo === 'vinculada'
    || centavos(perfil.reserva_atual) > 0
}

// Diagnóstico da reserva com base nas despesas ESSENCIAIS do mês (Custo de vida).
// Sem despesas essenciais cadastradas, as metas ficam "a calcular" (null), nunca R$ 0,00.
export function diagnosticoReserva({ reservaAtual, informada = true, custoEssencial, sobraMensal } = {}) {
  const reserva = Math.max(0, centavos(reservaAtual))
  const base = Math.max(0, centavos(custoEssencial))
  const sobra = centavos(sobraMensal)
  const comum = { reservaAtual: reserva / 100, informada: !!informada, sobraMensal: sobra / 100 }
  if (base <= 0) {
    return {
      ...comum, aCalcular: true, status: 'a_calcular', custoEssencial: 0,
      metaMinima: null, metaReferencia: null, mesesProtecao: null,
      faltaMinimo: null, faltaReferencia: null, mesesParaMinimo: null,
    }
  }
  const metaMinima = base * 3
  const metaReferencia = base * 6
  const faltaMinimo = Math.max(0, metaMinima - reserva)
  const faltaReferencia = Math.max(0, metaReferencia - reserva)
  // Uma casa decimal, truncada: 2,97 meses aparece como 2,9 (nunca arredonda para cima).
  const mesesProtecao = Math.floor(reserva * 10 / base) / 10
  let status
  if (!informada) status = 'nao_informada'
  else if (reserva >= metaReferencia) status = 'completa'
  else if (reserva >= metaMinima) status = 'minima'
  else if (reserva > 0) status = 'em_construcao'
  else status = 'zerada'
  return {
    ...comum, aCalcular: false, status, custoEssencial: base / 100,
    metaMinima: metaMinima / 100, metaReferencia: metaReferencia / 100, mesesProtecao,
    faltaMinimo: faltaMinimo / 100, faltaReferencia: faltaReferencia / 100,
    mesesParaMinimo: sobra > 0 && faltaMinimo > 0 ? Math.ceil(faltaMinimo / sobra) : null,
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

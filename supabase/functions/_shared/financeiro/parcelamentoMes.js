import { calcularParcelas } from './calcularParcelas.js'

/**
 * Retorna o valor da parcela de um parcelamento devida em um mês/ano específico.
 * Retorna 0 se o parcelamento não tiver parcela nesse mês ou se já foi quitado.
 * A última parcela usa o valor ajustado (arredondamento).
 *
 * @param {object} p    parcelamento (com valor_total, numero_parcelas, primeira_parcela, quitado_em)
 * @param {number} ano
 * @param {number} mes  1-12
 */
export function valorParcelaNoMes(p, ano, mes) {
  if (p.quitado_em) {
    // Se quitado, só conta parcelas de meses anteriores à quitação
    const quit = new Date(p.quitado_em + 'T12:00:00')
    const alvo = new Date(ano, mes - 1, 1)
    const quitMesInicio = new Date(quit.getFullYear(), quit.getMonth(), 1)
    if (alvo >= quitMesInicio) return 0
  }

  // ── Contrato de financiamento COM acompanhamento (saldo + prazo + prestação
  // + data de referência) ──
  // A projeção dos meses A PARTIR da data de referência usa a prestação ATUAL
  // do contrato pelo prazo restante — refletindo amortizações já registradas,
  // SEM alterar os meses anteriores (que seguem o cálculo original abaixo).
  if (p.valor_prestacao != null && p.saldo_data && p.prazo_restante != null) {
    const ref = new Date(p.saldo_data + 'T12:00:00')
    // 1º mês projetado = mês seguinte ao da data de referência.
    const refMesNum = ref.getFullYear() * 12 + ref.getMonth()
    const alvoMesNum = ano * 12 + (mes - 1)
    const idx = alvoMesNum - refMesNum
    if (alvoMesNum > refMesNum) {
      return idx <= Number(p.prazo_restante) ? Number(p.valor_prestacao) : 0
    }
    // Meses até a data de referência (inclusive): mantêm o cálculo histórico.
  }

  const inicio = new Date(p.primeira_parcela + 'T12:00:00')
  const indice =
    (ano - inicio.getFullYear()) * 12 + ((mes - 1) - inicio.getMonth())

  if (indice < 0 || indice >= p.numero_parcelas) return 0

  const { base, ultima } = calcularParcelas(p.valor_total, p.numero_parcelas)
  const ehUltima = indice === p.numero_parcelas - 1
  return ehUltima ? ultima : base
}

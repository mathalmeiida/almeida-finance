// Análise "Posso comprar?" (detalhe). Usa SOMENTE os números do motor financeiro
// (resumoMes de useProjecao), os mesmos da Home, para não haver duas contas diferentes.
// Antes esta análise recalculava tudo com campos inexistentes (data_recebimento,
// data_vencimento, fatura_atual) e somava todas as parcelas de todos os parcelamentos.

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }

// reservaAtual: valor guardado como reserva (perfis.reserva_atual), o mesmo da
// Home. resumoMes não tem esse campo; antes a análise sempre mostrava 0.
export function calcularAnaliseCompra({ valorCompra, opcaoPagamento = 'avista', numeroParcelas = 1, resumoMes = {}, reservaAtual = 0 } = {}) {
  const valor = num(valorCompra)
  if (!(valor > 0)) return null

  const saldoAtual = num(resumoMes.saldoDisponivelAgora)
  const receitasFuturas = num(resumoMes.receitasFuturasMes)
  const compromissos = num(resumoMes.compromissosFuturosMes)
  // Igual à "previsão até o fim do mês" da Home (saldo agora + entradas − compromissos).
  const disponivel = Math.round((saldoAtual + receitasFuturas - compromissos) * 100) / 100

  const parcelas = Math.max(1, Math.trunc(num(numeroParcelas)) || 1)
  const valorParcela = opcaoPagamento === 'parcelado' ? Math.round((valor / parcelas) * 100) / 100 : valor
  const saldoApos = Math.round((disponivel - valorParcela) * 100) / 100
  const pctImpacto = disponivel > 0 ? Math.round((valorParcela / disponivel) * 100) : 100

  return {
    saldoAtual,
    receitasFuturas,
    despesasPrevistas: compromissos, // contas, faturas e parcelas que ainda vencem neste mês
    faturasPendentes: 0,
    parcelasMensais: 0,
    disponivel,
    saldoApos,
    pctImpacto,
    reservaAtual: num(reservaAtual),
    valorCompra: valor,
    valorParcela,
  }
}

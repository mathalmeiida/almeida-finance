// Fechamento mensal: funções puras, sem acesso a rede ou a hooks.
// Os valores de receitas e despesas vêm do mesmo motor da tela "Custo de vida"
// (useCustoDeVida.calcularCustoMes), para as duas telas nunca divergirem.

// Lista os `quantidade` meses terminando em (anoRef, mesRef), do mais recente ao mais antigo.
// Usa aritmética de meses inteiros: setMonth() em dia 31 pulava/duplicava meses.
export function listarMeses(anoRef, mesRef, quantidade = 12) {
  const base = Number(anoRef) * 12 + (Number(mesRef) - 1)
  return Array.from({ length: quantidade }, (_, i) => {
    const indice = base - i
    const ano = Math.floor(indice / 12)
    const mes = (indice % 12) + 1
    return { ano, mes, chave: `${ano}-${mes}` }
  })
}

export function mesAnteriorDe(ano, mes) {
  const { ano: a, mes: m } = listarMeses(ano, mes, 2)[1]
  return { ano: a, mes: m }
}

// Variação percentual em relação ao período anterior. Sem base (zero ou ausente), não há variação a mostrar.
export function variacaoPercentual(atual, anterior) {
  const a = Number(atual) || 0
  const b = Number(anterior) || 0
  if (!(b > 0)) return null
  return ((a - b) / b) * 100
}

// Junta o custo do mês, o do mês anterior e os aportes em um resumo pronto para exibir.
export function montarResumoFechamento(custo, custoAnterior, aportes = 0) {
  const receitas = Number(custo?.renda) || 0
  const despesas = Number(custo?.total) || 0
  const economia = Number(aportes) || 0
  const categorias = (custo?.categorias || [])
    .filter(c => (Number(c.total) || 0) !== 0)
    .map(c => ({
      nome: c.nome || 'Sem categoria',
      total: Number(c.total) || 0,
      quantidade: Array.isArray(c.itens) ? c.itens.length : 0,
      percentual: despesas > 0 ? ((Number(c.total) || 0) / despesas) * 100 : 0,
    }))
  return {
    totalReceitas: receitas,
    totalDespesas: despesas,
    saldo: Math.round((receitas - despesas) * 100) / 100,
    economia,
    taxaEconomia: receitas > 0 ? (economia / receitas) * 100 : 0,
    categorias,
    quantidadeDespesas: categorias.reduce((s, c) => s + c.quantidade, 0),
    variacaoReceitas: variacaoPercentual(receitas, custoAnterior?.renda),
    variacaoDespesas: variacaoPercentual(despesas, custoAnterior?.total),
    temDados: Boolean(custo?.temDados) || receitas > 0,
  }
}

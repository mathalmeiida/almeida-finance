// Planejador de dívidas: funções puras.
// Antes a página lia campos inexistentes (numero_total_parcelas, numero_parcelas_pagas, quitado) e
// exibia "R$ NaN"; também mostrava uma "economia estimada" que era só a diferença entre prazos.
// Os parcelamentos chegam enriquecidos por useParcelamentos: ativo, parcelasRestantes,
// valorRestante (centavos exatos), valor_parcela, taxa_mensal (só financiamentos).

const centavos = (v) => Math.round((Number(v) || 0) * 100)

export function montarDividas(parcelamentos = []) {
  return parcelamentos
    .filter(p => p && p.ativo && Number(p.parcelasRestantes) > 0 && centavos(p.valorRestante) > 0)
    .map(p => ({
      id: p.id,
      descricao: p.descricao,
      parcelasRestantes: Number(p.parcelasRestantes),
      // Parcela mensal: a do contrato; se faltar, rateia o que resta pelo prazo restante.
      valorParcela: Number(p.valorParcelaBase) > 0 ? Number(p.valorParcelaBase)
        : Number(p.valor_parcela) > 0 ? Number(p.valor_parcela)
        : Number(p.valorRestante) / Number(p.parcelasRestantes),
      totalRestante: Number(p.valorRestante),
      taxaMensal: Number(p.taxa_mensal) || 0, // % ao mês, quando informada
    }))
}

export function ordenarPorEstrategia(dividas, estrategia) {
  const lista = dividas.map(d => ({ ...d }))
  if (estrategia === 'avalanche') {
    // Maior juros primeiro; sem juros informados, cai para o menor saldo.
    return lista.sort((a, b) => b.taxaMensal - a.taxaMensal || a.totalRestante - b.totalRestante)
  }
  return lista.sort((a, b) => a.totalRestante - b.totalRestante) // bola de neve
}

// Simula pagar a parcela de cada dívida todo mês + um valor extra concentrado na dívida prioritária.
// Não modela juros: o extra só encurta o prazo. Trabalha em centavos para não acumular erro.
export function simularQuitacao(dividas, extraMensal, estrategia) {
  const extra = centavos(extraMensal)
  const lista = ordenarPorEstrategia(dividas, estrategia).map(d => ({
    nome: d.descricao, parcela: centavos(d.valorParcela), resta: centavos(d.totalRestante), n: Math.max(1, Math.trunc(d.parcelasRestantes) || 1),
  }))
  let meses = 0
  let totalPago = 0
  const ordemQuitacao = []
  while (lista.some(d => d.resta > 0) && meses < 1200) {
    meses++
    for (const d of lista) {
      if (d.resta <= 0) continue
      // Na última parcela do contrato paga-se o que sobrou (absorve a diferença de centavos do rateio).
      const pg = d.n <= 1 ? d.resta : Math.min(d.parcela > 0 ? d.parcela : d.resta, d.resta)
      d.n--
      d.resta -= pg; totalPago += pg
      if (d.resta === 0) ordemQuitacao.push({ nome: d.nome, mes: meses })
    }
    let sobra = extra
    for (const d of lista) {
      if (d.resta > 0 && sobra > 0) {
        const pg = Math.min(sobra, d.resta)
        d.resta -= pg; totalPago += pg; sobra -= pg
        if (d.resta === 0) ordemQuitacao.push({ nome: d.nome, mes: meses })
        break
      }
    }
  }
  return { meses, totalPago: totalPago / 100, ordemQuitacao, completo: lista.every(d => d.resta === 0) }
}

export function compararComSemExtra(dividas, extraMensal, estrategia) {
  const com = simularQuitacao(dividas, extraMensal, estrategia)
  const sem = simularQuitacao(dividas, 0, estrategia)
  return {
    mesesParaQuitar: com.meses,
    mesesSemExtra: sem.meses,
    mesesEconomizados: Math.max(0, sem.meses - com.meses),
    totalPago: com.totalPago,
    ordemQuitacao: com.ordemQuitacao,
  }
}

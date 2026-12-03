// Recorrência de despesas: funções puras, sem banco de dados ou interface.
// Datas no formato ISO local: YYYY-MM-DD. Meses de 1 a 12.

export function frequenciaDaDespesa(d) {
  if (d.frequencia) return d.frequencia
  if (d.recorrente) {
    return d.recorrencia_meses != null
      ? 'por_meses'
      : 'mensal'
  }
  return 'nao_repete'
}

function ocorrenciasSemanaisNoMes(
  ano, mes, diaSemana, diaInicialNoMes
) {
  const ultimoDia = new Date(ano, mes, 0).getDate()
  let count = 0

  for (let dia = diaInicialNoMes; dia <= ultimoDia; dia++) {
    if (
      new Date(ano, mes - 1, dia).getDay() === diaSemana
    ) {
      count++
    }
  }

  return count
}

export function valorDespesaRecorrenteNoMes(d, ano, mes) {
  const freq = frequenciaDaDespesa(d)

  if (freq === 'nao_repete' || !d.data) return 0

  const inicio = new Date(`${d.data}T12:00:00`)
  if (Number.isNaN(inicio.getTime())) return 0

  const valor = Number(d.valor)
  if (!Number.isFinite(valor)) return 0

  const indiceMes =
    (ano - inicio.getFullYear()) * 12 +
    (mes - 1 - inicio.getMonth())

  if (indiceMes < 0) return 0

  if (freq === 'mensal') return valor

  if (freq === 'por_meses') {
    const limite =
      d.recorrencia_meses != null
        ? Number(d.recorrencia_meses)
        : Infinity

    return indiceMes < limite ? valor : 0
  }

  const diaInicial =
    indiceMes === 0 ? inicio.getDate() : 1

  if (freq === 'diaria') {
    const ultimoDia = new Date(ano, mes, 0).getDate()
    return valor * (ultimoDia - diaInicial + 1)
  }

  if (freq === 'semanal') {
    const ocorrencias = ocorrenciasSemanaisNoMes(
      ano,
      mes,
      inicio.getDay(),
      diaInicial
    )

    return valor * ocorrencias
  }

  return 0
}

export function despesaRecorrenteAtivaNoMes(d, ano, mes) {
  return valorDespesaRecorrenteNoMes(d, ano, mes) > 0
}

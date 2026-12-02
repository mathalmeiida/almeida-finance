// Ocorrências datadas de receitas e despesas, incluindo as recorrentes.
//
// No banco, uma receita/despesa recorrente é UMA linha com a data da 1ª
// ocorrência. Para saber o que entrou/saiu num período (saldo disponível,
// totais do mês, previsão até o fim do mês) é preciso expandir essa linha em
// ocorrências com data. Esta é a fonte única dessa expansão.
// Datas ISO 'YYYY-MM-DD'. Funções puras.

import { frequenciaDaReceita, diasDeReceitaNoMes } from './recorrenciaReceita.js'
import { frequenciaDaDespesa, valorDespesaRecorrenteNoMes } from './recorrenciaDespesa.js'

const valido = iso => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso)
const iso10 = iso => String(iso).slice(0, 10)
const isoDe = (ano, mes, dia) => `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
const ultimoDia = (ano, mes) => new Date(ano, mes, 0).getDate()

function* mesesEntre(inicio, fim) {
  let a = Number(inicio.slice(0, 4)), m = Number(inicio.slice(5, 7))
  const af = Number(fim.slice(0, 4)), mf = Number(fim.slice(5, 7))
  while (a < af || (a === af && m <= mf)) {
    yield { ano: a, mes: m }
    if (++m > 12) { m = 1; a++ }
  }
}

export function ehRecorrenteReceita(r) { return frequenciaDaReceita(r) !== 'nao_repete' }
export function ehRecorrenteDespesa(d) { return frequenciaDaDespesa(d) !== 'nao_repete' }

// Datas (dia do mês) em que uma despesa recorrente ocorre em ano/mes.
function diasDeDespesaNoMes(d, ano, mes) {
  if (!(valorDespesaRecorrenteNoMes(d, ano, mes) > 0)) return []
  const freq = frequenciaDaDespesa(d)
  const ini = iso10(d.data)
  const diaIni = Number(ini.slice(8, 10))
  const mesmoMesInicio = Number(ini.slice(0, 4)) === ano && Number(ini.slice(5, 7)) === mes
  const max = ultimoDia(ano, mes)
  if (freq === 'mensal' || freq === 'por_meses') return [Math.min(diaIni, max)]
  if (freq === 'diaria') {
    const de = mesmoMesInicio ? diaIni : 1
    return Array.from({ length: max - de + 1 }, (_, i) => de + i)
  }
  if (freq === 'semanal') {
    const diaSemana = new Date(Number(ini.slice(0, 4)), Number(ini.slice(5, 7)) - 1, diaIni, 12).getDay()
    const de = mesmoMesInicio ? diaIni : 1
    const dias = []
    for (let dia = de; dia <= max; dia++) {
      if (new Date(ano, mes - 1, dia, 12).getDay() === diaSemana) dias.push(dia)
    }
    return dias
  }
  return []
}

/**
 * Ocorrências de um lançamento entre inicio e fim (inclusive).
 * Pontual: a própria linha, se a data estiver no período.
 * Recorrente: uma ocorrência por data, com id `${id}@${data}` (para a
 * deduplicação por id não juntar ocorrências diferentes).
 * Despesa recorrente com pago_em: a ocorrência do mês do pago_em leva o pago_em.
 */
// opcoes.porPagamento: despesa pontual paga antes (pago_em) também entra se o
// pagamento estiver no período (usado no saldo). Sem a opção, vale só a data
// (competência, usada nos totais do mês).
export function ocorrenciasNoPeriodo(item, tipo, inicio, fim, opcoes = {}) {
  if (!item || !valido(item.data) || !valido(inicio) || !valido(fim) || inicio > fim) return []
  const recorrente = tipo === 'receita' ? ehRecorrenteReceita(item) : ehRecorrenteDespesa(item)
  if (!recorrente) {
    const data = iso10(item.data)
    if (data >= inicio && data <= fim) return [item]
    const efetiva = tipo === 'despesa' && opcoes.porPagamento && valido(item.pago_em) ? iso10(item.pago_em) : null
    return efetiva && efetiva >= inicio && efetiva <= fim ? [item] : []
  }
  const resultado = []
  for (const { ano, mes } of mesesEntre(inicio, fim)) {
    const dias = tipo === 'receita' ? diasDeReceitaNoMes(item, ano, mes) : diasDeDespesaNoMes(item, ano, mes)
    for (const dia of dias) {
      const data = isoDe(ano, mes, dia)
      const pagoEm = tipo === 'despesa' && valido(item.pago_em) && iso10(item.pago_em).slice(0, 7) === data.slice(0, 7)
        ? iso10(item.pago_em) : null
      const naData = data >= inicio && data <= fim
      // Ocorrência ainda futura, mas já paga dentro do período (antecipação).
      const peloPagamento = opcoes.porPagamento && pagoEm && pagoEm >= inicio && pagoEm <= fim
      if (!naData && !peloPagamento) continue
      const oc = { ...item, id: item.id == null ? null : `${item.id}@${data}`, data, origem_id: item.id }
      delete oc.pago_em
      if (pagoEm) oc.pago_em = pagoEm
      resultado.push(oc)
    }
  }
  return resultado
}

/**
 * Junta listas que podem se sobrepor (ex.: linhas do mês atual, linhas
 * anteriores e a lista de recorrentes) e devolve só as ocorrências do período,
 * sem repetir a mesma linha.
 */
// Passe a lista de recorrentes (linhas completas) PRIMEIRO: em caso de mesmo
// id em duas listas, vale a primeira.
export function ocorrenciasDasListas(listas, tipo, inicio, fim, opcoes = {}) {
  const vistos = new Set()
  const saida = []
  for (const lista of listas) {
    for (const item of lista || []) {
      if (!item) continue
      if (item.id != null) {
        if (vistos.has(String(item.id))) continue
        vistos.add(String(item.id))
      }
      saida.push(...ocorrenciasNoPeriodo(item, tipo, inicio, fim, opcoes))
    }
  }
  return saida
}

// Soma dos lançamentos PONTUAIS (não recorrentes) com data em ano/mês.
// Recorrentes ficam de fora: na projeção entram pelo valor da frequência.
// Repetições do mesmo id contam uma vez.
export function somaPontuaisNoMes(lista, tipo, ano, mes) {
  const prefixo = `${ano}-${String(mes).padStart(2, '0')}-`
  const vistos = new Set()
  let centavos = 0
  for (const x of lista || []) {
    if (!x || !valido(x.data) || !iso10(x.data).startsWith(prefixo)) continue
    if (tipo === 'receita' ? ehRecorrenteReceita(x) : ehRecorrenteDespesa(x)) continue
    if (x.id != null) {
      if (vistos.has(String(x.id))) continue
      vistos.add(String(x.id))
    }
    const v = Number(x.valor)
    if (Number.isFinite(v)) centavos += Math.round(v * 100)
  }
  return centavos / 100
}

export function inicioFimDoMes(ano, mes) {
  return { inicio: isoDe(ano, mes, 1), fim: isoDe(ano, mes, ultimoDia(ano, mes)) }
}

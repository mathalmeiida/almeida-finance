// Almeida Finance — fluxo de caixa diario para visualizacao.
// Nao modifica saldo, reserva, banco ou regras do orcamento.
import { valorDespesaRecorrenteNoMes, frequenciaDaDespesa } from './recorrenciaDespesa.js'
import { valorParcelaNoMes } from './parcelamentoMes.js'
import { totalFaturaPendente, faturaInformadaNoMes } from './faturaCartao.js'
import { frequenciaDaReceita, valorReceitaRecorrenteNoMes, diasDeReceitaNoMes } from './recorrenciaReceita.js'
import { labelMes, partesHojeBrasil } from './utils.js'
import { vencimentoEfetivo } from './calendarioBancario.js'

const ultimoDia = (ano, mes) => new Date(ano, mes, 0).getDate()
const diaDe = iso => Number(String(iso || '').slice(8, 10)) || 1
const mesDe = iso => Number(String(iso || '').slice(5, 7))
const anoDe = iso => Number(String(iso || '').slice(0, 4))
const emMes = (iso, ano, mes) => anoDe(iso) === ano && mesDe(iso) === mes

// Datas das ocorrências: fonte única em recorrenciaReceita.diasDeReceitaNoMes.
const diasDeReceita = diasDeReceitaNoMes

export function gerarHorizonte({
  receitas = [], despesas = [], recorrentes = [], parcelamentos = [],
  cartoes = [], comprasCartao = [], faturasInformadas = [],
  saldoInicial = 0, reservaPct = 20, dataReferencia, meses = 12,
}) {
  const referencia = /^\d{4}-\d{2}-\d{2}$/.test(dataReferencia || '') ? dataReferencia : null
  const hoje = referencia
    ? { ano: anoDe(referencia), mes: mesDe(referencia), dia: diaDe(referencia) }
    : partesHojeBrasil()
  const resultado = []
  let saldoAnterior = Number(saldoInicial) || 0
  const qtdMeses = Math.max(0, Math.min(120, Math.floor(Number(meses) || 0)))

  for (let i = 0; i < qtdMeses; i++) {
    const ref = new Date(hoje.ano, hoje.mes - 1 + i, 1)
    const ano = ref.getFullYear(), mes = ref.getMonth() + 1
    const ehMesAtual = i === 0
    const diasNoMes = ultimoDia(ano, mes)
    const porDia = Array.from({ length: diasNoMes + 1 }, () => ({ entradas: 0, saidas: 0, eventos: [] }))
    const adicionar = (dia, valor, tipo, descricao, categoria) => {
      const n = Number(valor)
      if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(Number(dia))) return
      const d = Math.max(1, Math.min(diasNoMes, Math.floor(Number(dia))))
      // Saldo informado ja representa as movimentacoes realizadas ate hoje.
      if (ehMesAtual && d <= hoje.dia) return
      const ev = porDia[d]
      if (tipo === 'entrada') ev.entradas += n
      else ev.saidas += n
      ev.eventos.push({ tipo, descricao: descricao || (tipo === 'entrada' ? 'Receita' : 'Despesa'), valor: n, categoria })
    }

    // A lista receitas deve conter TODOS os lancamentos (inclusive futuros).
    // Recorrentes sao calculados uma vez por cadastro, nao por mes carregado.
    const idsReceitas = new Set()
    for (const r of receitas) {
      if (!r || (r.id != null && idsReceitas.has(r.id))) continue
      if (r.id != null) idsReceitas.add(r.id)
      const valor = Number(r.valor) || 0
      if (valor <= 0) continue
      if (frequenciaDaReceita(r) !== 'nao_repete') {
        const valorMes = valorReceitaRecorrenteNoMes(r, ano, mes)
        const dias = diasDeReceita(r, ano, mes)
        if (!dias.length || valorMes <= 0) continue
        // Acerta possiveis diferencas de centavos na ultima ocorrencia.
        const valorPorOcorrencia = valorMes / dias.length
        dias.forEach((d, index) => adicionar(d,
          index === dias.length - 1 ? valorMes - valorPorOcorrencia * (dias.length - 1) : valorPorOcorrencia,
          'entrada', r.descricao || r.nome || 'Receita recorrente', 'receita'))
      } else if (emMes(r.data, ano, mes)) {
        adicionar(diaDe(r.data), valor, 'entrada', r.descricao || r.nome || 'Receita', 'receita')
      }
    }

    const idsDespesas = new Set()
    for (const d of despesas) {
      if (!d || (d.id != null && idsDespesas.has(d.id))) continue
      if (d.id != null) idsDespesas.add(d.id)
      if (d.recorrente || (d.frequencia && d.frequencia !== 'nao_repete')) continue
      if (d.pago_em || !emMes(d.data, ano, mes)) continue
      adicionar(diaDe(d.data), d.valor, 'saida', d.descricao, d.tipo_despesa === 'fixa' ? 'fixa' : 'variavel')
    }
    for (const d of recorrentes) {
      const valorMes = valorDespesaRecorrenteNoMes(d, ano, mes)
      // Antecipação vale só para a ocorrência do mês do pagamento. Antes, uma
      // recorrente paga uma vez sumia de TODOS os meses da previsão.
      const pagaNesteMes = d.pago_em && String(d.pago_em).slice(0, 7) === `${ano}-${String(mes).padStart(2, '0')}`
      if (valorMes <= 0 || pagaNesteMes) continue
      const freq = frequenciaDaDespesa(d)
      const dia = (freq === 'mensal' || freq === 'por_meses') ? diaDe(d.data) : 1
      adicionar(dia, valorMes, 'saida', d.descricao, d.tipo_despesa === 'fixa' ? 'fixa' : 'variavel')
    }

    for (const p of parcelamentos) {
      if (p.cartao_id || p.quitado_em) continue
      const valor = valorParcelaNoMes(p, ano, mes)
      if (valor > 0) adicionar(diaDe(p.primeira_parcela), valor, 'saida', p.descricao || 'Parcela', 'parcela')
    }

    // Examina tambem o vencimento nominal do mes anterior: se o banco
    // prorrogar para o mes atual, o valor entra na data real, nao no dia 30/31.
    for (const c of cartoes) {
      const compras = comprasCartao.filter(cp => cp.cartao_id === c.id)
      const parcelas = parcelamentos.filter(p => p.cartao_id === c.id)
      const diaFech = Number(c.dia_fechamento) || 1
      const diaVenc = Number(c.dia_vencimento) || 1
      for (const deslocamento of [-1, 0]) {
        const base = new Date(ano, mes - 1 + deslocamento, 1)
        const vencAno = base.getFullYear(), vencMes = base.getMonth() + 1
        let competencia = new Date(vencAno, vencMes - 1, 1)
        if (diaVenc < diaFech) competencia = new Date(vencAno, vencMes - 2, 1)
        const compAno = competencia.getFullYear(), compMes = competencia.getMonth() + 1
        const informada = faturaInformadaNoMes(faturasInformadas, c.id, compAno, compMes)
        // Projetar somente o restante: pagamentos ja baixados no saldo nao se repetem.
        const total = totalFaturaPendente(compras, parcelas, faturasInformadas, c.id, c.dia_fechamento, compAno, compMes)
        const diaNominal = Number(informada?.vencimento_dia) || diaVenc
        const efetivo = vencimentoEfetivo(vencAno, vencMes, diaNominal)
        if (!(total > 0)) continue
        if (efetivo.ano === ano && efetivo.mes === mes) {
          adicionar(efetivo.dia, total, 'saida', `Fatura ${c.nome || 'cartao'}`, 'cartao')
        }
      }
    }

    let entradasMes = 0, saidasMes = 0, saldo = saldoAnterior
    const dias = []
    for (let dia = 1; dia <= diasNoMes; dia++) {
      const ev = porDia[dia]
      saldo += ev.entradas - ev.saidas
      entradasMes += ev.entradas
      saidasMes += ev.saidas
      dias.push({ dia, entradas: ev.entradas, saidas: ev.saidas, saldo,
        temEvento: ev.eventos.length > 0, eventos: ev.eventos,
        ehHoje: ehMesAtual && dia === hoje.dia })
    }
    const reserva = entradasMes > 0 ? entradasMes * (Math.min(100, Math.max(0, Number(reservaPct) || 0)) / 100) : 0
    resultado.push({ ano, mes, label: labelMes(new Date(ano, mes - 1, 1)), ehMesAtual,
      saldoInicial: saldoAnterior, entradas: entradasMes, saidas: saidasMes,
      reserva, saldoFinal: saldo, dias })
    saldoAnterior = saldo
  }
return resultado
}
// Motor financeiro do mês atual e do limite diário — FONTE ÚNICA, sem React e
// sem Supabase. Usado pela Home (useProjecao + Dashboard) e pela Edge Function
// push-notificacoes (cópia sincronizada em supabase/functions/_shared/financeiro;
// o teste tests/motor-financeiro.test.mjs falha se as cópias divergirem).
// Todos os imports são relativos e com extensão para rodar em Node, Vite e Deno.
import { calcularSaldoDisponivel } from './saldoDisponivel.js'
import { ocorrenciasDasListas, inicioFimDoMes } from './ocorrencias.js'
import { valorParcelaNoMes } from './parcelamentoMes.js'
import { totalFaturaPendente, faturaInformadaNoMes, parcelaCompraNoMes } from './faturaCartao.js'
import { vencimentoEfetivo } from './calendarioBancario.js'
import { diasPlanejamento } from './utils.js'

// Totais de cartão e parcelas por mês (mesmas regras da tela Cartões).
export function criarCalculosMes({ cartoes = [], comprasCartao = [], parcelamentos = [], faturasInformadas = [] }) {
  // Soma das faturas de todos os cartões em um mês/ano (competência pelo
  // fechamento; parcelamentos COM cartão entram só aqui, sem duplicar).
  function faturasNoMes(ano, mes) {
    return cartoes.reduce((acc, c) => {
      const diaVenc = Number(c.dia_vencimento) || 1
      const diaFech = Number(c.dia_fechamento) || 1
      let compAno = ano
      let compMes = mes
      if (diaVenc < diaFech) {
        compMes -= 1
        if (compMes < 1) { compMes = 12; compAno -= 1 }
      }
      const comprasDoCartao = comprasCartao.filter(cp => cp.cartao_id === c.id)
      const parcelamentosDoCartao = parcelamentos.filter(p => p.cartao_id === c.id)
      return acc + totalFaturaPendente(comprasDoCartao, parcelamentosDoCartao, faturasInformadas, c.id, c.dia_fechamento, compAno, compMes)
    }, 0)
  }
  // Parcelas avulsas (SEM cartão) devidas em um mês/ano.
  function parcelasAvulsasNoMes(ano, mes) {
    return parcelamentos.filter(p => !p.quitado_em && !p.cartao_id).reduce((acc, p) => acc + valorParcelaNoMes(p, ano, mes), 0)
  }
  // Parcela avulsa ainda a vencer neste mês (vencimento > hoje).
  function parcelasAvulsasAVencer(ano, mes, diaHoje) {
    return parcelamentos.filter(p => !p.quitado_em && !p.cartao_id).reduce((acc, p) => {
      const valor = valorParcelaNoMes(p, ano, mes)
      if (valor <= 0) return acc
      const diaVenc = new Date(p.primeira_parcela + 'T12:00:00').getDate()
      return diaVenc > diaHoje ? acc + valor : acc
    }, 0)
  }
  // Fatura ainda a vencer neste mês (dia útil de vencimento > hoje, não paga).
  function faturasAVencer(ano, mes, diaHoje) {
    return cartoes.reduce((acc, c) => {
      const diaVenc = Number(c.dia_vencimento)
      const diaFech = Number(c.dia_fechamento) || 1
      const vefMes = vencimentoEfetivo(ano, mes, diaVenc)
      const diaVencUtil = (vefMes.ano === ano && vefMes.mes === mes) ? vefMes.dia : diaVenc
      if (!(diaVencUtil > diaHoje)) return acc
      let compAno = ano, compMes = mes
      if (diaVenc < diaFech) {
        compMes = mes - 1
        if (compMes < 1) { compMes = 12; compAno = ano - 1 }
      }
      const informada = faturaInformadaNoMes(faturasInformadas, c.id, compAno, compMes)
      if (informada?.pago === true) return acc
      const comprasDoCartao = comprasCartao.filter(cp => cp.cartao_id === c.id)
      const parcelamentosDoCartao = parcelamentos.filter(p => p.cartao_id === c.id)
      return acc + totalFaturaPendente(comprasDoCartao, parcelamentosDoCartao, faturasInformadas, c.id, c.dia_fechamento, compAno, compMes)
    }, 0)
  }
  // Só exibição: todas as parcelas devidas no mês (avulsas + cartão).
  function todasParcelasNoMes(ano, mes) {
    return parcelamentos.filter(p => !p.quitado_em).reduce((acc, p) => acc + valorParcelaNoMes(p, ano, mes), 0)
  }
  function qtdParcelamentosNoMes(ano, mes) {
    return parcelamentos.filter(p => !p.quitado_em && valorParcelaNoMes(p, ano, mes) > 0).length
  }
  return { faturasNoMes, parcelasAvulsasNoMes, parcelasAvulsasAVencer, faturasAVencer, todasParcelasNoMes, qtdParcelamentosNoMes }
}

// Resumo do mês atual (o que a Home mostra). Entradas = as mesmas listas que
// os hooks carregam: lançamentos DATADOS no mês, recorrentes (todas), e os
// lançamentos entre o marco do saldo e o início do mês (`anteriores`).
// `hoje` = { ano, mes, dia, iso } no fuso de Brasília, como na Home.
export function resumoMesFinanceiro({
  receitasMes = [], receitasRecorrentes = [], despesasMes = [], despesasRecorrentes = [],
  anteriores = { receitas: [], despesas: [] },
  parcelamentos = [], cartoes = [], comprasCartao = [], faturasInformadas = [],
  perfil = null, hoje,
}) {
  const { ano: anoAtual, mes: mesAtual, dia: diaAtual, iso: hojeStr } = hoje
  const calc = criarCalculosMes({ cartoes, comprasCartao, parcelamentos, faturasInformadas })
  const { inicio: inicioMesAtual, fim: fimMesAtual } = inicioFimDoMes(anoAtual, mesAtual)
  // Recorrentes expandidas em ocorrências do mês (src/lib/ocorrencias.js).
  const receitasDoMes = ocorrenciasDasListas([receitasRecorrentes, receitasMes], 'receita', inicioMesAtual, fimMesAtual)
  const despesasDoMes = ocorrenciasDasListas([despesasRecorrentes, despesasMes], 'despesa', inicioMesAtual, fimMesAtual)

  const totalReceitas = receitasDoMes.reduce((acc, r) => acc + Number(r.valor), 0)
  const totalDespesas = despesasDoMes.reduce((acc, r) => acc + Number(r.valor), 0)
  const totalParcelas = calc.parcelasAvulsasNoMes(anoAtual, mesAtual)
  const totalFaturasCartao = calc.faturasNoMes(anoAtual, mesAtual)
  const sobraMes = totalReceitas - totalDespesas - totalParcelas - totalFaturasCartao
  const totalParcelasExibicao = calc.todasParcelasNoMes(anoAtual, mesAtual)
  const qtdParcelasExibicao = calc.qtdParcelamentosNoMes(anoAtual, mesAtual)
  const totalDespesasFixas = despesasDoMes.filter(d => d.tipo_despesa === 'fixa').reduce((acc, d) => acc + Number(d.valor), 0)
  const totalDespesasVariaveis = despesasDoMes.filter(d => d.tipo_despesa !== 'fixa').reduce((acc, d) => acc + Number(d.valor), 0)
  const percentualRendaFixa = totalReceitas > 0 ? Math.round((totalDespesasFixas / totalReceitas) * 100) : 0

  // Saldo atual real: saldo informado + lançamentos entre o marco e hoje.
  // A reserva de emergência nunca entra aqui.
  const saldoConfigurado = perfil?.saldo_base != null
  const saldoBase = Number(perfil?.saldo_base) || 0
  const marcoStr = perfil?.saldo_base_data || hojeStr
  const calculoSaldo = calcularSaldoDisponivel({
    saldoBase: saldoConfigurado ? saldoBase : null, marco: marcoStr, hoje: hojeStr,
    marcoAtualizadoEm: perfil?.saldo_base_atualizado_em ?? null,
    receitas: ocorrenciasDasListas([receitasRecorrentes, receitasMes, anteriores.receitas], 'receita', marcoStr, hojeStr),
    despesas: ocorrenciasDasListas([despesasRecorrentes, despesasMes, anteriores.despesas], 'despesa', marcoStr, hojeStr, { porPagamento: true }),
  })
  const saldoDisponivelAgora = calculoSaldo.saldo

  // Futuros do mês (efetiva > hoje). Pagas antecipadamente já saíram do saldo.
  const receitasFuturasMes = receitasDoMes.filter(r => r.data > hojeStr).reduce((acc, r) => acc + Number(r.valor), 0)
  const despesasFuturasMes = despesasDoMes.filter(d => d.data > hojeStr && !d.pago_em).reduce((acc, d) => acc + Number(d.valor), 0)
  const parcelasFuturasMes = calc.parcelasAvulsasAVencer(anoAtual, mesAtual, diaAtual)
  const faturasFuturasMes = calc.faturasAVencer(anoAtual, mesAtual, diaAtual)
  const compromissosFuturosMes = despesasFuturasMes + parcelasFuturasMes + faturasFuturasMes
  const previsaoFimMes = saldoDisponivelAgora + receitasFuturasMes - compromissosFuturosMes

  // Limite seguro: não antecipa receitas futuras; considera só o que vence
  // até a próxima entrada.
  const proximaReceita = receitasDoMes.filter(r => r.data > hojeStr).sort((a, b) => a.data.localeCompare(b.data))[0]
  const dataLimiteSegura = proximaReceita?.data ||
    `${anoAtual}-${String(mesAtual).padStart(2, '0')}-${new Date(anoAtual, mesAtual, 0).getDate()}`
  const despesasAntesReceita = despesasDoMes.filter(d => d.data > hojeStr && d.data < dataLimiteSegura && !d.pago_em).reduce((acc, d) => acc + Number(d.valor), 0)
  const parcelasAntesReceita = parcelamentos.filter(p => !p.quitado_em && !p.cartao_id).reduce((acc, p) => {
    const valor = valorParcelaNoMes(p, anoAtual, mesAtual)
    if (valor <= 0) return acc
    const dia = new Date(p.primeira_parcela + 'T12:00:00').getDate()
    const dataVencimento = `${anoAtual}-${String(mesAtual).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    return dataVencimento > hojeStr && dataVencimento < dataLimiteSegura ? acc + valor : acc
  }, 0)
  const faturasAntesReceita = cartoes.reduce((acc, c) => {
    const diaVenc = Number(c.dia_vencimento)
    const venc = vencimentoEfetivo(anoAtual, mesAtual, diaVenc)
    const dataVencimento = `${venc.ano}-${String(venc.mes).padStart(2, '0')}-${String(venc.dia).padStart(2, '0')}`
    if (dataVencimento <= hojeStr || dataVencimento >= dataLimiteSegura) return acc
    const diaFech = Number(c.dia_fechamento) || 1
    let compAno = anoAtual
    let compMes = mesAtual
    if (diaVenc < diaFech) {
      compMes -= 1
      if (compMes < 1) { compMes = 12; compAno -= 1 }
    }
    const informada = faturaInformadaNoMes(faturasInformadas, c.id, compAno, compMes)
    if (informada?.pago === true) return acc
    const comprasDoCartao = comprasCartao.filter(cp => cp.cartao_id === c.id)
    const parcelamentosDoCartao = parcelamentos.filter(p => p.cartao_id === c.id)
    return acc + totalFaturaPendente(comprasDoCartao, parcelamentosDoCartao, faturasInformadas, c.id, c.dia_fechamento, compAno, compMes)
  }, 0)
  const dataProximaReceita = proximaReceita?.data || null
  const saldoSeguroHoje = Math.max(0, saldoDisponivelAgora - despesasAntesReceita - parcelasAntesReceita - faturasAntesReceita)

  return {
    calc, receitasDoMes, despesasDoMes,
    totalReceitas, totalDespesas, totalParcelas, totalFaturasCartao, sobraMes,
    totalParcelasExibicao, qtdParcelasExibicao,
    totalDespesasFixas, totalDespesasVariaveis, percentualRendaFixa,
    saldoConfigurado, saldoDisponivelAgora, previsaoFimMes, saldoSeguroHoje,
    dataProximaReceita, compromissosFuturosMes, receitasFuturasMes,
  }
}

// Deriva os valores do "Quanto posso gastar?" (auto = (base − reserva)/dias;
// manual = valor fixo). Dias: inclui hoje e exclui o dia da próxima receita;
// sem receita futura, inclui o último dia do mês.
export function derivarResumoGastar({
  modo, receitaMes, compromissosMes, limiteManual, hoje,
  pct, saldoConfigurado, previsaoFimMes,
  saldoSeguroHoje = 0,
  dataProximaReceita = null,
}) {
  const dias = diasPlanejamento(hoje, dataProximaReceita)
  const ehManual = modo === 'manual'
  const pctSeguro = Math.min(100, Math.max(0, Number(pct) || 0))
  // O saldo seguro recebido do motor já desconta compromissos.
  // A reserva de planejamento diário incide sobre essa base livre, uma vez.
  const saldoSeguroNum = Number(saldoSeguroHoje) || 0
  const reserva = saldoConfigurado ? Math.round(Math.max(0, saldoSeguroNum) * pctSeguro) / 100 : 0
  const disponivelReal = saldoConfigurado
    ? Math.round((saldoSeguroNum - reserva) * 100) / 100 : 0

  const saldoSeguroAjustado = Math.max(0, disponivelReal)
  const baseLivre = saldoSeguroAjustado

  const disponivelAuto = baseLivre
  const disponivelMes = baseLivre

  const limiteAuto = saldoConfigurado && dias > 0
    ? Math.floor(Math.round(disponivelAuto * 100) / dias) / 100
    : 0

  const limiteManualNum = Number(limiteManual) || 0

  const limiteExibido = ehManual && saldoConfigurado
    ? Math.max(0, limiteManualNum)
    : limiteAuto

  const status = !saldoConfigurado ? null : disponivelReal < 0
    ? { cor: '🔴', texto: 'Saldo insuficiente no período', classe: 'text-white' }
    : disponivelReal === 0
      ? { cor: '🟡', texto: 'Sem saldo livre para gastos', classe: 'text-white' }
      : { cor: '🟢', texto: 'Saldo livre disponível no período', classe: 'text-white' }
  // Estado do orçamento pelo disponível REAL arredondado (evita "Faltam R$ 0,00"
  // por diferença de centavos): < 0 negativo, == 0 equilibrado, > 0 positivo.
  const estadoOrcamento = !saldoConfigurado
    ? null
    : disponivelReal < 0 ? 'negativo'
    : disponivelReal === 0 ? 'equilibrado'
    : 'positivo'
  const orcamentoNegativo = estadoOrcamento === 'negativo'
  const manualAcimaDoRecomendado = ehManual && limiteManualNum > limiteAuto

  return {
    dias, ehManual, reserva, saldoSeguroAjustado, disponivelReal, estadoOrcamento,
    baseLivre, disponivelAuto, disponivelMes, limiteAuto, limiteManualNum,
    limiteExibido, status, orcamentoNegativo, manualAcimaDoRecomendado,
  }
}

// Limite diário + gastos de hoje = o card "Disponível hoje" da Home.
// `hojeData` = Date ao meio-dia de Brasília (hojeDateBrasil); `hoje` = partes.
export function limiteDeHoje({ resumo, perfil, hoje, hojeData, despesasMes = [], comprasCartao = [], cartoes = [] }) {
  const receitaMes = resumo.totalReceitas
  const compromissosMes = receitaMes - resumo.sobraMes
  const modo = perfil?.modo_limite === 'manual' ? 'manual' : 'auto'
  const reservaPercentual = perfil?.reserva_percentual ?? 20
  const limiteHoje = derivarResumoGastar({
    receitaMes, compromissosMes, pct: reservaPercentual, modo,
    limiteManual: perfil?.limite_diario ?? null, hoje: hojeData,
    saldoSeguroHoje: Number(resumo.saldoSeguroHoje) || 0,
    saldoConfigurado: resumo.saldoConfigurado,
    dataProximaReceita: resumo.dataProximaReceita,
  }).limiteExibido
  // Gastos de HOJE à vista: despesas não recorrentes com data de hoje.
  const gastosAvistaHoje = despesasMes.filter(d => d.data === hoje.iso && !d.recorrente).reduce((acc, d) => acc + (Number(d.valor) || 0), 0)
  // Cartão de crédito: só a parcela do mês atual da compra feita hoje.
  const gastosCartaoHoje = comprasCartao.filter(c => c.data_compra === hoje.iso).reduce((acc, c) => {
    const cartao = cartoes.find(ct => ct.id === c.cartao_id)
    if (!cartao) return acc
    const p = parcelaCompraNoMes(c, cartao.dia_fechamento, hoje.ano, hoje.mes)
    return acc + (p ? p.valor : 0)
  }, 0)
  const gastosDeHoje = gastosAvistaHoje + gastosCartaoHoje
  return { receitaMes, compromissosMes, modo, reservaPercentual, limiteHoje, gastosAvistaHoje, gastosCartaoHoje, gastosDeHoje, disponivelHoje: limiteHoje - gastosDeHoje }
}

// Partes de "hoje" no fuso de Brasília para um instante qualquer (servidor).
export function hojeBrasilEm(instante = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instante).map(x => [x.type, x.value]))
  const ano = Number(p.year), mes = Number(p.month), dia = Number(p.day)
  return { ano, mes, dia, iso: `${p.year}-${p.month}-${p.day}`, data: new Date(ano, mes - 1, dia, 12, 0, 0) }
}

// Ponto de entrada do servidor: recebe as tabelas completas do usuário (como
// lidas do banco) e separa nas MESMAS listas que os hooks da Home usam.
export function calcularDisponivelHoje({ receitas = [], despesas = [], parcelamentos = [], cartoes = [], comprasCartao = [], faturasInformadas = [], perfil, instante = new Date() }) {
  const hoje = hojeBrasilEm(instante)
  const { inicio, fim } = inicioFimDoMes(hoje.ano, hoje.mes)
  const noMes = l => l.data >= inicio && l.data <= fim
  const marco = perfil?.saldo_base_data || null
  const precisaAnteriores = perfil?.saldo_base != null && marco && marco < inicio
  const anteriores = precisaAnteriores
    ? { receitas: receitas.filter(l => l.data >= marco && l.data < inicio), despesas: despesas.filter(l => l.data >= marco && l.data < inicio) }
    : { receitas: [], despesas: [] }
  const despesasMes = despesas.filter(noMes)
  const resumo = resumoMesFinanceiro({
    receitasMes: receitas.filter(noMes), receitasRecorrentes: receitas.filter(r => r.recorrente === true),
    despesasMes, despesasRecorrentes: despesas.filter(d => d.recorrente === true),
    anteriores, parcelamentos, cartoes, comprasCartao, faturasInformadas, perfil, hoje,
  })
  const limite = limiteDeHoje({ resumo, perfil, hoje, hojeData: hoje.data, despesasMes, comprasCartao, cartoes })
  return { hoje: hoje.iso, saldoConfigurado: resumo.saldoConfigurado, previsaoFimMes: resumo.previsaoFimMes, ...limite }
}

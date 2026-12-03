import { useEffect, useMemo, useState } from 'react'

import { supabase } from '../lib/supabase'

import { precisaBuscarAnteriores, inicioDoMes } from '../lib/saldoDisponivel'

import { useReceitas, valorReceitaRecorrenteNoMes } from './useReceitas'

import { useDespesas, valorDespesaRecorrenteNoMes, frequenciaDaDespesa } from './useDespesas'

import { useParcelamentos } from './useParcelamentos'

import { useCartoes } from './useCartoes'

import { useComprasCartao } from './useComprasCartao'

import { useFaturasCartao } from './useFaturasCartao'

import { useAuth } from '../contexts/AuthContext'

import { labelMes, hojeISO, partesHojeBrasil } from '../lib/utils'

import { somaPontuaisNoMes } from '../lib/ocorrencias'

import { resumoMesFinanceiro } from '../lib/motorFinanceiro.js'



/**
 * Hook central de projeção financeira.
 *
 * Carrega os dados reais do usuário e entrega ao motor financeiro puro
 * (src/lib/motorFinanceiro.js) — a MESMA regra usada pela notificação da
 * manhã no servidor. Aqui ficam apenas a leitura dos dados e a projeção de
 * 12 meses.
 *
 * Lógica por mês:
 *   receitas  = receitas recorrentes + receitas não-recorrentes do mês
 *   despesas  = despesas recorrentes + despesas não-recorrentes do mês
 *   parcelas  = soma das parcelas ainda ativas naquele mês
 *   saldo     = receitas - despesas - parcelas
 */

export function useProjecao() {

  // Mês/ano no fuso de Brasília para o "mês atual" não virar antes da hora.
  const { ano: anoAtual, mes: mesAtual, dia: diaAtual } = partesHojeBrasil()

  const { receitas, recorrentes: receitasRecorrentesLista, carregando: carregandoR } = useReceitas(mesAtual, anoAtual)

  const { despesas, recorrentes, carregando: carregandoD, criar: criarDespesa, recarregar: recarregarDespesas, anteciparPagamento } = useDespesas(mesAtual, anoAtual)

  // Listas completas (todos os meses): os lançamentos PONTUAIS de meses futuros
  // só existem aqui. Mesma chave de cache da Home e da Projeção.
  const { receitas: todasReceitas, carregando: carregandoTodasR } = useReceitas()

  const { despesas: todasDespesas, carregando: carregandoTodasD } = useDespesas()

  const { parcelamentos, carregando: carregandoP } = useParcelamentos()

  const { cartoes, carregando: carregandoCartoes } = useCartoes()

  const { compras: comprasCartao, carregando: carregandoCompras } = useComprasCartao()

  // Faturas informadas por total (substituem a soma das compras no mês/cartão).
  const { faturas: faturasInformadas, carregando: carregandoFaturas } = useFaturasCartao()

  const { perfil, idEfetivo } = useAuth()

  // Lançamentos entre a data do saldo informado e o início do mês atual (as
  // listas acima só trazem o mês corrente). Só leitura, por usuário (RLS).
  const [anteriores, setAnteriores] = useState({ receitas: [], despesas: [] })

  const marcoSaldo = perfil?.saldo_base_data || null

  const hojeRef = hojeISO()

  useEffect(() => {

    let ativo = true

    if (!idEfetivo || perfil?.saldo_base == null || !precisaBuscarAnteriores(marcoSaldo, hojeRef)) {

      setAnteriores({ receitas: [], despesas: [] })

      return undefined

    }

    // Linhas completas: a frequência é necessária para não tratar uma
    // recorrente como pontual (ela é expandida em ocorrências no motor).
    const ler = tabela => supabase.from(tabela)
      .select('*')
      .eq('usuario_id', idEfetivo)
      .gte('data', marcoSaldo).lt('data', inicioDoMes(hojeRef))

    Promise.all([ler('receitas'), ler('despesas')]).then(([r, d]) => {

      if (!ativo) return

      setAnteriores({ receitas: r.error ? [] : (r.data || []), despesas: d.error ? [] : (d.data || []) })

    }, () => {})

    return () => { ativo = false }

    // receitas/despesas.length: relê após cadastros/importações.
  }, [idEfetivo, perfil?.saldo_base, marcoSaldo, perfil?.saldo_base_atualizado_em, hojeRef, receitas.length, despesas.length])

  // Percentual de reserva de emergência escolhido no Dashboard (padrão 20%).
  const reservaPct = perfil?.reserva_percentual != null

    ? Number(perfil.reserva_percentual)

    : 20

  const carregando = carregandoR || carregandoD || carregandoP || carregandoCartoes || carregandoCompras || carregandoFaturas || carregandoTodasR || carregandoTodasD

  // Soma dos lançamentos pontuais de um mês (fonte: src/lib/ocorrencias.js).
  const pontuaisNoMes = somaPontuaisNoMes

  // ─── Resumo do mês atual: motor financeiro único ───────────────────────────
  const r = useMemo(() => resumoMesFinanceiro({
    receitasMes: receitas, receitasRecorrentes: receitasRecorrentesLista,
    despesasMes: despesas, despesasRecorrentes: recorrentes,
    anteriores, parcelamentos, cartoes, comprasCartao, faturasInformadas, perfil,
    hoje: { ano: anoAtual, mes: mesAtual, dia: diaAtual, iso: hojeRef },
  }), [receitas, receitasRecorrentesLista, despesas, recorrentes, anteriores, parcelamentos, cartoes, comprasCartao, faturasInformadas, perfil, anoAtual, mesAtual, diaAtual, hojeRef])

  const { faturasNoMes, parcelasAvulsasNoMes } = r.calc

  const {
    receitasDoMes, despesasDoMes,
    totalReceitas, totalDespesas, totalParcelas, totalFaturasCartao,
    totalParcelasExibicao, qtdParcelasExibicao,
    totalDespesasFixas, totalDespesasVariaveis, percentualRendaFixa,
    saldoConfigurado, saldoDisponivelAgora, previsaoFimMes, saldoSeguroHoje,
    dataProximaReceita, compromissosFuturosMes, receitasFuturasMes,
  } = r

  const sobraMes = r.sobraMes

  // Projeção dos próximos 12 meses
  const projecao = useMemo(() => {

    if (carregando) return []

    const meses = []

    const hoje = new Date()

    for (let i = 0; i < 12; i++) {

      const data = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1)

      const ano = data.getFullYear()

      const mes = data.getMonth() + 1

      const ehMesAtual = i === 0

      // Receitas do mês:
      //  • Mês atual: total REAL já carregado do mês (totalReceitas).
      //  • Meses futuros: recorrentes projetadas conforme a frequência e o
      //    término + receitas pontuais já cadastradas para aquele mês.
      const receitasMes = ehMesAtual

        ? totalReceitas

        : receitasRecorrentesLista.reduce(

            (acc, rec) => acc + valorReceitaRecorrenteNoMes(rec, ano, mes), 0)

          + pontuaisNoMes(todasReceitas, 'receita', ano, mes)

      // Despesas recorrentes NESTE mês — valor convertido conforme a frequência
      const recorrentesMes = recorrentes

        .reduce((acc, d) => acc + valorDespesaRecorrenteNoMes(d, ano, mes), 0)

      // Mês atual: + despesas pontuais do mês. Meses futuros: pontuais já
      // cadastradas para aquele mês.
      const pontuaisMesAtual = ehMesAtual

        ? despesas.filter(d => frequenciaDaDespesa(d) === 'nao_repete').reduce((acc, d) => acc + Number(d.valor), 0)

        : pontuaisNoMes(todasDespesas, 'despesa', ano, mes)

      const despesasFixas = recorrentesMes + pontuaisMesAtual

      // Parcelas avulsas (SEM cartão) — mesma função do total do mês.
      const parcelasMes = parcelasAvulsasNoMes(ano, mes)

      // Fatura dos cartões neste mês (compromisso do mês, sem duplicar despesas)
      const faturaMesCartao = faturasNoMes(ano, mes)

      const despesasTotais = despesasFixas + parcelasMes + faturaMesCartao

      // saldo = sobra ANTES da reserva (compatível com "Posso Comprar?" e Projeção).
      const saldo = receitasMes - despesasTotais

      // Reserva de emergência prevista do mês: % sobre a RECEITA prevista.
      const reserva = receitasMes > 0 ? receitasMes * (reservaPct / 100) : 0

      // Disponível para gastar = Receita − Compromissos − Reserva
      const disponivel = saldo - reserva

      meses.push({

        mes: labelMes(data),

        ano,

        mesNum: mes,

        receitas: receitasMes,

        despesas: despesasTotais,

        parcelas: parcelasMes,

        faturaCartao: faturaMesCartao,

        saldo,          // sobra antes da reserva (compat.)
        reserva,        // reserva de emergência prevista do mês
        disponivel,     // Receita − Compromissos − Reserva
        ehMesAtual,

      })

    }

    return meses

  }, [carregando, totalReceitas, totalDespesas, totalParcelas, totalFaturasCartao,

      receitasRecorrentesLista, despesas, recorrentes, parcelamentos, cartoes, comprasCartao,

      faturasInformadas, reservaPct, todasReceitas, todasDespesas, faturasNoMes, parcelasAvulsasNoMes])

  return {

    carregando,

    projecao,

    // resumo do mês atual
    resumoMes: {

      receitaTotal: totalReceitas,

      despesaTotal: totalDespesas,

      parcelasTotal: totalParcelas,          // só avulsas — usado nos cálculos de sobra/compromissos
      faturasTotal: totalFaturasCartao,      // fatura de cartões do mês (compromisso)
      sobraPrevista: sobraMes,

      // APENAS EXIBIÇÃO no card "Parcelas do mês" (avulsas + cartão):
      parcelasTotalExibicao: totalParcelasExibicao,

      qtdParcelasExibicao,

      qtdReceitas: receitasDoMes.length,

      qtdDespesas: despesasDoMes.length,

      qtdParcelamentos: parcelamentos.filter(p => p.ativo).length,

      // totais por tipo de despesa
      totalDespesasFixas,

      totalDespesasVariaveis,

      percentualRendaFixa,

      // ─── Saldo atual real ───
      saldoConfigurado,                 // false = usuário ainda não informou o saldo
      saldoDisponivelAgora,             // dinheiro disponível HOJE (sem reserva)
      previsaoFimMes,                   // projeção até o fim do mês (sem reserva)
      saldoSeguroHoje,

      dataProximaReceita,

      compromissosFuturosMes,           // compromissos ainda a pagar neste mês
      receitasFuturasMes,               // entradas previstas até o fim do mês
    },

    // dados brutos para o simulador
    receitas,

    despesas,

    recorrentes,

    parcelamentos,

    // dados brutos de cartão + reserva (para o Horizonte financeiro — fluxo diário)
    cartoes,

    comprasCartao,

    faturasInformadas,

    reservaPct,

    // mês/ano de referência
    mesAtual,

    anoAtual,

    // ações reaproveitáveis (ex: gasto rápido no Dashboard)
    criarDespesa,

    recarregarDespesas,

    // antecipação de pagamento reaproveitada na Home ("Próximos 7 dias").
    anteciparPagamento,

  }

}

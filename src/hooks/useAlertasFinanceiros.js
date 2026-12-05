import { useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useDespesas, frequenciaDaDespesa, despesaRecorrenteAtivaNoMes } from './useDespesas'
import { useCartoes } from './useCartoes'
import { useComprasCartao } from './useComprasCartao'
import { useFaturasCartao } from './useFaturasCartao'
import { useParcelamentos } from './useParcelamentos'
import { useMetas } from './useMetas'
import { useCustoDeVida } from './useCustoDeVida'
import { useInvestimentos } from './useInvestimentos'
import { limiteComprometido } from '../lib/faturaCartao'
import { modoReserva, valorReservaEfetivo } from '../lib/regrasFinanceiras'
import { gerarAlertas, diasEntre } from '../lib/alertasFinanceiros'
import { hojeISO, partesHojeBrasil, dataNoMes, isoLocal } from '../lib/utils'

/**
 * Alertas financeiros. Reúne os dados reais do app e aplica as regras de
 * src/lib/alertasFinanceiros.js (testadas). As fontes são as mesmas das telas
 * de Despesas, Cartões, Metas e Custo de vida, para os números baterem.
 */
export function useAlertasFinanceiros() {
  const { perfil } = useAuth()
  const { despesas } = useDespesas()
  const { cartoes } = useCartoes()
  const { compras } = useComprasCartao()
  const { faturas } = useFaturasCartao()
  const { parcelamentos } = useParcelamentos()
  const { metas } = useMetas()
  const { custoMesAtual, calcularMediaPeriodo } = useCustoDeVida()
  const { investimentos } = useInvestimentos()

  const alertas = useMemo(() => {
    const hoje = hojeISO()
    const { ano, mes } = partesHojeBrasil()

    // Contas dos próximos 7 dias ainda não antecipadas (despesa com data passada já conta como paga).
    const contasProximas = []
    for (const d of despesas || []) {
      if (d.pago_em) continue
      let dataOcorrencia = null
      if (frequenciaDaDespesa(d) === 'nao_repete') {
        dataOcorrencia = String(d.data || '').slice(0, 10)
      } else if (frequenciaDaDespesa(d) === 'mensal') {
        // Próxima ocorrência mensal: mesmo dia do mês (ajustado em meses curtos), neste mês ou no próximo.
        const dia = Number(String(d.data || '').slice(8, 10)) || 1
        for (const delta of [0, 1]) {
          const alvo = dataNoMes(ano, mes - 1 + delta, dia)
          const ativa = despesaRecorrenteAtivaNoMes(d, alvo.getFullYear(), alvo.getMonth() + 1)
          if (ativa && isoLocal(alvo) >= hoje) { dataOcorrencia = isoLocal(alvo); break }
        }
      }
      const dias = dataOcorrencia ? diasEntre(hoje, dataOcorrencia) : null
      if (dias !== null && dias >= 0 && dias <= 7) contasProximas.push({ descricao: d.descricao, data: dataOcorrencia, valor: d.valor })
    }

    const cartoesUso = (cartoes || []).map(c => ({
      id: c.id,
      nome: c.nome,
      limite: Number(c.limite_total) || 0,
      comprometido: limiteComprometido(compras || [], c.dia_fechamento, new Date(`${hoje}T12:00:00`), {
        cartaoId: c.id,
        parcelamentos: parcelamentos || [],
        faturasInformadas: faturas || [],
      }),
    }))

    return gerarAlertas({
      hojeISO: hoje,
      // Mesma reserva e mesma base do card de Metas (sem somar manual + vinculada).
      reservaAtual: valorReservaEfetivo({ modo: modoReserva(perfil), reservaManual: perfil?.reserva_atual, investimentos }),
      custoBaseReserva: custoMesAtual?.temDados ? custoMesAtual.essenciais : 0,
      custoMes: custoMesAtual,
      mediaCusto: calcularMediaPeriodo ? calcularMediaPeriodo(3) : null,
      metas,
      parcelamentos,
      cartoesUso,
      contasProximas,
    })
  }, [despesas, cartoes, compras, faturas, parcelamentos, metas, perfil?.reserva_atual, perfil?.reserva_modo, investimentos, custoMesAtual, calcularMediaPeriodo])

  return {
    alertas,
    total: alertas.length,
    criticos: alertas.filter(a => a.tipo === 'critico').length,
    atencao: alertas.filter(a => a.tipo === 'atencao').length,
  }
}

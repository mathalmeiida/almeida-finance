import { useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useReceitas } from './useReceitas'
import { useDespesas } from './useDespesas'
import { useParcelamentos } from './useParcelamentos'
import { useInvestimentos } from './useInvestimentos'
import { useCustoDeVida } from './useCustoDeVida'
import { calcularSaudeFinanceira } from '../lib/saudeFinanceira'

/**
 * Saúde financeira (0 a 100). Reúne os dados reais; as regras ficam em
 * src/lib/saudeFinanceira.js (testadas). Receita e custo mensal vêm do mesmo
 * motor da tela Custo de vida, para os números baterem entre as telas.
 */
export function useSaudeFinanceira() {
  const { perfil } = useAuth()
  const { receitas } = useReceitas()
  const { despesas } = useDespesas()
  const { parcelamentos } = useParcelamentos()
  const { investimentos } = useInvestimentos()
  const { custoMesAtual, carregando } = useCustoDeVida()

  const resultado = useMemo(() => {
    if (carregando) return null
    const totalDividas = (parcelamentos || [])
      .filter(p => p.ativo)
      .reduce((acc, p) => acc + (Number(p.valorRestante) || 0), 0)
    const totalInvestido = (investimentos || [])
      .reduce((acc, inv) => acc + (Number(inv.valor_atual) || 0), 0)
    return calcularSaudeFinanceira({
      temDados: (receitas || []).length > 0 || (despesas || []).length > 0,
      receitaMensal: custoMesAtual?.renda,
      custoMensal: custoMesAtual?.total,
      reservaAtual: perfil?.reserva_atual,
      totalDividas,
      totalInvestido,
    })
  }, [carregando, receitas, despesas, parcelamentos, investimentos, custoMesAtual, perfil?.reserva_atual])

  return { saudeFinanceira: resultado, carregando }
}

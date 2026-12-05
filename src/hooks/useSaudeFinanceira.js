import { useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useParcelamentos } from './useParcelamentos'
import { useInvestimentos } from './useInvestimentos'
import { useCustoDeVida } from './useCustoDeVida'
import { calcularSaudeFinanceira } from '../lib/saudeFinanceira'
import { IDS_ESSENCIAIS } from '../lib/custoDeVida'
import { modoReserva, valorReservaEfetivo, reservaFoiInformada } from '../lib/regrasFinanceiras'

/**
 * Diagnóstico financeiro (0 a 100) do mês atual. Reúne os dados reais; as
 * regras ficam em src/lib/saudeFinanceira.js (testadas). Renda, custo e
 * despesas essenciais vêm do mesmo motor da tela Custo de vida; a reserva usa
 * a mesma fonte do card de Metas. Usado no Custo de vida e na Consultoria.
 */
export function useSaudeFinanceira() {
  const { perfil } = useAuth()
  const { parcelamentos, totalMesAtual, carregando: cParc } = useParcelamentos()
  const { investimentos, carregando: cInv } = useInvestimentos()
  const { custoMesAtual, carregando: cCusto } = useCustoDeVida()
  const carregando = cParc || cInv || cCusto

  const resultado = useMemo(() => {
    if (carregando) return null
    const modo = modoReserva(perfil)
    const reserva = valorReservaEfetivo({ modo, reservaManual: perfil?.reserva_atual, investimentos })
    const patrimonio = (investimentos || []).reduce((s, i) => s + (Number(i.valor_atual) || 0), 0)
    // No modo vinculado, a parte destinada à reserva já conta na reserva.
    const foraDaReserva = modo === 'vinculada' ? Math.max(0, patrimonio - reserva) : patrimonio
    const maiorNaoEssencial = (custoMesAtual?.categorias || [])
      .filter(c => !IDS_ESSENCIAIS.has(c.id) && c.total > 0)
      .sort((a, b) => b.total - a.total)[0] || null
    return calcularSaudeFinanceira({
      receitaMensal: custoMesAtual?.renda,
      custoMensal: custoMesAtual?.total,
      custoEssencial: custoMesAtual?.essenciais,
      maiorNaoEssencial,
      reserva: { valor: reserva, informada: reservaFoiInformada(perfil) },
      parcelamentos: {
        ativos: (parcelamentos || []).filter(p => p.ativo).length,
        parcelaMensal: totalMesAtual,
      },
      investimentos: { cadastrados: (investimentos || []).length, valorForaDaReserva: foraDaReserva },
    })
  }, [carregando, perfil, parcelamentos, totalMesAtual, investimentos, custoMesAtual])

  return { saudeFinanceira: resultado, carregando }
}

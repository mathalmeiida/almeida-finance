import { useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useMetas } from './useMetas'
import { useMetaInvestimentos } from './useMetaInvestimentos'
import { useInvestimentos } from './useInvestimentos'
import { useCustoDeVida } from './useCustoDeVida'
import { resumirPlano } from '../lib/progressoPlano'
import { hojeISO } from '../lib/utils'

/**
 * Dados reais do app para medir os objetivos do plano (mesmas fontes da Home,
 * Metas, Investimentos e Custo de vida). No modo consultoria os hooks já leem
 * os dados do cliente visualizado (com autorização dele).
 */
export function useProgressoPlano(objetivos) {
  const { perfil } = useAuth()
  const { metas, carregando: cMetas } = useMetas()
  const inv = useMetaInvestimentos()
  const { investimentos, carregando: cInv } = useInvestimentos()
  const { custoMesAtual, carregando: cCusto } = useCustoDeVida()

  const dados = useMemo(() => ({
    hoje: hojeISO(),
    reservaAtual: perfil?.reserva_atual,
    metaReserva: perfil?.meta_reserva,
    metas: metas || [],
    vinculadoMeta: id => (typeof inv.totalVinculadoMeta === 'function' ? inv.totalVinculadoMeta(id) : 0),
    totalInvestido: (investimentos || []).reduce((s, i) => s + (Number(i.valor_atual) || 0), 0),
    rendaMes: custoMesAtual?.renda,
    gastosMes: custoMesAtual?.total,
    gastosPorCategoria: Object.fromEntries((custoMesAtual?.categorias || []).map(c => [c.id, c.total])),
  }), [perfil?.reserva_atual, perfil?.meta_reserva, metas, inv.vinculos, investimentos, custoMesAtual]) // eslint-disable-line react-hooks/exhaustive-deps

  const resumo = useMemo(() => resumirPlano(objetivos || [], dados), [objetivos, dados])
  return { resumo, dados, carregando: cMetas || cInv || cCusto }
}

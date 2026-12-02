import { useMemo } from 'react'
import { useProjecao } from './useProjecao'
import { useAuth } from '../contexts/AuthContext'
import { calcularAnaliseCompra } from '../lib/analiseCompra'

/**
 * Hook auxiliar: análise abrangente para "Posso comprar?".
 * Usa os números do motor financeiro (mesmos da Home). Regras em src/lib/analiseCompra.js.
 */
export function useAnaliseCompra(valorCompra, opcaoPagamento = 'avista', numeroParcelas = 1) {
  const { resumoMes } = useProjecao()
  const { perfil } = useAuth()
  const reservaAtual = perfil?.reserva_atual
  return useMemo(
    () => calcularAnaliseCompra({ valorCompra, opcaoPagamento, numeroParcelas, resumoMes, reservaAtual }),
    [valorCompra, opcaoPagamento, numeroParcelas, resumoMes, reservaAtual]
  )
}

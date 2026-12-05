import { useAuth } from '../contexts/AuthContext'
import { useInvestimentos } from './useInvestimentos'
import { modoReserva, valorReservaEfetivo } from '../lib/regrasFinanceiras'

/**
 * Valor efetivo da reserva de emergência para os simuladores (Posso comprar,
 * Financiamento, Consórcio, Automóvel e E se). Mesma regra da Home, de Metas e
 * da Saúde financeira: valor informado OU investimentos vinculados, nunca a soma.
 * Só informa o valor; nenhum simulador desconta a reserva do disponível.
 */
export function useReservaEfetiva() {
  const { perfil } = useAuth()
  const { investimentos } = useInvestimentos()
  return valorReservaEfetivo({ modo: modoReserva(perfil), reservaManual: perfil?.reserva_atual, investimentos })
}

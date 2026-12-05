import { useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useCustoDeVida } from './useCustoDeVida'
import {
  modoReserva, valorReservaEfetivo, reservaFoiInformada, diagnosticoReserva,
} from '../lib/regrasFinanceiras'

/**
 * Reserva de emergência com uma única fonte de valor (manual OU investimentos
 * vinculados) e metas calculadas sobre as despesas essenciais do Custo de vida.
 * Recebe a lista de investimentos da própria tela, para que uma alteração de
 * vínculo apareça na hora em todos os cards da página.
 *
 * Não altera nada do "Quanto posso gastar hoje": o valor guardado é patrimônio
 * e nunca é somado nem descontado do disponível para gastar.
 */
export function useReservaEmergencia(investimentos = []) {
  const { perfil, atualizarPreferenciasLimite, somenteLeitura } = useAuth()
  const { custoMesAtual, carregando } = useCustoDeVida()

  const modo = modoReserva(perfil)
  // Colunas opcionais: só grava o que existe no perfil (ambientes sem a migration não quebram).
  const temColunaModo = !!perfil && Object.prototype.hasOwnProperty.call(perfil, 'reserva_modo')
  const temColunaConfigurada = !!perfil && Object.prototype.hasOwnProperty.call(perfil, 'reserva_configurada')

  const valor = valorReservaEfetivo({ modo, reservaManual: perfil?.reserva_atual, investimentos })
  const informada = reservaFoiInformada(perfil)
  const vinculados = useMemo(
    () => (investimentos || []).filter(i => Number(i.reserva_valor) > 0),
    [investimentos]
  )

  const situacao = useMemo(() => diagnosticoReserva({
    reservaAtual: valor,
    informada,
    custoEssencial: custoMesAtual?.essenciais,
    sobraMensal: custoMesAtual?.saldoAposCusto,
  }), [valor, informada, custoMesAtual?.essenciais, custoMesAtual?.saldoAposCusto])

  async function salvarManual(novoValor) {
    const campos = { reserva_atual: Math.max(0, Number(novoValor) || 0) }
    if (temColunaConfigurada) campos.reserva_configurada = true
    if (temColunaModo) campos.reserva_modo = 'manual'
    return atualizarPreferenciasLimite(campos)
  }

  // Passa a usar os investimentos vinculados. perfis.reserva_atual é preservado
  // (não é apagado) e volta a valer se o usuário escolher "valor informado".
  async function usarVinculados() {
    if (!temColunaModo) throw new Error('Vincular investimentos à reserva ainda não está disponível neste ambiente.')
    const campos = { reserva_modo: 'vinculada' }
    if (temColunaConfigurada) campos.reserva_configurada = true
    return atualizarPreferenciasLimite(campos)
  }

  return {
    carregando, modo, valor, informada, vinculados, situacao,
    reservaManual: Math.max(0, Number(perfil?.reserva_atual) || 0),
    podeVincular: temColunaModo, somenteLeitura: !!somenteLeitura,
    salvarManual, usarVinculados,
  }
}

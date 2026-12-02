import { useMemo, useEffect, useRef } from 'react'
import { useDespesas } from './useDespesas'
import { useReceitas } from './useReceitas'
import { useCartoes } from './useCartoes'
import { useComprasCartao } from './useComprasCartao'
import { useFaturasCartao } from './useFaturasCartao'
import { useParcelamentos } from './useParcelamentos'
import { usePagamentosFatura } from './usePagamentosFatura'
import { hojeISO } from '../lib/utils'
import { ouvirDadosAlterados } from '../lib/eventosDados.js'
import {
  prepararCustoDeVida,
  mediaPeriodo,
  historico,
  chaveMes,
  mesDaChave,
  mapearCategoria,
} from '../lib/custoDeVida.js'

export { mapearCategoria }

// Quais fontes precisam ser relidas quando outra tela grava em uma tabela.
// pagamentos_fatura: a trigger do banco atualiza a fatura e cria/remove a
// despesa vinculada ao pagamento.
const FONTES_POR_ORIGEM = {
  despesas: ['despesas'],
  receitas: ['receitas'],
  cartoes: ['cartoes'],
  compras_cartao: ['compras'],
  faturas_cartao: ['faturas'],
  parcelamentos: ['parcelamentos'],
  pagamentos_fatura: ['pagamentos', 'faturas', 'despesas'],
}
const TODAS_AS_FONTES = ['despesas', 'receitas', 'cartoes', 'compras', 'faturas', 'parcelamentos', 'pagamentos']

/**
 * Custo de Vida de um mês, só com dados reais já cadastrados.
 * O cálculo fica em src/lib/custoDeVida.js (testado em tests/custo-de-vida.test.mjs);
 * este hook só carrega os dados e mantém tudo atualizado.
 */
export function useCustoDeVida(ano, mes) {
  // "Hoje" no fuso de Brasília (mesma fonte de Home e projeção).
  const hoje = hojeISO()
  const anoAtual = Number(hoje.slice(0, 4))
  const mesAtual = Number(hoje.slice(5, 7))

  const anoRef = Number(ano) || anoAtual
  const mesRef = Number(mes) || mesAtual

  const fontes = {
    despesas: useDespesas(),
    receitas: useReceitas(),
    cartoes: useCartoes(),
    compras: useComprasCartao(),
    faturas: useFaturasCartao(),
    parcelamentos: useParcelamentos(),
    pagamentos: usePagamentosFatura(),
  }

  // Referência estável às funções de recarga (mudam a cada render).
  const fontesRef = useRef(fontes)
  fontesRef.current = fontes

  // Atualização automática: quando qualquer tela grava, relê as fontes
  // afetadas. Ao voltar para a aba, relê tudo (alterações em outro aparelho).
  useEffect(() => {
    function reler(nomes) {
      for (const nome of nomes) {
        const recarregar = fontesRef.current[nome]?.recarregar
        if (typeof recarregar === 'function') {
          Promise.resolve(recarregar()).catch(() => {})
        }
      }
    }
    const pararDeOuvir = ouvirDadosAlterados(origem => {
      reler(FONTES_POR_ORIGEM[origem] || TODAS_AS_FONTES)
    })
    function aoVoltar() {
      if (document.visibilityState === 'visible') reler(TODAS_AS_FONTES)
    }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      pararDeOuvir()
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [])

  const carregando = Object.values(fontes).some(f => f.carregando)

  // pagamentos_fatura é opcional para o cálculo: sem ele, as despesas de
  // pagamento ainda são excluídas pela descrição. Não bloqueia a tela.
  const erro = ['despesas', 'receitas', 'cartoes', 'compras', 'faturas', 'parcelamentos']
    .map(nome => fontes[nome].erro)
    .find(Boolean) || null

  // Despesas geradas automaticamente por pagamentos de fatura (trigger do
  // banco). Identificadas pelo vínculo, não pela descrição, que pode ser livre.
  const pagamentos = fontes.pagamentos.pagamentos
  const idsDespesaPagamentoFatura = useMemo(
    () => new Set(
      (Array.isArray(pagamentos) ? pagamentos : [])
        .map(p => p.despesa_id)
        .filter(Boolean)
        .map(String)
    ),
    [pagamentos]
  )

  const despesas = fontes.despesas.despesas
  const receitas = fontes.receitas.receitas
  const cartoes = fontes.cartoes.cartoes
  const compras = fontes.compras.compras
  const faturas = fontes.faturas.faturas
  const parcelamentos = fontes.parcelamentos.parcelamentos

  const motor = useMemo(
    () => prepararCustoDeVida(
      { despesas, receitas, cartoes, compras, faturas, parcelamentos, idsDespesaPagamentoFatura },
      { hoje }
    ),
    [despesas, receitas, cartoes, compras, faturas, parcelamentos, idsDespesaPagamentoFatura, hoje]
  )

  const calcularCustoMes = motor.calcularMes

  const custoMesAtual = useMemo(
    () => calcularCustoMes(anoRef, mesRef),
    [calcularCustoMes, anoRef, mesRef]
  )

  const calcularMediaPeriodo = useMemo(
    () => (mesesAtras = 3) => mediaPeriodo(calcularCustoMes, anoRef, mesRef, motor.chaveAtual, mesesAtras),
    [calcularCustoMes, anoRef, mesRef, motor.chaveAtual]
  )

  const calcularHistorico = useMemo(
    () => (numeroMeses = 12) => historico(calcularCustoMes, anoRef, mesRef, motor.chaveAtual, numeroMeses),
    [calcularCustoMes, anoRef, mesRef, motor.chaveAtual]
  )

  const historicoMeses = useMemo(() => calcularHistorico(12), [calcularHistorico])

  // Mês atual e os próximos 12, com os compromissos já cadastrados.
  const projecaoMeses = useMemo(() => {
    return Array.from({ length: 13 }, (_, i) => {
      const { ano: a, mes: m } = mesDaChave(chaveMes(anoAtual, mesAtual) + i)
      return {
        ...calcularCustoMes(a, m),
        label: new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
      }
    })
  }, [calcularCustoMes, anoAtual, mesAtual])

  return {
    custoMesAtual,
    porCategoria: custoMesAtual?.categorias || [],
    historicoMeses,
    projecaoMeses,
    carregando,
    erro,
    calcularCustoMes,
    calcularMediaPeriodo,
    calcularHistorico,
    temDados: custoMesAtual?.temDados || false
  }
}

// Ajuste centralizado de datas para próximo dia útil
// Aplica-se a receitas e despesas previstas (não Pix) quando caem em finais de semana ou feriados
// Preserva: vencimentos originais, transações realizadas (pago_em), datas alteradas manualmente

import { ehDiaUtil, proximoDiaUtil } from './calendarioBancario.js'

/**
 * Ajusta data para próximo dia útil se necessário
 * @param {string} dataISO - Data no formato YYYY-MM-DD
 * @param {Object} opcoes - Opções de ajuste
 * @param {boolean} opcoes.ehPix - Se true, não ajusta (Pix funciona 24/7)
 * @param {boolean} opcoes.jaRealizado - Se true, não ajusta (preserva data efetiva)
 * @param {boolean} opcoes.alteradoManualmente - Se true, não ajusta (respeita escolha do usuário)
 * @returns {string} Data ajustada ou original no formato YYYY-MM-DD
 */
export function ajustarParaDiaUtil(dataISO, opcoes = {}) {
  const { ehPix = false, jaRealizado = false, alteradoManualmente = false } = opcoes
  
  // Não ajusta Pix, datas realizadas ou alteradas manualmente
  if (ehPix || jaRealizado || alteradoManualmente) {
    return dataISO
  }
  
  // Se já é dia útil, retorna a data original
  if (ehDiaUtil(dataISO)) {
    return dataISO
  }
  
  // Avança para o próximo dia útil
  return proximoDiaUtil(dataISO)
}

/**
 * Verifica se uma receita ou despesa deve ter data ajustada
 * @param {Object} lancamento - Lançamento (receita ou despesa)
 * @returns {boolean} true se deve ajustar a data
 */
export function deveAjustarData(lancamento) {
  // Já foi pago/recebido? Preserva data efetiva
  if (lancamento.pago_em || lancamento.recebido_em) {
    return false
  }
  
  // Foi alterado manualmente? Preserva escolha do usuário
  if (lancamento.data_manual || lancamento.ajustado_manualmente) {
    return false
  }
  
  // É Pix? Não ajusta (funciona 24/7)
  const formaPagamento = String(lancamento.forma_pagamento || '').toLowerCase()
  if (formaPagamento === 'pix') {
    return false
  }
  
  // Deve ajustar
  return true
}

/**
 * Ajusta datas de uma lista de lançamentos
 * @param {Array} lancamentos - Lista de receitas ou despesas
 * @returns {Array} Lista com datas ajustadas
 */
export function ajustarDatasLancamentos(lancamentos) {
  if (!Array.isArray(lancamentos)) return []
  
  return lancamentos.map(lanc => {
    if (!deveAjustarData(lanc)) {
      return lanc
    }
    
    const dataAjustada = ajustarParaDiaUtil(lanc.data, {
      ehPix: String(lanc.forma_pagamento || '').toLowerCase() === 'pix',
      jaRealizado: !!(lanc.pago_em || lanc.recebido_em),
      alteradoManualmente: !!(lanc.data_manual || lanc.ajustado_manualmente)
    })
    
    // Retorna com a data ajustada e marca o campo original para referência
    return {
      ...lanc,
      data: dataAjustada,
      data_original: lanc.data_original || lanc.data
    }
  })
}

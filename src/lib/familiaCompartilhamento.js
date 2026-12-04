// Almeida Família — regras puras do compartilhamento com o Almeida Pessoal.
// Lançamentos pagos por integrantes (origem pessoal) contam no custo de vida, nos
// totais do mês e no calendário, mas não movem o caixa da família: o dinheiro sai
// da conta pessoal, não da conta familiar. Cada item pessoal entra uma única vez
// por grupo; compras parceladas entram uma linha por parcela, no vencimento da fatura.
import { competenciaCompra, parcelaCompraNoMes } from './faturaCartao.js'
import { vencimentoEfetivo } from './calendarioBancario.js'

export const ROTULO_ORIGEM = { despesa: 'Despesa pessoal', receita: 'Receita pessoal', compra_cartao: 'Compra no cartão pessoal' }
export const lancamentosDeCaixa = (lancamentos = []) => lancamentos.filter(l => !l.origem_tipo)
export const chaveOrigem = (tipo, id) => `${tipo}:${id}`

// Uma entrada por item pessoal (as parcelas de uma compra contam como um único item compartilhado).
export function mapaCompartilhados(lancamentos = [], uid) {
  const m = new Map()
  for (const l of lancamentos) if (l.origem_tipo && l.criado_por === uid) m.set(chaveOrigem(l.origem_tipo, l.origem_id), l)
  return m
}
export function pagoPor(l, membros = []) {
  if (!l?.origem_tipo) return null
  const m = membros.find(x => x.user_id === l.criado_por)
  return (m?.user?.nome_completo || '').split(' ')[0] || 'Integrante'
}

const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

// Parcelas de uma compra no cartão pessoal, no vencimento da fatura em que cada
// uma cai (mesmas regras de fechamento e vencimento efetivo da Home pessoal).
export function parcelasParaCompartilhar(compra, cartao) {
  const diaFech = Number(cartao?.dia_fechamento) || 1, diaVenc = Number(cartao?.dia_vencimento) || 1
  const inicio = competenciaCompra(compra, diaFech)
  const n = Math.max(1, Math.floor(Number(compra.numero_parcelas) || 1))
  const parcelas = []
  for (let i = 0; i < n; i++) {
    const comp = new Date(inicio.ano, inicio.mes - 1 + i, 1)
    const ano = comp.getFullYear(), mes = comp.getMonth() + 1
    const p = parcelaCompraNoMes(compra, diaFech, ano, mes)
    // Vencimento antes do fechamento no calendário: a fatura vence no mês seguinte à competência.
    const venc = diaVenc < diaFech ? new Date(ano, mes, 1) : comp
    const ef = vencimentoEfetivo(venc.getFullYear(), venc.getMonth() + 1, diaVenc)
    parcelas.push({ parcela: i + 1, vencimento: iso(ef.ano, ef.mes, ef.dia), valor_centavos: Math.round((p?.valor || 0) * 100), competencia: `${ano}-${String(mes).padStart(2, '0')}` })
  }
  return parcelas
}

// Itens compartilhados na data efetiva (vencimento da parcela ou data do item).
// Despesa e receita pessoais: futuros ficam "previstos", os demais "realizados".
// Parcela de cartão: chegar ao vencimento não quita. Ela segue prevista (ou vencida)
// até o banco confirmar o pagamento da fatura pessoal (situacao = 'realizado').
export function normalizarCompartilhados(lancamentos = [], hoje) {
  return lancamentos.filter(l => l.origem_tipo).map(l => {
    const efetiva = l.vencimento || l.data
    if (l.origem_tipo === 'compra_cartao') {
      const paga = l.situacao === 'realizado'
      return { ...l, data: efetiva, vencimento: paga ? null : efetiva, situacao: paga ? 'realizado' : 'previsto', valor_realizado_centavos: 0 }
    }
    const futuro = efetiva > hoje
    return { ...l, data: efetiva, vencimento: futuro ? efetiva : null, situacao: futuro ? 'previsto' : 'realizado', valor_realizado_centavos: 0 }
  })
}

// Texto de quem pagou / vai pagar, conforme a situação confirmada.
export function rotuloSituacaoCompartilhada(l, hoje, quem) {
  if (l.situacao === 'realizado') return `${quem} pagou`
  return l.data < hoje ? `${quem} • vencida` : `${quem} • a pagar`
}

// Compromissos em aberto pagos por integrantes, por mês (fora do caixa da família).
// Parcelas vencidas e não pagas continuam no mês atual até a confirmação do pagamento.
export function foraCaixaPorMes(compartilhados = [], hoje, meses = 6) {
  const [a, m] = hoje.split('-').map(Number)
  const chaves = Array.from({ length: meses }, (_, i) => { const d = new Date(a, m - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  return chaves.map(mes => {
    const itens = compartilhados.filter(l => l.situacao === 'previsto' && String((l.data < hoje ? hoje : l.data)).slice(0, 7) === mes)
    return { mes, qtd: itens.length, despesas: itens.filter(l => l.tipo === 'despesa').reduce((s, l) => s + l.valor_centavos, 0), receitas: itens.filter(l => l.tipo === 'receita').reduce((s, l) => s + l.valor_centavos, 0) }
  })
}

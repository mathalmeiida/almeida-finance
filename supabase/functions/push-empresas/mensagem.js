// Texto da notificação diária do Almeida Empresas (puro, testável no Node).
// resumo vem de af_push_empresa_reservar (calculado no banco no momento do envio).
const reais = c => (Math.round(Number(c) || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

export function montarNotificacaoEmpresa({ empresaNome, primeiroNome, empresaId, resumo = {} } = {}) {
  const r = Object.fromEntries(['pagar_qtd', 'pagar_centavos', 'receber_qtd', 'receber_centavos', 'atrasadas_pagar_qtd', 'atrasadas_pagar_centavos', 'atrasadas_receber_qtd', 'atrasadas_receber_centavos', 'antecedencia_dias'].map(k => [k, Number(resumo[k]) || 0]))
  const quando = r.antecedencia_dias === 0 ? 'hoje' : r.antecedencia_dias === 1 ? 'até amanhã' : `nos próximos ${r.antecedencia_dias} dias`
  const partes = []
  if (r.atrasadas_pagar_qtd) partes.push(`${qtd(r.atrasadas_pagar_qtd, 'conta atrasada', 'contas atrasadas')} (${reais(r.atrasadas_pagar_centavos)})`)
  if (r.pagar_qtd) partes.push(`pagar ${reais(r.pagar_centavos)} ${quando}`)
  if (r.receber_qtd) partes.push(`receber ${reais(r.receber_centavos)} ${quando}`)
  if (r.atrasadas_receber_qtd) partes.push(`${qtd(r.atrasadas_receber_qtd, 'cliente para cobrar', 'cobranças pendentes')} (${reais(r.atrasadas_receber_centavos)})`)
  if (!partes.length) return null
  const nome = String(empresaNome || 'sua empresa').slice(0, 40)
  const titulo = r.atrasadas_pagar_qtd ? `${nome}: contas atrasadas` : `${nome}: agenda financeira`
  const texto = `${primeiroNome ? primeiroNome + ', ' : ''}${partes.join('; ')}.`
  const url = r.atrasadas_pagar_qtd ? '/empresas/financeiro?aba=lancamentos&status=atrasado&tipo=despesa'
    : r.pagar_qtd || r.receber_qtd ? '/empresas/financeiro?aba=contas' : '/empresas?modulo=cobrancas'
  return { title: titulo, body: texto.charAt(0).toUpperCase() + texto.slice(1), url, tag: `af-empresa-${empresaId || 'x'}`, data: { url, empresaId } }
}

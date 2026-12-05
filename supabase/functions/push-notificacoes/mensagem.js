// Texto das notificações diárias (puro; usado pela Edge Function e pelos testes).
// Valores só aparecem quando o limite foi calculado pelo app para a data local
// de hoje (mesma lógica da Home). Sem cálculo válido, não exibe valores.
const moeda = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(c / 100).replace(/\u00a0/g, ' ')

export function montarNotificacao({ periodo, primeiroNome, limiteCentavos, estado }) {
  const nome = String(primeiroNome || '').trim().split(/\s+/)[0].slice(0, 40)
  if (periodo === 'noite') {
    return {
      title: nome ? `Boa noite, ${nome}! 🌙` : 'Boa noite! 🌙',
      body: 'Já registrou seus gastos de hoje? Atualize suas finanças e planeje melhor o amanhã.',
      url: '/registrar', tag: 'af-diario-noite',
    }
  }
  const title = nome ? `Bom dia, ${nome}! ☀️` : 'Bom dia! ☀️'
  const valor = Number(limiteCentavos)
  const valido = Number.isSafeInteger(valor) && valor >= 0 && ['positivo', 'zerado', 'negativo'].includes(estado)
  let body
  if (!valido) body = 'Abra o Almeida Finance para ver quanto você pode gastar hoje.'
  else if (estado === 'negativo') body = 'Atenção aos próximos compromissos. Evite novos gastos hoje.'
  else if (estado === 'zerado' || valor === 0) body = 'Seu limite disponível hoje é R$ 0,00. Priorize a economia.'
  else body = `Você pode gastar ${moeda(valor)} hoje.`
  return { title, body, url: '/', tag: 'af-diario-manha' }
}

// Aviso de vencimento do período experimental (7, 3 e 1 dia). Mesma tag para
// os três: o aviso mais recente substitui o anterior na bandeja.
export function montarAvisoTeste({ marco, primeiroNome }) {
  const nome = String(primeiroNome || '').trim().split(/\s+/)[0].slice(0, 40)
  const m = Number(marco)
  if (![7, 3, 1].includes(m)) return null
  const quando = m === 1 ? 'termina amanhã' : `termina em ${m} dias`
  return {
    title: nome ? `${nome}, seu acesso completo ${quando}` : `Seu acesso completo ${quando}`,
    body: 'Seus dados continuam guardados. Veja os planos para manter Família, Empresas e os recursos completos.',
    url: '/configuracoes', tag: 'af-periodo-experimental',
  }
}

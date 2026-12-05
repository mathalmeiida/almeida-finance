// Conteúdo do push da Consultoria (puro; usado pela Edge Function e pelos testes).
const ROTAS = new Set(['/consultoria/agendar', '/planos/meu', '/admin/agenda'])

export function montarPushConsultoria({ titulo, mensagem, rota, tipo }) {
  const limpar = (t, max) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, max)
  return {
    title: limpar(titulo, 80) || 'Almeida Consultoria',
    body: limpar(mensagem, 180),
    url: ROTAS.has(rota) ? rota : '/consultoria/agendar',
    tag: `af-consultoria-${limpar(tipo, 40) || 'aviso'}`,
  }
}

// Mesmos provedores aceitos pelo push diário.
export function endpointSeguro(s) {
  try {
    const u = new URL(s.endpoint)
    const host = u.hostname
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      (host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' || host === 'web.push.apple.com' || host.endsWith('.push.apple.com')) &&
      typeof s.keys?.p256dh === 'string' && typeof s.keys?.auth === 'string'
  } catch { return false }
}

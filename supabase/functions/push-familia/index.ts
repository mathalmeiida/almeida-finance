// Almeida Família — envio dos avisos da família (fila af_familia_notif_fila).
// Chamada pelo pg_cron (af_familia_push_disparar) com o mesmo segredo de push-notificacoes.
// Quem recebe, quando e com qual texto é decidido no banco (af_familia_notif_reservar):
// preferências individuais, horário de silêncio no fuso do usuário e sem valores no texto.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'
import { timingSafeEqual } from 'node:crypto'

const encoder = new TextEncoder()
function autorizado(req: Request) {
  const esperado = Deno.env.get('AF_PUSH_CRON_SECRET') || '', recebido = req.headers.get('x-af-cron') || ''
  const a = encoder.encode(esperado), b = encoder.encode(recebido)
  return a.length >= 32 && a.length === b.length && timingSafeEqual(a, b)
}
// Somente serviços de push conhecidos (evita SSRF por endpoint forjado).
function endpointSeguro(s: any) {
  try {
    const u = new URL(s.endpoint)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      (u.hostname === 'fcm.googleapis.com' || u.hostname === 'updates.push.services.mozilla.com' || u.hostname === 'web.push.apple.com' || u.hostname.endsWith('.push.apple.com')) &&
      typeof s.keys?.p256dh === 'string' && typeof s.keys?.auth === 'string'
  } catch { return false }
}

Deno.serve(async req => {
  if (req.method !== 'POST' || !autorizado(req)) return new Response('Não autorizado', { status: 401 })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  try {
    const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY'), subject = Deno.env.get('VAPID_SUBJECT')
    if (!pub || !priv || !subject) throw new Error('Configuração VAPID incompleta')
    webpush.setVapidDetails(subject, pub, priv)
    const { data, error } = await db.rpc('af_familia_notif_reservar', { p_limite: 200 })
    if (error) throw error
    const rows = data || []
    let enviados = 0, falhas = 0
    for (let i = 0; i < rows.length; i += 10) await Promise.all(rows.slice(i, i + 10).map(async (r: any) => {
      let status = 'falha'
      try {
        if (!endpointSeguro(r.subscription)) { status = 'cancelado'; return }
        // Mesmo formato de push-notificacoes/mensagem.js, lido por public/sw.js.
        const payload = { title: r.titulo, body: r.corpo, url: '/familia/inicio', tag: `af-familia-${r.tipo}` }
        await webpush.sendNotification(r.subscription, JSON.stringify(payload), { TTL: 3600, urgency: 'normal', timeout: 8000 })
        status = 'aceito'; enviados++
      } catch (e: any) {
        falhas++
        if ([404, 410].includes(e?.statusCode)) { status = 'expirado'; await db.from('push_subscriptions').update({ ativo: false }).eq('id', r.sub_id) }
      } finally { await db.rpc('af_familia_notif_concluir', { p_id: r.id, p_status: status }) }
    }))
    return Response.json({ reservados: rows.length, enviados, falhas })
  } catch { return Response.json({ erro: 'Falha no processamento. Confira configuração e migrations.' }, { status: 500 }) }
})

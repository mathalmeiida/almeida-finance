// Edge Function: envia por push as notificações da Almeida Consultoria
// (confirmações, lembretes de 24h/15min, sala aberta, plano publicado).
// Chamada pelo pg_cron (202612070102) com o cabeçalho x-af-cron.
// Deploy: supabase functions deploy push-consultoria --no-verify-jwt
// Segredos: AF_PUSH_CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// (os mesmos do push diário). A notificação dentro do app não depende do push.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'
import { timingSafeEqual } from 'node:crypto'
import { montarPushConsultoria, endpointSeguro } from './mensagem.js'

const encoder = new TextEncoder()
function autorizado(req: Request) {
  const esperado = Deno.env.get('AF_PUSH_CRON_SECRET') || '', recebido = req.headers.get('x-af-cron') || ''
  const a = encoder.encode(esperado), b = encoder.encode(recebido)
  return a.length >= 32 && a.length === b.length && timingSafeEqual(a, b)
}

Deno.serve(async req => {
  if (req.method !== 'POST' || !autorizado(req)) return new Response('Não autorizado', { status: 401 })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  try {
    const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY'), subject = Deno.env.get('VAPID_SUBJECT')
    if (!pub || !priv || !subject) throw new Error('vapid')
    webpush.setVapidDetails(subject, pub, priv)

    const { data: fila, error } = await db.rpc('af_cons_push_reservar', { p_limite: 200 })
    if (error) throw error
    const itens = (fila || []) as Array<{ notificacao_id: string, usuario_id: string, titulo: string, mensagem: string, rota: string, tipo: string }>
    if (!itens.length) return Response.json({ reservados: 0, enviados: 0 })

    const usuarios = [...new Set(itens.map(i => i.usuario_id))]
    const { data: subs, error: e2 } = await db.from('push_subscriptions')
      .select('id, usuario_id, subscription').in('usuario_id', usuarios).eq('ativo', true)
    if (e2) throw e2

    let enviados = 0, falhas = 0
    for (const item of itens) {
      const payload = JSON.stringify(montarPushConsultoria(item))
      for (const s of (subs || []).filter(x => x.usuario_id === item.usuario_id)) {
        if (!endpointSeguro(s.subscription)) continue
        try {
          await webpush.sendNotification(s.subscription, payload, { TTL: 3600, urgency: 'high', timeout: 8000 })
          enviados++
        } catch (e: any) {
          falhas++
          if ([404, 410].includes(e?.statusCode)) await db.from('push_subscriptions').update({ ativo: false }).eq('id', s.id)
        }
      }
    }
    return Response.json({ reservados: itens.length, enviados, falhas })
  } catch {
    return Response.json({ erro: 'Falha no processamento. Confira configuração e migrations.' }, { status: 500 })
  }
})

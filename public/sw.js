// ============================================================
// Almeida Finance — Service Worker
// Gerencia push notifications no background (Pessoal, Família, Empresas,
// Consultoria e avisos comerciais). NÃO faz cache de assets: o Vite/Vercel
// gerencia isso via content-hash. Apenas garante que o SW antigo seja substituído.
//
// Quem recebe, quando (horário de silêncio, preferências) e com qual texto é
// decidido no servidor, por cada Edge Function. Aqui só há a última barreira:
//   • só exibe tags conhecidas (payload desconhecido é descartado);
//   • limita título e texto e remove marcação;
//   • só navega para rotas conhecidas de cada módulo (nunca URL externa).
// A mesma tag substitui o aviso anterior (sem duplicar na bandeja).
// ============================================================

const SW_VERSION  = 'v10'
const APP_NAME    = 'Almeida Finance'
const APP_ICON    = '/branding/icon-192.png'
const APP_URL     = self.location.origin

// Módulos: padrão da tag, rota inicial e rotas aceitas no clique.
// A rota decide o ambiente ao abrir (ambienteDaRota em AmbienteContext.jsx):
// "/" e rotas pessoais → Pessoal; /familia/inicio → Família; /empresas → Empresas.
const MODULOS = [
  { id: 'pessoal', tag: /^af-diario-(manha|noite)$/, inicio: '/', rotas: ['/', '/registrar'] },
  { id: 'familia', tag: /^af-familia-(despesas|acertos|compras|mesadas|metas)$/, inicio: '/familia/inicio', rotas: ['/familia/inicio'] },
  { id: 'empresas', tag: /^af-empresa-[a-z0-9-]{1,40}$/, inicio: '/empresas', rotas: ['/empresas', '/empresas/financeiro'],
    consulta: { aba: /^[a-z_]{1,20}$/, status: /^[a-z_]{1,20}$/, tipo: /^[a-z_]{1,20}$/ } },
  { id: 'consultoria', tag: /^af-consultoria-[a-z0-9_]{1,40}$/, inicio: '/consultoria/agendar', rotas: ['/consultoria/agendar', '/planos/meu', '/admin/agenda'] },
  // Reservado para avisos de assinatura e cobrança (nenhum remetente ativo ainda).
  { id: 'comercial', tag: /^af-comercial-(assinatura|plano|aviso)$/, inicio: '/planos', rotas: ['/planos', '/planos/meu'] },
]

const limpar = (t, max) => (typeof t === 'string' ? t.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const moduloDaTag = tag => (typeof tag === 'string' ? MODULOS.find(m => m.tag.test(tag)) : undefined) || null

// Payload aceito → opções da notificação; desconhecido → null (não exibe).
function montarNotificacao(data) {
  const modulo = moduloDaTag(data && data.tag)
  if (!modulo) return null
  return {
    title: limpar(data.title, 80) || APP_NAME,
    options: {
      body: limpar(data.body, 180) || 'Você tem uma notificação financeira.',
      icon: APP_ICON,
      badge: APP_ICON,
      tag: data.tag,
      renotify: false,
      data: { url: typeof data.url === 'string' ? data.url : '', modulo: modulo.id },
      vibrate: [150, 50, 100],
      actions: [
        { action: 'open', title: 'Ver agora' },
        { action: 'dismiss', title: 'Dispensar' },
      ],
    },
  }
}

// Caminho relativo seguro para abrir ao tocar. Sempre do mesmo site.
// Pessoal mantém o comportamento anterior: "/registrar" ou "/?origem=notificacao".
function destinoDoClique(dados) {
  const modulo = MODULOS.find(m => m.id === (dados && dados.modulo)) || MODULOS[0]
  let alvo
  try { alvo = new URL(String((dados && dados.url) || ''), APP_URL) } catch { alvo = null }
  const mesmoSite = alvo && alvo.origin === APP_URL
  const rota = mesmoSite && modulo.rotas.includes(alvo.pathname) ? alvo.pathname : modulo.inicio
  if (modulo.id === 'pessoal') return rota === '/registrar' ? '/registrar' : '/?origem=notificacao'
  const consulta = new URLSearchParams()
  if (mesmoSite && modulo.consulta) {
    for (const [k, re] of Object.entries(modulo.consulta)) {
      const v = alvo.searchParams.get(k)
      if (v && re.test(v)) consulta.set(k, v)
    }
  }
  consulta.set('origem', 'notificacao')
  return `${rota}?${consulta.toString()}`
}

self.AF_SW = { MODULOS, montarNotificacao, destinoDoClique, SW_VERSION }

// ── Push ─────────────────────────────────────────────────────────────────────
self.addEventListener('push', (event) => {
  if (!event.data) return
  let data = {}
  try { data = event.data.json() } catch { return }
  const n = montarNotificacao(data)
  if (!n) return
  event.waitUntil(self.registration.showNotification(n.title, n.options))
})

// ── Clique ───────────────────────────────────────────────────────────────────
// Foca a aba já aberta do app (navegando para o destino) ou abre uma nova.
// Sem sessão, o app pede login (RotaPrivada); hoje o destino não é retomado depois.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  if (event.action === 'dismiss') return
  const url = new URL(destinoDoClique(event.notification.data || {}), APP_URL).href
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (new URL(client.url).origin === APP_URL && 'focus' in client) {
            return client.navigate(url).then(c => c?.focus()).catch(() => self.clients.openWindow(url))
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(url)
      })
  )
})

// ── Ciclo de vida ────────────────────────────────────────────────────────────
self.addEventListener('install', () => {
  console.log(`[SW] ${SW_VERSION} instalando`)
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  console.log(`[SW] ${SW_VERSION} ativado`)
  // Limpa caches antigos de versões anteriores, sem apagar dados do usuário.
  e.waitUntil(
    caches.keys().then(nomes =>
      Promise.all(nomes.filter(n => n.startsWith('af-assets-') && n !== `af-assets-${SW_VERSION}`).map(n => caches.delete(n)))
    ).then(() => self.clients.claim())
  )
})

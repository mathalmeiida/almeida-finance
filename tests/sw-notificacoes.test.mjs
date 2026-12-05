// Service Worker unificado: tags aceitas, privacidade do texto, destinos do clique,
// alternância de ambiente e compatibilidade com os payloads de cada Edge Function.
// Executa public/sw.js num contexto isolado (vm) com self/clients simulados.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { montarNotificacao as pushDiario } from '../supabase/functions/push-notificacoes/mensagem.js'

let falhas = 0
const t = async (nome, fn) => { try { await fn(); console.log('PASS —', nome) } catch (e) { falhas++; console.log('FALHA —', nome, '→', e.message) } }

const ORIGEM = 'https://app.almeida.exemplo'
function carregarSW() {
  const ouvintes = {}, exibidas = [], navegacoes = []
  const abas = []
  const self = {
    location: { origin: ORIGEM },
    addEventListener: (tipo, fn) => { ouvintes[tipo] = fn },
    registration: { showNotification: (title, options) => { exibidas.push({ title, options }); return Promise.resolve() } },
    clients: {
      matchAll: async () => abas,
      openWindow: async url => { navegacoes.push({ tipo: 'nova', url }) },
      claim: async () => {},
    },
    skipWaiting: () => {},
  }
  const ctx = vm.createContext({ self, URL, URLSearchParams, console: { log() {} }, caches: { keys: async () => [], delete: async () => true } })
  vm.runInContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), ctx)
  const empurrar = async payload => {
    let espera
    ouvintes.push({ data: { json: () => (typeof payload === 'string' ? JSON.parse(payload) : payload), text: () => String(payload) }, waitUntil: p => { espera = p } })
    await espera
  }
  const clicar = async (notificacao, action = 'open') => {
    let espera
    ouvintes.notificationclick({ action, notification: { ...notificacao, close() {} }, waitUntil: p => { espera = p } })
    await espera
  }
  const abrirAba = url => abas.push({ url, focus: async () => {}, navigate: async destino => { navegacoes.push({ tipo: 'aba', url: destino }); return { focus: async () => {} } } })
  return { api: self.AF_SW, exibidas, navegacoes, empurrar, clicar, abrirAba }
}

const destino = (sw, data) => sw.api.destinoDoClique(sw.api.montarNotificacao(data)?.options.data || data)

console.log('# tags aceitas e descartadas')
await t('push diário (manhã e noite) continua sendo exibido', async () => {
  const sw = carregarSW()
  await sw.empurrar(pushDiario({ periodo: 'manha', primeiroNome: 'Ana', limiteCentavos: 1234, estado: 'positivo' }))
  await sw.empurrar(pushDiario({ periodo: 'noite', primeiroNome: 'Ana' }))
  assert.deepEqual(sw.exibidas.map(e => e.options.tag), ['af-diario-manha', 'af-diario-noite'])
})
await t('Família: os 5 tipos enviados por push-familia são exibidos', async () => {
  const sw = carregarSW()
  for (const tipo of ['despesas', 'acertos', 'compras', 'mesadas', 'metas']) await sw.empurrar({ title: 'Nova despesa da família', body: 'Ana registrou: Mercado', url: '/familia/inicio', tag: `af-familia-${tipo}` })
  assert.equal(sw.exibidas.length, 5)
})
await t('Empresas: tag por empresa (uuid) é exibida', async () => {
  const sw = carregarSW()
  await sw.empurrar({ title: 'Bom dia', body: 'Você tem 2 contas a pagar hoje.', url: '/empresas/financeiro?aba=lancamentos&status=atrasado&tipo=despesa', tag: 'af-empresa-3f2b1c9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f' })
  assert.equal(sw.exibidas.length, 1)
})
await t('Consultoria: formato de push-consultoria é exibido', async () => {
  const sw = carregarSW()
  await sw.empurrar({ title: 'Consulta confirmada', body: 'Sua consulta foi confirmada para 10/12 às 14:00.', url: '/consultoria/agendar', tag: 'af-consultoria-confirmacao' })
  assert.equal(sw.exibidas.length, 1)
})
await t('tags desconhecidas, sem tag ou malformadas são descartadas', async () => {
  const sw = carregarSW()
  for (const tag of [undefined, '', 'af-notif', 'af-familia-tudo', 'af-familia-despesas-x', 'af-empresa-', 'af-empresa-<script>', 'af-consultoria-', 'AF-DIARIO-MANHA', 'af-comercial-cobranca-falsa'])
    await sw.empurrar({ title: 'x', body: 'y', tag })
  assert.equal(sw.exibidas.length, 0)
})
await t('payload que não é JSON é descartado', async () => {
  const sw = carregarSW()
  await sw.empurrar('isto não é json')
  assert.equal(sw.exibidas.length, 0)
})

console.log('\n# privacidade e duplicidade')
await t('título até 80 e texto até 180 caracteres, sem marcação', async () => {
  const sw = carregarSW()
  await sw.empurrar({ title: '<b>' + 'T'.repeat(200) + '</b>', body: '<img src=x onerror=alert(1)>' + 'c'.repeat(400), tag: 'af-familia-metas' })
  const { title, options } = sw.exibidas[0]
  assert.equal(title.length, 80); assert.equal(options.body.length, 180); assert.ok(!/[<>]/.test(title + options.body))
})
await t('mesma tag substitui o aviso anterior sem tocar de novo (renotify false)', async () => {
  const sw = carregarSW()
  await sw.empurrar({ title: 'a', body: 'b', tag: 'af-familia-despesas' })
  assert.equal(sw.exibidas[0].options.tag, 'af-familia-despesas'); assert.equal(sw.exibidas[0].options.renotify, false)
})
await t('texto vazio vira mensagem genérica (sem revelar conteúdo)', async () => {
  const sw = carregarSW()
  await sw.empurrar({ tag: 'af-familia-acertos' })
  assert.equal(sw.exibidas[0].title, 'Almeida Finance'); assert.equal(sw.exibidas[0].options.body, 'Você tem uma notificação financeira.')
})

console.log('\n# destino do clique e ambiente')
const sw0 = carregarSW()
await t('Pessoal: manhã abre "/?origem=notificacao" (fica no Pessoal)', () => assert.equal(destino(sw0, { tag: 'af-diario-manha', url: '/' }), '/?origem=notificacao'))
await t('Pessoal: "/registrar" preservado', () => assert.equal(destino(sw0, { tag: 'af-diario-noite', url: '/registrar' }), '/registrar'))
await t('Família abre /familia/inicio (ambiente Família)', () => assert.equal(destino(sw0, { tag: 'af-familia-acertos', url: '/familia/inicio' }), '/familia/inicio?origem=notificacao'))
await t('Empresas mantém só aba/status/tipo válidos', () => assert.equal(destino(sw0, { tag: 'af-empresa-abc', url: '/empresas/financeiro?aba=lancamentos&status=atrasado&tipo=despesa&x=1' }), '/empresas/financeiro?aba=lancamentos&status=atrasado&tipo=despesa&origem=notificacao'))
await t('Empresas: parâmetro com valor inválido é removido', () => assert.equal(destino(sw0, { tag: 'af-empresa-abc', url: '/empresas/financeiro?aba=<x>' }), '/empresas/financeiro?origem=notificacao'))
await t('Consultoria: rotas conhecidas preservadas', () => {
  for (const r of ['/consultoria/agendar', '/planos/meu', '/admin/agenda']) assert.equal(destino(sw0, { tag: 'af-consultoria-lembrete', url: r }), `${r}?origem=notificacao`)
})
await t('URL externa, protocolo-relativo ou javascript: nunca é aberta', () => {
  for (const url of ['https://golpe.exemplo/familia/inicio', '//golpe.exemplo/x', 'javascript:alert(1)', '/admin', '/familia/../admin'])
    assert.ok(!/golpe|javascript|^\/admin$/.test(destino(sw0, { tag: 'af-familia-metas', url })), url)
  assert.equal(destino(sw0, { tag: 'af-familia-metas', url: 'https://golpe.exemplo/x' }), '/familia/inicio?origem=notificacao')
})
await t('rota de outro módulo não é aceita (Família não abre /admin/agenda)', () => assert.equal(destino(sw0, { tag: 'af-familia-metas', url: '/admin/agenda' }), '/familia/inicio?origem=notificacao'))
await t('aviso antigo sem módulo (já na bandeja) cai no Pessoal como antes', () => assert.equal(sw0.api.destinoDoClique({ url: '/' }), '/?origem=notificacao'))
await t('todas as rotas de destino existem em App.jsx', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const rotas = new Set([...app.matchAll(/path="([^"]+)"/g)].map(m => m[1]))
  const faltando = [...sw0.api.MODULOS].flatMap(m => [...m.rotas]).filter(r => !rotas.has(r))
  assert.equal(faltando.length, 0, faltando.join(', '))
})

console.log('\n# clique')
await t('com aba aberta: navega nela para o destino', async () => {
  const sw = carregarSW(); sw.abrirAba(`${ORIGEM}/despesas`)
  await sw.clicar({ data: { url: '/familia/inicio', modulo: 'familia' } })
  assert.deepEqual(sw.navegacoes, [{ tipo: 'aba', url: `${ORIGEM}/familia/inicio?origem=notificacao` }])
})
await t('sem aba: abre nova janela no destino', async () => {
  const sw = carregarSW()
  await sw.clicar({ data: { url: '/planos/meu', modulo: 'consultoria' } })
  assert.deepEqual(sw.navegacoes, [{ tipo: 'nova', url: `${ORIGEM}/planos/meu?origem=notificacao` }])
})
await t('"Dispensar" não abre nada', async () => {
  const sw = carregarSW()
  await sw.clicar({ data: { url: '/familia/inicio', modulo: 'familia' } }, 'dismiss')
  assert.equal(sw.navegacoes.length, 0)
})
await t('aba de outro site é ignorada', async () => {
  const sw = carregarSW(); sw.abrirAba('https://outro.exemplo/')
  await sw.clicar({ data: { url: '/', modulo: 'pessoal' } })
  assert.equal(sw.navegacoes[0].tipo, 'nova')
})

console.log('\n# alternância de ambiente (AmbienteContext)')
await t('destinos levam ao ambiente certo (regra de ambienteDaRota)', () => {
  // AmbienteContext é JSX (não importável no Node): confere a regra pelo código-fonte.
  const fonte = readFileSync(new URL('../src/contexts/AmbienteContext.jsx', import.meta.url), 'utf8')
  assert.ok(/if \(pathname === '\/'\) return 'pessoal'/.test(fonte), 'Pessoal')
  assert.ok(/pathname === '\/familia\/inicio'/.test(fonte), 'Família')
  assert.ok(/pathname === '\/empresas' \|\| pathname\.startsWith\('\/empresas\/'\)/.test(fonte), 'Empresas')
})
await t('a abertura com "?origem=notificacao" não restaura o último ambiente (Layout.jsx)', () => {
  const fonte = readFileSync(new URL('../src/components/Layout.jsx', import.meta.url), 'utf8')
  assert.ok(/location\.pathname !== '\/' \|\| location\.search\) return false/.test(fonte))
})

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — service worker unificado aprovado')
if (falhas) process.exitCode = 1

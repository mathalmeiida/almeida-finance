// Validação de telas no DEV: sobe o Vite local (aponta para o Supabase DEV),
// entra com a conta de teste de validar-dev-real.mjs e percorre os três
// ambientes em desktop e celular, nos temas claro e escuro.
// Verifica: rota final, seletor de ambientes, menu do ambiente, ausência de
// gráficos, rolagem horizontal e erros de console. Capturas em
// auditoria-visual/ambientes (ignorado pelo Git). Uso:
//   node tests/ferramentas/validar-telas-dev.mjs
import { createServer } from 'vite'
import { chromium, devices } from '@playwright/test'
import { readFileSync, mkdirSync, existsSync, writeFileSync, appendFileSync } from 'node:fs'

if (!existsSync('.env.ambientes.local')) { console.log('Rode antes: node tests/ferramentas/validar-dev-real.mjs'); process.exit(1) }
const conta = Object.fromEntries(readFileSync('.env.ambientes.local', 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2]]))
const devEnv = readFileSync('.env.development.local', 'utf8')
if (!devEnv.includes('gxfcfpdwyjqcrfssxgbi')) { console.log('ABORTADO: o ambiente local não aponta para o DEV'); process.exit(1) }

const servidor = await createServer({ server: { port: 5173, strictPort: false }, logLevel: 'error' })
await servidor.listen()
const BASE = servidor.resolvedUrls.local[0].replace(/\/$/, '')
mkdirSync('auditoria-visual/ambientes', { recursive: true })
let falhas = 0
const RESULTADO = 'auditoria-visual/ambientes/resultado.txt'
writeFileSync(RESULTADO, '')
const ok = (nome, cond, det = '') => { if (!cond) falhas++; const l = `${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`; console.log(l); appendFileSync(RESULTADO, l + '\n') }

const ROTAS = [
  ['pessoal', '/', /Disponível hoje|Quanto posso gastar|Limite diário/i],
  ['familia', '/familia/inicio', /Quanto podemos gastar hoje|Família TESTE AUTOMATIZADO/i],
  ['empresas', '/empresas', /Saldo em caixa/i],
  ['empresas', '/empresas/financeiro', /Lançamentos e contas/i],
  ['comum', '/configuracoes', /Notificações|Configurações/i],
]
const browser = await chromium.launch()
try {
  for (const [disp, opts] of [['desktop', { viewport: { width: 1366, height: 860 } }], ['celular', { ...devices['iPhone 13'] }]]) {
    for (const tema of ['claro', 'escuro']) {
      const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' })
      await ctx.addInitScript(t => { try { localStorage.setItem('almeida_cor_tema', t); localStorage.setItem('almeida_apresentacao_vista', '1') } catch {} }, tema)
      const page = await ctx.newPage()
      const erros = []
      page.on('pageerror', e => erros.push(e.message))
      page.on('console', async m => {
        if (m.type() !== 'error' || /favicon|DevTools|Failed to load resource.*(404|406)/i.test(m.text())) return
        // Avisos do React usam %s: junta os argumentos para mostrar a chave e o componente.
        const partes = await Promise.all(m.args().map(a => a.jsonValue().catch(() => ''))).catch(() => [m.text()])
        erros.push(partes.map(String).join(' ').replace(/\s+/g, ' ').slice(0, 400))
      })
      await page.goto(BASE + '/login')
      const email = page.locator('#af-login-email')
      // Primeiro acesso no aparelho: a apresentação aparece antes do login.
      const jaTenho = page.getByRole('button', { name: /Já tenho uma conta/i })
      await Promise.race([email.waitFor({ timeout: 60000 }), jaTenho.waitFor({ timeout: 60000 })]).catch(() => {})
      if (await jaTenho.isVisible().catch(() => false)) await jaTenho.click()
      await email.waitFor({ timeout: 30000 }).catch(() => {})
      if (!(await email.isVisible().catch(() => false))) {
        await page.screenshot({ path: `auditoria-visual/ambientes/${disp}_${tema}_login.png` })
        ok(`${disp}/${tema}: tela de login`, false, `${page.url()} | ${(await page.locator('body').innerText().catch(() => '')).slice(0, 200).replace(/\s+/g, ' ')} | ${erros.slice(0, 3).join(' | ')}`)
        await ctx.close(); continue
      }
      await email.fill(conta.AF_A_EMAIL)
      await page.locator('#af-login-senha').fill(conta.AF_A_SENHA)
      await page.locator('button[type="submit"]').first().click()
      await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 25000 }).catch(() => {})
      ok(`${disp}/${tema}: login`, !new URL(page.url()).pathname.startsWith('/login'), page.url())
      for (const [amb, rota, texto] of ROTAS) {
        await page.goto(BASE + rota)
        await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})
        await page.waitForTimeout(1200)
        const caminho = new URL(page.url()).pathname
        const corpo = await page.locator('body').innerText().catch(() => '')
        const seletor = await page.locator('[aria-label^="Ambiente atual"]').count()
        const graficos = await page.locator('.recharts-wrapper, canvas, svg.recharts-surface').count()
        const transbordo = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
        const nome = `${disp}_${tema}${rota.replace(/\//g, '_')}`
        await page.screenshot({ path: `auditoria-visual/ambientes/${nome}.png` })
        ok(`${disp}/${tema} ${rota}: abre a tela certa`, caminho === rota && texto.test(corpo), `${caminho} | ${corpo.slice(0, 120).replace(/\s+/g, ' ')}`)
        ok(`${disp}/${tema} ${rota}: seletor de ambientes`, seletor > 0)
        ok(`${disp}/${tema} ${rota}: sem gráficos`, graficos === 0, String(graficos))
        ok(`${disp}/${tema} ${rota}: sem rolagem horizontal`, !transbordo)
        if (amb !== 'comum' && disp === 'desktop') {
          const menu = await page.locator('aside nav').innerText().catch(() => '')
          // Grupos recolhidos: confere os títulos de grupo de cada ambiente.
          const esperado = { pessoal: /Simuladores/, familia: /Finanças da família/, empresas: /Financeiro/ }[amb]
          ok(`${disp}/${tema} ${rota}: menu do ambiente ${amb}`, esperado.test(menu), menu.slice(0, 120).replace(/\s+/g, ' '))
        }
        if (amb !== 'comum' && disp === 'celular') {
          const barra = await page.locator('nav[aria-label="Navegação principal"]').innerText().catch(() => '')
          const esperado = { pessoal: /Consultoria/, familia: /Família/, empresas: /Equipe/ }[amb]
          ok(`${disp}/${tema} ${rota}: menu inferior do ambiente ${amb}`, esperado.test(barra), barra.replace(/\s+/g, ' '))
        }
      }
      // Troca de ambiente pelo seletor e memória do último ambiente.
      await page.goto(BASE + '/')
      await page.waitForTimeout(1500)
      // :visible — no celular o seletor da barra lateral existe, mas fica oculto.
      const botao = page.locator('[aria-label^="Ambiente atual"]:visible').first()
      const visivel = await botao.isVisible().catch(() => false)
      ok(`${disp}/${tema}: seletor visível na Home`, visivel)
      if (visivel) {
        await botao.click()
        await page.getByRole('option', { name: /Almeida Empresas/ }).click()
        await page.waitForURL(u => u.pathname === '/empresas', { timeout: 10000 }).catch(() => {})
        ok(`${disp}/${tema}: seletor troca para Empresas`, new URL(page.url()).pathname === '/empresas', page.url())
        const salvo = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('almeida_ambiente_')).map(k => JSON.parse(localStorage.getItem(k)).ambiente)[0])
        ok(`${disp}/${tema}: último ambiente salvo`, salvo === 'empresas', String(salvo))
        await page.goto(BASE + '/ambientes')
        await page.waitForURL(u => u.pathname !== '/ambientes', { timeout: 15000 }).catch(() => {})
        ok(`${disp}/${tema}: reabre no último ambiente`, new URL(page.url()).pathname === '/empresas', page.url())
      }
      ok(`${disp}/${tema}: sem erros de JavaScript`, erros.length === 0, erros.slice(0, 4).join(' | '))
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  await servidor.close()
}
const fim = falhas ? `\n${falhas} FALHA(S)` : '\nOK — telas validadas no DEV'
console.log(fim); appendFileSync(RESULTADO, fim + '\n')
process.exit(falhas ? 1 : 0)

// Regressão da troca de ambientes no DEV (Pessoal, Família, Empresas).
// Sobe o Vite local (Supabase DEV), entra com a conta de teste A e percorre:
//   Pessoal → Empresas → Pessoal, Pessoal → Família → Pessoal,
//   Empresas → Família → Empresas, 3 ciclos seguidos, reload em cada ambiente
//   e "fechar e reabrir" (nova aba no mesmo armazenamento, abrindo em "/").
// Em cada parada confere: foto carregada, nome, tema, saldo, menu e a
// preferência de ocultar valores; no fim, compara o perfil no banco
// (nada pode ter sido gravado pela troca de ambiente).
// Uso: node tests/ferramentas/validar-troca-ambientes-dev.mjs [desktop|celular]
import { createServer } from 'vite'
import { chromium, devices } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'

const env = f => Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2].trim()]))
if (!existsSync('.env.ambientes.local')) { console.log('Rode antes: node tests/ferramentas/validar-dev-real.mjs'); process.exit(1) }
const dev = env('.env.development.local'), conta = env('.env.ambientes.local')
if (!dev.VITE_SUPABASE_URL?.includes('gxfcfpdwyjqcrfssxgbi')) { console.log('ABORTADO: o ambiente local não aponta para o DEV'); process.exit(1) }

const DISP = process.argv[2] === 'celular' ? 'celular' : 'desktop'
mkdirSync('auditoria-visual/troca-ambientes', { recursive: true })
const RESULTADO = `auditoria-visual/troca-ambientes/resultado-${DISP}.txt`
writeFileSync(RESULTADO, '')
let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; const l = `${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`; console.log(l); appendFileSync(RESULTADO, l + '\n') }

// Perfil no banco antes do teste (lido com a própria conta, via RLS).
const sb = createClient(dev.VITE_SUPABASE_URL, dev.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const { data: sessao, error: eLogin } = await sb.auth.signInWithPassword({ email: conta.AF_A_EMAIL, password: conta.AF_A_SENHA })
if (eLogin) { console.log('Login de teste falhou: ' + eLogin.message); process.exit(1) }
const CAMPOS_PERFIL = 'nome,foto_url,avatar_id,cor_tema,saldo_base,saldo_base_data,limite_diario,modo_limite,reserva_percentual,reserva_atual,meta_reserva,atalhos_home,onboarding_concluido'
const perfilAntes = (await sb.from('perfis').select(CAMPOS_PERFIL).eq('id', sessao.user.id).single()).data
ok('perfil de teste com foto (pré-condição)', !!perfilAntes?.foto_url, 'conta A sem foto_url no DEV')

const HOME = { pessoal: '/', familia: '/familia/inicio', empresas: '/empresas' }
const NOME = { pessoal: 'Almeida Pessoal', familia: 'Almeida Família', empresas: 'Almeida Empresas' }
const SALDO = { pessoal: /Disponível hoje|Quanto posso gastar|Limite diário/i, familia: /Quanto podemos gastar hoje/i, empresas: /Saldo em caixa/i }
const MENU = DISP === 'desktop'
  ? { pessoal: /Simuladores/, familia: /Finanças da família/, empresas: /Financeiro/ }
  : { pessoal: /Consultoria/, familia: /Família/, empresas: /Equipe/ }

const servidor = await createServer({ server: { port: 5173, strictPort: false }, logLevel: 'error' })
await servidor.listen()
const BASE = servidor.resolvedUrls.local[0].replace(/\/$/, '')
const browser = await chromium.launch()
const escritas = []
try {
  const ctx = await browser.newContext({ ...(DISP === 'celular' ? devices['iPhone 13'] : { viewport: { width: 1366, height: 860 } }), serviceWorkers: 'block' })
  await ctx.addInitScript(() => { try { localStorage.setItem('almeida_apresentacao_vista', '1') } catch {} })
  const vigiar = page => {
    page.on('request', r => {
      if (r.method() === 'GET' || !/\/rest\/v1\//.test(r.url())) return
      if (/\/rpc\/(af_meus_ambientes|af_empresa_acao|af_empresa_fin_config|af_familia_fin_config|af_familia_acao|af_pro_registrar_login|consultor_autorizado)/.test(r.url()) && !/"p_acao":"(criar|convidar|remover|papel|desativar|sair|responder|cancelar)"/.test(r.postData() || '')) return
      escritas.push(`${r.method()} ${r.url().replace(/^https:\/\/[^/]+/, '')} ${String(r.postData() || '').slice(0, 120)}`)
    })
  }
  let page = await ctx.newPage(); vigiar(page)
  await page.goto(BASE + '/login')
  const jaTenho = page.getByRole('button', { name: /Já tenho uma conta/i })
  const email = page.locator('#af-login-email')
  await Promise.race([email.waitFor({ timeout: 60000 }), jaTenho.waitFor({ timeout: 60000 })]).catch(() => {})
  if (await jaTenho.isVisible().catch(() => false)) await jaTenho.click()
  await email.fill(conta.AF_A_EMAIL)
  await page.locator('#af-login-senha').fill(conta.AF_A_SENHA)
  await page.locator('button[type="submit"]').first().click()
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 25000 }).catch(() => {})
  escritas.length = 0 // o login registra o último acesso; daqui em diante, só leitura

  const ler = async () => {
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="foto-perfil-img"]')].some(i => i.complete && i.naturalWidth > 0), null, { timeout: 12000 }).catch(() => {})
    await page.waitForFunction(() => !/Carregando…|^…$/m.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(600)
    return page.evaluate(() => {
      const fotos = [...document.querySelectorAll('[data-testid="foto-perfil-img"]')].filter(i => i.getBoundingClientRect().width > 0)
      return {
        caminho: location.pathname,
        fotos: fotos.length,
        fotoOk: fotos.every(i => i.complete && i.naturalWidth > 0),
        iniciais: [...document.querySelectorAll('.rounded-full')].some(e => e.getBoundingClientRect().width > 0 && /^[A-Z]{1,2}$/.test(e.textContent.trim())),
        tema: document.documentElement.className,
        corpo: document.body.innerText,
        seletor: document.querySelector('[aria-label^="Ambiente atual"]')?.getAttribute('aria-label') || '',
        menu: (window.innerWidth >= 768 ? document.querySelector('aside nav') : document.querySelector('nav[aria-label="Navegação principal"]'))?.innerText || '',
        ocultos: Object.entries(localStorage).filter(([k]) => k.startsWith('almeida_valores_ocultos_')).map(([, v]) => v).join(','),
      }
    })
  }
  const base = {}
  const conferir = async (amb, rotulo) => {
    const s = await ler()
    const nome = `${rotulo} [${amb}]`
    ok(`${nome}: rota`, s.caminho === HOME[amb], s.caminho)
    // Onde o layout mostra a foto (Home pessoal; barra lateral no computador),
    // ela precisa abrir; em nenhum lugar pode cair nas iniciais.
    const exigeFoto = amb === 'pessoal' || DISP === 'desktop'
    ok(`${nome}: foto carregada`, (!exigeFoto || s.fotos > 0) && s.fotoOk && !s.iniciais, `fotos=${s.fotos} ok=${s.fotoOk} iniciais=${s.iniciais}`)
    ok(`${nome}: nome do usuário`, /Ana/.test(s.corpo))
    ok(`${nome}: tema escuro mantido`, /tema-escuro/.test(s.tema), s.tema)
    ok(`${nome}: saldo do ambiente`, SALDO[amb].test(s.corpo))
    ok(`${nome}: seletor no ambiente certo`, s.seletor.includes(NOME[amb]), s.seletor)
    ok(`${nome}: menu do ambiente`, MENU[amb].test(s.menu), s.menu.slice(0, 80).replace(/\s+/g, ' '))
    // Valores exibidos iguais aos da primeira visita ao mesmo ambiente.
    const valores = (s.corpo.match(/R\$\s?-?[\d.]+,\d{2}/g) || []).slice(0, 6).join('|')
    if (base[amb] === undefined) base[amb] = valores
    else ok(`${nome}: mesmos valores da primeira visita`, valores === base[amb], `${valores} ≠ ${base[amb]}`)
    if (s.ocultos) ok(`${nome}: ocultar valores mantido`, !s.ocultos.includes('1'), s.ocultos)
    await page.screenshot({ path: `auditoria-visual/troca-ambientes/${DISP}_${rotulo.replace(/\W+/g, '_')}_${amb}.png` })
  }
  const trocar = async amb => {
    await page.locator('[aria-label^="Ambiente atual"]:visible').first().click()
    await page.getByRole('option', { name: NOME[amb] }).click()
    await page.waitForURL(u => u.pathname === HOME[amb], { timeout: 15000 }).catch(() => {})
  }

  await page.goto(BASE + '/'); await page.waitForURL(u => !u.pathname.startsWith('/ambientes'), { timeout: 15000 }).catch(() => {})
  if (new URL(page.url()).pathname !== '/') await trocar('pessoal')
  await conferir('pessoal', 'inicio')
  for (const [rotulo, seq] of [
    ['P-E-P', ['empresas', 'pessoal']],
    ['P-F-P', ['familia', 'pessoal']],
    ['E-F-E', ['empresas', 'familia', 'empresas']],
    ['ciclo1', ['familia', 'empresas', 'pessoal']],
    ['ciclo2', ['empresas', 'familia', 'pessoal']],
    ['ciclo3', ['familia', 'pessoal', 'empresas', 'pessoal']],
  ]) for (const amb of seq) { await trocar(amb); await conferir(amb, rotulo) }

  for (const amb of ['pessoal', 'familia', 'empresas']) {
    await trocar(amb); await page.reload(); await conferir(amb, 'reload')
  }
  // Fechar e reabrir o PWA: nova aba no mesmo armazenamento, abrindo em "/".
  for (const amb of ['empresas', 'familia', 'pessoal']) {
    await trocar(amb)
    await page.close()
    page = await ctx.newPage(); vigiar(page)
    await page.goto(BASE + '/')
    await page.waitForURL(u => u.pathname === HOME[amb], { timeout: 15000 }).catch(() => {})
    await conferir(amb, 'reabrir')
  }
  // Toque na notificação abre o pessoal, mesmo com outro ambiente salvo.
  await trocar('empresas')
  await page.close(); page = await ctx.newPage(); vigiar(page)
  await page.goto(BASE + '/?origem=notificacao')
  await page.waitForTimeout(2500)
  await conferir('pessoal', 'notificacao')
} finally {
  await browser.close()
  await servidor.close()
}
ok('troca de ambiente não grava nada no banco', escritas.length === 0, escritas.slice(0, 5).join(' | '))
const perfilDepois = (await sb.from('perfis').select(CAMPOS_PERFIL).eq('id', sessao.user.id).single()).data
ok('perfil pessoal no banco inalterado', JSON.stringify(perfilDepois) === JSON.stringify(perfilAntes), `${JSON.stringify(perfilAntes)} → ${JSON.stringify(perfilDepois)}`)
const fim = falhas ? `\n${falhas} FALHA(S)` : `\nOK — troca de ambientes validada (${DISP})`
console.log(fim); appendFileSync(RESULTADO, fim + '\n')
process.exit(falhas ? 1 : 0)

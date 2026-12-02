// Apoio da auditoria E2E: rotas, login e medições de layout.
import { readFileSync, existsSync } from 'node:fs'

// Rotas estáticas declaradas em src/App.jsx (as com parâmetro ficam de fora).
// Rotas públicas de token (redefinir senha, callback) não fazem sentido logado.
const IGNORAR = new Set(['*', '/*', '/redefinir-senha', '/auth/callback', '/onboarding-novo'])
const PUBLICAS = new Set(['/login', '/cadastro', '/recuperar-senha', '/apresentacao-inicial'])

export function rotasDoApp() {
  const app = readFileSync('src/App.jsx', 'utf8')
  const todas = [...new Set([...app.matchAll(/path="([^"]+)"/g)].map(m => m[1]))]
    .filter(r => r.startsWith('/') && !r.includes(':') && !r.includes('*') && !IGNORAR.has(r))
  return {
    publicas: todas.filter(r => PUBLICAS.has(r)),
    privadas: todas.filter(r => !PUBLICAS.has(r)),
  }
}

export const LARGURAS = [
  { nome: '320', width: 320, height: 640, mobile: true },
  { nome: '375', width: 375, height: 812, mobile: true },
  { nome: '390', width: 390, height: 844, mobile: true },
  { nome: '430', width: 430, height: 932, mobile: true },
  { nome: '768', width: 768, height: 1024, mobile: true },
  { nome: '1024', width: 1024, height: 768, mobile: false },
  { nome: '1440', width: 1440, height: 900, mobile: false },
  { nome: '1920', width: 1920, height: 1080, mobile: false },
]

// Lê a conta de teste de .env.auditoria.local (gerado por
// tests/ferramentas/criar-conta-teste-dev.mjs) quando não vier do ambiente.
if (!process.env.AF_E2E_EMAIL && existsSync('.env.auditoria.local')) {
  const s = readFileSync('.env.auditoria.local', 'utf8')
  process.env.AF_E2E_EMAIL = (/^AF_E2E_EMAIL=(.+)$/m.exec(s) || [])[1] || ''
  process.env.AF_E2E_SENHA = (/^AF_E2E_SENHA=(.+)$/m.exec(s) || [])[1] || ''
}

export function temCredenciais() {
  return Boolean(process.env.AF_E2E_EMAIL && process.env.AF_E2E_SENHA)
}

export function credenciais() {
  const email = process.env.AF_E2E_EMAIL
  const senha = process.env.AF_E2E_SENHA
  if (!email || !senha) {
    throw new Error('Defina AF_E2E_EMAIL e AF_E2E_SENHA (conta de teste criada no Supabase DEV).')
  }
  return { email, senha }
}

export function nomeArquivo(rota) {
  return rota === '/' ? 'home' : rota.replace(/^\//, '').replace(/[/?=&]/g, '_')
}

export async function entrar(page) {
  const { email, senha } = credenciais()
  // Pula a apresentação pública e o card de primeiro acesso.
  await page.addInitScript(() => {
    try { localStorage.setItem('almeida_apresentacao_publica_vista', '1') } catch { /* */ }
  })
  await page.goto('/login')
  await esperarSplash(page)
  await page.locator('#af-login-email').fill(email)
  await page.locator('#af-login-senha').fill(senha)
  await page.getByRole('button', { name: /^Entrar/ }).click()
  await page.waitForURL(u => !/\/login/.test(u.pathname), { timeout: 30000 })
  // Tela de escolha de ambiente: entra no pessoal.
  if (/\/ambientes/.test(page.url())) {
    const pessoal = page.getByRole('button', { name: /Almeida Pessoal|Continuar no Almeida Pessoal/ })
    if (await pessoal.count()) await pessoal.first().click()
    await page.waitForURL(u => !/\/ambientes/.test(u.pathname), { timeout: 30000 }).catch(() => {})
  }
}

// O app mostra o splash (logo + barra) por ~2 s a cada carregamento completo.
// Espera ele sair antes de medir/fotografar.
export async function esperarSplash(page) {
  await page.waitForFunction(
    () => !document.querySelector('.animate-splash-logo') && !document.getElementById('splash-inicial'),
    null, { timeout: 15000 }
  ).catch(() => {})
}

// Espera sair o esqueleto de carregamento da rota e os spinners principais.
export async function esperarConteudo(page) {
  await page.waitForFunction(
    () => !document.querySelector('.af-rota-fb') && !document.querySelector('main .animate-spin'),
    null, { timeout: 10000 }
  ).catch(() => {})
}

// Aplica o tema sem gravar no perfil (não altera dados do usuário).
export async function aplicarTema(page, tema) {
  await page.emulateMedia({ colorScheme: tema === 'escuro' ? 'dark' : 'light' })
  await page.evaluate(t => {
    const raiz = document.documentElement
    raiz.classList.remove('tema-escuro', 'tema-claro', 'tema-automatico')
    raiz.classList.add(t === 'escuro' ? 'tema-escuro' : 'tema-claro')
  }, tema)
}

// Mede problemas de layout visíveis na página atual.
export async function medirLayout(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const problemas = []
    const rolagemHorizontal = document.documentElement.scrollWidth > vw + 1
    const descrever = el => {
      const id = el.id ? `#${el.id}` : ''
      const cls = typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''
      const texto = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60)
      return `${el.tagName.toLowerCase()}${id}${cls}${texto ? ` "${texto}"` : ''}`
    }
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      // Elemento que passa da largura da tela.
      if (r.right > vw + 1 && r.left < vw) {
        problemas.push({ tipo: 'fora-da-tela', el: descrever(el), excesso: Math.round(r.right - vw) })
      }
      // Texto cortado sem reticências (folha de texto com overflow escondido).
      const folha = el.children.length === 0 && (el.innerText || '').trim().length > 0
      if (folha && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis') {
        problemas.push({ tipo: 'texto-cortado', el: descrever(el) })
      }
      // Botões/links muito pequenos para o dedo (menos de 32px de altura).
      if (el.matches('button, a[href], [role="button"]') && r.height < 32 && r.width < 32) {
        problemas.push({ tipo: 'alvo-pequeno', el: descrever(el), tamanho: `${Math.round(r.width)}x${Math.round(r.height)}` })
      }
    }
    // Reduz repetições (ex.: 30 cards iguais).
    const vistos = new Set()
    const unicos = problemas.filter(p => { const k = p.tipo + p.el; if (vistos.has(k)) return false; vistos.add(k); return true })
    return {
      rolagemHorizontal,
      larguraDocumento: document.documentElement.scrollWidth,
      larguraTela: vw,
      quebrou: /Algo deu errado/.test(document.body.innerText),
      titulo: (document.querySelector('h1')?.innerText || '').trim(),
      problemas: unicos.slice(0, 40),
      totalProblemas: unicos.length,
    }
  })
}

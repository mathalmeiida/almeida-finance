// Apresentação comercial (antes do login). Supabase interceptado: sem sessão, sem banco.
import { test, expect } from '@playwright/test'

const SHOTS = process.env.AF_SHOTS_DIR || ''
const telaAtual = page => page.getByTestId('apresentacao').getAttribute('data-tela-atual')

async function abrir(page, { relogio = true } = {}) {
  const erros = []
  page.on('pageerror', e => erros.push(e.message))
  await page.route(/https:\/\/[^/]+\.supabase\.co\/.*/, route => {
    const p = new URL(route.request().url()).pathname
    if (p.startsWith('/auth/v1/')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"sem sessao"}' })
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  // Relógio parado: o tempo da apresentação só avança com clock.runFor.
  if (relogio) { await page.clock.install({ time: new Date('2026-12-05T12:00:00-03:00') }); await page.clock.pauseAt(new Date('2026-12-05T12:00:01-03:00')) }
  await page.goto('/login')
  await expect(page.getByTestId('apresentacao')).toBeVisible()
  return erros
}

test.describe('Apresentação comercial', () => {
  test('reprodução automática: 4 s, 6 s x4 e a última tela fica aberta', async ({ page }) => {
    test.setTimeout(120000)
    const erros = await abrir(page)
    // Mede quanto tempo cada tela fica visível, em passos de 100 ms.
    const ordem = ['boas-vindas', 'individual', 'familia', 'empresas', 'consultoria', 'encerramento']
    const esperado = [4000, 6000, 6000, 6000, 6000]
    for (let i = 0; i < 5; i++) {
      expect(await telaAtual(page)).toBe(ordem[i])
      let ms = 0
      while (await telaAtual(page) === ordem[i] && ms < 9000) { await page.clock.runFor(100); ms += 100 }
      expect(await telaAtual(page)).toBe(ordem[i + 1])
      expect(ms, `${ordem[i]} ficou ${ms} ms`).toBeGreaterThanOrEqual(esperado[i])
      expect(ms, `${ordem[i]} ficou ${ms} ms`).toBeLessThanOrEqual(esperado[i] + 300)
    }
    await page.clock.runFor(30000)
    expect(await telaAtual(page)).toBe('encerramento')
    const final = page.locator('[data-tela="encerramento"]')
    await expect(final.getByRole('heading', { name: 'Quem se antecipa Governa' })).toBeVisible()
    await expect(final.locator('h1 .af-ap-destaque')).toHaveText('Governa')
    await expect(final.getByText('Assuma o controle da sua vida financeira hoje.')).toBeVisible()
    await expect(page.getByTestId('apresentacao-comecar')).toHaveText(/Criar minha conta/)
    await expect(page.getByTestId('apresentacao-entrar')).toHaveText('Já tenho uma conta')
    await expect(page.getByTestId('apresentacao-pular')).toHaveCount(0)
    expect(erros).toEqual([])
  })

  test('pausar e retomar mantém o progresso', async ({ page }) => {
    await abrir(page)
    await page.clock.runFor(2000)
    await page.getByTestId('apresentacao-pausar').click()
    await expect(page.getByTestId('apresentacao-pausar')).toHaveAttribute('aria-label', 'Reproduzir apresentação')
    await page.clock.runFor(20000)
    expect(await telaAtual(page)).toBe('boas-vindas')
    await page.getByTestId('apresentacao-pausar').click()
    await page.clock.runFor(2300)
    expect(await telaAtual(page)).toBe('individual')
  })

  test('avançar, voltar e indicadores pausam a reprodução', async ({ page }) => {
    await abrir(page)
    await page.getByTestId('apresentacao-avancar').click()
    expect(await telaAtual(page)).toBe('individual')
    await expect(page.getByTestId('apresentacao')).toHaveAttribute('data-pausado', 'sim')
    await page.clock.runFor(15000)
    expect(await telaAtual(page)).toBe('individual')
    await page.getByTestId('apresentacao-voltar').click()
    expect(await telaAtual(page)).toBe('boas-vindas')
    await expect(page.getByTestId('apresentacao-voltar')).toBeDisabled()
    await page.getByTestId('apresentacao-indicador').nth(4).click()
    expect(await telaAtual(page)).toBe('consultoria')
    await page.keyboard.press('ArrowRight')
    expect(await telaAtual(page)).toBe('encerramento')
    await expect(page.getByTestId('apresentacao-avancar')).toBeDisabled()
  })

  test('gesto de deslizar troca de tela', async ({ page }) => {
    await abrir(page)
    const palco = page.getByTestId('apresentacao-trilho')
    const box = await palco.boundingBox()
    const y = box.y + box.height / 2
    const arrastar = async (de, para) => {
      await palco.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: de, clientY: y, isPrimary: true, button: 0 })
      await palco.dispatchEvent('pointerup', { pointerType: 'touch', clientX: para, clientY: y + 6, isPrimary: true, button: 0 })
    }
    await arrastar(box.x + box.width * 0.8, box.x + box.width * 0.2)
    expect(await telaAtual(page)).toBe('individual')
    await arrastar(box.x + box.width * 0.2, box.x + box.width * 0.8)
    expect(await telaAtual(page)).toBe('boas-vindas')
    await arrastar(box.x + box.width * 0.5, box.x + box.width * 0.5 + 10) // toque curto não troca
    expect(await telaAtual(page)).toBe('boas-vindas')
  })

  test('Criar minha conta, Já tenho uma conta e Pular', async ({ page }) => {
    await abrir(page, { relogio: false })
    await page.getByTestId('apresentacao-comecar').click()
    await expect(page).toHaveURL(/\/cadastro/)
    await page.evaluate(() => localStorage.removeItem('almeida_apresentacao_publica_vista'))
    await page.goto('/login')
    await page.getByTestId('apresentacao-entrar').click()
    await expect(page.locator('#af-login-email')).toBeVisible()
    await page.evaluate(() => localStorage.removeItem('almeida_apresentacao_publica_vista'))
    await page.goto('/login')
    await page.getByTestId('apresentacao-pular').click()
    await expect(page.locator('#af-login-email')).toBeVisible()
  })

  test('/apresentacao-inicial mostra a mesma apresentação', async ({ page }) => {
    await abrir(page, { relogio: false })
    await page.goto('/apresentacao-inicial')
    await expect(page.getByTestId('apresentacao')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sua vida financeira, em um só lugar.' })).toBeVisible()
  })

  test('movimento reduzido: começa pausada e sem deslocamento', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    await abrir(page)
    await expect(page.getByTestId('apresentacao')).toHaveAttribute('data-pausado', 'sim')
    await page.clock.runFor(12000)
    expect(await telaAtual(page)).toBe('boas-vindas')
    await page.getByTestId('apresentacao-avancar').click()
    const transform = await page.locator('[data-tela="individual"]').evaluate(e => getComputedStyle(e).transform)
    expect(transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)').toBeTruthy()
    await ctx.close()
  })
})

// Área autenticada (dados SIMULADOS): onboarding do 1º acesso e "Rever apresentação".
const UID = '00000000-0000-4000-8000-0000000000a1'
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const usuario = { id: UID, email: 'apresentacao@exemplo.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Teste Apresentação' } }
const sessao = () => { const t = Math.floor(Date.now() / 1000); return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: t + 3600, iat: t }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, user: usuario } }
async function autenticado(page, { concluido }) {
  const hoje = new Date().toLocaleDateString('sv-SE')
  const perfil = { id: UID, nome: 'Teste Apresentação', email: usuario.email, saldo_base: 0, saldo_base_data: hoje, modo_limite: 'auto', reserva_percentual: 20, reserva_atual: 0, reserva_configurada: true, comece_por_aqui_dispensado: true, cor_tema: 'claro', papel: 'usuario', ativo: true, onboarding_concluido: concluido, subscription_plan: 'free' }
  const erros = [], escritas = []
  page.on('pageerror', e => erros.push(e.message))
  await page.addInitScript(s => { localStorage.setItem('sb-teste-apresentacao-auth-token', s); localStorage.setItem('almeida_apresentacao_publica_vista', '1') }, JSON.stringify(sessao()))
  await page.route(/https:\/\/[^/]+\.supabase\.co\/.*/, route => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname
    const json = b => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
    const objeto = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(usuario) : json({})
    if (!['GET', 'HEAD'].includes(r.method()) && !p.startsWith('/rest/v1/rpc/')) escritas.push(r.method() + ' ' + p)
    if (p.startsWith('/rest/v1/perfis')) return json(objeto ? perfil : [perfil])
    if (p.startsWith('/rest/v1/rpc/')) return json(null)
    return json(objeto ? null : [])
  })
  return { erros, escritas }
}

test.describe('Apresentação na área autenticada', () => {
  // Entradas reais da área autenticada: botão em Configurações e item em Mais > Funcionalidades.
  test('Configurações → Rever apresentação: abre, Pular volta para Configurações', async ({ page }) => {
    const { erros, escritas } = await autenticado(page, { concluido: true })
    await page.goto('/configuracoes')
    await page.getByRole('button', { name: 'Rever apresentação' }).click({ timeout: 20000 })
    await expect(page.getByTestId('apresentacao')).toBeVisible()
    await expect(page).toHaveURL(/\/apresentacao$/)
    await expect(page.getByTestId('apresentacao-entrar')).toHaveCount(0) // modo interno: sem botões de conta
    await page.getByTestId('apresentacao-pular').click()
    await expect(page).toHaveURL(/\/configuracoes/)
    expect(escritas).toEqual([])
    expect(erros).toEqual([])
  })
  test('Mais → Funcionalidades → Rever apresentação: percorre até o fim e volta para Configurações', async ({ page }) => {
    const { erros, escritas } = await autenticado(page, { concluido: true })
    await page.goto('/mais/funcionalidades')
    await page.getByText('Rever apresentação', { exact: true }).click({ timeout: 20000 })
    await expect(page.getByTestId('apresentacao')).toBeVisible({ timeout: 20000 })
    await page.getByTestId('apresentacao-indicador').nth(5).click()
    await expect(page.locator('[data-tela="encerramento"] .af-ap-destaque')).toHaveText('Governa')
    await page.getByTestId('apresentacao-concluir').click()
    await expect(page).toHaveURL(/\/configuracoes/)
    expect(escritas).toEqual([])
    expect(erros).toEqual([])
  })
})

// Responsividade: cada tela cabe inteira, sem rolagem horizontal e sem texto ou imagem cortados.
const TAMANHOS = { 'celular-360': [360, 740], 'iphone-390': [390, 844], 'celular-baixo': [375, 667], 'tablet-768': [768, 1024], 'tablet-deitado': [1024, 700], 'desktop-1440': [1440, 900] }
for (const [nome, [w, h]] of Object.entries(TAMANHOS)) {
  test(`layout ${nome} (${w}x${h})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', 'tamanhos medidos no Chromium')
    await page.setViewportSize({ width: w, height: h })
    await abrir(page)
    for (let i = 0; i < 6; i++) {
      await page.getByTestId('apresentacao-indicador').nth(i).click()
      await page.waitForTimeout(1100) // transições CSS correm no tempo real
      const tela = page.locator('section.af-ap-tela.ativa')
      await page.waitForFunction(() => [...document.querySelectorAll('section.af-ap-tela.ativa img')].every(im => im.complete))
      const medida = await page.evaluate(() => {
        const s = document.querySelector('section.af-ap-tela.ativa')
        const palco = document.querySelector('.af-ap-palco').getBoundingClientRect()
        const dentro = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.top >= palco.top - 1 && r.bottom <= palco.bottom + 1 && r.left >= -1 && r.right <= innerWidth + 1 }
        const visiveis = [...s.querySelectorAll('h1,h2,p,.af-ap-celular,.af-ap-logo')].filter(e => getComputedStyle(e).display !== 'none' && e.closest('figure')?.style.display !== 'none' && getComputedStyle(e.closest('figure') || e).display !== 'none')
        const imgs = [...s.querySelectorAll('img')].filter(im => getComputedStyle(im.closest('figure') || im).display !== 'none')
        const botoes = [...document.querySelectorAll('.af-ap-rodape button, .af-ap-topo button')]
        return {
          rolagemX: document.documentElement.scrollWidth - innerWidth,
          rolagemTela: s.scrollHeight - s.clientHeight,
          cortados: visiveis.filter(e => !dentro(e)).map(e => e.className || e.tagName),
          imagensQuebradas: imgs.filter(im => !(im.naturalWidth > 0)).map(im => im.src),
          botoesFora: botoes.filter(b => { const r = b.getBoundingClientRect(); return r.bottom > innerHeight + 1 || r.top < 0 || r.right > innerWidth + 1 }).map(b => b.textContent),
          alvosPequenos: botoes.filter(b => { const r = b.getBoundingClientRect(); return r.height < 40 && !b.closest('.af-ap-progresso') }).map(b => b.getAttribute('aria-label') || b.textContent),
        }
      })
      const id = await tela.getAttribute('data-tela')
      expect(medida.rolagemX, `${id}: rolagem horizontal`).toBeLessThanOrEqual(0)
      expect(medida.rolagemTela, `${id}: conteúdo maior que a tela`).toBeLessThanOrEqual(1)
      expect(medida.cortados, `${id}: elementos cortados`).toEqual([])
      expect(medida.imagensQuebradas, `${id}: imagens quebradas`).toEqual([])
      expect(medida.botoesFora, `${id}: botões fora da tela`).toEqual([])
      expect(medida.alvosPequenos, `${id}: botões menores que 40px`).toEqual([])
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${nome}-${i + 1}-${id}.png` })
    }
  })
}

// Onboarding simplificado (4 etapas): fluxos da INTERFACE com dados SIMULADOS (sem Supabase real).
import { test, expect } from '@playwright/test'
const UID = '00000000-0000-4000-8000-0000000000f1', hoje = new Date().toLocaleDateString('sv-SE')
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const user = { id: UID, email: 'novo@exemplo.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Novo Teste' } }
const sessao = () => { const t = Math.floor(Date.now() / 1000); return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: t + 3600, iat: t }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, user } }
const perfilBase = { id: UID, nome: 'Novo Teste', email: user.email, saldo_base: 0, saldo_base_data: null, modo_limite: 'auto', reserva_percentual: 20, reserva_atual: 0, reserva_configurada: true, comece_por_aqui_dispensado: true, cor_tema: 'claro', papel: 'usuario', ativo: true, onboarding_concluido: false, subscription_plan: 'free' }
const TABELAS = ['receitas', 'despesas', 'cartoes', 'faturas_cartao']

async function montar(page, { concluido = false, inicio = '/', leituras = null } = {}) {
  const perfil = { ...perfilBase, onboarding_concluido: concluido }
  const posts = { receitas: [], despesas: [], cartoes: [], faturas_cartao: [] }
  const patchesPerfil = []
  const erros = []
  const escritas = []
  page.on('pageerror', e => erros.push(e.message))
  await page.addInitScript(s => {
    for (const r of ['gxfcfpdwyjqcrfssxgbi', 'ievccupeijzuzhomphwn']) localStorage.setItem('sb-' + r + '-auth-token', s)
    localStorage.setItem('almeida_apresentacao_publica_vista', '1')
    window.__nav = []
    for (const f of ['pushState', 'replaceState']) { const o = history[f].bind(history); history[f] = (a, b, u) => { window.__nav.push(String(u)); return o(a, b, u) } }
  }, JSON.stringify(sessao()))
  await page.route(/https:\/\/[^/]+\.supabase\.co\/.*/, async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, m = req.method()
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    const corpo = ['POST', 'PATCH'].includes(m) ? req.postDataJSON() : null
    const objeto = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(user) : json({})
    if (p.startsWith('/rest/v1/rpc/')) return json(null)
    if (p.startsWith('/rest/v1/perfis')) {
      if (m === 'PATCH') { patchesPerfil.push(corpo); Object.assign(perfil, corpo) }
      return json(objeto ? perfil : [perfil])
    }
    const tabela = p.replace('/rest/v1/', '')
    if (TABELAS.includes(tabela) && m !== 'GET') escritas.push({ m, tabela, q: u.search, corpo })
    if (leituras && TABELAS.includes(tabela) && m === 'GET') return json(leituras(tabela, u.search))
    if (TABELAS.includes(tabela) && m === 'POST') {
      const linhas = Array.isArray(corpo) ? corpo : [corpo]
      posts[tabela].push(...linhas)
      const saida = linhas.map((l, i) => ({ ...l, id: tabela + '-' + posts[tabela].length + '-' + i }))
      return json(objeto ? saida[0] : saida, 201)
    }
    if (p.startsWith('/rest/v1/')) return json(objeto ? null : [])
    return json({})
  })
  await page.goto(inicio)
  return { posts, patchesPerfil, erros, perfil, escritas }
}
const etapa = (page, n) => expect(page.getByText(`Etapa ${n} de 4`)).toBeVisible()
const avancar = page => page.getByRole('button', { name: 'Continuar' }).click()
const semRolagemHorizontal = async page =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
const saldo = page => page.getByLabel('Saldo bancário atual em reais')

for (const [nome, largura, altura] of [['mobile 390x844', 390, 844], ['desktop 1280x800', 1280, 800]]) {
  test.describe(`Onboarding simplificado (dados SIMULADOS) - ${nome}`, () => {
    test.use({ viewport: { width: largura, height: altura } })

    test('4 etapas, Voltar mantém valores, clique duplo grava uma vez e vai a /calendario sem passar pela Home', async ({ page }) => {
      const { posts, patchesPerfil, erros } = await montar(page)
      await etapa(page, 1)
      await expect(page.getByRole('heading', { name: 'Boas-vindas' })).toBeVisible()
      await semRolagemHorizontal(page)
      await avancar(page)

      await etapa(page, 2)
      await saldo(page).pressSequentially('150000')
      await expect(saldo(page)).toHaveValue('1.500,00')
      await page.getByRole('button', { name: 'Adicionar renda' }).click()
      await page.getByLabel('Descrição da renda').fill('[TESTE-AF] Salário')
      await page.getByLabel('Valor da renda em reais').pressSequentially('300000')
      await page.getByLabel('Dia de recebimento (1 a 31)').fill('5')
      await semRolagemHorizontal(page)
      await avancar(page)

      await etapa(page, 3)
      await page.getByRole('button', { name: 'Adicionar despesa' }).click()
      await page.getByLabel('Descrição', { exact: true }).fill('[TESTE-AF] Aluguel')
      await page.getByLabel('Valor em reais', { exact: true }).pressSequentially('80000')
      await page.getByLabel('Dia do mês (1 a 31)').fill('10')
      await page.getByRole('button', { name: 'Adicionar cartão' }).click()
      await page.getByLabel('Nome do cartão').fill('[TESTE-AF] Cartão')
      await page.getByLabel('Dia de fechamento (1 a 31)').fill('5')
      await page.getByLabel('Dia de vencimento (1 a 31)').fill('12')
      await semRolagemHorizontal(page)

      // Voltar/Avançar preserva o digitado.
      await page.getByRole('button', { name: 'Voltar' }).click()
      await etapa(page, 2)
      await expect(saldo(page)).toHaveValue('1.500,00')
      await expect(page.getByLabel('Descrição da renda')).toHaveValue('[TESTE-AF] Salário')
      await avancar(page)
      await expect(page.getByLabel('Descrição', { exact: true })).toHaveValue('[TESTE-AF] Aluguel')
      await expect(page.getByLabel('Nome do cartão')).toHaveValue('[TESTE-AF] Cartão')
      await avancar(page)

      await etapa(page, 4)
      await expect(page.getByRole('heading', { name: 'Tudo pronto', level: 2 })).toBeVisible()
      await semRolagemHorizontal(page)
      await page.evaluate(() => { window.__nav = [] })
      await page.getByRole('button', { name: 'Começar a usar' }).dblclick()
      await expect(page).toHaveURL(/\/calendario$/)
      await expect(page.getByText('Etapa 4 de 4')).toHaveCount(0)
      expect(await page.evaluate(() => window.__nav)).not.toContain('/')
      expect(posts.receitas.length).toBe(1)
      expect(posts.despesas.length).toBe(1)
      expect(posts.cartoes.length).toBe(1)
      expect(posts.faturas_cartao.length).toBe(0)
      expect(posts.receitas[0]).toMatchObject({ descricao: '[TESTE-AF] Salário', valor: 3000 })
      expect(patchesPerfil.filter(x => x.saldo_base === 1500).length).toBe(1)
      expect(patchesPerfil.filter(x => x.onboarding_concluido === true).length).toBeGreaterThanOrEqual(1)
      expect(erros).toEqual([])
    })
  })
}

test.describe('Onboarding simplificado (dados SIMULADOS) - comportamentos', () => {
  test('recarregar no meio do fluxo restaura o rascunho (autosave)', async ({ page }) => {
    await montar(page)
    await avancar(page)
    await etapa(page, 2)
    await saldo(page).pressSequentially('25050')
    await page.getByRole('button', { name: 'Adicionar renda' }).click()
    await page.getByLabel('Descrição da renda').fill('[TESTE-AF] Freela')
    await expect.poll(() => page.evaluate(id => localStorage.getItem('af_onboarding_rascunho_' + id) || '', UID)).toContain('Freela')
    await page.reload()
    await etapa(page, 2)
    await expect(saldo(page)).toHaveValue('250,50')
    await expect(page.getByLabel('Descrição da renda')).toHaveValue('[TESTE-AF] Freela')
  })

  test('"Não possuo renda fixa" e "Não utilizo" visíveis e funcionando, sem perder o digitado', async ({ page }) => {
    await montar(page)
    await avancar(page)
    await page.getByRole('button', { name: 'Adicionar renda' }).click()
    await page.getByLabel('Descrição da renda').fill('[TESTE-AF] Salário')
    const naoRenda = page.getByLabel('Não possuo renda fixa')
    await expect(naoRenda).toBeVisible()
    await naoRenda.check()
    await expect(page.getByLabel('Descrição da renda')).toBeDisabled()
    await expect(page.getByLabel('Descrição da renda')).toHaveValue('[TESTE-AF] Salário')
    await naoRenda.uncheck()
    await expect(page.getByLabel('Descrição da renda')).toBeEnabled()
    await avancar(page)
    await etapa(page, 3)
    const botoes = page.getByRole('button', { name: /^Não utilizo/ })
    await expect(botoes).toHaveCount(3)
    for (let i = 0; i < 3; i++) await expect(botoes.nth(i)).toBeVisible()
    await botoes.nth(1).click()
    await expect(page.getByRole('button', { name: 'Adicionar cartão' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Não utilizo ✓' })).toHaveCount(1)
    await avancar(page)
    await etapa(page, 4)
  })

  test('campos vazios não são enviados como zero e itens incompletos não são gravados', async ({ page }) => {
    const { posts, patchesPerfil } = await montar(page)
    await avancar(page)
    await page.getByRole('button', { name: 'Adicionar renda' }).click()
    await page.getByLabel('Descrição da renda').fill('[TESTE-AF] Renda sem valor')
    await expect(page.getByText('Renda sem valor não será salva')).toBeVisible()
    await avancar(page)
    await page.getByRole('button', { name: 'Adicionar cartão' }).click()
    await expect(page.getByText(/nome/i).filter({ has: page.locator('[role=alert]') }).or(page.getByRole('alert'))).toBeVisible()
    await avancar(page)
    await etapa(page, 4)
    await page.getByRole('button', { name: 'Começar a usar' }).click()
    await expect(page).toHaveURL(/\/calendario$/)
    for (const t of TABELAS) expect(posts[t], t).toEqual([])
    expect(patchesPerfil.some(x => 'saldo_base' in x)).toBe(false)
  })

  test('reaproveitar cartão e despesa existentes não altera fatura nem registros, e grava a despesa recorrente', async ({ page }) => {
    const leituras = (tabela, q) => {
      if (tabela === 'cartoes') return [{ id: 'cartao-existente', nome: 'Nubank' }]
      if (tabela === 'faturas_cartao') return [{ id: 'fatura-existente', cartao_id: 'cartao-existente', valor_total: 999 }]
      if (tabela === 'despesas') return q.includes('recorrente=eq.true') ? [] : [{ id: 'despesa-avulsa', descricao: 'Academia', recorrente: false }]
      return []
    }
    const { posts, escritas } = await montar(page, { leituras })
    await avancar(page)
    await avancar(page)
    await etapa(page, 3)
    await page.getByRole('button', { name: 'Adicionar despesa' }).click()
    await page.getByLabel('Descrição', { exact: true }).fill('Academia')
    await page.getByLabel('Valor em reais', { exact: true }).pressSequentially('10000')
    await page.getByLabel('Dia do mês (1 a 31)').fill('10')
    await page.getByRole('button', { name: 'Adicionar cartão' }).click()
    await page.getByLabel('Nome do cartão').fill('Nubank')
    await page.getByLabel('Dia de fechamento (1 a 31)').fill('5')
    await page.getByLabel('Dia de vencimento (1 a 31)').fill('12')
    await page.getByLabel('Valor da fatura atual de Nubank (opcional)').pressSequentially('50000')
    await avancar(page)
    await etapa(page, 4)
    await page.getByRole('button', { name: 'Começar a usar' }).click()
    await expect(page).toHaveURL(/\/calendario$/)
    expect(escritas.filter(e => e.tabela === 'faturas_cartao')).toEqual([])
    expect(escritas.filter(e => e.tabela === 'cartoes')).toEqual([])
    expect(escritas.filter(e => e.tabela === 'despesas' && e.m !== 'POST')).toEqual([])
    expect(posts.despesas.length).toBe(1)
    expect(posts.despesas[0]).toMatchObject({ descricao: 'Academia', recorrente: true })
  })

  test('usuário já com onboarding concluído nunca vê o onboarding', async ({ page }) => {
    await montar(page, { concluido: true, inicio: '/calendario' })
    await expect(page).toHaveURL(/\/calendario$/)
    await page.waitForTimeout(1500)
    await expect(page.getByText(/Etapa \d de 4/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Começar a usar' })).toHaveCount(0)
  })
})

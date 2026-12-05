// @ts-check
// Almeida Família — fumaça da Home no DEV (gxfcfpdwyjqcrfssxgbi): login, abrir a Home da
// família no celular e no computador, abrir cada painel da "Organização familiar" e
// confirmar que nada quebra. Somente leitura: não cria nem altera dados.
// Uso: npx playwright test tests/e2e/familia-home-dev.spec.js
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(readFileSync('.env.development.local', 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2]]))
const USER = { email: 'teste-validacao-dev@example.com', password: process.env.TEST_USER_PASSWORD || 'TesteDev@2026' }
const PAINEIS = ['Divisão de despesas', 'Quem deve a quem', 'Fechamento do mês', 'Lista de compras', 'Mesadas', 'Custo de vida', 'Metas', 'Rendas', 'Integrantes', 'Do meu Pessoal']

test.beforeAll(() => {
  if (!String(env.VITE_SUPABASE_URL).includes('gxfcfpdwyjqcrfssxgbi')) throw new Error('Este teste só roda contra o Supabase DEV')
})

for (const tela of [{ nome: 'celular', width: 390, height: 844 }, { nome: 'computador', width: 1366, height: 900 }]) {
  test(`Home da família abre e os painéis funcionam (${tela.nome})`, async ({ page }) => {
    const erros = []
    page.on('pageerror', e => erros.push(e.message))
    await page.setViewportSize({ width: tela.width, height: tela.height })
    await page.goto('/login')
    // Primeiro acesso no navegador abre a apresentação inicial.
    const jaTenho = page.getByRole('button', { name: 'Já tenho uma conta' })
    await Promise.race([jaTenho.waitFor({ timeout: 8000 }).catch(() => {}), page.locator('input[type="email"]').waitFor({ timeout: 8000 }).catch(() => {})])
    if (await jaTenho.count()) await jaTenho.click()
    await page.fill('input[type="email"]', USER.email)
    await page.fill('input[type="password"]', USER.password)
    await page.click('button[type="submit"]')
    await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 20000 })
    await page.goto('/familia/inicio')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Algo deu errado')).toHaveCount(0)

    const semGrupo = await page.getByText('Você ainda não participa de um grupo familiar').count()
    if (semGrupo) { test.info().annotations.push({ type: 'aviso', description: 'Usuário de teste sem grupo familiar no DEV: painéis não exercitados' }); expect(erros).toEqual([]); return }

    for (const nome of PAINEIS) {
      const botao = page.getByRole('button', { name: nome, exact: true }).first()
      if (!(await botao.count())) continue
      await botao.click()
      await page.waitForTimeout(300)
      await expect(page.getByText('Algo deu errado')).toHaveCount(0)
    }
    await page.screenshot({ path: `test-results/familia-home-${tela.nome}.png`, fullPage: true })
    expect(erros, erros.join('\n')).toEqual([])
  })
}

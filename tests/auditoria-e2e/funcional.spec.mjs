// Testes de ponta a ponta no Supabase DEV, com dados fictícios identificados
// por "E2E-AUD". Tudo o que é criado é excluído no fim (mesmo se falhar).
// Os valores esperados são calculados pela DIFERENÇA, para funcionar em uma
// conta de teste que já tenha outros lançamentos.
import { test, expect } from '@playwright/test'
import { entrar, temCredenciais } from './apoio.mjs'

test.skip(!temCredenciais(), 'Sem conta de teste no DEV: cadastro do DEV falha ao enviar e-mail de confirmação')

const MARCA = `E2E-AUD-${Date.now()}`
const moeda = txt => {
  const m = String(txt || '').replace(/\s/g, '').match(/-?R\$?-?([\d.]+,\d{2})/)
  if (!m) return NaN
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'))
  return /-/.test(String(txt).split(m[1])[0]) ? -n : n
}

async function totalReceitasDoMes(page) {
  const card = page.locator('section[aria-label="Resumo de receitas"]')
  await expect(card).toBeVisible({ timeout: 20000 })
  return moeda(await card.locator('p').nth(1).innerText())
}

async function abrirReceitas(page) {
  await page.goto('/receitas')
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})
}

async function excluirReceitasDeTeste(page) {
  page.on('dialog', d => d.accept())
  await abrirReceitas(page)
  for (let i = 0; i < 5; i++) {
    const item = page.getByRole('button', { name: new RegExp(MARCA) }).first()
    if (!(await item.count())) break
    await item.click()
    await page.getByRole('button', { name: /Excluir/ }).first().click()
    await page.waitForTimeout(1500)
  }
}

test.describe.serial('Receitas: cadastrar, editar, persistir, excluir e refletir no total', () => {
  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage()
    await entrar(page)
    await excluirReceitasDeTeste(page)
    await page.close()
  })

  test('fluxo completo', async ({ page }) => {
    page.on('dialog', d => d.accept())
    await entrar(page)
    await abrirReceitas(page)
    const antes = await totalReceitasDoMes(page)
    expect(Number.isFinite(antes), 'total de receitas legível').toBe(true)

    // 1) Cadastrar receita pontual de R$ 1.234,56 no mês atual.
    await page.getByRole('button', { name: /Nova receita/ }).click()
    await page.locator('input[name="descricao"]').fill(`${MARCA} freelance`)
    await page.locator('form input[inputmode="numeric"]').first().fill('123456')
    await page.locator('select[name="frequencia"]').selectOption('nao_repete')
    await page.getByRole('button', { name: /Salvar receita/ }).click()
    await expect(page.getByRole('button', { name: new RegExp(MARCA) })).toBeVisible({ timeout: 20000 })
    await expect.poll(() => totalReceitasDoMes(page), { message: 'total sobe 1.234,56' })
      .toBeCloseTo(antes + 1234.56, 2)

    // 2) Persistência: recarregar a página.
    await page.reload()
    await expect(page.getByRole('button', { name: new RegExp(MARCA) })).toBeVisible({ timeout: 20000 })
    await expect.poll(() => totalReceitasDoMes(page)).toBeCloseTo(antes + 1234.56, 2)

    // 3) Editar para R$ 2.000,00.
    await page.getByRole('button', { name: new RegExp(MARCA) }).click()
    await page.getByRole('button', { name: /Editar/ }).first().click()
    const valor = page.locator('form input[inputmode="numeric"]').first()
    await valor.fill('')
    await valor.fill('200000')
    await page.getByRole('button', { name: /Salvar alterações/ }).click()
    await expect.poll(() => totalReceitasDoMes(page), { message: 'total reflete a edição' })
      .toBeCloseTo(antes + 2000, 2)

    // 4) Navegar para outra tela e voltar: valor sincronizado.
    await page.goto('/')
    await abrirReceitas(page)
    await expect.poll(() => totalReceitasDoMes(page)).toBeCloseTo(antes + 2000, 2)

    // 5) Excluir: total volta ao valor inicial.
    await page.getByRole('button', { name: new RegExp(MARCA) }).click()
    await page.getByRole('button', { name: /Excluir/ }).first().click()
    await expect.poll(() => totalReceitasDoMes(page), { message: 'total volta ao inicial' })
      .toBeCloseTo(antes, 2)
    await page.reload()
    await expect(page.getByRole('button', { name: new RegExp(MARCA) })).toHaveCount(0)
  })
})

test('Custo de Vida e Saúde Financeira abrem sem erro e mostram valores em reais', async ({ page }) => {
  await entrar(page)
  for (const rota of ['/custo-de-vida', '/saude-financeira', '/reserva-emergencia', '/projecao', '/posso-comprar', '/e-se', '/calendario']) {
    await page.goto(rota)
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})
    await expect.soft(page.getByText('Algo deu errado'), `${rota} sem tela de erro`).toHaveCount(0)
    const texto = await page.locator('body').innerText()
    expect.soft(/NaN|undefined|Infinity/.test(texto), `${rota} sem NaN/undefined/Infinity na tela`).toBe(false)
  }
})

import { test, expect } from '@playwright/test'
import { isolarSupabase, perfilFalso, criarBancoMemoria, USUARIO_TESTE } from './apoio'

// Diagnóstico financeiro (Custo de vida) e Reserva de emergência (Metas).
// Todo o Supabase é simulado em memória (apoio.js): nenhum dado real é lido ou gravado.
// Execução: servidor com VITE_SUPABASE_URL fictícia e
//   npx playwright test -c e2e/saude-reserva.config.js
// Capturas em docs/capturas/saude-reserva/.

const PASTA = 'docs/capturas/saude-reserva'
const U = USUARIO_TESTE.id
const hoje = new Date()
const mes = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
const dia = d => `${mes}-${String(d).padStart(2, '0')}`

// Chave da sessão do supabase-js para a URL fictícia usada pelo servidor de teste.
const REF_TESTE = (process.env.REF_TESTE || 'abcdefghijklmnopqrst')
async function sessaoNaUrlDeTeste(page) {
  await page.addInitScript(([ref, id, email]) => {
    const b = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
    const agora = Math.floor(Date.now() / 1000)
    const user = { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Teste' } }
    const token = `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: id, email, role: 'authenticated', aud: 'authenticated', exp: agora + 3600, iat: agora })}.x`
    localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: agora + 3600, user }))
    localStorage.setItem('almeida_apresentacao_publica_vista', '1')
  }, [REF_TESTE, U, USUARIO_TESTE.email])
}

function dadosCompletos({ vinculada = true } = {}) {
  return {
    receitas: [{ id: 'r1', usuario_id: U, descricao: 'Salário', valor: 6000, data: dia(5), recorrente: false }],
    despesas: [
      { id: 'd1', usuario_id: U, descricao: 'Aluguel', valor: 1500, data: dia(6), recorrente: false },
      { id: 'd2', usuario_id: U, descricao: 'Supermercado', valor: 800, data: dia(7), recorrente: false },
      { id: 'd3', usuario_id: U, descricao: 'Cinema', categoria: 'Lazer', valor: 300, data: dia(8), recorrente: false },
    ],
    parcelamentos: [{ id: 'p1', usuario_id: U, descricao: 'Notebook', valor_total: 2400, numero_parcelas: 12, primeira_parcela: dia(1), cartao_id: null }],
    investimentos: [
      { id: 'i1', usuario_id: U, nome: 'CDB liquidez diária', categoria: 'cdb', valor_aplicado: 10000, valor_atual: 10000, reserva_valor: vinculada ? 6000 : 0, criado_em: '2026-01-01' },
      { id: 'i2', usuario_id: U, nome: 'Ações', categoria: 'acoes', valor_aplicado: 5000, valor_atual: 5000, reserva_valor: 0, criado_em: '2026-01-02' },
    ],
  }
}

async function abrir(page, { perfil, dados = {}, viewport, tema } = {}) {
  if (viewport) await page.setViewportSize(viewport)
  const banco = criarBancoMemoria(dados)
  const p = perfilFalso({ ...(tema ? { cor_tema: tema } : {}), ...perfil })
  const ctrl = await isolarSupabase(page, { autenticado: true, perfil: p, banco })
  await sessaoNaUrlDeTeste(page)
  const erros = []
  page.on('pageerror', e => erros.push(String(e)))
  return { banco, ctrl, erros }
}

// Espera o splash de abertura sair antes de capturar a tela.
async function capturar(page, nome, opcoes = { fullPage: true }) {
  await expect(page.locator('.splash-bar, #splash-inicial')).toHaveCount(0, { timeout: 15_000 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${PASTA}/${nome}.png`, ...opcoes })
}

test.describe.configure({ mode: 'serial' })

test('conta nova: sem diagnóstico e reserva "A calcular"', async ({ page }) => {
  const { erros } = await abrir(page, { perfil: { reserva_configurada: false, reserva_atual: 0, saldo_base: 0 } })
  await page.goto('/custo-de-vida')
  const diag = page.locator('#diagnostico')
  await expect(diag).toContainText('Dados insuficientes para o diagnóstico', { timeout: 20_000 })
  await expect(diag).not.toContainText('/100')
  await expect(diag.getByRole('link', { name: 'Cadastrar receitas' })).toHaveAttribute('href', '/receitas')
  await expect(page.getByText('Voltar ao início')).toHaveCount(0)
  await capturar(page, '01-custo-de-vida-conta-nova')

  await page.goto('/metas')
  const card = page.locator('#reserva-emergencia')
  await expect(card).toContainText('A calcular', { timeout: 20_000 })
  await expect(card).toContainText('Não informado')
  await expect(card).not.toContainText('R$ 0,00')
  await capturar(page, '02-metas-conta-nova')
  expect(erros).toEqual([])
})

test('conta nova: informar e atualizar o valor protegido', async ({ page }) => {
  const { ctrl } = await abrir(page, { perfil: { reserva_configurada: false, reserva_atual: 0 } })
  await page.goto('/metas')
  const card = page.locator('#reserva-emergencia')
  await card.getByRole('button', { name: 'Informar' }).click()
  await page.getByLabel('Quanto você tem guardado para emergências?').fill('300000')
  await page.getByRole('button', { name: 'Salvar reserva' }).click()
  await expect(card).toContainText('R$ 3.000,00')
  const escrita = ctrl.escritasPerfil.at(-1)
  expect(escrita).toMatchObject({ reserva_atual: 3000, reserva_configurada: true })
  // Perfil sem a coluna reserva_modo: não tenta gravá-la.
  expect('reserva_modo' in escrita).toBe(false)
})

test('sem despesas e saldo zero: metas "A calcular", nunca R$ 0,00', async ({ page }) => {
  await abrir(page, {
    perfil: { reserva_configurada: true, reserva_atual: 5000, saldo_base: 0 },
    dados: { receitas: dadosCompletos().receitas },
  })
  await page.goto('/metas')
  const card = page.locator('#reserva-emergencia')
  await expect(card).toContainText('R$ 5.000,00', { timeout: 20_000 })
  await expect(card.getByText('Meta mínima (3 meses)').locator('..')).toContainText('A calcular')
  await page.goto('/custo-de-vida')
  await expect(page.locator('#diagnostico')).toContainText('Dados insuficientes', { timeout: 20_000 })
  await capturar(page, '03-custo-de-vida-sem-despesas')
})

test('conta completa com reserva vinculada: diagnóstico e card coerentes', async ({ page }) => {
  const { erros } = await abrir(page, {
    perfil: { reserva_modo: 'vinculada', reserva_atual: 999, reserva_configurada: true },
    dados: dadosCompletos(),
  })
  await page.goto('/saude-financeira') // link antigo
  await expect(page).toHaveURL(/\/custo-de-vida#diagnostico$/)
  const diag = page.locator('#diagnostico')
  // 35 (2.800 de 6.000 = 46,7% da renda) + 12 (2,6 meses) + 20 (3% em parcelas) + 10 (9.000 fora da reserva) = 77
  await expect(diag).toContainText('77/100', { timeout: 20_000 })
  await expect(diag).toContainText('Boa')
  await expect(diag).toContainText('35 de 35')
  await expect(diag).toContainText('12 de 35')
  await expect(diag).toContainText('20 de 20')
  await expect(diag).toContainText('10 de 10')
  await expect(diag).not.toContainText('/20')
  await capturar(page, '04-custo-de-vida-completo-desktop')

  await page.goto('/reserva-emergencia') // link antigo
  await expect(page).toHaveURL(/\/metas#reserva-emergencia$/)
  const card = page.locator('#reserva-emergencia')
  // Só os investimentos vinculados (6.000), sem somar o valor manual antigo (999).
  await expect(card).toContainText('R$ 6.000,00', { timeout: 20_000 })
  await expect(card).not.toContainText('R$ 6.999,00')
  await expect(card).toContainText('2,6 meses')
  await expect(card).toContainText('R$ 6.900,00') // 3 × 2.300 essenciais
  await expect(card).toContainText('R$ 13.800,00') // 6 × 2.300
  await expect(card).toContainText('Faltam R$ 900,00')
  await expect(card).toContainText('investimentos vinculados (1)')
  await capturar(page, '05-metas-reserva-vinculada-desktop')

  // Menu principal sem os acessos exclusivos.
  await expect(page.locator('a[href="/saude-financeira"], a[href="/reserva-emergencia"]')).toHaveCount(0)
  expect(erros).toEqual([])
})

test('vincular investimento existente à reserva', async ({ page }) => {
  const { banco, ctrl } = await abrir(page, {
    perfil: { reserva_modo: 'manual', reserva_atual: 2000, reserva_configurada: true },
    dados: dadosCompletos({ vinculada: false }),
  })
  await page.goto('/metas')
  const card = page.locator('#reserva-emergencia')
  await expect(card).toContainText('R$ 2.000,00', { timeout: 20_000 })
  await card.getByRole('button', { name: 'Atualizar' }).click()
  await page.getByText('Investimentos vinculados', { exact: true }).click()
  const linha = page.locator('li', { hasText: 'CDB liquidez diária' })
  await linha.locator('input').fill('600000')
  await capturar(page, '06-metas-vincular-investimento', {})
  await page.getByRole('button', { name: 'Salvar reserva' }).click()
  await expect(page.getByRole('button', { name: 'Salvar reserva' })).toHaveCount(0)
  await expect(card.getByText('Valor protegido').locator('..')).toContainText('R$ 6.000,00')
  expect(banco.linhas('investimentos').find(i => i.id === 'i1').reserva_valor).toBe(6000)
  await expect.poll(() => ctrl.escritasPerfil.at(-1)?.reserva_modo).toBe('vinculada')
  // O valor informado antes é preservado (não apagado).
  expect(ctrl.perfilAtual().reserva_atual).toBe(2000)
})

test('celular e tema escuro', async ({ page }) => {
  await abrir(page, {
    perfil: { reserva_modo: 'vinculada', reserva_configurada: true },
    dados: dadosCompletos(), viewport: { width: 390, height: 844 }, tema: 'escuro',
  })
  await page.goto('/metas')
  await expect(page.locator('#reserva-emergencia')).toContainText('R$ 6.000,00', { timeout: 20_000 })
  const largura = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  expect(largura).toBe(true)
  await capturar(page, '07-metas-celular-escuro')
  await page.goto('/custo-de-vida#diagnostico')
  await expect(page.locator('#diagnostico')).toContainText('77/100', { timeout: 20_000 })
  await capturar(page, '08-custo-de-vida-celular-escuro')
})

test('Home continua abrindo com a reserva vinculada', async ({ page }) => {
  const { erros } = await abrir(page, {
    perfil: { reserva_modo: 'vinculada', reserva_configurada: true },
    dados: dadosCompletos(),
  })
  await page.goto('/')
  await expect(page.locator('[data-testid="atalhos-home"]:visible')).toBeVisible({ timeout: 20_000 })
  await capturar(page, '09-home', {})
  expect(erros).toEqual([])
})

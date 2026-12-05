// Almeida Empresas: fluxos da INTERFACE com dados SIMULADOS (sem Supabase real).
import { test, expect } from '@playwright/test'
import { readFileSync } from 'fs'
const UID = '00000000-0000-4000-8000-0000000000e1', EMP = '00000000-0000-4000-8000-0000000000e2', hoje = new Date().toLocaleDateString('sv-SE')
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const user = { id: UID, email: 'titular@exemplo.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Titular Teste' } }
const sessao = () => { const t = Math.floor(Date.now() / 1000); return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: t + 3600, iat: t }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, user } }
const perfil = { id: UID, nome: 'Titular Teste', email: user.email, saldo_base: 0, saldo_base_data: hoje, modo_limite: 'auto', reserva_percentual: 20, reserva_atual: 0, reserva_configurada: true, comece_por_aqui_dispensado: true, cor_tema: 'claro', papel: 'usuario', ativo: true, onboarding_concluido: true, subscription_plan: 'empresas' }
const idDe = u => (u.searchParams.get('id') || '').replace('eq.', '')

async function montar(page) {
  const db = { cats: [], movs: [], lanc: [
    { id: 'l1', tipo: 'receita', situacao: 'realizado', descricao: '[TESTE-AF] Receita', valor_centavos: 100000, valor_realizado_centavos: 0, data: hoje, categoria: 'vendas', vencimento: null },
    { id: 'l2', tipo: 'despesa', situacao: 'previsto', descricao: '[TESTE-AF] Conta a pagar', valor_centavos: 50000, valor_realizado_centavos: 0, data: hoje, categoria: 'fornecedores', vencimento: hoje }] }
  const erros = []
  page.on('pageerror', e => erros.push(e.message))
  await page.addInitScript(s => { for (const r of ['gxfcfpdwyjqcrfssxgbi', 'ievccupeijzuzhomphwn']) localStorage.setItem('sb-' + r + '-auth-token', s); localStorage.setItem('almeida_apresentacao_publica_vista', '1') }, JSON.stringify(sessao()))
  await page.route(/https:\/\/[^/]+\.supabase\.co\/.*/, async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, m = req.method()
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    const corpo = ['POST', 'PATCH'].includes(m) ? req.postDataJSON() : null
    const objeto = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(user) : json({})
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop()
      if (fn === 'af_empresa_acao') return json(corpo?.p_acao === 'listar' ? { empresas: [{ id: EMP, nome: '[TESTE-AF] Empresa', papel: 'titular' }], convites: [], pode_criar: false } : { id: EMP, nome: '[TESTE-AF] Empresa', papel: 'titular', membros: [], convites: [], limite: 2 })
      if (fn === 'af_empresa_fin_config') return json({ papel: 'titular', saldo_inicial_centavos: 0, saldo_inicial_data: null })
      if (fn === 'af_empresa_historico') return json([])
      return json(null)
    }
    if (p.startsWith('/rest/v1/perfis')) return json(objeto ? perfil : [perfil])
    if (p === '/rest/v1/af_empresa_lancamentos') {
      if (m === 'POST') db.lanc.unshift({ ...corpo, id: 'n' + db.lanc.length, valor_realizado_centavos: 0 })
      if (m === 'PATCH') Object.assign(db.lanc.find(l => l.id === idDe(u)), corpo)
      return json(m === 'GET' ? db.lanc : [], m === 'POST' ? 201 : 200)
    }
    if (p === '/rest/v1/af_empresa_movimentos') {
      if (m === 'POST') { db.movs.push({ ...corpo, id: 'm' + db.movs.length, estornado: false }); db.lanc.find(l => l.id === corpo.lancamento_id).valor_realizado_centavos += corpo.valor_centavos }
      return json(m === 'GET' ? db.movs : [], m === 'POST' ? 201 : 200)
    }
    if (p === '/rest/v1/af_empresa_categorias') {
      if (m === 'POST') db.cats.push({ ...corpo, id: 'c' + db.cats.length })
      return json(m === 'GET' ? db.cats : [], m === 'POST' ? 201 : 200)
    }
    if (p.startsWith('/rest/v1/')) return json(objeto ? null : [])
    return json({})
  })
  await page.goto('/acessos?aba=empresas')
  await expect(page.getByRole('tab', { name: 'Contas' })).toBeVisible()
  return { db, erros }
}
const aba = (page, nome) => page.getByRole('tab', { name: nome }).click()

test.describe('Almeida Empresas: fluxos financeiros (dados SIMULADOS, sem Supabase real)', () => {
  test('pagamento parcial, bloqueio acima do saldo e indicadores', async ({ page }) => {
    const { db, erros } = await montar(page)
    await aba(page, 'Contas')
    await page.getByRole('button', { name: 'Pagar', exact: true }).click()
    await page.getByLabel('Valor (R$)').fill('20000')
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(page.getByText('Pagamento registrado.')).toBeVisible()
    await expect(page.getByText(/Pago R\$\s200,00 de R\$\s500,00/)).toBeVisible()
    await page.getByRole('button', { name: 'Pagar', exact: true }).click()
    await page.getByLabel('Valor (R$)').fill('30001')
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
    expect(db.movs.length).toBe(1)
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    await aba(page, 'Painel')
    await expect(page.locator('.af-indicador', { hasText: 'Contas a pagar' })).toContainText(/300,00/)
    await expect(page.locator('.af-indicador', { hasText: 'Saldo disponível' })).toContainText(/800,00/)
    expect(erros).toEqual([])
  })
  test('novo lançamento, edição, categoria e exportação CSV', async ({ page }) => {
    const { db, erros } = await montar(page)
    await aba(page, 'Lançamentos')
    await page.getByRole('button', { name: 'Novo lançamento' }).click()
    await page.getByLabel('Descrição').fill('[TESTE-AF] Venda nova')
    await page.getByLabel('Valor (R$)').fill('15000')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Lançamento registrado.')).toBeVisible()
    const linha = page.locator('.af-acesso-member', { hasText: 'Venda nova' })
    await expect(linha).toContainText(/150,00/)
    await linha.getByRole('button', { name: 'Editar lançamento' }).click()
    await page.getByLabel('Valor (R$)').fill('25000')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Lançamento atualizado.')).toBeVisible()
    await expect(linha).toContainText(/250,00/)
    await page.getByPlaceholder('Nova categoria').fill('[TESTE-AF] Assinaturas')
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
    await expect(page.locator('.af-acesso-role', { hasText: 'Assinaturas' })).toBeVisible()
    const baixar = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Exportar CSV' }).click()
    const csv = readFileSync(await (await baixar).path(), 'utf8')
    expect(csv).toContain('[TESTE-AF] Venda nova')
    expect(csv).toContain('250,00')
    expect(db.lanc.length).toBe(3)
    expect(erros).toEqual([])
  })
  for (const largura of [768, 1280]) test('sem rolagem horizontal em ' + largura + 'px', async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 })
    const { erros } = await montar(page)
    for (const nome of ['Painel', 'Lançamentos', 'Contas', 'Fluxo de caixa', 'Relatórios', 'Histórico']) {
      await aba(page, nome)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), nome).toBeLessThanOrEqual(1)
    }
    expect(erros).toEqual([])
  })
})

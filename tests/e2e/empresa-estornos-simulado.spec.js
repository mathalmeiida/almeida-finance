// Almeida Empresas: estornos na INTERFACE com dados SIMULADOS.
// Todo o tráfego do Supabase é interceptado. NÃO é teste de integração real.
import { test, expect } from '@playwright/test'
const UID = '00000000-0000-4000-8000-0000000000e1', EMP = '00000000-0000-4000-8000-0000000000e2'
const hoje = new Date().toLocaleDateString('sv-SE')
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
function sessao() {
  const t = Math.floor(Date.now() / 1000)
  const user = { id: UID, email: 'titular@exemplo.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Titular Teste' } }
  return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: t + 3600, iat: t }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, user }
}
const perfil = { id: UID, nome: 'Titular Teste', email: 'titular@exemplo.invalid', saldo_base: 0, saldo_base_data: hoje, modo_limite: 'auto', reserva_percentual: 20, reserva_atual: 0, reserva_configurada: true, comece_por_aqui_dispensado: true, cor_tema: 'claro', papel: 'usuario', ativo: true, onboarding_concluido: true, subscription_plan: 'empresas' }

async function montar(page, papel) {
  const db = { chamadas: [], lanc: [
    { id: 'l1', tipo: 'receita', situacao: 'realizado', descricao: '[TESTE-AF] Receita', valor_centavos: 100000, valor_realizado_centavos: 0, data: hoje, categoria: 'vendas', vencimento: null },
    { id: 'l2', tipo: 'despesa', situacao: 'previsto', descricao: '[TESTE-AF] Conta a pagar', valor_centavos: 50000, valor_realizado_centavos: 20000, data: hoje, categoria: 'fornecedores', vencimento: hoje }],
    movs: [{ id: 'm1', lancamento_id: 'l2', valor_centavos: 20000, data: hoje, estornado: false }] }
  const erros = []
  page.on('pageerror', e => erros.push(e.message))
  await page.addInitScript(s => { for (const ref of ['gxfcfpdwyjqcrfssxgbi', 'ievccupeijzuzhomphwn']) localStorage.setItem('sb-' + ref + '-auth-token', s); localStorage.setItem('almeida_apresentacao_publica_vista', '1') }, JSON.stringify(sessao()))
  await page.route(/https:\/\/[^/]+\.supabase\.co\/.*/, async route => {
    const req = route.request(), p = new URL(req.url()).pathname
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    const objeto = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(sessao().user) : json({})
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop(), a = req.postDataJSON() || {}
      db.chamadas.push(fn)
      if (fn === 'af_empresa_acao') return json(a.p_acao === 'listar' ? { empresas: [{ id: EMP, nome: '[TESTE-AF] Empresa', papel }], convites: [], pode_criar: false } : { id: EMP, nome: '[TESTE-AF] Empresa', papel, membros: [], convites: [], limite: 2 })
      if (fn === 'af_empresa_fin_config') return json({ papel, saldo_inicial_centavos: 0, saldo_inicial_data: null })
      if (fn === 'af_empresa_historico') return json([])
      if (fn === 'af_empresa_estornar_movimento') {
        const mv = db.movs.find(x => x.id === a.p_id)
        if (mv.estornado) return json({ message: 'Este pagamento já foi estornado', code: '22023' }, 400)
        Object.assign(mv, { estornado: true, estornado_em: new Date().toISOString(), motivo_estorno: a.p_motivo })
        db.lanc.find(x => x.id === mv.lancamento_id).valor_realizado_centavos -= mv.valor_centavos
        return json(null)
      }
      if (fn === 'af_empresa_excluir_lancamento') { db.lanc = db.lanc.filter(x => x.id !== a.p_id); return json(null) }
      return json(null)
    }
    if (p.startsWith('/rest/v1/perfis')) return json(objeto ? perfil : [perfil])
    if (p === '/rest/v1/af_empresa_lancamentos') return json(db.lanc)
    if (p === '/rest/v1/af_empresa_movimentos') return json(db.movs)
    if (p.startsWith('/rest/v1/')) return json(objeto ? null : [])
    return json({})
  })
  await page.goto('/acessos?aba=empresas')
  await page.getByRole('tab', { name: 'Contas' }).click()
  await expect(page.getByText(/Pago R\$\s200,00 de R\$\s500,00/)).toBeVisible()
  return { db, erros }
}

test.describe('Almeida Empresas: estornos (dados SIMULADOS, sem Supabase real)', () => {
  test('titular: motivo obrigatório, estorno, exclusão bloqueada e depois liberada', async ({ page }) => {
    const { db, erros } = await montar(page, 'titular')
    const lixeira = page.getByRole('button', { name: 'Excluir lançamento' }).first()
    await expect(lixeira).toBeDisabled()
    await page.getByRole('button', { name: 'Estornar' }).click()
    const confirmar = page.getByRole('button', { name: 'Confirmar estorno' })
    await expect(confirmar).toBeDisabled()
    await page.getByLabel('Motivo do estorno').fill('[TESTE-AF] lançado em duplicidade')
    await confirmar.click()
    await expect(page.getByText('Estorno registrado.')).toBeVisible()
    await expect(page.getByText(/Estornado em .*duplicidade/)).toBeVisible()
    await expect(page.getByText(/Pago R\$\s0,00 de R\$\s500,00/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Estornar' })).toHaveCount(0)
    await expect(lixeira).toBeEnabled()
    await lixeira.click()
    await page.getByRole('button', { name: 'Excluir', exact: true }).click()
    await expect(page.getByText('Lançamento excluído.')).toBeVisible()
    expect(db.chamadas).toContain('af_empresa_estornar_movimento')
    expect(db.chamadas).toContain('af_empresa_excluir_lancamento')
    await page.getByRole('tab', { name: 'Painel' }).click()
    await expect(page.locator('.af-indicador', { hasText: 'Contas a pagar' })).toContainText(/0,00/)
    for (const aba of ['Lançamentos', 'Fluxo de caixa', 'Relatórios', 'Histórico']) await page.getByRole('tab', { name: aba }).click()
    expect(erros).toEqual([])
  })
  test('gestor: sem estornar e sem excluir', async ({ page }) => {
    const { erros } = await montar(page, 'gestor')
    await expect(page.getByRole('button', { name: 'Estornar' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Excluir lançamento' })).toHaveCount(0)
    expect(erros).toEqual([])
  })
  test('colaborador no celular: somente leitura e sem rolagem horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    const { erros } = await montar(page, 'colaborador')
    await expect(page.getByRole('button', { name: 'Editar lançamento' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Estornar' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
    expect(erros).toEqual([])
  })
})

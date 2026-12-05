// Almeida Empresas — Home e financeiro com Supabase SIMULADO (sem banco real).
// Uso: npx playwright test -c playwright.empresas.config.js
import { test, expect } from '@playwright/test'

const UID = '00000000-0000-4000-8000-0000000000e1', EMP = '00000000-0000-4000-8000-0000000000e2'
const iso = d => d.toLocaleDateString('sv-SE')
const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
const hoje = dia(0)
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const user = { id: UID, email: 'titular@exemplo.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Titular Teste' } }
const sessao = () => { const t = Math.floor(Date.now() / 1000); return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: t + 3600, iat: t }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, user } }
const perfil = { id: UID, nome: 'Titular Teste', email: user.email, saldo_base: 0, saldo_base_data: hoje, modo_limite: 'auto', reserva_percentual: 20, reserva_atual: 0, reserva_configurada: true, comece_por_aqui_dispensado: true, cor_tema: 'claro', papel: 'usuario', ativo: true, onboarding_concluido: true, subscription_plan: 'empresas', preferencias: { configuracao_inicial: { completado: true } } }
const idDe = u => (u.searchParams.get('id') || '').replace('eq.', '')

function dadosPadrao() {
  return {
    papel: 'titular',
    config: { saldo_inicial_centavos: 1000000, saldo_inicial_data: '2000-01-01', reserva_pct: 20 },
    lanc: [
      { id: 'l1', tipo: 'receita', situacao: 'realizado', descricao: '[TESTE-AF] Venda balcão', valor_centavos: 500000, valor_realizado_centavos: 0, data: hoje, categoria: 'vendas', vencimento: null, contraparte: null, serie_id: null, parcela: null, parcelas: null },
      { id: 'l2', tipo: 'despesa', situacao: 'previsto', descricao: '[TESTE-AF] Fornecedor atrasado', valor_centavos: 80000, valor_realizado_centavos: 0, data: dia(-10), categoria: 'fornecedores', vencimento: dia(-3), contraparte: 'Distribuidora X', serie_id: null, parcela: null, parcelas: null },
      { id: 'l3', tipo: 'receita', situacao: 'previsto', descricao: '[TESTE-AF] Projeto cliente', valor_centavos: 200000, valor_realizado_centavos: 0, data: hoje, categoria: 'servicos', vencimento: dia(5), contraparte: 'Cliente Beta', serie_id: null, parcela: null, parcelas: null },
      { id: 'l4', tipo: 'despesa', situacao: 'previsto', descricao: '[TESTE-AF] Pró-labore', valor_centavos: 150000, valor_realizado_centavos: 0, data: hoje, categoria: 'pro_labore', vencimento: dia(2), contraparte: null, serie_id: null, parcela: null, parcelas: null },
      { id: 'l5', tipo: 'despesa', situacao: 'previsto', descricao: '[TESTE-AF] Aluguel (1/3)', valor_centavos: 300000, valor_realizado_centavos: 0, data: hoje, categoria: 'aluguel', vencimento: dia(20), contraparte: 'Imobiliária', serie_id: 's1', parcela: 1, parcelas: 3 },
    ],
    movs: [], cats: [], metas: [], receitasPessoais: [], rpc: [], prolabore: [], semV4: false,
  }
}

async function montar(page, { rota = '/empresas', ajustar } = {}) {
  const db = dadosPadrao()
  if (ajustar) ajustar(db)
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
      db.rpc.push({ fn, corpo })
      if (fn === 'af_meus_ambientes') return json({ pessoal: true, familia: false, empresas: true })
      if (fn === 'af_empresa_acao') return json(corpo?.p_acao === 'listar' ? { empresas: [{ id: EMP, nome: '[TESTE-AF] Empresa', papel: db.papel }], convites: [], pode_criar: false } : { nome: '[TESTE-AF] Empresa', papel: db.papel, membros: [], convites: [], limite: 2 })
      if (fn === 'af_empresa_fin_config') return json({ papel: db.papel, ...db.config })
      if (fn === 'af_empresa_definir_reserva') { db.config.reserva_pct = corpo.p_pct; return json(null) }
      if (fn === 'af_empresa_definir_saldo_inicial') { db.config.saldo_inicial_centavos = corpo.p_valor; db.config.saldo_inicial_data = corpo.p_data; return json(null) }
      if (fn === 'af_empresa_excluir_serie') { const alvo = db.lanc.find(l => l.id === corpo.p_id); const antes = db.lanc.length; db.lanc = db.lanc.filter(l => !(l.serie_id === alvo.serie_id && l.vencimento >= alvo.vencimento && !l.valor_realizado_centavos)); return json(antes - db.lanc.length) }
      if (fn === 'af_empresa_excluir_lancamento') { db.lanc = db.lanc.filter(l => l.id !== corpo.p_id); return json(null) }
      if (fn === 'af_empresa_historico') return json([])
      if (fn === 'af_empresa_prolabore_para_pessoal') {
        if (db.semV4) return json({ code: 'PGRST202', message: 'Could not find the function' }, 404)
        // Servidor idempotente: um pagamento → uma receita.
        if (!db.prolabore.includes(corpo.p_movimento)) db.prolabore.push(corpo.p_movimento)
        return json('rec-' + corpo.p_movimento)
      }
      return json(null)
    }
    if (p.startsWith('/rest/v1/perfis')) return json(objeto ? perfil : [perfil])
    if (p === '/rest/v1/af_empresa_lancamentos') {
      if (m === 'POST') for (const l of [].concat(corpo)) db.lanc.unshift({ contraparte: null, serie_id: null, parcela: null, parcelas: null, contato_id: null, ...l, id: 'n' + db.lanc.length, valor_realizado_centavos: 0 })
      if (m === 'PATCH') Object.assign(db.lanc.find(l => l.id === idDe(u)), corpo)
      return json(m === 'GET' ? db.lanc : [], m === 'POST' ? 201 : 200)
    }
    if (p === '/rest/v1/af_empresa_movimentos') {
      if (m === 'POST') {
        const mov = { ...corpo, id: 'm' + db.movs.length, estornado: false }
        db.movs.push(mov); db.lanc.find(l => l.id === corpo.lancamento_id).valor_realizado_centavos += corpo.valor_centavos
        return json(objeto ? { id: mov.id } : [{ id: mov.id }], 201)
      }
      return json(db.movs)
    }
    if (p === '/rest/v1/af_empresa_categorias') return json(m === 'GET' ? db.cats : [], m === 'POST' ? 201 : 200)
    if (p === '/rest/v1/af_empresa_metas') return json(m === 'GET' ? db.metas : [], m === 'POST' ? 201 : 200)
    if (p === '/rest/v1/receitas' && m === 'POST') { db.receitasPessoais.push(...[].concat(corpo)); return json([], 201) }
    if (p.startsWith('/rest/v1/')) return json(objeto ? null : [])
    return json({})
  })
  await page.goto(rota)
  return { db, erros }
}
const semRolagemLateral = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test.describe('Almeida Empresas: Home (dados SIMULADOS, sem Supabase real)', () => {
  test('card de caixa, pode gastar hoje, cards inteligentes e calendário', async ({ page }) => {
    const { erros } = await montar(page)
    await expect(page.getByTestId('saldo-caixa')).toHaveText(/15\.000,00/)
    // 15.000 − 800 (atrasada) − 1.500 (pró-labore antes da entrada) = 12.700; − 20% = 10.160; ÷ 5 dias
    await expect(page.getByTestId('pode-gastar')).toHaveText(/2\.032,00/)
    const cards = page.getByTestId('cards-inteligentes')
    await expect(cards.locator('[data-alerta]').first()).toHaveAttribute('data-alerta', 'pagar-atrasadas')
    await expect(cards).toContainText('1 conta a pagar atrasada')
    await expect(page.getByRole('heading', { name: 'Calendário financeiro' })).toBeVisible()
    await expect(page.getByTestId('compromissos')).toContainText('Distribuidora X')
    expect(await page.locator('.recharts-wrapper, canvas').count()).toBe(0)
    await page.getByRole('button', { name: 'Como calculamos' }).click()
    await expect(page.getByText('= Por dia')).toBeVisible()
    expect(erros).toEqual([])
  })

  test('ocultar valores também esconde os valores dos cards inteligentes', async ({ page }) => {
    await montar(page)
    await expect(page.getByTestId('cards-inteligentes')).toContainText('800,00')
    await page.getByTestId('card-caixa').getByRole('button', { name: 'Mostrar ou ocultar valores' }).click()
    await expect(page.getByTestId('cards-inteligentes')).not.toContainText('800,00')
    await expect(page.getByTestId('saldo-caixa')).not.toHaveText(/15\.000/)
  })

  test('pagar conta atrasada direto da Home', async ({ page }) => {
    const { db, erros } = await montar(page)
    const linha = page.getByTestId('compromissos').locator('li', { hasText: 'Fornecedor atrasado' })
    await linha.getByRole('button', { name: 'Pagar' }).click()
    await expect(page.getByLabel('Valor da baixa')).toHaveValue(/800,00/)
    await page.getByRole('button', { name: 'Confirmar pagamento' }).click()
    await expect(page.getByText('Pagamento registrado.')).toBeVisible()
    expect(db.movs).toEqual([expect.objectContaining({ lancamento_id: 'l2', valor_centavos: 80000, data: hoje })])
    await expect(page.getByTestId('cards-inteligentes')).not.toContainText('conta a pagar atrasada')
    await expect(page.getByTestId('saldo-caixa')).toHaveText(/14\.200,00/)
    expect(erros).toEqual([])
  })

  test('pagamento acima do aberto é bloqueado antes de enviar', async ({ page }) => {
    const { db } = await montar(page)
    await page.getByTestId('compromissos').locator('li', { hasText: 'Fornecedor atrasado' }).getByRole('button', { name: 'Pagar' }).click()
    await page.getByLabel('Valor da baixa').fill('80001')
    await page.getByRole('button', { name: 'Confirmar pagamento' }).click()
    await expect(page.getByRole('alert')).toContainText('Informe um valor entre')
    expect(db.movs.length).toBe(0)
  })

  test('pró-labore pago vai ao Almeida Pessoal pelo servidor, sem gravar receita no navegador', async ({ page }) => {
    const { db, erros } = await montar(page)
    await page.getByTestId('compromissos').locator('li', { hasText: 'Pró-labore' }).getByRole('button', { name: 'Pagar' }).click()
    await page.getByLabel(/Este pró-labore é meu/).check()
    await page.getByRole('button', { name: 'Confirmar pagamento' }).click()
    await expect(page.getByText(/também entrou nas suas receitas pessoais/)).toBeVisible()
    const mov = db.movs.find(m => m.lancamento_id === 'l4')
    expect(db.rpc.filter(r => r.fn === 'af_empresa_prolabore_para_pessoal').map(r => r.corpo)).toEqual([{ p_movimento: mov.id }])
    expect(db.receitasPessoais).toEqual([])
    expect(db.prolabore).toEqual([mov.id])
    expect(erros).toEqual([])
  })

  test('pró-labore sem a atualização do banco usa a gravação direta, uma vez', async ({ page }) => {
    const { db } = await montar(page, { ajustar: d => { d.semV4 = true } })
    await page.getByTestId('compromissos').locator('li', { hasText: 'Pró-labore' }).getByRole('button', { name: 'Pagar' }).click()
    await page.getByLabel(/Este pró-labore é meu/).check()
    await page.getByRole('button', { name: 'Confirmar pagamento' }).click()
    await expect(page.getByText(/também entrou nas suas receitas pessoais/)).toBeVisible()
    expect(db.receitasPessoais).toEqual([expect.objectContaining({ usuario_id: UID, valor: 1500, categoria: 'Salário', data: hoje, descricao: 'Pró-labore • [TESTE-AF] Empresa' })])
  })

  test('toque duplo em Confirmar registra um único pagamento', async ({ page }) => {
    const { db } = await montar(page)
    await page.getByTestId('compromissos').locator('li', { hasText: 'Fornecedor atrasado' }).getByRole('button', { name: 'Pagar' }).click()
    await page.getByRole('button', { name: 'Confirmar pagamento' }).dblclick()
    await expect(page.getByText('Pagamento registrado.')).toBeVisible()
    expect(db.movs.length).toBe(1)
  })

  test('fluxo de caixa e projeção mostram 12 meses', async ({ page }) => {
    await montar(page, { rota: '/empresas?secao=fluxo' })
    await expect(page.getByRole('region', { name: 'Fluxo de caixa' }).locator('tbody tr')).toHaveCount(12)
    await page.getByLabel('Gestão empresarial').getByRole('button', { name: 'Projeção', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Saldo projetado por mês' }).locator('li')).toHaveCount(12)
  })

  test('card de saúde financeira abre o módulo', async ({ page }) => {
    await montar(page)
    await page.getByTestId('card-saude').click()
    await expect(page).toHaveURL(/modulo=saude/)
    await expect(page.getByTestId('nota-saude')).toContainText('/100')
  })

  test('caixa e reserva: titular altera a reserva de segurança', async ({ page }) => {
    const { db } = await montar(page)
    await page.getByRole('button', { name: 'Editar caixa da empresa' }).click()
    await page.getByLabel('Reserva de segurança em porcentagem').evaluate(el => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '30')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect.poll(() => db.rpc.find(r => r.fn === 'af_empresa_definir_reserva')?.corpo?.p_pct).toBe(30)
    expect(db.rpc.some(r => r.fn === 'af_empresa_definir_saldo_inicial')).toBe(false)
    await expect(page.getByTestId('card-caixa')).toContainText('reserva 30%')
  })

  test('empresa nova: primeiros passos e saldo inicial', async ({ page }) => {
    const { db } = await montar(page, { ajustar: d => { d.lanc = []; d.config = { saldo_inicial_centavos: 0, saldo_inicial_data: null, reserva_pct: 20 } } })
    const passos = page.getByTestId('primeiros-passos')
    await expect(passos).toContainText('0 de 4 passos')
    await passos.getByRole('button', { name: /quanto a empresa tem em caixa/ }).click()
    await page.getByLabel('Valor em caixa').fill('2500000')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect.poll(() => db.rpc.find(r => r.fn === 'af_empresa_definir_saldo_inicial')?.corpo?.p_valor).toBe(2500000)
    await expect(page.getByTestId('saldo-caixa')).toHaveText(/25\.000,00/)
    await expect(passos).toContainText('1 de 4 passos')
  })

  test('colaborador só consulta: sem pagar, sem registrar, sem editar caixa', async ({ page }) => {
    const { erros } = await montar(page, { ajustar: d => { d.papel = 'colaborador' } })
    await expect(page.getByTestId('saldo-caixa')).toHaveText(/15\.000,00/)
    await expect(page.getByTestId('compromissos').getByRole('button', { name: /^(Pagar|Receber)$/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Editar caixa da empresa' })).toHaveCount(0)
    await expect(page.getByTestId('primeiros-passos')).toHaveCount(0)
    await expect(page.locator('[data-atalho="registrar"]')).toHaveCount(0)
    expect(erros).toEqual([])
  })

  for (const [largura, altura] of [[390, 844], [768, 1024], [1280, 900]]) test(`sem rolagem horizontal em ${largura}px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura })
    const { erros } = await montar(page)
    await expect(page.getByTestId('saldo-caixa')).toHaveText(/15\.000,00/)
    expect(await semRolagemLateral(page)).toBeLessThanOrEqual(1)
    expect(erros).toEqual([])
  })
})

test.describe('Almeida Empresas: contas recorrentes e séries (dados SIMULADOS)', () => {
  test('conta a pagar mensal cria a série inteira em um envio', async ({ page }) => {
    const { db, erros } = await montar(page, { rota: '/empresas/financeiro?novo=1&tipo=despesa&situacao=previsto' })
    await page.getByLabel('Descrição').fill('[TESTE-AF] Internet')
    await page.getByLabel('Valor (R$)').fill('19990')
    await page.getByLabel('Fornecedor (opcional)').fill('Operadora Y')
    await page.getByLabel('Repetir').selectOption('mensal')
    await page.getByLabel('Quantos meses').fill('3')
    await expect(page.getByTestId('previa-serie')).toContainText('3 contas de R$')
    await expect(page.getByTestId('previa-serie')).toContainText('599,70')
    const antes = db.lanc.length
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText(/3 contas criadas/)).toBeVisible()
    const novos = db.lanc.slice(0, db.lanc.length - antes)
    expect(novos.length).toBe(3)
    expect(new Set(novos.map(n => n.serie_id)).size).toBe(1)
    expect(novos.every(n => n.valor_centavos === 19990 && n.contraparte === 'Operadora Y' && n.parcelas === 3 && n.empresa_id === EMP && n.situacao === 'previsto')).toBe(true)
    expect(erros).toEqual([])
  })

  test('parcelar divide o valor sem perder centavos', async ({ page }) => {
    const { db } = await montar(page, { rota: '/empresas/financeiro?novo=1&tipo=despesa&situacao=previsto' })
    await page.getByLabel('Descrição').fill('[TESTE-AF] Máquina')
    await page.getByLabel('Repetir').selectOption('parcelar')
    await page.getByLabel('Valor total (R$)').fill('100000')
    await page.getByLabel('Parcelas').fill('3')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText(/3 contas criadas/)).toBeVisible()
    const serie = db.lanc.filter(l => l.descricao.startsWith('[TESTE-AF] Máquina'))
    expect(serie.reduce((s, l) => s + l.valor_centavos, 0)).toBe(100000)
  })

  test('excluir série: esta e as próximas', async ({ page }) => {
    const { db, erros } = await montar(page, { rota: '/empresas/financeiro?aba=contas', ajustar: d => {
      d.lanc.push({ ...d.lanc[4], id: 'l6', descricao: '[TESTE-AF] Aluguel (2/3)', vencimento: dia(50), parcela: 2 }, { ...d.lanc[4], id: 'l7', descricao: '[TESTE-AF] Aluguel (3/3)', vencimento: dia(80), parcela: 3 })
    } })
    const linha = page.locator('.af-acesso-member', { hasText: 'Aluguel (2/3)' })
    await expect(linha).toContainText('Imobiliária')
    await linha.getByRole('button', { name: 'Excluir lançamento' }).click()
    await page.getByRole('button', { name: 'Esta e as próximas' }).click()
    await expect(page.getByText('2 contas excluídas')).toBeVisible()
    expect(db.rpc.find(r => r.fn === 'af_empresa_excluir_serie')?.corpo).toEqual({ p_id: 'l6' })
    expect(db.lanc.map(l => l.id)).toContain('l5')
    expect(erros).toEqual([])
  })

  test('aviso da Home abre os lançamentos já filtrados', async ({ page }) => {
    await montar(page)
    await page.getByTestId('cards-inteligentes').locator('[data-alerta="pagar-atrasadas"]').getByRole('button', { name: 'Ver contas' }).click()
    await expect(page).toHaveURL(/status=atrasado/)
    await expect(page.getByText('1 de 5 lançamentos')).toBeVisible()
  })

  test('calendário abre o registro já com a data do dia', async ({ page }) => {
    await montar(page)
    await page.getByRole('button', { name: 'Adicionar movimentação' }).click()
    await page.getByRole('button', { name: 'Receita', exact: true }).click()
    await expect(page).toHaveURL(/novo=1/)
    await expect(page.getByRole('dialog').or(page.locator('form')).first()).toBeVisible()
    await expect(page.getByLabel('Data', { exact: true })).toHaveValue(hoje)
  })
})

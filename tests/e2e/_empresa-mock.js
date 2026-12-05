// Supabase SIMULADO para os testes de interface do Almeida Empresas (v4).
// Intercepta toda chamada *.supabase.co; nada chega a um banco real.
// As regras do servidor necessárias à interface (total do orçamento,
// numeração, conversão única, trava de mês fechado) são imitadas aqui.
import { expect } from '@playwright/test'

export const UID = '00000000-0000-4000-8000-0000000000e1'
export const EMP = '00000000-0000-4000-8000-0000000000e2'
const iso = d => d.toLocaleDateString('sv-SE')
export const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
export const hoje = dia(0)
const mesAnt = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return iso(d).slice(0, 7) }
export const MES_ANTERIOR = mesAnt()
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const user = { id: UID, email: 'titular@exemplo.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { nome: 'Titular Teste' } }
const sessao = () => { const t = Math.floor(Date.now() / 1000); return { access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aud: 'authenticated', exp: t + 3600, iat: t }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, user } }
const perfil = { id: UID, nome: 'Titular Teste', email: user.email, saldo_base: 0, saldo_base_data: hoje, modo_limite: 'auto', reserva_percentual: 20, reserva_atual: 0, reserva_configurada: true, comece_por_aqui_dispensado: true, cor_tema: 'claro', papel: 'usuario', ativo: true, onboarding_concluido: true, subscription_plan: 'empresas', preferencias: { configuracao_inicial: { completado: true } } }
const eqDe = (u, k) => (u.searchParams.get(k) || '').replace(/^eq\./, '')
const L = (x) => ({ tipo: 'receita', situacao: 'realizado', valor_realizado_centavos: 0, vencimento: null, contraparte: null, serie_id: null, parcela: null, parcelas: null, contato_id: null, categoria: 'vendas', data: hoje, ...x })

export function dadosEmpresa() {
  return {
    papel: 'titular', pendenteV4: false,
    config: { saldo_inicial_centavos: 1000000, saldo_inicial_data: '2000-01-01', reserva_pct: 20 },
    lanc: [
      L({ id: 'l1', descricao: '[TESTE-AF] Venda balcão', valor_centavos: 500000 }),
      L({ id: 'l2', tipo: 'receita', situacao: 'previsto', descricao: '[TESTE-AF] Projeto atrasado', valor_centavos: 120000, vencimento: dia(-40), categoria: 'servicos', contraparte: 'Padaria Sol', contato_id: 'c1' }),
      L({ id: 'l3', tipo: 'receita', situacao: 'previsto', descricao: '[TESTE-AF] Parcela futura', valor_centavos: 80000, vencimento: dia(10), contraparte: 'Padaria Sol', contato_id: 'c1' }),
      L({ id: 'l4', tipo: 'despesa', situacao: 'previsto', descricao: '[TESTE-AF] Fornecedor', valor_centavos: 30000, vencimento: dia(3), categoria: 'fornecedores', contraparte: 'Distribuidora X' }),
      L({ id: 'l5', tipo: 'receita', situacao: 'previsto', descricao: '[TESTE-AF] Cliente sem cadastro', valor_centavos: 10000, vencimento: dia(-5), contraparte: 'Mercado Bom' }),
    ],
    movs: [], contatos: [{ id: 'c1', nome: 'Padaria Sol', tipo: 'cliente', documento: '11222333000181', email: 'compras@padaria.com.br', telefone: '11988887777', observacao: null, ativo: true, criado_em: hoje }],
    orcs: [], cobrancas: [], fechamentos: [], docs: [], objetos: [], pref: null, rpc: [], posts: [],
  }
}

export async function montarEmpresa(page, { rota = '/empresas', ajustar } = {}) {
  const db = dadosEmpresa()
  if (ajustar) ajustar(db)
  const erros = []
  page.on('pageerror', e => erros.push(e.message))
  await page.addInitScript(s => { for (const r of ['gxfcfpdwyjqcrfssxgbi', 'ievccupeijzuzhomphwn']) localStorage.setItem('sb-' + r + '-auth-token', s); localStorage.setItem('almeida_apresentacao_publica_vista', '1') }, JSON.stringify(sessao()))
  const ausente = json => json({ code: '42P01', message: 'relation does not exist' }, 404)
  await page.route(/https:\/\/[^/]+\.supabase\.co\/.*/, async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, m = req.method()
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) })
    let corpo = null
    if (['POST', 'PATCH', 'DELETE'].includes(m)) { try { corpo = req.postDataJSON() } catch { corpo = null } }
    const objeto = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
    const um = (lista, s = 200) => json(objeto ? lista[0] ?? null : lista, s)
    if (p.startsWith('/auth/v1/')) return p.endsWith('/user') ? json(user) : json({})
    if (p.startsWith('/storage/v1/object/sign/')) return json({ signedURL: '/object/sign/x?token=t' })
    if (p.startsWith('/storage/v1/object/')) {
      const caminho = decodeURIComponent(p.replace(/^\/storage\/v1\/object\/(af-empresa-documentos\/)?/, ''))
      if (m === 'POST') { db.objetos.push(caminho); return json({ Key: 'af-empresa-documentos/' + caminho }) }
      if (m === 'DELETE') { const nomes = corpo?.prefixes || []; db.objetos = db.objetos.filter(o => !nomes.includes(o)); return json([]) }
      return json({})
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop()
      db.rpc.push({ fn, corpo })
      if (fn === 'af_meus_ambientes') return json({ pessoal: true, familia: false, empresas: true })
      if (fn === 'af_empresa_acao') return json(corpo?.p_acao === 'listar' ? { empresas: [{ id: EMP, nome: '[TESTE-AF] Empresa', papel: db.papel }], convites: [], pode_criar: false } : { nome: '[TESTE-AF] Empresa', papel: db.papel, membros: [], convites: [], limite: 2 })
      if (fn === 'af_empresa_fin_config') return json({ papel: db.papel, ...db.config })
      if (fn === 'af_empresa_converter_orcamento') {
        const o = db.orcs.find(x => x.id === corpo.p_id)
        if (o.status === 'convertido') return json({ code: '22023', message: 'Este orçamento já foi convertido em venda' }, 400)
        const n = corpo.p_parcelas, base = Math.floor(o.total_centavos / n), ids = []
        for (let i = 1; i <= n; i++) { const id = 'cv' + db.lanc.length; ids.push(id); db.lanc.unshift(L({ id, situacao: 'previsto', descricao: `Orçamento nº ${o.numero} • ${o.titulo}${n > 1 ? ` (${i}/${n})` : ''}`, valor_centavos: base + (i === 1 ? o.total_centavos - base * n : 0), vencimento: corpo.p_primeiro_vencimento, contraparte: o.cliente_nome, contato_id: o.contato_id, categoria: corpo.p_categoria })) }
        o.status = 'convertido'
        return json({ lancamentos: ids, serie_id: n > 1 ? 's' : null, total_centavos: o.total_centavos })
      }
      if (fn === 'af_empresa_fechar_mes') { db.fechamentos.push({ mes: corpo.p_mes, fechado_em: new Date().toISOString(), resumo: corpo.p_resumo }); return json(null) }
      if (fn === 'af_empresa_reabrir_mes') { db.fechamentos = db.fechamentos.filter(f => f.mes !== corpo.p_mes); return json(null) }
      if (fn === 'af_empresa_historico') return json([])
      return json(null)
    }
    if (p.startsWith('/rest/v1/perfis')) return json(objeto ? perfil : [perfil])
    if (p === '/rest/v1/af_push_config') return json(objeto ? { public_key: 'x' } : [{ public_key: 'x' }])
    if (p === '/rest/v1/af_empresa_lancamentos') {
      if (m === 'POST') for (const l of [].concat(corpo)) db.lanc.unshift(L({ ...l, id: 'n' + db.lanc.length }))
      if (m === 'PATCH') Object.assign(db.lanc.find(l => l.id === eqDe(u, 'id')), corpo)
      return json(m === 'GET' ? db.lanc : [], m === 'POST' ? 201 : 200)
    }
    if (p === '/rest/v1/af_empresa_movimentos') {
      if (m === 'POST') { const mov = { ...corpo, id: 'm' + db.movs.length, estornado: false }; db.movs.push(mov); db.lanc.find(l => l.id === corpo.lancamento_id).valor_realizado_centavos += corpo.valor_centavos; return um([{ id: mov.id }], 201) }
      return json(db.movs)
    }
    const v4 = ['/rest/v1/af_empresa_contatos', '/rest/v1/af_empresa_orcamentos', '/rest/v1/af_empresa_cobrancas', '/rest/v1/af_empresa_fechamentos', '/rest/v1/af_empresa_documentos', '/rest/v1/af_empresa_notif_pref']
    if (v4.includes(p) && db.pendenteV4) return ausente(json)
    if (p === '/rest/v1/af_empresa_contatos') {
      if (m === 'POST') { const c = { ativo: true, criado_em: hoje, documento: null, email: null, telefone: null, observacao: null, ...corpo, id: 'c' + (db.contatos.length + 1) }; if (db.contatos.some(x => x.nome.toLowerCase() === c.nome.toLowerCase())) return json({ code: '23505', message: 'duplicate key value violates unique constraint' }, 409); db.contatos.push(c); return um([c], 201) }
      if (m === 'PATCH') { const c = db.contatos.find(x => x.id === eqDe(u, 'id')); Object.assign(c, corpo); return um([c]) }
      if (m === 'DELETE') { db.contatos = db.contatos.filter(x => x.id !== eqDe(u, 'id')); return json([]) }
      return json(db.contatos)
    }
    if (p === '/rest/v1/af_empresa_orcamentos') {
      const total = o => o.itens.reduce((s, i) => s + Math.round(i.quantidade * i.valor_unit_centavos), 0) - (o.desconto_centavos || 0)
      if (m === 'POST') { db.posts.push(corpo); const o = { ...corpo, id: 'o' + (db.orcs.length + 1), numero: db.orcs.length + 1, status: corpo.status || 'rascunho' }; o.total_centavos = total(o); db.orcs.unshift(o); return um([o], 201) }
      if (m === 'PATCH') { const o = db.orcs.find(x => x.id === eqDe(u, 'id')); if (o.status === 'convertido') return json({ code: '42501', message: 'Orçamento convertido em venda não pode ser alterado' }, 403); Object.assign(o, corpo); o.total_centavos = total(o); return um([o]) }
      if (m === 'DELETE') { db.orcs = db.orcs.filter(x => x.id !== eqDe(u, 'id')); return json([]) }
      return json(db.orcs)
    }
    if (p === '/rest/v1/af_empresa_cobrancas') {
      if (m === 'POST') { if ('empresa_id' in corpo) return json({ code: '42501', message: 'permission denied for column empresa_id' }, 403); const c = { ...corpo, id: 'cb' + db.cobrancas.length, criado_em: new Date().toISOString() }; db.cobrancas.push(c); return um([c], 201) }
      return json(db.cobrancas)
    }
    if (p === '/rest/v1/af_empresa_fechamentos') return json(db.fechamentos)
    if (p === '/rest/v1/af_empresa_documentos') {
      if (m === 'POST') { const d = { ...corpo, id: 'd' + db.docs.length, criado_em: new Date().toISOString() }; db.docs.unshift(d); return um([d], 201) }
      if (m === 'DELETE') { db.docs = db.docs.filter(x => x.id !== eqDe(u, 'id')); return json([]) }
      return json(db.docs)
    }
    if (p === '/rest/v1/af_empresa_notif_pref') {
      if (m === 'POST') { db.pref = corpo; return json([], 201) }
      return json(objeto ? db.pref : db.pref ? [db.pref] : [])
    }
    if (p.startsWith('/rest/v1/')) return json(objeto ? null : [])
    return json({})
  })
  await page.goto(rota)
  return { db, erros }
}

export async function abrirModulo(page, modulo, titulo) {
  await page.goto('/empresas?modulo=' + modulo)
  await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible()
}

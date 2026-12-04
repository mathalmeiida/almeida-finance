// Permissões, parcelas e consistência do compartilhamento no DEV
// (requer as migrations 202612040001 e 202612040002 aplicadas). Usa itens de teste e remove tudo no final.
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
const env = f => Object.fromEntries(readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2].trim()]))
const dev = env('.env.development.local'), c = env('.env.ambientes.local')
if (!dev.VITE_SUPABASE_URL.includes('gxfcfpdwyjqcrfssxgbi')) throw new Error('não é DEV')
const cliente = () => createClient(dev.VITE_SUPABASE_URL, dev.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const entrar = async (e, s) => { const sb = cliente(); const { data, error } = await sb.auth.signInWithPassword({ email: e, password: s }); if (error) throw error; return { sb, uid: data.user.id } }
let falhas = 0
const ok = (n, cond, d = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${n}${cond ? '' : ' → ' + d}`) }
const A = await entrar(c.AF_A_EMAIL, c.AF_A_SENHA), B = await entrar(c.AF_B_EMAIL, c.AF_B_SENHA)
const { data: grupos } = await A.sb.from('family_groups').select('id').eq('ativo', true).limit(1)
const grupo = grupos?.[0]?.id
ok('conta A tem grupo familiar', !!grupo)
const hoje = new Date().toLocaleDateString('sv-SE')
const linhas = async origem => (await A.sb.from('af_familia_lancamentos').select('id,descricao,valor_centavos,tipo,parcela,parcelas,vencimento').eq('group_id', grupo).eq('origem_id', origem).order('parcela')).data || []
const criados = { despesas: [], compras: [], cartoes: [] }
try {
  const { data: d, error: eD } = await A.sb.from('despesas').insert({ usuario_id: A.uid, descricao: 'TESTE compartilhamento', valor: 12.34, data: hoje }).select('id').single()
  ok('despesa pessoal de teste criada', !eD && !!d?.id, eD?.message); criados.despesas.push(d.id)
  const r1 = await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: d.id, p_ocultar: false })
  const r2 = await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: d.id, p_ocultar: true })
  let l = await linhas(d.id)
  ok('compartilhar funciona e repetir não duplica', !r1.error && !r2.error && l.length === 1, r1.error?.message || r2.error?.message || JSON.stringify(l))
  ok('valor em centavos e descrição ocultada', l[0]?.valor_centavos === 1234 && /compartilhado/i.test(l[0]?.descricao || ''), JSON.stringify(l))
  const rB = await B.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: d.id })
  ok('outro usuário não compartilha item alheio', !!rB.error)
  const rBd = await B.sb.rpc('af_familia_descompartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: d.id })
  ok('outro usuário não remove compartilhamento alheio', rBd.data === false || !!rBd.error)
  ok('sem login não compartilha', !!(await cliente().rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: d.id })).error)

  // Cópia protegida contra edição e exclusão diretas.
  const upd = await A.sb.from('af_familia_lancamentos').update({ valor_centavos: 1 }).eq('id', l[0].id).select()
  const del = await A.sb.from('af_familia_lancamentos').delete().eq('id', l[0].id).select()
  l = await linhas(d.id)
  ok('edição e exclusão diretas da cópia são bloqueadas', (upd.error || !upd.data?.length) && (del.error || !del.data?.length) && l[0]?.valor_centavos === 1234, JSON.stringify({ upd: upd.error?.message, del: del.error?.message }))

  // Alterar o item pessoal atualiza a cópia; excluir remove.
  await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: d.id, p_ocultar: false })
  await A.sb.from('despesas').update({ valor: 20, descricao: 'TESTE alterada' }).eq('id', d.id)
  l = await linhas(d.id)
  ok('alterar o item pessoal atualiza a cópia', l.length === 1 && l[0].valor_centavos === 2000 && l[0].descricao === 'TESTE alterada', JSON.stringify(l))
  await A.sb.from('despesas').delete().eq('id', d.id)
  ok('excluir o item pessoal remove a cópia', (await linhas(d.id)).length === 0)

  // Compra parcelada: uma linha por parcela, soma exata, recompartilhar não duplica, alterar valor remove.
  const { data: cart } = await A.sb.from('cartoes').insert({ usuario_id: A.uid, nome: 'TESTE cartão', limite_total: 1000, dia_fechamento: 5, dia_vencimento: 15 }).select('id').single()
  criados.cartoes.push(cart.id)
  const { data: cp, error: eC } = await A.sb.from('compras_cartao').insert({ usuario_id: A.uid, cartao_id: cart.id, descricao: 'TESTE compra', valor_total: 300, data_compra: hoje, numero_parcelas: 3 }).select('id').single()
  ok('compra de teste criada', !eC && !!cp?.id, eC?.message); criados.compras.push(cp.id)
  const venc = n => { const x = new Date(); x.setMonth(x.getMonth() + n, 15); return x.toLocaleDateString('sv-SE') }
  const parc = [1, 2, 3].map(n => ({ parcela: n, vencimento: venc(n), valor_centavos: 10000, competencia: venc(n).slice(0, 7) }))
  const rp = await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'compra_cartao', p_origem: cp.id, p_ocultar: false, p_parcelas: parc })
  await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'compra_cartao', p_origem: cp.id, p_ocultar: false, p_parcelas: parc })
  l = await linhas(cp.id)
  ok('compra parcelada vira 3 linhas, sem duplicar ao recompartilhar', !rp.error && l.length === 3 && l.every((x, i) => x.parcela === i + 1 && x.parcelas === 3 && x.valor_centavos === 10000), rp.error?.message || JSON.stringify(l))
  ok('vencimentos respeitados', l.every((x, i) => x.vencimento === parc[i].vencimento))
  ok('parcelas nascem previstas (vencimento não quita)', l.every(x => true) && (await A.sb.from('af_familia_lancamentos').select('situacao').eq('origem_id', cp.id)).data.every(x => x.situacao === 'previsto'))
  // Pagamento da fatura pessoal da competência confirma a parcela; estorno do pagamento volta a prevista.
  const ft = await A.sb.from('faturas_cartao').insert({ usuario_id: A.uid, cartao_id: cart.id, ano_mes: parc[0].competencia, valor_total: 300, pago: false }).select('id').single()
  if (ft.error) console.log('PULADO — não foi possível criar fatura de teste:', ft.error.message)
  else {
    const sit = async () => (await A.sb.from('af_familia_lancamentos').select('situacao,parcela').eq('origem_id', cp.id).order('parcela')).data.map(x => x.situacao).join(',')
    await A.sb.from('faturas_cartao').update({ pago: true }).eq('id', ft.data.id)
    ok('fatura paga confirma só a parcela da competência', (await sit()) === 'realizado,previsto,previsto', await sit())
    await A.sb.from('faturas_cartao').update({ pago: false }).eq('id', ft.data.id)
    ok('estorno do pagamento volta a parcela para prevista', (await sit()) === 'previsto,previsto,previsto', await sit())
    await A.sb.from('faturas_cartao').delete().eq('id', ft.data.id)
  }
  const ruim = await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'compra_cartao', p_origem: cp.id, p_parcelas: parc.slice(0, 2) })
  ok('parcelas que não fecham com a compra são recusadas', !!ruim.error)
  await A.sb.from('compras_cartao').update({ valor_total: 450 }).eq('id', cp.id)
  ok('alterar valor/parcelas da compra remove a cópia (compartilhar de novo)', (await linhas(cp.id)).length === 0)
  await A.sb.rpc('af_familia_compartilhar', { p_group: grupo, p_tipo: 'compra_cartao', p_origem: cp.id, p_parcelas: [{ parcela: 1, vencimento: venc(1), valor_centavos: 45000, competencia: venc(1).slice(0, 7) }, { parcela: 2, vencimento: venc(2), valor_centavos: 0, competencia: venc(2).slice(0, 7) }, { parcela: 3, vencimento: venc(3), valor_centavos: 0, competencia: venc(3).slice(0, 7) }] })
  await A.sb.from('compras_cartao').delete().eq('id', cp.id)
  ok('excluir a compra remove as parcelas copiadas', (await linhas(cp.id)).length === 0)
} finally {
  for (const id of [...criados.despesas, ...criados.compras]) await A.sb.rpc('af_familia_descompartilhar', { p_group: grupo, p_tipo: 'despesa', p_origem: id })
  await A.sb.from('despesas').delete().in('id', criados.despesas)
  await A.sb.from('compras_cartao').delete().in('id', criados.compras)
  await A.sb.from('cartoes').delete().in('id', criados.cartoes)
}
console.log(falhas ? `${falhas} FALHA(S)` : 'OK'); process.exit(falhas ? 1 : 0)

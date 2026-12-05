// Almeida Família — concorrência real e push no Supabase de HOMOLOGAÇÃO (nunca produção).
// Duas sessões reais (A = administrador, B = integrante do mesmo grupo de teste) disparam
// chamadas simultâneas e conferem que nada é pago, quitado ou reservado duas vezes.
// Requer as migrations 202612050001..202612060003 aplicadas no projeto.
//
// Variáveis (nada é lido de arquivos nem do histórico do Git):
//   AF_STG_URL, AF_STG_ANON_KEY            projeto de homologação (ref na lista abaixo)
//   AF_STG_GROUP                           grupo de teste onde A é admin e B é integrante
//   AF_STG_A_EMAIL, AF_STG_A_SENHA, AF_STG_B_EMAIL, AF_STG_B_SENHA
//   AF_STG_SERVICE_ROLE_KEY (opcional)     habilita o teste de reserva simultânea do push
// Uso: node supabase/tests/familia-concorrencia-staging.mjs
// Deixa no grupo de teste: 2 despesas divididas, 2 acertos, 1 mesada pausada e avisos cancelados.
import { createClient } from '@supabase/supabase-js'

const PERMITIDOS = ['wpmpfecbwygcieesydjx', 'gxfcfpdwyjqcrfssxgbi']
const PRODUCAO = 'ievccupeijzuzhomphwn'
const e = k => { const v = process.env[k]; if (!v) { console.error(`Defina ${k}`); process.exit(2) } return v }
const url = e('AF_STG_URL')
if (url.includes(PRODUCAO) || !PERMITIDOS.some(r => url.includes(`${r}.supabase.co`))) { console.error('BLOQUEADO: somente projetos de homologação/DEV'); process.exit(2) }
const G = e('AF_STG_GROUP')
const novo = key => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

let falhas = 0
const ok = (n, c, d = '') => { if (!c) falhas++; console.log(`${c ? 'PASS' : 'FALHA'} — ${n}${d ? ` ${d}` : ''}`) }

const A = novo(e('AF_STG_ANON_KEY')), B = novo(e('AF_STG_ANON_KEY'))
const la = await A.auth.signInWithPassword({ email: e('AF_STG_A_EMAIL'), password: e('AF_STG_A_SENHA') })
const lb = await B.auth.signInWithPassword({ email: e('AF_STG_B_EMAIL'), password: e('AF_STG_B_SENHA') })
if (la.error || lb.error) { console.error('Login falhou:', la.error?.message || lb.error?.message); process.exit(2) }
const uA = la.data.user.id, uB = lb.data.user.id

const papel = await A.rpc('af_familia_fin_config', { p_group: G })
if (papel.error || papel.data?.papel !== 'admin') { console.error('A precisa ser administrador do grupo de teste'); process.exit(2) }

console.log('# acertos simultâneos')
const div = (c, pagador, total, partes) => c.rpc('af_familia_criar_divisao', { p_group: G, p_descricao: 'Teste concorrência', p_valor_total: total, p_paid_by: pagador, p_categoria: 'outros', p_participantes: partes })
let r = await div(A, uA, 10000, [{ user_id: uA, valor_devido: 5000 }, { user_id: uB, valor_devido: 5000 }])
ok('divisão de teste criada', !r.error, r.error?.message || '')
// 10 pagamentos parciais de R$ 10,00 ao mesmo tempo (5 de cada lado): só cabem 5 (R$ 50,00).
const tentativas = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? A : B).rpc('af_familia_pagar_acerto', { p_group: G, p_outro: i % 2 ? uB : uA, p_valor_centavos: 1000 })))
const aceitos = tentativas.filter(x => !x.error)
const quitados = aceitos.filter(x => x.data?.quitado)
ok('pagamentos simultâneos nunca passam do saldo (no máximo 5 aceitos)', aceitos.length <= 5, `(${aceitos.length} aceitos)`)
ok('no máximo uma quitação', quitados.length <= 1, `(${quitados.length})`)
const hist = await A.from('af_familia_acertos').select('valor_centavos,tipo,consolidado,de_id').eq('group_id', G).eq('de_id', uB).gte('criado_em', new Date(Date.now() - 600000).toISOString())
const pago = (hist.data || []).filter(h => h.tipo === 'parcial' || h.tipo === 'quitacao').reduce((s, h) => s + Number(h.valor_centavos), 0)
ok('total transferido nunca passa de R$ 50,00', pago <= 5000, `(${pago})`)
const resto = await B.rpc('af_familia_quitar_acerto', { p_group: G, p_outro: uA })
const duplo = await Promise.all([B.rpc('af_familia_quitar_acerto', { p_group: G, p_outro: uA }), A.rpc('af_familia_quitar_acerto', { p_group: G, p_outro: uB })])
ok('quitações simultâneas após quitar: todas recusadas', duplo.every(x => x.error), JSON.stringify(duplo.map(x => x.error?.message || 'aceito')))
console.log(`  (restante quitado: ${resto.error ? resto.error.message : resto.data?.valor_centavos})`)

console.log('\n# mesada paga ao mesmo tempo')
r = await A.from('af_familia_mesadas').insert({ group_id: G, beneficiario: 'Teste concorrência', valor_centavos: 100, frequencia: 'mensal' }).select('id').single()
ok('mesada de teste criada', !r.error, r.error?.message || '')
const hoje = new Date().toLocaleDateString('sv-SE')
const pags = await Promise.all(Array.from({ length: 5 }, () => A.rpc('af_familia_mesada_pagar', { p_group: G, p_mesada: r.data?.id, p_data: hoje })))
ok('cinco cliques simultâneos pagam uma única vez', pags.filter(x => !x.error).length === 1, `(${pags.filter(x => !x.error).length})`)
const pg = pags.find(x => !x.error)?.data
if (pg?.id) await A.rpc('af_familia_mesada_estornar', { p_group: G, p_pagamento: pg.id })
await A.from('af_familia_mesadas').update({ ativa: false }).eq('id', r.data?.id)

const sr = process.env.AF_STG_SERVICE_ROLE_KEY
if (sr) {
  console.log('\n# push: reservas simultâneas (service_role)')
  await div(A, uA, 200, [{ user_id: uA, valor_devido: 100 }, { user_id: uB, valor_devido: 100 }]) // gera aviso para B
  const S1 = novo(sr), S2 = novo(sr)
  const [x, y] = await Promise.all([S1.rpc('af_familia_notif_reservar', { p_limite: 50 }), S2.rpc('af_familia_notif_reservar', { p_limite: 50 })])
  ok('reservas executadas', !x.error && !y.error, x.error?.message || y.error?.message || '')
  const ids1 = new Set((x.data || []).map(i => i.id)), sobrepostos = (y.data || []).filter(i => ids1.has(i.id))
  ok('duas execuções simultâneas não reservam o mesmo aviso', sobrepostos.length === 0, `(${ids1.size} + ${(y.data || []).length})`)
  ok('avisos sem valores em dinheiro', [...(x.data || []), ...(y.data || [])].every(i => !/R\$|\d+,\d{2}/.test(i.titulo + i.corpo)))
  // Não envia nada: devolve como cancelado.
  for (const i of [...(x.data || []), ...(y.data || [])]) await S1.rpc('af_familia_notif_concluir', { p_id: i.id, p_status: 'cancelado' })
} else console.log('\n(push: defina AF_STG_SERVICE_ROLE_KEY para testar reservas simultâneas)')

await A.auth.signOut(); await B.auth.signOut()
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — concorrência aprovada no projeto de homologação')
if (falhas) process.exitCode = 1

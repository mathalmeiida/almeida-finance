// Validação REAL no Supabase DEV (gxfcfpdwyjqcrfssxgbi), com RLS ativa.
// - Cria (ou reaproveita) 3 contas de teste CONFIRMADAS pela Admin API, sem e-mail.
// - Cria um grupo familiar e uma empresa SÓ dessas contas (nome "TESTE AUTOMATIZADO").
// - Testa cadastros, edições, exclusões, isolamento e permissões pelos usuários.
// - Compara o valor da notificação (servidor) com o cálculo da Home.
// Recusa produção. Não altera planos nem dados de outras contas. Não imprime segredos.
// Requer o Supabase CLI autenticado (keyring) em %LOCALAPPDATA%\af-tools\supabase.exe.
// Uso: node tests/ferramentas/validar-dev-real.mjs
import { createClient } from '@supabase/supabase-js'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { calcularDisponivelHoje } from '../../src/lib/motorFinanceiro.js'
import { limiteDaManha, lerTudo } from '../../supabase/functions/push-notificacoes/limite.js'
import { montarNotificacao } from '../../supabase/functions/push-notificacoes/mensagem.js'

const REF = 'gxfcfpdwyjqcrfssxgbi', URL_DEV = `https://${REF}.supabase.co`
const env = Object.fromEntries(readFileSync('.env.development.local', 'utf8').split(/\r?\n/).map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/)).filter(Boolean).map(m => [m[1], m[2]]))
if (!env.VITE_SUPABASE_URL?.includes(REF)) { console.log('ABORTADO: .env.development.local não aponta para o DEV'); process.exit(1) }
const ANON = env.VITE_SUPABASE_ANON_KEY
let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`) }

// Chave administrativa do DEV pelo CLI autenticado (só em memória).
const cli = join(process.env.LOCALAPPDATA || '', 'af-tools', 'supabase.exe')
const k = spawnSync(cli, ['projects', 'api-keys', '--project-ref', REF, '-o', 'json'], { encoding: 'utf8', timeout: 120000 })
let SERVICE
try { const lista = JSON.parse(k.stdout.slice(k.stdout.indexOf('['))); SERVICE = (lista.find(x => x.name === 'service_role') || lista.find(x => x.type === 'secret'))?.api_key } catch {}
if (!SERVICE) { console.log('ABORTADO: não foi possível obter a chave administrativa do DEV pelo CLI'); process.exit(1) }
const admin = createClient(URL_DEV, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })

// Contas de teste (reaproveitadas entre execuções; arquivo ignorado pelo Git).
const ARQ = '.env.ambientes.local'
const salvo = existsSync(ARQ) ? Object.fromEntries(readFileSync(ARQ, 'utf8').split(/\r?\n/).map(l => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2]])) : {}
const contas = {}
for (const [chave, nome] of [['A', 'Ana Teste'], ['B', 'Bruno Teste'], ['C', 'Carla Teste']]) {
  let email = salvo[`AF_${chave}_EMAIL`], senha = salvo[`AF_${chave}_SENHA`], id
  if (email) { const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 }); id = data?.users?.find(u => u.email === email)?.id }
  if (!id) {
    email = `af.ambientes.${chave.toLowerCase()}.${Date.now()}@example.com`
    senha = `Af!${randomBytes(12).toString('base64url')}9`
    const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } })
    if (error) { console.log(`ABORTADO: criar conta ${chave}: ${error.message}`); process.exit(1) }
    id = data.user.id
  }
  contas[chave] = { email, senha, id, nome }
}
// Onboarding concluído para os testes de tela (sem alterar plano). O
// service_role não tem acesso a perfis; usa o SQL do CLI só nas contas de teste.
sqlCli(`update public.perfis set nome = v.nome, onboarding_concluido = true, onboarding_etapa = null
  from (values ${Object.values(contas).map(c => `('${c.id.replace(/[^0-9a-f-]/gi, '')}'::uuid, '${c.nome}')`).join(', ')}) v(id, nome)
  where perfis.id = v.id returning perfis.id`)
writeFileSync(ARQ, `# Contas de teste confirmadas do Supabase DEV (validar-dev-real.mjs)\n${Object.entries(contas).map(([c, v]) => `AF_${c}_EMAIL=${v.email}\nAF_${c}_SENHA=${v.senha}`).join('\n')}\n`)
ok('3 contas de teste confirmadas (sem envio de e-mail)', Object.values(contas).every(c => c.id))

async function sessao(c) {
  const cl = createClient(URL_DEV, ANON, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await cl.auth.signInWithPassword({ email: c.email, password: c.senha })
  return { cl, erro: error?.message }
}
const A = await sessao(contas.A), B = await sessao(contas.B), C = await sessao(contas.C)
ok('login das 3 contas', !A.erro && !B.erro && !C.erro, [A.erro, B.erro, C.erro].join(' | '))
const uA = contas.A.id, uB = contas.B.id, uC = contas.C.id
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const somaDias = n => { const d = new Date(hoje + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

// Grupo familiar e empresa exclusivos das contas de teste. As tabelas de
// acesso só aceitam escrita pelas funções do servidor; aqui usa o SQL do CLI
// (papel postgres), sem passar por planos nem convites.
function sqlCli(query) {
  const r = spawnSync(cli, ['db', 'query', `--remote=${REF}`, '--yes', '-o', 'json', query], { encoding: 'utf8', timeout: 120000 })
  const s = r.stdout || ''
  try { return JSON.parse(s.slice(s.indexOf('['))) } catch { throw new Error(`SQL falhou: ${(r.stderr || s).slice(-300)}`) }
}
const U = id => `'${String(id).replace(/[^0-9a-f-]/gi, '')}'::uuid`
const [grupo] = sqlCli(`with g as (
    insert into public.family_groups (nome, descricao, af_titular_id)
    select 'Família TESTE AUTOMATIZADO', 'Criado pela validação do DEV', ${U(uA)}
    where not exists (select 1 from public.family_groups where af_titular_id = ${U(uA)} and nome = 'Família TESTE AUTOMATIZADO')
    returning id
  ), alvo as (select id from g union all select id from public.family_groups where af_titular_id = ${U(uA)} and nome = 'Família TESTE AUTOMATIZADO'),
  m as (
    insert into public.family_members (group_id, user_id, papel, ativo)
    select a.id, v.u, v.p, true from alvo a, (values (${U(uA)}, 'admin'), (${U(uB)}, 'membro')) v(u, p)
    where not exists (select 1 from public.family_members x where x.group_id = a.id and x.user_id = v.u)
    returning 1
  ) select id from alvo limit 1`)
const [empresa] = sqlCli(`with e as (
    insert into public.af_empresas (nome, titular_id)
    select 'Empresa TESTE AUTOMATIZADO', ${U(uA)}
    where not exists (select 1 from public.af_empresas where titular_id = ${U(uA)} and nome = 'Empresa TESTE AUTOMATIZADO' and ativo)
    returning id
  ), alvo as (select id from e union all select id from public.af_empresas where titular_id = ${U(uA)} and nome = 'Empresa TESTE AUTOMATIZADO' and ativo),
  m as (
    insert into public.af_empresa_membros (empresa_id, usuario_id, papel, ativo)
    select a.id, v.u, v.p, true from alvo a, (values (${U(uA)}, 'titular'), (${U(uB)}, 'colaborador')) v(u, p)
    where not exists (select 1 from public.af_empresa_membros x where x.empresa_id = a.id and x.usuario_id = v.u)
    returning 1
  ) select id from alvo limit 1`)
ok('grupo familiar e empresa de teste disponíveis', !!grupo?.id && !!empresa?.id)

console.log('\n# Ambientes disponíveis (servidor)')
const ambA = (await A.cl.rpc('af_meus_ambientes')).data, ambC = (await C.cl.rpc('af_meus_ambientes')).data
ok('Ana vê Pessoal, Família e Empresas', ambA?.pessoal && ambA?.familia && ambA?.empresas, JSON.stringify(ambA))
ok('Carla (sem convite e plano free) vê só Pessoal', ambC?.pessoal && !ambC?.familia && !ambC?.empresas, JSON.stringify(ambC))

console.log('\n# Almeida Pessoal — cadastro, edição, exclusão e isolamento')
const { error: eSaldo } = await A.cl.from('perfis').update({ saldo_base: 2500, saldo_base_data: hoje, reserva_percentual: 20, modo_limite: 'auto' }).eq('id', uA)
ok('Ana informa saldo e reserva', !eSaldo, eSaldo?.message)
await A.cl.from('despesas').delete().eq('usuario_id', uA).like('descricao', 'TESTE AUTO%')
await A.cl.from('receitas').delete().eq('usuario_id', uA).like('descricao', 'TESTE AUTO%')
const { data: rec, error: eRec } = await A.cl.from('receitas').insert({ usuario_id: uA, descricao: 'TESTE AUTO salário', valor: 3000, data: somaDias(10), recorrente: false }).select('id').single()
ok('cria receita futura', !eRec, eRec?.message)
const { data: des, error: eDes } = await A.cl.from('despesas').insert({ usuario_id: uA, descricao: 'TESTE AUTO conta de luz', valor: 180, data: somaDias(3), recorrente: false }).select('id').single()
ok('cria despesa futura', !eDes, eDes?.message)
const { data: gasto, error: eG } = await A.cl.from('despesas').insert({ usuario_id: uA, descricao: 'TESTE AUTO café hoje', valor: 12.5, data: hoje, recorrente: false }).select('id').single()
ok('cria gasto de hoje', !eG, eG?.message)
const { error: eUp } = await A.cl.from('despesas').update({ valor: 200 }).eq('id', des?.id).eq('usuario_id', uA)
ok('edita despesa', !eUp, eUp?.message)
const { data: tmp } = await A.cl.from('despesas').insert({ usuario_id: uA, descricao: 'TESTE AUTO apagar', valor: 1, data: hoje, recorrente: false }).select('id').single()
const { error: eDel } = await A.cl.from('despesas').delete().eq('id', tmp?.id).eq('usuario_id', uA)
ok('exclui despesa', !eDel && !(await A.cl.from('despesas').select('id').eq('id', tmp?.id)).data?.length)
ok('Bruno NÃO lê receitas de Ana', ((await B.cl.from('receitas').select('id').eq('usuario_id', uA)).data || []).length === 0)
ok('Bruno NÃO lê o perfil financeiro de Ana', ((await B.cl.from('perfis').select('saldo_base').eq('id', uA)).data || []).every(p => p.saldo_base == null))
ok('Bruno NÃO grava despesa em nome de Ana', !!(await B.cl.from('despesas').insert({ usuario_id: uA, descricao: 'x', valor: 1, data: hoje })).error)
ok('Bruno NÃO edita despesa de Ana', ((await B.cl.from('despesas').update({ valor: 1 }).eq('id', des?.id).select('id')).data || []).length === 0)
ok('Bruno NÃO exclui despesa de Ana', ((await B.cl.from('despesas').delete().eq('id', des?.id).select('id')).data || []).length === 0)

console.log('\n# Notificação da manhã — servidor × Home (dados reais)')
const tabelasHome = async cl => {
  const ler = t => lerTudo(cl, t, uA)
  const [receitas, despesas, parcelamentos, cartoes, comprasCartao, faturasInformadas] = await Promise.all(['receitas', 'despesas', 'parcelamentos', 'cartoes', 'compras_cartao', 'faturas_cartao'].map(ler))
  const { data: perfil } = await cl.from('perfis').select('*').eq('id', uA).single()
  return { receitas, despesas, parcelamentos, cartoes, comprasCartao, faturasInformadas, perfil }
}
const agora = new Date()
const home = calcularDisponivelHoje({ ...(await tabelasHome(A.cl)), instante: agora })
const srv = await limiteDaManha(admin, uA, agora)
ok('valor do servidor = valor da Home (centavos)', srv && srv.limiteCentavos === Math.max(0, Math.round(home.disponivelHoje * 100)), `${srv?.limiteCentavos} × ${Math.round(home.disponivelHoje * 100)}`)
ok('saldo considerado e receita futura não antecipada', home.saldoConfigurado && srv?.estado === 'positivo', JSON.stringify({ srv, disp: home.disponivelHoje }))
console.log(`      Home: R$ ${home.disponivelHoje.toFixed(2)} | notificação: "${montarNotificacao({ periodo: 'manha', primeiroNome: contas.A.nome, limiteCentavos: srv?.limiteCentavos, estado: srv?.estado }).body}"`)
await A.cl.from('perfis').update({ modo_limite: 'manual', limite_diario: 75 }).eq('id', uA)
const manual = await limiteDaManha(admin, uA, new Date())
ok('modo manual: R$ 75 − gasto de hoje', manual?.limiteCentavos === 7500 - 1250, JSON.stringify(manual))
await A.cl.from('perfis').update({ modo_limite: 'auto', limite_diario: null, saldo_base: 0 }).eq('id', uA)
const zero = await limiteDaManha(admin, uA, new Date())
const msgZero = montarNotificacao({ periodo: 'manha', primeiroNome: 'Ana', limiteCentavos: zero?.limiteCentavos, estado: zero?.estado })
ok('saldo zerado → limite R$ 0,00 ou alerta de compromissos', zero && zero.limiteCentavos === 0 && /R\$ 0,00|Atenção aos próximos compromissos/.test(msgZero.body), JSON.stringify(zero) + ' ' + msgZero.body)
const { data: grande } = await A.cl.from('despesas').insert({ usuario_id: uA, descricao: 'TESTE AUTO compromisso alto', valor: 9000, data: somaDias(2), recorrente: false }).select('id').single()
const neg = await limiteDaManha(admin, uA, new Date())
ok('projeção negativa → "Atenção aos próximos compromissos"', neg?.estado === 'negativo' && montarNotificacao({ periodo: 'manha', primeiroNome: 'Ana', ...neg, limiteCentavos: neg.limiteCentavos }).body.startsWith('Atenção'), JSON.stringify(neg))
await A.cl.from('despesas').delete().eq('id', grande?.id).eq('usuario_id', uA)
await A.cl.from('perfis').update({ saldo_base: 2500 }).eq('id', uA)
const semSaldo = await limiteDaManha(admin, uC, new Date())
ok('conta sem saldo informado → mensagem sem valor', semSaldo === null)

console.log('\n# Almeida Família — permissões e isolamento')
const gid = grupo.id
ok('admin define saldo e reserva da família', !(await A.cl.rpc('af_familia_fin_definir', { p_group: gid, p_saldo_centavos: 400000, p_data: hoje, p_reserva: 20 })).error)
ok('integrante NÃO define o saldo da família', !!(await B.cl.rpc('af_familia_fin_definir', { p_group: gid, p_saldo_centavos: 1, p_data: hoje, p_reserva: 20 })).error)
await admin.from('af_familia_lancamentos').delete().eq('group_id', gid).like('descricao', 'TESTE AUTO%')
const { data: fA, error: efA } = await A.cl.from('af_familia_lancamentos').insert({ group_id: gid, tipo: 'despesa', descricao: 'TESTE AUTO mercado', valor_centavos: 25000, data: hoje, categoria: 'mercado' }).select('id').single()
ok('admin registra despesa da família', !efA, efA?.message)
const { data: fB, error: efB } = await B.cl.from('af_familia_lancamentos').insert({ group_id: gid, tipo: 'despesa', situacao: 'previsto', descricao: 'TESTE AUTO escola', valor_centavos: 90000, data: hoje, vencimento: somaDias(5), categoria: 'educacao', responsavel_id: uB }).select('id').single()
ok('integrante registra conta a pagar', !efB, efB?.message)
ok('integrante NÃO edita lançamento do admin', ((await B.cl.from('af_familia_lancamentos').update({ valor_centavos: 1 }).eq('id', fA?.id).select('id')).data || []).length === 0)
ok('admin edita lançamento do integrante', ((await A.cl.from('af_familia_lancamentos').update({ valor_centavos: 95000 }).eq('id', fB?.id).select('id')).data || []).length === 1)
ok('integrante edita o próprio lançamento', ((await B.cl.from('af_familia_lancamentos').update({ descricao: 'TESTE AUTO escola (editado)' }).eq('id', fB?.id).select('id')).data || []).length === 1)
ok('responsável de fora do grupo recusado', !!(await A.cl.from('af_familia_lancamentos').insert({ group_id: gid, tipo: 'despesa', descricao: 'TESTE AUTO x', valor_centavos: 1, data: hoje, responsavel_id: uC })).error)
ok('Carla (fora do grupo) NÃO lê a família', ((await C.cl.from('af_familia_lancamentos').select('id').eq('group_id', gid)).data || []).length === 0)
ok('Carla NÃO registra na família', !!(await C.cl.from('af_familia_lancamentos').insert({ group_id: gid, tipo: 'despesa', descricao: 'x', valor_centavos: 1, data: hoje })).error)
ok('Carla NÃO lê a configuração da família', !!(await C.cl.rpc('af_familia_fin_config', { p_group: gid })).error)
const { data: tmpF } = await B.cl.from('af_familia_lancamentos').insert({ group_id: gid, tipo: 'receita', descricao: 'TESTE AUTO apagar', valor_centavos: 100, data: hoje }).select('id').single()
ok('integrante exclui o próprio lançamento', ((await B.cl.from('af_familia_lancamentos').delete().eq('id', tmpF?.id).select('id')).data || []).length === 1)
ok('lançamentos da família não aparecem no Pessoal', ((await A.cl.from('despesas').select('id').like('descricao', 'TESTE AUTO mercado')).data || []).length === 0)

console.log('\n# Almeida Empresas — permissões e isolamento')
const eid = empresa.id
await admin.from('af_empresa_metas').delete().eq('empresa_id', eid).like('nome', 'TESTE AUTO%')
const { data: lE, error: elE } = await A.cl.from('af_empresa_lancamentos').insert({ empresa_id: eid, tipo: 'receita', descricao: 'TESTE AUTO venda', valor_centavos: 150000, data: hoje, categoria: 'vendas' }).select('id').single()
ok('titular registra receita da empresa', !elE, elE?.message)
ok('colaborador lê o financeiro', ((await B.cl.from('af_empresa_lancamentos').select('id').eq('id', lE?.id)).data || []).length === 1)
ok('colaborador NÃO registra lançamento', !!(await B.cl.from('af_empresa_lancamentos').insert({ empresa_id: eid, tipo: 'despesa', descricao: 'x', valor_centavos: 1, data: hoje })).error)
ok('Carla NÃO lê a empresa', ((await C.cl.from('af_empresa_lancamentos').select('id').eq('empresa_id', eid)).data || []).length === 0)
const { data: meta, error: eMeta } = await A.cl.from('af_empresa_metas').insert({ empresa_id: eid, nome: 'TESTE AUTO reserva de caixa', tipo: 'reserva', valor_alvo_centavos: 500000 }).select('id').single()
ok('titular cria meta empresarial', !eMeta, eMeta?.message)
ok('titular edita meta', ((await A.cl.from('af_empresa_metas').update({ valor_alvo_centavos: 600000 }).eq('id', meta?.id).select('id')).data || []).length === 1)
ok('colaborador NÃO cria meta', !!(await B.cl.from('af_empresa_metas').insert({ empresa_id: eid, nome: 'x', valor_alvo_centavos: 1 })).error)
ok('colaborador NÃO exclui meta', ((await B.cl.from('af_empresa_metas').delete().eq('id', meta?.id).select('id')).data || []).length === 0)
ok('Carla NÃO lê metas da empresa', ((await C.cl.from('af_empresa_metas').select('id').eq('empresa_id', eid)).data || []).length === 0)

console.log('\n# Preferências de notificação')
ok('Ana salva horários (upsert)', !(await A.cl.from('af_notificacao_preferencias').upsert({ usuario_id: uA, horario_manha: '08:00', horario_noite: '20:00', fuso: 'America/Sao_Paulo', manha_ativa: true, noite_ativa: true }, { onConflict: 'usuario_id' })).error)
ok('Bruno NÃO lê preferências de Ana', ((await B.cl.from('af_notificacao_preferencias').select('*').eq('usuario_id', uA)).data || []).length === 0)
ok('horário inválido recusado', !!(await A.cl.from('af_notificacao_preferencias').upsert({ usuario_id: uA, horario_noite: '23:50' }, { onConflict: 'usuario_id' })).error)
ok('usuário NÃO executa af_push_reservar', !!(await A.cl.rpc('af_push_reservar')).error)

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — DEV validado com dados reais')
process.exit(falhas ? 1 : 0)

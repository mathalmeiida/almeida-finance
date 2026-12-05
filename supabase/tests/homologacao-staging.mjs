// Homologação REAL no staging (wpmpfecbwygcieesydjx) da migration 202612090001.
// Cria contas fictícias @almeida-staging.invalid, valida pelo Auth e pela API
// reais e remove tudo o que criou ao final. Recusa qualquer outro projeto.
// Chaves obtidas pelo Supabase CLI logado, mantidas só em memória.
// Uso: node supabase/tests/homologacao-staging.mjs  → grava _e2e.log
import { spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const REF = 'wpmpfecbwygcieesydjx'
if (process.argv.includes('--ref') && process.argv[process.argv.indexOf('--ref') + 1] !== REF) throw new Error('Somente o staging')
const URL_ = `https://${REF}.supabase.co`
const out = []
let falhas = 0
const ok = (n, c, d = '') => { if (!c) falhas++; out.push(`${c ? 'PASS' : 'FALHA'} — ${n}${d ? ` ${d}` : ''}`) }
const cli = args => spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--no-install', 'supabase', ...args], { encoding: 'utf8', shell: true, maxBuffer: 1e8 })
function sql(q) {
  writeFileSync('_e2e_q.sql', q)
  const r = cli(['db', 'query', `--remote=${REF}`, '--yes', '--output-format', 'json', '-f', '_e2e_q.sql'])
  const t = `${r.stdout || ''}`
  const i = t.indexOf('[')
  if (i < 0) throw new Error(`SQL falhou: ${(r.stdout + r.stderr).slice(0, 400)}`)
  return JSON.parse(t.slice(i))
}

const k = cli(['projects', 'api-keys', '--project-ref', REF, '-o', 'json'])
const chaves = JSON.parse(k.stdout.slice(k.stdout.indexOf('[')))
const anon = chaves.find(c => c.name === 'anon')?.api_key
const service = chaves.find(c => c.name === 'service_role')?.api_key
if (!anon || !service) throw new Error('Chaves do staging indisponíveis')
const admin = createClient(URL_, service, { auth: { persistSession: false, autoRefreshToken: false } })
const sufixo = Date.now()
const SENHA = `Hml-${sufixo}-Aa1!`
const email = n => `hml-${n}-${sufixo}@almeida-staging.invalid`
const criados = []

async function entrar(e) {
  const c = createClient(URL_, anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await c.auth.signInWithPassword({ email: e, password: SENHA })
  if (error) throw new Error(`login ${e}: ${error.message}`)
  return c
}
async function criarUsuario(e, confirmado = true) {
  const { data, error } = await admin.auth.admin.createUser({ email: e, password: SENHA, email_confirm: confirmado, user_metadata: { nome: 'Homologação' } })
  if (error) throw new Error(`createUser: ${error.message}`)
  criados.push(data.user.id)
  return data.user.id
}
const perfil = async id => (await admin.from('perfis').select('id,papel,subscription_plan,plano_override,trial_status,trial_inicio,trial_fim,foto_url').eq('id', id).single()).data

try {
  out.push('# Campanha e migration')
  const camp = sql(`SELECT ativa, duracao_dias, plano, inicio IS NOT NULL AS inicio FROM public.af_campanhas WHERE id = 'lancamento'`)[0]
  ok('campanha ativa, 30 dias, plano empresas', camp?.ativa === true && camp?.duracao_dias === 30 && camp?.plano === 'empresas')

  out.push('\n# Contas existentes do staging não consomem o teste')
  const antigas = sql(`SELECT count(*)::int n FROM public.perfis WHERE trial_status IS NOT NULL AND id IN (SELECT id FROM auth.users WHERE created_at < (SELECT inicio FROM public.af_campanhas WHERE id = 'lancamento'))`)[0]
  ok('nenhuma conta anterior recebeu teste', antigas.n === 0)

  out.push('\n# Cadastro real e confirmação de e-mail')
  const A = await criarUsuario(email('a'))
  let pA = await perfil(A)
  ok('perfil criado pelo cadastro', !!pA, JSON.stringify(pA))
  const dias = pA ? (Date.parse(pA.trial_fim) - Date.parse(pA.trial_inicio)) / 86400000 : 0
  ok('cadastro confirmado: plano completo por 30 dias', pA?.trial_status === 'ativo' && pA?.subscription_plan === 'empresas' && Math.abs(dias - 30) < 0.01)
  const B = await criarUsuario(email('b'), false)
  ok('sem confirmação: sem teste', (await perfil(B))?.trial_status == null)
  await admin.auth.admin.updateUserById(B, { email_confirm: true })
  ok('após confirmar o e-mail: teste concedido', (await perfil(B))?.trial_status === 'ativo')

  out.push('\n# Acesso aos três ambientes e proteção')
  const ca = await entrar(email('a'))
  const st = await ca.rpc('af_trial_meu_status')
  ok('status no servidor: 30 dias restantes', st.data?.dias_restantes === 30, st.error?.message || '')
  const amb = await ca.rpc('af_meus_ambientes')
  ok('Individual, Família e Empresas liberados', amb.data?.pessoal && amb.data?.familia && amb.data?.empresas, JSON.stringify(amb.data || amb.error?.message))
  const fam = await ca.rpc('af_familia_acao', { p_acao: 'criar', p_nome: 'Família Homologação', p_descricao: null })
  const famId = fam.data?.id || (await admin.from('family_groups').select('id').eq('af_titular_id', A).maybeSingle()).data?.id
  ok('Família criada no teste', !!famId, fam.error?.message || '')
  const emp = await ca.rpc('af_empresa_acao', { p_acao: 'criar', p_empresa: null, p_id: null, p_email: null, p_papel: null, p_nome: 'Empresa Homologação' })
  const empId = emp.data?.id
  ok('Empresa criada no teste', !!empId, emp.error?.message || '')
  let u = await ca.from('perfis').update({ trial_fim: new Date(Date.now() + 365 * 86400000).toISOString() }).eq('id', A).select('trial_fim')
  ok('usuário não altera o próprio vencimento', !!u.error || !u.data?.length || (await perfil(A)).trial_fim === pA.trial_fim, u.error?.message || '')
  u = await ca.from('perfis').update({ subscription_plan: 'plus' }).eq('id', A).select('id')
  ok('usuário não altera o próprio plano', !!u.error || (await perfil(A)).subscription_plan === 'empresas', u.error?.message || '')
  const prot = await ca.rpc('af_admin_trial_prorrogar', { p_usuario: A, p_dias: 30 })
  ok('usuário comum não usa funções de admin', !!prot.error)

  out.push('\n# Fotos independentes e permissões')
  const png = new Uint8Array(readFileSync(new URL('../../public/branding/favicon-32.png', import.meta.url)))
  const caminhoFam = `familia/${famId}/imagem-${sufixo}.jpg`
  const up = await ca.storage.from('avatares').upload(caminhoFam, png, { contentType: 'image/jpeg', upsert: false })
  ok('admin da família envia a foto da família', !up.error, up.error?.message || '')
  const def = await ca.rpc('af_ambiente_definir_foto', { p_tipo: 'familia', p_id: famId, p_caminho: caminhoFam })
  ok('foto da família salva', !def.error, def.error?.message || '')
  const caminhoEmp = `empresa/${empId}/imagem-${sufixo}.jpg`
  const upE = await ca.storage.from('avatares').upload(caminhoEmp, png, { contentType: 'image/jpeg', upsert: false })
  const defE = await ca.rpc('af_ambiente_definir_foto', { p_tipo: 'empresa', p_id: empId, p_caminho: caminhoEmp })
  ok('logo da empresa salva', !upE.error && !defE.error, upE.error?.message || defE.error?.message || '')
  ok('foto pessoal não foi alterada', (await perfil(A)).foto_url == null)
  const cb = await entrar(email('b'))
  const idB = await cb.rpc('af_ambiente_identidade', { p_tipo: 'familia', p_id: famId })
  ok('outro usuário não vê a família', !!idB.error)
  const upB = await cb.storage.from('avatares').upload(`familia/${famId}/intruso-${sufixo}.jpg`, png, { contentType: 'image/jpeg' })
  ok('outro usuário não envia foto para a família', !!upB.error)
  const lerB = await cb.storage.from('avatares').createSignedUrl(caminhoFam, 60)
  ok('outro usuário não lê a foto da família', !!lerB.error || !lerB.data?.signedUrl)
  const defB = await cb.rpc('af_ambiente_definir_foto', { p_tipo: 'empresa', p_id: empId, p_caminho: null })
  ok('outro usuário não altera a logo da empresa', !!defB.error)
  const idA = await ca.rpc('af_ambiente_identidade', { p_tipo: 'familia', p_id: famId })
  ok('titular lê a identidade com permissão de edição', idA.data?.foto === caminhoFam && idA.data?.pode_editar === true)

  out.push('\n# Importação de posições: histórico e reversão')
  const inv = await ca.from('investimentos').insert([{ nome: 'CDB Homologação', categoria: 'cdb', valor_aplicado: 1000, valor_atual: 1000, usuario_id: A }]).select('id').single()
  ok('investimento cadastrado', !inv.error, inv.error?.message || '')
  await ca.from('investimentos').update({ valor_atual: 1100 }).eq('id', inv.data.id)
  const imp = await ca.from('importacoes').insert([{ usuario_id: A, contexto: 'investimentos', formato: 'pdf', origem: 'Posição consolidada · Homologação', qtd_lidas: 1, qtd_importadas: 1 }]).select('id').single()
  const hist = await ca.from('af_importacao_posicoes').insert([{ importacao_id: imp.data?.id, usuario_id: A, investimento_id: inv.data.id, acao: 'atualizado', valor_anterior: 1000, valor_novo: 1100 }])
  ok('histórico persistente gravado', !imp.error && !hist.error, imp.error?.message || hist.error?.message || '')
  const histB = await cb.from('af_importacao_posicoes').select('id')
  ok('histórico isolado por usuário', (histB.data || []).length === 0)
  const desf = await ca.rpc('af_importacao_posicoes_desfazer', { p_importacao: imp.data?.id })
  const valor = (await ca.from('investimentos').select('valor_atual').eq('id', inv.data.id).single()).data?.valor_atual
  ok('reversão restaura o valor anterior', desf.data?.desfeitos === 1 && Number(valor) === 1000, desf.error?.message || JSON.stringify(desf.data))
  const movs = (await admin.from('investimentos_movimentacoes').select('id').eq('investimento_id', inv.data.id)).data || []
  ok('nenhuma movimentação criada pela posição', movs.length === 0)

  out.push('\n# Mini CRM')
  const cols = sql(`SELECT string_agg(column_name, ',') c FROM information_schema.columns WHERE table_schema='public' AND table_name='consultoria_interesses' AND column_name IN ('ultimo_contato_em','proximo_contato')`)[0]
  ok('colunas de contato criadas', /ultimo_contato_em/.test(cols.c || '') && /proximo_contato/.test(cols.c || ''))
  const ins = await ca.from('consultoria_interesses').insert([{ usuario_id: A, nome: 'Homologação', whatsapp: '11999999999', status: 'novo' }]).select('id').single()
  const upd = await ca.from('consultoria_interesses').update({ proximo_contato: '2027-01-10' }).eq('id', ins.data?.id).select('id')
  ok('usuário comum não edita dados do CRM', !ins.error && (!!upd.error || !(upd.data || []).length), ins.error?.message || '')

  out.push('\n# Avisos de vencimento (7, 3 e 1 dia)')
  sql(`BEGIN; SELECT set_config('af.servidor_plano','1',true); UPDATE public.perfis SET trial_fim = now() + interval '2 days 3 hours' WHERE id = '${B}'; COMMIT;`)
  sql(`INSERT INTO public.push_subscriptions (usuario_id, endpoint, subscription, ativo, af_diario) SELECT '${B}', 'https://fcm.googleapis.com/hml-${sufixo}', '{"endpoint":"https://fcm.googleapis.com/hml","keys":{"p256dh":"x","auth":"y"}}'::jsonb, true, true WHERE NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE usuario_id = '${B}')`)
  let av = sql(`SELECT uid, marco FROM public.af_trial_avisos_reservar()`).filter(x => x.uid === B)
  ok('aviso de 3 dias reservado para o aparelho', av.length === 1 && av[0].marco === 3, JSON.stringify(av))
  av = sql(`SELECT uid, marco FROM public.af_trial_avisos_reservar()`).filter(x => x.uid === B)
  ok('o mesmo aviso não é reservado de novo', av.length === 0)
  const fn = await cb.rpc('af_trial_avisos_reservar')
  ok('reserva de avisos fechada para usuários', !!fn.error)

  out.push('\n# Vencimento preserva os dados')
  sql(`BEGIN; SELECT set_config('af.servidor_plano','1',true); UPDATE public.perfis SET trial_fim = now() - interval '1 minute' WHERE id = '${A}'; COMMIT;`)
  const st2 = await ca.rpc('af_trial_meu_status')
  pA = await perfil(A)
  ok('vencido: plano gratuito', pA.subscription_plan === 'free' && pA.trial_status === 'expirado' && st2.data?.dias_restantes === 0)
  const restos = sql(`SELECT (SELECT count(*) FROM public.family_groups WHERE id = '${famId}')::int f, (SELECT count(*) FROM public.af_empresas WHERE id = '${empId}')::int e, (SELECT count(*) FROM public.investimentos WHERE usuario_id = '${A}')::int i`)[0]
  ok('família, empresa e investimentos preservados', restos.f === 1 && restos.e === 1 && restos.i === 1, JSON.stringify(restos))

  out.push('\n# Encerramento e recadastro com o mesmo e-mail')
  // Conta "antiga" (anterior à campanha, nunca recebeu teste) como as 12 de produção.
  const C = await criarUsuario(email('c'))
  sql(`DELETE FROM public.af_trial_registros WHERE email_hash = public.af_trial_hash_email('${email('c')}');
       BEGIN; SELECT set_config('af.servidor_plano','1',true);
       UPDATE public.perfis SET subscription_plan = 'free', trial_status = NULL, trial_inicio = NULL, trial_fim = NULL WHERE id = '${C}'; COMMIT;
       UPDATE auth.users SET created_at = (SELECT inicio FROM public.af_campanhas WHERE id = 'lancamento') - interval '30 days' WHERE id = '${C}';`)
  const script = readFileSync(new URL('../relancamento/02_encerrar_contas_AUTORIZADAS.sql', import.meta.url), 'utf8')
    .replace("ARRAY[]::text[];  -- ← preencher somente após autorização", `ARRAY['${email('c')}']::text[];`)
    .replace(/\nROLLBACK;\s*$/, '\nCOMMIT;\n')
  if (!script.includes(email('c')) || !/COMMIT;\s*$/.test(script)) throw new Error('script de encerramento não preparado')
  sql(script)
  const restoC = sql(`SELECT (SELECT count(*) FROM auth.users WHERE id = '${C}')::int u, (SELECT count(*) FROM public.perfis WHERE id = '${C}')::int p`)[0]
  ok('encerramento definitivo remove a conta', restoC.u === 0 && restoC.p === 0)
  const C2 = await criarUsuario(email('c'))
  const pC2 = await perfil(C2)
  ok('novo cadastro com o mesmo e-mail: novo identificador', C2 !== C)
  ok('conta antiga recriada recebe os 30 dias', pC2?.trial_status === 'ativo' && pC2?.subscription_plan === 'empresas')
  const dadosC2 = sql(`SELECT (SELECT count(*) FROM public.receitas WHERE usuario_id = '${C2}')::int r, (SELECT count(*) FROM public.family_members WHERE user_id = '${C2}')::int f`)[0]
  ok('sem dados nem vínculos antigos', dadosC2.r === 0 && dadosC2.f === 0)
} catch (e) {
  falhas++
  out.push(`ERRO — ${e.message}`)
} finally {
  // Limpeza: remove somente o que este teste criou.
  try {
    if (criados.length) {
      const lista = criados.map(i => `'${i}'`).join(',')
      const arquivos = sql(`SELECT name FROM storage.objects WHERE bucket_id = 'avatares' AND name LIKE '%-${sufixo}.jpg'`).map(x => x.name)
      if (arquivos.length) await admin.storage.from('avatares').remove(arquivos)
      sql(`BEGIN; SELECT set_config('af.servidor_plano','1',true);
           DELETE FROM public.af_importacao_posicoes WHERE usuario_id IN (${lista});
           DELETE FROM public.importacoes WHERE usuario_id IN (${lista});
           DELETE FROM public.investimentos WHERE usuario_id IN (${lista});
           DELETE FROM public.consultoria_interesses WHERE usuario_id IN (${lista});
           DELETE FROM public.push_subscriptions WHERE usuario_id IN (${lista});
           DELETE FROM public.af_empresa_membros WHERE empresa_id IN (SELECT id FROM public.af_empresas WHERE titular_id IN (${lista}));
           DELETE FROM public.af_empresas WHERE titular_id IN (${lista});
           DELETE FROM public.af_empresa_habilitacoes WHERE usuario_id IN (${lista});
           DELETE FROM public.family_members WHERE group_id IN (SELECT id FROM public.family_groups WHERE af_titular_id IN (${lista}));
           DELETE FROM public.family_groups WHERE af_titular_id IN (${lista});
           DELETE FROM public.perfis WHERE id IN (${lista});
           DELETE FROM auth.users WHERE id IN (${lista});
           COMMIT;
           DELETE FROM public.af_trial_registros WHERE email_hash IN (${['a', 'b', 'c'].map(n => `public.af_trial_hash_email('${email(n)}')`).join(',')});`)
      out.push('\nLimpeza: contas e dados de homologação removidos')
    }
  } catch (e) { out.push(`AVISO — limpeza incompleta: ${e.message}`) }
  out.push(falhas ? `\n${falhas} falha(s)` : '\nOK — homologação real no staging')
  writeFileSync('_e2e.log', out.join('\n'))
}

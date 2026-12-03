// Simulação isolada (PGlite, em memória) das migrations 202612030001..0003:
// financeiro da Família, metas da Empresa e notificações inteligentes.
// Cria apenas os objetos pré-existentes de que elas dependem (cópias das
// funções reais af_familia_papel / af_empresa_fin_papel) com dados FICTÍCIOS.
// Nada se conecta ao Supabase. Uso: node supabase/tests/ambientes-notificacoes.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'

const dir = new URL('../migrations/', import.meta.url)
const MIGS = ['202612030001_af_familia_financeiro.sql', '202612030002_af_empresa_metas.sql', '202612030003_af_push_inteligente.sql', '202612030005_af_push_dados_financeiros.sql']
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', C = '00000000-0000-4000-8000-00000000000c'
const G = '00000000-0000-4000-8000-0000000000f1', E = '00000000-0000-4000-8000-0000000000e1'
let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' ' + det}`) }

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  CREATE TABLE public.perfis (id uuid PRIMARY KEY REFERENCES auth.users(id), nome text, ativo boolean DEFAULT true, papel text DEFAULT 'usuario');
  ALTER TABLE public.perfis ADD COLUMN saldo_base numeric, ADD COLUMN saldo_base_data date, ADD COLUMN saldo_base_atualizado_em timestamptz, ADD COLUMN reserva_percentual numeric, ADD COLUMN modo_limite text, ADD COLUMN limite_diario numeric;
  -- Tabelas financeiras sem acesso para service_role (como no DEV real).
  CREATE TABLE public.receitas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid, valor numeric, data date);
  CREATE TABLE public.despesas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid, valor numeric, data date);
  CREATE TABLE public.parcelamentos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid);
  CREATE TABLE public.cartoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid);
  CREATE TABLE public.compras_cartao (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid);
  CREATE TABLE public.faturas_cartao (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid);
  REVOKE ALL ON public.perfis, public.receitas, public.despesas, public.parcelamentos, public.cartoes, public.compras_cartao, public.faturas_cartao FROM service_role;
  CREATE TABLE public.family_groups (id uuid PRIMARY KEY, nome text, ativo boolean DEFAULT true);
  CREATE TABLE public.family_members (group_id uuid REFERENCES public.family_groups(id), user_id uuid REFERENCES auth.users(id), papel text, ativo boolean DEFAULT true);
  CREATE FUNCTION public.af_acessos_usuario_ativo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id=auth.uid() AND p.ativo IS TRUE); $$;
  CREATE FUNCTION public.af_familia_papel(p_group uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT m.papel FROM public.family_members m JOIN public.family_groups g ON g.id=m.group_id
    WHERE m.group_id=p_group AND m.user_id=auth.uid() AND m.ativo AND g.ativo AND public.af_acessos_usuario_ativo(); $$;
  CREATE TABLE public.af_empresas (id uuid PRIMARY KEY, nome text, ativo boolean DEFAULT true);
  CREATE TABLE public.af_empresa_membros (empresa_id uuid REFERENCES public.af_empresas(id), usuario_id uuid, papel text, ativo boolean DEFAULT true);
  CREATE FUNCTION public.af_empresa_papel_interno(p_empresa uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT m.papel FROM public.af_empresa_membros m JOIN public.af_empresas e ON e.id=m.empresa_id
    WHERE m.empresa_id=p_empresa AND m.usuario_id=auth.uid() AND m.ativo AND e.ativo; $$;
  CREATE FUNCTION public.af_empresa_fin_papel(p_empresa uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
    SELECT public.af_empresa_papel_interno(p_empresa) WHERE auth.uid() IS NOT NULL $$;
  -- Estado anterior do push (202611270003), simplificado.
  CREATE TABLE public.push_subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), subscription jsonb NOT NULL, endpoint text UNIQUE NOT NULL, plataforma text, ativo boolean DEFAULT true, af_diario boolean DEFAULT false, atualizado_em timestamptz DEFAULT now());
  CREATE TABLE public.af_push_diario_log (usuario_id uuid REFERENCES auth.users(id), dia date, periodo text CHECK(periodo IN ('manha','noite')), subscription_id uuid REFERENCES public.push_subscriptions(id) ON DELETE SET NULL, status text NOT NULL DEFAULT 'reservado', criado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(usuario_id,dia,periodo));
  CREATE FUNCTION public.af_push_reservar() RETURNS TABLE(uid uuid, sub_id uuid, sub jsonb, dia date, periodo text) LANGUAGE sql AS $$ SELECT NULL::uuid, NULL::uuid, NULL::jsonb, NULL::date, NULL::text WHERE false $$;
  INSERT INTO auth.users VALUES ('${A}','a@x.invalid'),('${B}','b@x.invalid'),('${C}','c@x.invalid');
  INSERT INTO public.perfis (id, nome) VALUES ('${A}','Ana Souza'),('${B}','Bruno'),('${C}','Carla');
  INSERT INTO public.family_groups VALUES ('${G}','Casa',true);
  INSERT INTO public.family_members VALUES ('${G}','${A}','admin',true),('${G}','${B}','membro',true);
  INSERT INTO public.af_empresas VALUES ('${E}','Loja',true);
  INSERT INTO public.af_empresa_membros VALUES ('${E}','${A}','titular',true),('${E}','${B}','colaborador',true);
`)

for (const m of MIGS) {
  try { await db.exec(readFileSync(new URL(m, dir), 'utf8')); ok(`aplica ${m}`, true) } catch (e) { ok(`aplica ${m}`, false, e.message) }
}
for (const m of MIGS) {
  try { await db.exec(readFileSync(new URL(m, dir), 'utf8')); ok(`reaplica ${m} (idempotente)`, true) } catch (e) { ok(`reaplica ${m} (idempotente)`, false, e.message) }
}

async function como(uid, sql, params = []) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || ''])
    await db.exec(uid ? 'SET LOCAL ROLE authenticated' : 'SET LOCAL ROLE anon')
    const r = await db.query(sql, params)
    await db.exec('COMMIT')
    return { rows: r.rows, erro: null }
  } catch (e) { await db.exec('ROLLBACK'); return { rows: [], erro: e.message } }
}
const ins = (uid, extra = '') => como(uid, `INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data${extra ? ',' + extra.split('=')[0] : ''}) VALUES ('${G}','despesa','Mercado',1000,'2026-12-01'${extra ? ",'" + extra.split('=')[1] + "'" : ''}) RETURNING id`)

console.log('\n# Almeida Família — financeiro compartilhado')
const a1 = await ins(A); ok('admin registra lançamento', !a1.erro && a1.rows.length === 1, a1.erro)
const b1 = await ins(B); ok('integrante registra lançamento', !b1.erro, b1.erro)
const c1 = await ins(C); ok('não integrante NÃO registra', !!c1.erro)
ok('anônimo NÃO registra', !!(await ins(null)).erro)
ok('não integrante NÃO lê', (await como(C, `SELECT * FROM public.af_familia_lancamentos`)).rows.length === 0)
ok('integrante lê o grupo', (await como(B, `SELECT * FROM public.af_familia_lancamentos`)).rows.length === 2)
const forja = await como(B, `INSERT INTO public.af_familia_lancamentos (group_id,tipo,descricao,valor_centavos,data,criado_por) VALUES ('${G}','despesa','x',1,'2026-12-01','${A}')`)
ok('não grava em nome de outro integrante', !!forja.erro)
const upB = await como(B, `UPDATE public.af_familia_lancamentos SET valor_centavos=5 WHERE id='${a1.rows[0]?.id}' RETURNING id`)
ok('integrante NÃO altera lançamento do admin', upB.rows.length === 0)
const upA = await como(A, `UPDATE public.af_familia_lancamentos SET valor_centavos=7 WHERE id='${b1.rows[0]?.id}' RETURNING id`)
ok('admin altera lançamento do integrante', upA.rows.length === 1, upA.erro)
const mover = await como(A, `UPDATE public.af_familia_lancamentos SET group_id=gen_random_uuid() WHERE id='${b1.rows[0]?.id}'`)
ok('ninguém move lançamento para outro grupo', !!mover.erro)
ok('responsável de fora do grupo recusado', !!(await ins(A, `responsavel_id=${C}`)).erro)
ok('responsável do grupo aceito', !(await ins(A, `responsavel_id=${B}`)).erro)
ok('previsto sem vencimento recusado', !!(await como(A, `INSERT INTO public.af_familia_lancamentos (group_id,tipo,descricao,valor_centavos,data,situacao) VALUES ('${G}','despesa','x',1,'2026-12-01','previsto')`)).erro)
ok('valor zero recusado', !!(await como(A, `INSERT INTO public.af_familia_lancamentos (group_id,tipo,descricao,valor_centavos,data) VALUES ('${G}','despesa','x',0,'2026-12-01')`)).erro)
ok('integrante NÃO exclui do admin', (await como(B, `DELETE FROM public.af_familia_lancamentos WHERE id='${a1.rows[0]?.id}' RETURNING id`)).rows.length === 0)
const cfgB = await como(B, `SELECT public.af_familia_fin_definir('${G}', 100000, '2026-12-01', 20)`)
ok('integrante NÃO altera o saldo da família', !!cfgB.erro)
const cfgA = await como(A, `SELECT public.af_familia_fin_definir('${G}', 100000, '2026-12-01', 20)`)
ok('admin define saldo e reserva', !cfgA.erro, cfgA.erro)
const lerCfg = await como(B, `SELECT public.af_familia_fin_config('${G}') AS c`)
ok('integrante lê a configuração', lerCfg.rows[0]?.c?.saldo_inicial_centavos == 100000, JSON.stringify(lerCfg))
ok('não integrante NÃO lê a configuração', !!(await como(C, `SELECT public.af_familia_fin_config('${G}')`)).erro)
ok('reserva inválida recusada', !!(await como(A, `SELECT public.af_familia_fin_definir('${G}', 1, '2026-12-01', 150)`)).erro)
await db.exec(`UPDATE public.family_members SET ativo=false WHERE user_id='${B}'`)
ok('integrante removido perde a leitura', (await como(B, `SELECT * FROM public.af_familia_lancamentos`)).rows.length === 0)
await db.exec(`UPDATE public.family_members SET ativo=true WHERE user_id='${B}'`)

console.log('\n# Almeida Empresas — metas')
const mA = await como(A, `INSERT INTO public.af_empresa_metas (empresa_id,nome,valor_alvo_centavos) VALUES ('${E}','Reserva',100000) RETURNING id`)
ok('titular cria meta', !mA.erro, mA.erro)
ok('colaborador NÃO cria meta', !!(await como(B, `INSERT INTO public.af_empresa_metas (empresa_id,nome,valor_alvo_centavos) VALUES ('${E}','X',1)`)).erro)
ok('colaborador lê metas', (await como(B, `SELECT * FROM public.af_empresa_metas`)).rows.length === 1)
ok('de fora NÃO lê metas', (await como(C, `SELECT * FROM public.af_empresa_metas`)).rows.length === 0)
ok('colaborador NÃO exclui meta', (await como(B, `DELETE FROM public.af_empresa_metas RETURNING id`)).rows.length === 0)

console.log('\n# Notificações inteligentes')
const pA = await como(A, `INSERT INTO public.af_notificacao_preferencias (usuario_id, horario_manha, horario_noite, fuso) VALUES ('${A}','07:30','20:00','America/Sao_Paulo') ON CONFLICT (usuario_id) DO UPDATE SET usuario_id=excluded.usuario_id, horario_manha=excluded.horario_manha`)
ok('usuário salva as próprias preferências (upsert)', !pA.erro, pA.erro)
ok('upsert repetido não falha', !(await como(A, `INSERT INTO public.af_notificacao_preferencias (usuario_id, horario_manha) VALUES ('${A}','07:45') ON CONFLICT (usuario_id) DO UPDATE SET usuario_id=excluded.usuario_id, horario_manha=excluded.horario_manha`)).erro)
ok('não grava preferências de outro usuário', !!(await como(B, `INSERT INTO public.af_notificacao_preferencias (usuario_id) VALUES ('${A}')`)).erro)
ok('não lê preferências de outro usuário', (await como(B, `SELECT * FROM public.af_notificacao_preferencias`)).rows.length === 0)
ok('fuso inválido recusado', !!(await como(B, `INSERT INTO public.af_notificacao_preferencias (usuario_id, fuso) VALUES ('${B}','Lua/Base')`)).erro)
ok('horário fora da faixa recusado', !!(await como(B, `INSERT INTO public.af_notificacao_preferencias (usuario_id, horario_noite) VALUES ('${B}','23:30')`)).erro)
ok('não transfere preferência para outro dono', !!(await como(A, `UPDATE public.af_notificacao_preferencias SET usuario_id='${B}' WHERE usuario_id='${A}'`)).erro || (await db.query(`SELECT 1 FROM public.af_notificacao_preferencias WHERE usuario_id='${B}'`)).rows.length === 0)
ok('sem tabela de valor guardado pelo navegador', (await db.query(`SELECT to_regclass('public.af_push_limite_diario') AS t`)).rows[0].t === null)
ok('authenticated NÃO executa af_push_reservar', !!(await como(A, `SELECT * FROM public.af_push_reservar()`)).erro)

// Reserva independente do relógio: escolhe um fuso (Etc/GMT±N) em que agora é
// manhã (08h–11h) ou noite (17h–21h) e põe o horário do usuário no minuto atual.
await db.exec(`INSERT INTO public.push_subscriptions (usuario_id, subscription, endpoint, plataforma, ativo, af_diario) VALUES
  ('${A}','{"endpoint":"https://fcm.googleapis.com/a"}','https://fcm.googleapis.com/a','android',true,true),
  ('${B}','{"endpoint":"https://fcm.googleapis.com/b"}','https://fcm.googleapis.com/b','android',true,true)`)
await db.exec(`INSERT INTO public.af_notificacao_preferencias (usuario_id) VALUES ('${B}') ON CONFLICT DO NOTHING`)
async function fusoCom(hIni, hFim) {
  const { rows } = await db.query(`SELECT name FROM pg_timezone_names WHERE name ~ '^Etc/GMT[+-][0-9]+$' AND extract(hour FROM now() AT TIME ZONE name) BETWEEN $1 AND $2 ORDER BY name LIMIT 1`, [hIni, hFim])
  return rows[0]?.name
}
async function reservar() { await db.exec('SET ROLE service_role'); const r = (await db.query('SELECT * FROM public.af_push_reservar()')).rows; await db.exec('RESET ROLE'); return r }
async function prepararTurno(uid, turno, fuso, ativo = true) {
  const campo = turno === 'manha' ? 'horario_manha' : 'horario_noite'
  await db.exec(`UPDATE public.af_notificacao_preferencias SET fuso='${fuso}', manha_ativa=${turno === 'manha' && ativo}, noite_ativa=${turno === 'noite' && ativo}, ${campo}=date_trunc('minute',(now() AT TIME ZONE '${fuso}')::time) WHERE usuario_id='${uid}'`)
}
const dataLocal = async fuso => (await db.query(`SELECT (now() AT TIME ZONE '${fuso}')::date::text AS d`)).rows[0].d
for (const turno of ['manha', 'noite']) {
  const fuso = await fusoCom(turno === 'manha' ? 8 : 17, turno === 'manha' ? 11 : 21)
  await db.exec(`DELETE FROM public.af_push_diario_log`)
  await prepararTurno(A, turno, fuso)
  await prepararTurno(B, turno, fuso, false)
  const r1 = await reservar(), r2 = await reservar()
  ok(`${turno}: reserva no horário e fuso do usuário (${fuso})`, r1.length === 1 && r1[0].uid === A && r1[0].periodo === turno, JSON.stringify(r1))
  ok(`${turno}: turno desativado não recebe`, !r1.some(r => r.uid === B))
  ok(`${turno}: primeiro nome real`, r1[0]?.primeiro_nome === 'Ana')
  ok(`${turno}: data local no registro`, r1[0]?.dia && new Date(r1[0].dia).toISOString().slice(0, 10) === await dataLocal(fuso))
  ok(`${turno}: reserva não carrega valor guardado (calculado no envio)`, !('limite_centavos' in (r1[0] || {})))
  ok(`${turno}: sem duplicidade na segunda execução`, r2.length === 0)
}
// Padrão sem preferências salvas: 08h e 20h.
{
  await db.exec(`DELETE FROM public.af_notificacao_preferencias WHERE usuario_id='${A}'`)
  const padrao = (await db.query(`SELECT column_default FROM information_schema.columns WHERE table_name='af_notificacao_preferencias' AND column_name IN ('horario_manha','horario_noite') ORDER BY column_name`)).rows.map(x => x.column_default)
  ok('horários padrão 08:00 e 20:00', padrao.join() === "'08:00:00'::time without time zone,'20:00:00'::time without time zone", padrao.join())
  await db.exec(`INSERT INTO public.af_notificacao_preferencias (usuario_id) VALUES ('${A}')`)
}
// Fora da janela de 1 hora: ninguém recebe.
{
  const fuso = await fusoCom(14, 14)
  await db.exec(`DELETE FROM public.af_push_diario_log`)
  await db.exec(`UPDATE public.af_notificacao_preferencias SET fuso='${fuso}', manha_ativa=true, noite_ativa=true, horario_manha='08:00', horario_noite='20:00'`)
  ok('fora dos horários ninguém recebe', (await reservar()).length === 0)
}

console.log('\n# Dados financeiros para a notificação (somente service_role, só o usuário pedido)')
await db.exec(`UPDATE public.perfis SET saldo_base = 1000, saldo_base_data = current_date WHERE id = '${A}';
  INSERT INTO public.receitas (usuario_id, valor, data) VALUES ('${A}', 10, current_date), ('${B}', 99, current_date);
  INSERT INTO public.despesas (usuario_id, valor, data) VALUES ('${A}', 5, current_date)`)
await db.exec('SET ROLE service_role')
let dadosA
try { dadosA = (await db.query(`SELECT public.af_push_dados_financeiros('${A}') AS d`)).rows[0].d } catch (e) { dadosA = { erro: e.message } }
let semTabela = false
try { await db.query('SELECT * FROM public.receitas') } catch { semTabela = true }
await db.exec('RESET ROLE')
ok('service_role lê os dados do usuário pela função', Number(dadosA?.perfil?.saldo_base) === 1000 && dadosA.receitas.length === 1 && dadosA.despesas.length === 1, JSON.stringify(dadosA))
ok('função devolve só as linhas do usuário pedido', dadosA?.receitas?.every(r => r.usuario_id === A))
ok('service_role continua sem SELECT direto nas tabelas', semTabela)
ok('usuário comum NÃO executa a função', !!(await como(B, `SELECT public.af_push_dados_financeiros('${A}')`)).erro)
ok('anônimo NÃO executa a função', !!(await como(null, `SELECT public.af_push_dados_financeiros('${A}')`)).erro)

console.log('\n# Agendamento a cada 15 minutos (pg_cron + pg_net + Vault simulados)')
await db.exec(`
  CREATE SCHEMA IF NOT EXISTS cron; CREATE SCHEMA IF NOT EXISTS net; CREATE SCHEMA IF NOT EXISTS vault; CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE TABLE cron.job (jobid serial PRIMARY KEY, jobname text, schedule text, command text, active boolean DEFAULT true);
  CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid $$;
  CREATE FUNCTION cron.unschedule(j bigint) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobid = j RETURNING true $$;
  CREATE TABLE net.chamadas (id serial PRIMARY KEY, url text, headers jsonb);
  CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.chamadas (url, headers) VALUES (url, headers) RETURNING id $$;
  CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
`)
// Estado real do DEV: job manual anterior a cada 5 minutos.
await db.exec(`INSERT INTO cron.job (jobname, schedule, command) VALUES ('af-push-diario', '*/5 * * * *', 'SELECT net.http_post(url:=''https://gxfcfpdwyjqcrfssxgbi.supabase.co/functions/v1/push-notificacoes'', headers:=''{}''::jsonb, body:=''{}''::jsonb, timeout_milliseconds:=60000)')`)
const ag = readFileSync(new URL('202612030004_af_push_agendamento.sql', dir), 'utf8').replace(/CREATE EXTENSION[^;]*;/g, '')
try { await db.exec(ag); await db.exec(ag); ok('aplica e reaplica o agendamento (idempotente)', true) } catch (e) { ok('aplica e reaplica o agendamento (idempotente)', false, e.message) }
const jobs = (await db.query(`SELECT schedule, command FROM cron.job WHERE jobname='af-push-notificacoes'`)).rows
ok('um único job a cada 15 minutos', jobs.length === 1 && jobs[0].schedule === '*/15 * * * *', JSON.stringify(jobs))
ok('job manual anterior removido (sem chamadas em dobro)', (await db.query(`SELECT count(*) AS n FROM cron.job WHERE command ILIKE '%push-notificacoes%' OR command ILIKE '%af_push_disparar%'`)).rows[0].n == 1)
ok('sem segredos no Vault: não chama nada', (await db.query(`SELECT public.af_push_disparar() AS id`)).rows[0].id === null)
await db.exec(`INSERT INTO vault.decrypted_secrets VALUES ('af_push_url','https://evil.example.com/x'), ('af_push_cron_secret', repeat('s', 40))`)
ok('URL fora do Supabase recusada', (await db.query(`SELECT public.af_push_disparar() AS id`)).rows[0].id === null)
await db.exec(`UPDATE vault.decrypted_secrets SET decrypted_secret='https://gxfcfpdwyjqcrfssxgbi.supabase.co/functions/v1/push-notificacoes' WHERE name='af_push_url'`)
const disparo = (await db.query(`SELECT public.af_push_disparar() AS id`)).rows[0].id
const chamada = (await db.query(`SELECT url, headers FROM net.chamadas ORDER BY id DESC LIMIT 1`)).rows[0]
ok('dispara a Edge Function com o segredo no cabeçalho', disparo != null && chamada.headers['x-af-cron'] === 's'.repeat(40) && chamada.url.endsWith('/push-notificacoes'))
ok('usuário comum NÃO executa o disparo', !!(await como(A, `SELECT public.af_push_disparar()`)).erro)

console.log('\n# Rollback (sem perda de dados)')
const antesRb = Number((await db.query(`SELECT count(*) AS n FROM public.af_familia_lancamentos`)).rows[0].n)
try { await db.exec(readFileSync(new URL('../rollback/202612030000_rollback_ambientes_notificacoes.sql', dir), 'utf8')); ok('rollback aplica', true) } catch (e) { ok('rollback aplica', false, e.message) }
ok('rollback remove o agendamento novo', (await db.query(`SELECT count(*) AS n FROM cron.job WHERE jobname='af-push-notificacoes'`)).rows[0].n == 0)
ok('rollback recria o job anterior (um só)', (await db.query(`SELECT count(*) AS n FROM cron.job WHERE jobname='af-push-diario'`)).rows[0].n == 1)
const colunas = (await db.query(`SELECT string_agg(a.attname, ',') AS c FROM pg_proc p, unnest(p.proargnames) a(attname) WHERE p.proname='af_push_reservar'`)).rows[0].c
ok('rollback restaura af_push_reservar original', colunas === 'uid,sub_id,sub,dia,periodo', colunas)
ok('rollback preserva os lançamentos da família', Number((await db.query(`SELECT count(*) AS n FROM public.af_familia_lancamentos`)).rows[0].n) === antesRb && antesRb > 0)
try { await db.exec(readFileSync(new URL('../rollback/202612030000_rollback_ambientes_notificacoes.sql', dir), 'utf8')); ok('rollback reaplicável', true) } catch (e) { ok('rollback reaplicável', false, e.message) }

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — migrations de ambientes e notificações aprovadas')
process.exit(falhas ? 1 : 0)

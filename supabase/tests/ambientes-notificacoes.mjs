// Simulação isolada (PGlite, em memória) das migrations 202612030001..0003:
// financeiro da Família, metas da Empresa e notificações inteligentes.
// Cria apenas os objetos pré-existentes de que elas dependem (cópias das
// funções reais af_familia_papel / af_empresa_fin_papel) com dados FICTÍCIOS.
// Nada se conecta ao Supabase. Uso: node supabase/tests/ambientes-notificacoes.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'

const dir = new URL('../migrations/', import.meta.url)
const MIGS = ['202612030001_af_familia_financeiro.sql', '202612030002_af_empresa_metas.sql', '202612030003_af_push_inteligente.sql']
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
const lim = await como(A, `INSERT INTO public.af_push_limite_diario (usuario_id, dia, limite_centavos, estado) VALUES ('${A}', (now() AT TIME ZONE 'America/Sao_Paulo')::date, 12345, 'positivo') ON CONFLICT (usuario_id) DO UPDATE SET usuario_id=excluded.usuario_id, dia=excluded.dia, limite_centavos=excluded.limite_centavos, estado=excluded.estado`)
ok('Home publica o limite do dia', !lim.erro, lim.erro)
ok('não publica limite de outro usuário', !!(await como(B, `INSERT INTO public.af_push_limite_diario (usuario_id, dia, limite_centavos, estado) VALUES ('${A}', current_date, 1, 'positivo')`)).erro)
ok('estado inválido recusado', !!(await como(B, `INSERT INTO public.af_push_limite_diario (usuario_id, dia, limite_centavos, estado) VALUES ('${B}', current_date, 1, 'talvez')`)).erro)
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
  await db.exec(`UPDATE public.af_push_limite_diario SET dia='${await dataLocal(fuso)}' WHERE usuario_id='${A}'`)
  const r1 = await reservar(), r2 = await reservar()
  ok(`${turno}: reserva no horário e fuso do usuário (${fuso})`, r1.length === 1 && r1[0].uid === A && r1[0].periodo === turno, JSON.stringify(r1))
  ok(`${turno}: turno desativado não recebe`, !r1.some(r => r.uid === B))
  ok(`${turno}: primeiro nome real`, r1[0]?.primeiro_nome === 'Ana')
  ok(`${turno}: data local no registro`, r1[0]?.dia && new Date(r1[0].dia).toISOString().slice(0, 10) === await dataLocal(fuso))
  ok(turno === 'manha' ? 'manhã leva o limite calculado hoje' : 'noite não leva valor', turno === 'manha' ? Number(r1[0]?.limite_centavos) === 12345 && r1[0]?.estado === 'positivo' : r1[0]?.limite_centavos == null)
  ok(`${turno}: sem duplicidade na segunda execução`, r2.length === 0)
  if (turno === 'manha') {
    await db.exec(`DELETE FROM public.af_push_diario_log`)
    await db.exec(`UPDATE public.af_push_limite_diario SET dia = dia - 1 WHERE usuario_id='${A}'`)
    const r3 = await reservar()
    ok('manhã: limite de ontem NÃO é enviado', r3.length === 1 && r3[0].limite_centavos == null, JSON.stringify(r3))
  }
}
// Fora da janela de 1 hora: ninguém recebe.
{
  const fuso = await fusoCom(14, 14)
  await db.exec(`DELETE FROM public.af_push_diario_log`)
  await db.exec(`UPDATE public.af_notificacao_preferencias SET fuso='${fuso}', manha_ativa=true, noite_ativa=true, horario_manha='08:00', horario_noite='20:00'`)
  ok('fora dos horários ninguém recebe', (await reservar()).length === 0)
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — migrations de ambientes e notificações aprovadas')
process.exit(falhas ? 1 : 0)

// Rollback NÃO destrutivo da Consultoria (supabase/rollback/202612070100_*) no PostgreSQL local
// (PGlite). Lê as migrations da branch feature/almeida-consultoria via `git show` (sem copiar
// arquivos de outra frente). Dados FICTÍCIOS. Nada se conecta ao Supabase.
// Uso: node supabase/tests/rollback-consultoria-preserva.mjs [ref]   (padrão: feature/almeida-consultoria)
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'
import { execFileSync } from 'child_process'

const REF = process.argv[2] || 'feature/almeida-consultoria'
const doRef = p => execFileSync('git', ['show', `${REF}:${p}`], { encoding: 'utf8' })
const BASE = ['2026-10_consultoria_e_agenda.sql', '2026-10_consultoria_acessos.sql']
const NOVAS = ['202612070101_af_consultoria_central.sql', '202612070102_af_consultoria_push.sql']
const ROLLBACK = readFileSync(new URL('../rollback/202612070100_rollback_consultoria_preserva_dados.sql', import.meta.url), 'utf8')
const ADM = '00000000-0000-4000-8000-0000000000ad', A = '00000000-0000-4000-8000-00000000000a'
let falhas = 0, total = 0
const ok = (n, c, d = '') => { total++; if (!c) falhas++; console.log(`${c ? 'PASS' : 'FALHA'} — ${n}${c ? '' : ' ' + d}`) }
const dia = n => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  CREATE TABLE public.perfis (id uuid PRIMARY KEY REFERENCES auth.users(id), nome text, papel text DEFAULT 'usuario', ativo boolean DEFAULT true);
  CREATE FUNCTION public.e_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND papel = 'admin') $$;
  INSERT INTO auth.users VALUES ('${ADM}','adm@x.invalid'),('${A}','ana@x.invalid');
  INSERT INTO public.perfis (id, nome, papel) VALUES ('${ADM}','Consultor','admin'),('${A}','Ana','usuario');
`)
for (const m of [...BASE, ...NOVAS]) {
  try { await db.exec(doRef(`supabase/migrations/${m}`)); ok(`aplica ${m}`, true) } catch (e) { ok(`aplica ${m}`, false, e.message) }
}
async function como(uid, sql, params = []) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || ''])
    await db.exec(`SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}`)
    const r = await db.query(sql, params); await db.exec('COMMIT'); return { rows: r.rows, erro: null }
  } catch (e) { await db.exec('ROLLBACK'); return { rows: [], erro: e.message } }
}

// Dados que precisam sobreviver ao rollback.
await como(ADM, `INSERT INTO public.consultoria_disponibilidade (dia_semana, hora_inicio, hora_fim) SELECT d, '09:00', '12:00' FROM generate_series(0,6) d`)
const ag = await como(A, `SELECT public.af_cons_agendar('sair_dividas', $1, '10:00', 'Teste') AS id`, [dia(3)])
ok('cliente agenda (antes do rollback)', !ag.erro, ag.erro)
const idAg = ag.rows[0]?.id
const re = await como(A, `SELECT public.af_cons_reagendar($1, $2, '11:00') AS id`, [idAg, dia(4)])
ok('cliente reagenda (gera status "reagendado")', !re.erro, re.erro)
const pl = await como(ADM, `INSERT INTO public.planos_financeiros (cliente_id, titulo) VALUES ($1, 'Plano da Ana') RETURNING id`, [A])
ok('consultor cria plano financeiro', !pl.erro, pl.erro)
if (pl.rows[0]) await como(ADM, `INSERT INTO public.plano_objetivos (plano_id, titulo, tipo) VALUES ($1, 'Montar reserva', 'tarefa')`, [pl.rows[0].id])
const nt = await como(ADM, `INSERT INTO public.consultoria_notas (cliente_id, agendamento_id, texto) VALUES ($1, $2, 'Nota interna')`, [A, idAg])
ok('consultor registra nota interna', !nt.erro, nt.erro)
const contar = async () => (await db.query(`SELECT
  (SELECT count(*)::int FROM public.agendamentos) ag, (SELECT count(*)::int FROM public.planos_financeiros) pl,
  (SELECT count(*)::int FROM public.plano_objetivos) ob, (SELECT count(*)::int FROM public.consultoria_notas) nt,
  (SELECT count(*)::int FROM public.consultoria_notificacoes) nf, (SELECT count(*)::int FROM public.consultoria_disponibilidade) di,
  (SELECT string_agg(status, ',' ORDER BY status) FROM public.agendamentos) st`)).rows[0]
const antes = await contar()
ok('há dados de todos os tipos antes do rollback', antes.ag >= 2 && antes.pl === 1 && antes.nf > 0 && antes.di === 7, JSON.stringify(antes))

console.log('\n# rollback não destrutivo')
try { await db.exec(ROLLBACK); ok('rollback aplica sem erro', true) } catch (e) { await db.exec('ROLLBACK').catch(() => {}); ok('rollback aplica sem erro', false, e.message) }
const depois = await contar()
ok('nenhuma linha apagada (agendamentos, planos, objetivos, notas, notificações, disponibilidade)', JSON.stringify({ ...depois }) === JSON.stringify({ ...antes }), `${JSON.stringify(antes)} → ${JSON.stringify(depois)}`)
ok('status gravados não mudam (reagendado continua reagendado)', depois.st === antes.st && /reagendado/.test(depois.st), depois.st)
let r = await db.query(`SELECT count(*)::int n FROM pg_trigger WHERE tgname IN ('trg_af_cons_validar_agendamento','trg_af_cons_notificar_agendamento','trg_af_cons_notificar_plano','trg_af_cons_notificar_tarefa')`)
ok('gatilhos novos removidos', r.rows[0].n === 0)
r = await db.query(`SELECT count(*)::int n FROM public.consultoria_notificacoes WHERE push_enviado_em IS NULL`)
ok('push pendente não dispara depois', r.rows[0].n === 0)
r = await db.query(`SELECT count(*)::int n FROM pg_proc WHERE proname = 'af_cons_push_disparar'`)
ok('disparo do push removido', r.rows[0].n === 0)
r = await como(A, `SELECT public.af_cons_agendar('outros', $1, '09:00', NULL)`, [dia(5)])
ok('RPC nova fora da API do cliente', !!r.erro)
r = await como(ADM, `INSERT INTO public.agendamentos (nome, data, horario) VALUES ('Cliente antigo', $1, '09:00') RETURNING status`, [dia(6)])
ok('código anterior volta a gravar com status padrão "agendado"', !r.erro && r.rows[0]?.status === 'agendado', r.erro || JSON.stringify(r.rows))
r = await como(A, `SELECT count(*)::int n FROM public.agendamentos`)
ok('isolamento mantido: cliente segue vendo só os próprios', !r.erro && r.rows[0].n === antes.ag, r.erro || JSON.stringify(r.rows))

console.log('\n# reaplicação')
for (const m of NOVAS) {
  try { await db.exec(doRef(`supabase/migrations/${m}`)); ok(`reaplica ${m} após o rollback`, true) } catch (e) { ok(`reaplica ${m} após o rollback`, false, e.message) }
}
r = await como(A, `SELECT public.af_cons_agendar('outros', $1, '09:00', NULL) AS id`, [dia(7)])
ok('RPC volta a funcionar', !r.erro, r.erro)
const fim = await contar()
ok('dados anteriores preservados após reaplicar', fim.pl === antes.pl && fim.ob === antes.ob && fim.nt === antes.nt && fim.ag >= antes.ag + 2, JSON.stringify(fim))

console.log(falhas ? `\n${falhas} FALHA(S) de ${total}` : `\nOK — ${total} verificações (rollback da Consultoria preserva dados)`)
if (falhas) process.exitCode = 1

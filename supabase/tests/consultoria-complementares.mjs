// Simulação isolada (PGlite) das migrations complementares da Consultoria:
// 202612070103 (consultor autorizado lê investimentos, C1) e
// 202612070104 (push respeita fuso e horário de silêncio, C5), com os rollbacks.
// Dados FICTÍCIOS. Nada se conecta ao Supabase.
// Uso: node supabase/tests/consultoria-complementares.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'fs'

const mig = new URL('../migrations/', import.meta.url)
const rb = new URL('../rollback/', import.meta.url)
const ler = (base, f) => readFileSync(new URL(f, base), 'utf8')
const ADM = '00000000-0000-4000-8000-0000000000ad', OUTRO = '00000000-0000-4000-8000-0000000000ae'
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
let falhas = 0, total = 0
const LOG = new URL('../../test-results/consultoria-complementares.txt', import.meta.url)
mkdirSync(new URL('./', LOG), { recursive: true }); writeFileSync(LOG, '')
const _log = console.log
console.log = (...a) => { _log(...a); appendFileSync(LOG, a.join(' ') + '\n') }
const ok = (n, c, d = '') => { total++; if (!c) falhas++; console.log(`${c ? 'PASS' : 'FALHA'} — ${n}${c ? '' : ' ' + d}`) }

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
  ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "dono" ON public.perfis FOR SELECT USING (id = auth.uid());
  CREATE FUNCTION public.e_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND papel = 'admin') $$;
  INSERT INTO auth.users VALUES ('${ADM}','adm@x.invalid'),('${OUTRO}','adm2@x.invalid'),('${A}','ana@x.invalid'),('${B}','bruno@x.invalid');
  INSERT INTO public.perfis (id, nome, papel) VALUES ('${ADM}','Consultor','admin'),('${OUTRO}','Outro consultor','admin'),('${A}','Ana','usuario'),('${B}','Bruno','usuario');
  -- Tabelas de investimentos com a mesma RLS do dono (2026-10_investimentos / 2026-10_metas_investimentos).
  CREATE TABLE public.metas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), nome text);
  CREATE TABLE public.investimentos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), nome text, valor_atual numeric);
  CREATE TABLE public.investimentos_movimentacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), investimento_id uuid REFERENCES public.investimentos(id), valor numeric);
  CREATE TABLE public.metas_investimentos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), meta_id uuid, investimento_id uuid, valor_alocado numeric);
  ALTER TABLE public.investimentos ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.investimentos_movimentacoes ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.metas_investimentos ENABLE ROW LEVEL SECURITY;
  CREATE POLICY dono ON public.investimentos FOR ALL USING (auth.uid() = usuario_id) WITH CHECK (auth.uid() = usuario_id);
  CREATE POLICY dono ON public.investimentos_movimentacoes FOR ALL USING (auth.uid() = usuario_id) WITH CHECK (auth.uid() = usuario_id);
  CREATE POLICY dono ON public.metas_investimentos FOR ALL USING (auth.uid() = usuario_id) WITH CHECK (auth.uid() = usuario_id);
`)
for (const m of ['2026-10_consultoria_e_agenda.sql', '2026-10_consultoria_acessos.sql', '202612070101_af_consultoria_central.sql', '202612070102_af_consultoria_push.sql']) {
  try { await db.exec(ler(mig, m)); ok(`base: aplica ${m}`, true) } catch (e) { ok(`base: aplica ${m}`, false, e.message) }
}
async function como(uid, sql, params = [], papel) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || ''])
    await db.exec(`SET LOCAL ROLE ${papel || (uid ? 'authenticated' : 'anon')}`)
    const r = await db.query(sql, params)
    await db.exec('COMMIT')
    return { rows: r.rows, erro: null, n: r.affectedRows }
  } catch (e) { await db.exec('ROLLBACK'); return { rows: [], erro: e.message } }
}

// Dados: Ana autorizou o consultor; Bruno não autorizou ninguém.
const inv = (await db.query(`INSERT INTO public.investimentos (usuario_id, nome, valor_atual) VALUES ('${A}','CDB Ana',1000),('${B}','CDB Bruno',2000) RETURNING id, usuario_id`)).rows
const invA = inv.find(r => r.usuario_id === A).id, invB = inv.find(r => r.usuario_id === B).id
await db.exec(`
  INSERT INTO public.investimentos_movimentacoes (usuario_id, investimento_id, valor) VALUES ('${A}','${invA}',1000),('${B}','${invB}',2000);
  INSERT INTO public.metas_investimentos (usuario_id, investimento_id, valor_alocado) VALUES ('${A}','${invA}',500),('${B}','${invB}',700);
  INSERT INTO public.consultoria_acessos (consultor_id, cliente_id, status) VALUES ('${ADM}','${A}','autorizado'),('${ADM}','${B}','revogado');
`)
const TABS = ['investimentos', 'investimentos_movimentacoes', 'metas_investimentos']
const contar = async (uid, t, dono) => (await como(uid, `SELECT count(*)::int n FROM public.${t} WHERE usuario_id = $1`, [dono])).rows[0]?.n

console.log('\n# C1 — antes da migration')
ok('consultor não lê investimentos da cliente autorizada (problema reproduzido)', await contar(ADM, 'investimentos', A) === 0)

console.log('\n# C1 — 202612070103')
try { await db.exec(ler(mig, '202612070103_af_consultoria_leitura_investimentos.sql')); ok('aplica', true) } catch (e) { ok('aplica', false, e.message) }
try { await db.exec(ler(mig, '202612070103_af_consultoria_leitura_investimentos.sql')); ok('reaplica (idempotente)', true) } catch (e) { ok('reaplica (idempotente)', false, e.message) }
for (const t of TABS) {
  ok(`${t}: consultor autorizado lê a cliente`, await contar(ADM, t, A) === 1)
  ok(`${t}: consultor com acesso revogado não lê`, await contar(ADM, t, B) === 0)
  ok(`${t}: outro consultor sem vínculo não lê`, await contar(OUTRO, t, A) === 0)
  ok(`${t}: outro cliente não lê`, await contar(B, t, A) === 0)
  ok(`${t}: anônimo não lê`, (await como(null, `SELECT count(*)::int n FROM public.${t}`)).rows[0]?.n === 0)
  ok(`${t}: dono continua lendo`, await contar(A, t, A) === 1)
}
let r = await como(ADM, `UPDATE public.investimentos SET valor_atual = 0 WHERE usuario_id = $1`, [A])
ok('consultor não altera investimento da cliente', !r.erro && r.n === 0, r.erro)
r = await como(ADM, `DELETE FROM public.investimentos_movimentacoes WHERE usuario_id = $1`, [A])
ok('consultor não apaga movimentação da cliente', !r.erro && r.n === 0, r.erro)
r = await como(ADM, `INSERT INTO public.metas_investimentos (usuario_id, investimento_id, valor_alocado) VALUES ($1, $2, 1)`, [A, invA])
ok('consultor não cria vínculo em nome da cliente', !!r.erro)
await db.exec(`UPDATE public.consultoria_acessos SET status = 'revogado' WHERE cliente_id = '${A}'`)
ok('revogar o acesso corta a leitura na hora', await contar(ADM, 'investimentos', A) === 0)
await db.exec(`UPDATE public.consultoria_acessos SET status = 'autorizado' WHERE cliente_id = '${A}'`)
try { await db.exec(ler(rb, '202612070103_rollback_af_consultoria_leitura_investimentos.sql')); ok('rollback aplica', true) } catch (e) { ok('rollback aplica', false, e.message) }
ok('rollback: consultor volta a não ler', await contar(ADM, 'investimentos', A) === 0)
ok('rollback: dono continua lendo e nada foi apagado', await contar(A, 'investimentos', A) === 1 && (await db.query('SELECT count(*)::int n FROM public.investimentos')).rows[0].n === 2)
await db.exec(ler(mig, '202612070103_af_consultoria_leitura_investimentos.sql'))
ok('reaplica após rollback', await contar(ADM, 'investimentos', A) === 1)

console.log('\n# C5 — 202612070104')
// Fusos escolhidos para que, a qualquer hora real, um usuário esteja em silêncio e o outro não.
const horaUTC = new Date().getUTCHours()
const fusoDe = alvo => { const off = ((alvo - horaUTC) % 24 + 24) % 24; const h = off > 12 ? off - 24 : off; return h === 0 ? 'UTC' : `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}` }
await db.exec(`
  CREATE TABLE public.af_notificacao_preferencias (usuario_id uuid PRIMARY KEY, fuso text NOT NULL DEFAULT 'America/Sao_Paulo');
  CREATE TABLE public.af_familia_notif_preferencias (usuario_id uuid PRIMARY KEY, silencio_inicio time NOT NULL DEFAULT '22:00', silencio_fim time NOT NULL DEFAULT '07:00');
  INSERT INTO public.af_notificacao_preferencias VALUES ('${A}', '${fusoDe(2)}'), ('${B}', '${fusoDe(12)}');
  DELETE FROM public.consultoria_notificacoes;
`)
try { await db.exec(ler(mig, '202612070104_af_consultoria_push_preferencias.sql')); ok('aplica', true) } catch (e) { ok('aplica', false, e.message) }
try { await db.exec(ler(mig, '202612070104_af_consultoria_push_preferencias.sql')); ok('reaplica (idempotente)', true) } catch (e) { ok('reaplica (idempotente)', false, e.message) }
const silencio = async uid => (await db.query(`SELECT public.af_cons_em_silencio($1) s`, [uid])).rows[0].s
ok('02h no fuso da Ana: em silêncio (padrão 22h–07h)', await silencio(A) === true)
ok('12h no fuso do Bruno: fora do silêncio', await silencio(B) === false)
ok('sem preferência: usa America/Sao_Paulo sem erro', typeof await silencio(ADM) === 'boolean')
await db.exec(`INSERT INTO public.af_familia_notif_preferencias VALUES ('${A}', '01:00', '01:30')`)
ok('janela de silêncio própria do usuário é respeitada (02h fora de 01h–01h30)', await silencio(A) === false)
await db.exec(`DELETE FROM public.af_familia_notif_preferencias`)

const notif = (uid, tipo, minutosAtras) => db.query(
  `INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, enviar_em)
   VALUES ($1, $2, 'T', 'M', '/consultoria/agendar', now() - make_interval(mins => $3)) RETURNING id`, [uid, tipo, minutosAtras])
const nA = (await notif(A, 'confirmacao', 5)).rows[0].id
const nB = (await notif(B, 'confirmacao', 5)).rows[0].id
const nA15 = (await notif(A, 'lembrete_15min', 5)).rows[0].id
const nVelho = (await notif(B, 'lembrete_15min', 45)).rows[0].id
const nA8h = (await notif(A, 'novo_plano', 8 * 60)).rows[0].id
r = await como(null, `SELECT * FROM public.af_cons_push_reservar(100)`, [], 'service_role')
const ids = r.rows.map(x => x.notificacao_id)
ok('service_role reserva sem erro', !r.erro, r.erro)
ok('fora do silêncio: enviado', ids.includes(nB))
ok('em silêncio: adiado (não enviado)', !ids.includes(nA))
ok('em silêncio: lembrete de 15 min do horário marcado segue', ids.includes(nA15))
ok('lembrete de 15 min vencido há 45 min não é enviado', !ids.includes(nVelho))
const adiado = (await db.query(`SELECT push_enviado_em FROM public.consultoria_notificacoes WHERE id = $1`, [nA])).rows[0]
ok('adiado continua pendente na fila (nada descartado)', adiado.push_enviado_em === null)
r = await como(A, `SELECT * FROM public.af_cons_push_reservar(100)`)
ok('cliente não usa a fila de push', !!r.erro)
r = await como(A, `SELECT public.af_cons_em_silencio($1)`, [B])
ok('cliente não consulta o silêncio de outro usuário', !!r.erro)
// Fim do silêncio da Ana: os adiados saem (inclusive o de 8 h, dentro da janela de 12 h).
await db.exec(`UPDATE public.af_notificacao_preferencias SET fuso = '${fusoDe(12)}' WHERE usuario_id = '${A}'`)
r = await como(null, `SELECT * FROM public.af_cons_push_reservar(100)`, [], 'service_role')
ok('fim do silêncio: adiado é enviado', r.rows.some(x => x.notificacao_id === nA))
ok('adiado há 8 h ainda é enviado (janela de 12 h)', r.rows.some(x => x.notificacao_id === nA8h))
r = await como(null, `SELECT * FROM public.af_cons_push_reservar(100)`, [], 'service_role')
ok('nada é enviado duas vezes', r.rows.length === 0)

console.log('\n# rollback seguro da Consultoria + reativação com 0104')
try { await db.exec(ler(rb, '202612070100_rollback_af_consultoria_preserva_dados.sql')); ok('rollback seguro aplica com 0104 instalada', true) } catch (e) { ok('rollback seguro aplica com 0104 instalada', false, e.message) }
r = await como(null, `SELECT * FROM public.af_cons_push_reservar(100)`, [], 'service_role')
ok('rollback seguro bloqueia a fila', !!r.erro)
for (const m of ['202612070101_af_consultoria_central.sql', '202612070102_af_consultoria_push.sql', '202612070103_af_consultoria_leitura_investimentos.sql', '202612070104_af_consultoria_push_preferencias.sql']) {
  try { await db.exec(ler(mig, m)); ok(`reativa: ${m}`, true) } catch (e) { ok(`reativa: ${m}`, false, e.message) }
}
ok('reativação mantém o silêncio', (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'af_cons_push_reservar'`)).rows[0].prosrc.includes('af_cons_em_silencio'))

console.log('\n# rollback de 0104')
try { await db.exec(ler(rb, '202612070104_rollback_af_consultoria_push_preferencias.sql')); ok('aplica', true) } catch (e) { ok('aplica', false, e.message) }
ok('função auxiliar removida', (await db.query(`SELECT count(*)::int n FROM pg_proc WHERE proname = 'af_cons_em_silencio'`)).rows[0].n === 0)
r = await como(null, `SELECT * FROM public.af_cons_push_reservar(100)`, [], 'service_role')
ok('fila volta à versão anterior e continua funcionando', !r.erro, r.erro)
ok('nenhuma notificação apagada', (await db.query(`SELECT count(*)::int n FROM public.consultoria_notificacoes`)).rows[0].n >= 5)

console.log(falhas ? `\n${falhas} FALHA(S) de ${total}` : `\nOK — ${total} verificações (migrations complementares da Consultoria)`)
if (falhas) process.exitCode = 1

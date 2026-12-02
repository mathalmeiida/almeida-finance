// Simulação das migrations da AUDITORIA 2026-12 (PGlite). Mesmo ambiente de simular-migrations.mjs.
// Escrito na auditoria offline; executado pela primeira vez no reparo 360°.
// Uso: npm run test:migrations:auditoria
// Nada se conecta ao Supabase: cria um ambiente parecido (schemas auth e
// storage, papéis anon/authenticated, auth.uid()), aplica schema.sql e as
// migrations em ordem, reaplica as novas (idempotência) e testa RLS,
// permissões e restrições com dados FICTÍCIOS.
// Uso: npm run test:migrations
import { PGlite } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import { readFileSync, readdirSync, existsSync } from 'fs'

const dir = new URL('../', import.meta.url)
// pgcrypto não existe no PGlite; gen_random_uuid() é nativo desde o PG 13.
const ler = p => readFileSync(new URL(p, dir), 'utf8').replace(/CREATE EXTENSION IF NOT EXISTS "?pgcrypto"?[^;]*;/gi, '-- (pgcrypto omitido na simulação)')
const NOVAS = ['202612010002_seguranca_pagamentos_fatura.sql', '202612010003_rls_subscription_plans.sql', '202612010004_perfis_insert_plano_free.sql', '202612010005_protege_exclusao_pagamentos.sql', '202612010006_whatsapp_usage_somente_leitura.sql', '202612030001_pagamentos_fatura_despesa_id.sql']
const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'

let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome} ${det}`) }

const db = new PGlite({ extensions: { uuid_ossp } })
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(name, '/') $$;
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
  -- Privilégios padrão do Supabase para tabelas novas em public.
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
`)

// 1) schema.sql + migrations em ordem de nome.
// Base: schema consolidado do staging (tabelas, funções/triggers, RLS e GRANT
// por coluna em perfis) quando disponível localmente; senão schema.sql.
const STAGING = ['1-SCHEMA-COMPLETO-STAGING.sql', '2-FUNCOES-TRIGGERS.sql', '3-POLITICAS-RLS.sql', '4-CATEGORIAS-INICIAIS.sql', 'MIGRATION-PERMISSOES-STAGING.sql']
const base = existsSync(new URL('../staging/1-SCHEMA-COMPLETO-STAGING.sql', dir)) ? STAGING.map(s => `../staging/${s}`) : ['schema.sql']
const arquivos = [...base, ...readdirSync(new URL('migrations/', dir)).filter(f => f.endsWith('.sql') && !/TESTES/i.test(f)).sort().map(f => `migrations/${f}`)]
const errosAnteriores = []
for (const arq of arquivos) {
  try { await db.exec(ler(arq)) } catch (e) {
    await db.exec('ROLLBACK').catch(() => {})
    const nova = NOVAS.some(n => arq.endsWith(n))
    // Tabelas que só existem por causa de 20261119000001 (que falha num banco
    // novo): a migration nova é reaplicada depois que a simulação as cria.
    const dependeDaFamilia = /relation "public\.(subscription_plans|whatsapp_usage)" does not exist/.test(e.message)
    if (nova && !dependeDaFamilia) ok(`aplica ${arq}`, false, `→ ${e.message}`)
    else errosAnteriores.push(`${arq}: ${e.message.split('\n')[0]}`)
  }
}
// 20261119000001_familia_whatsapp_base.sql cita family_members numa policy
// antes de criar a tabela; num banco novo o arquivo inteiro falha e
// subscription_plans/whatsapp_usage não são criadas (em produção existem).
// Só na simulação: cria as duas com a MESMA definição daquela migration,
// quando faltarem, e reaplica as migrations novas que dependem delas.
const FALTANTES = `
  CREATE TABLE IF NOT EXISTS public.subscription_plans (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, preco_mensal INTEGER NOT NULL DEFAULT 0,
    whatsapp_msgs_mes INTEGER NOT NULL DEFAULT 0, familia_grupos BOOLEAN NOT NULL DEFAULT FALSE,
    consultoria_acesso BOOLEAN NOT NULL DEFAULT FALSE, ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW());
  INSERT INTO public.subscription_plans (id, nome, preco_mensal, whatsapp_msgs_mes, familia_grupos, consultoria_acesso)
    VALUES ('free', 'Almeida Free', 0, 0, FALSE, FALSE), ('premium', 'Almeida Premium', 1990, 100, TRUE, TRUE),
           ('plus', 'Almeida Plus', 2990, 300, TRUE, TRUE) ON CONFLICT (id) DO NOTHING;
  CREATE TABLE IF NOT EXISTS public.whatsapp_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    mes_referencia DATE NOT NULL, mensagens_enviadas INTEGER NOT NULL DEFAULT 0,
    mensagens_recebidas INTEGER NOT NULL DEFAULT 0, total_mensagens INTEGER NOT NULL DEFAULT 0,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(user_id, mes_referencia));
  ALTER TABLE public.whatsapp_usage ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Usuário vê próprio uso" ON public.whatsapp_usage;
  CREATE POLICY "Usuário vê próprio uso" ON public.whatsapp_usage FOR SELECT USING (user_id = auth.uid());
  DROP POLICY IF EXISTS "Sistema atualiza uso" ON public.whatsapp_usage;
  CREATE POLICY "Sistema atualiza uso" ON public.whatsapp_usage FOR ALL
    USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  ALTER TABLE public.perfis
    ADD COLUMN IF NOT EXISTS subscription_plan TEXT,
    ADD COLUMN IF NOT EXISTS plano_override BOOLEAN NOT NULL DEFAULT FALSE;
  UPDATE public.perfis SET subscription_plan = 'free' WHERE subscription_plan IS NULL;
  ALTER TABLE public.perfis ALTER COLUMN subscription_plan SET DEFAULT 'free';`
const existe = async t => (await db.query(`SELECT to_regclass($1) AS r`, [t])).rows[0].r !== null
const temColuna = async (t, c) => (await db.query(
  `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`, [t, c])).rows.length > 0
if (!(await existe('public.subscription_plans')) || !(await existe('public.whatsapp_usage')) || !(await temColuna('perfis', 'subscription_plan'))) {
  await db.exec(FALTANTES)
  console.log('(simulação) subscription_plans, whatsapp_usage e perfis.subscription_plan criadas com a definição de 20261119000001')
}
for (const n of NOVAS) {
  try { await db.exec(ler(`migrations/${n}`)); ok(`reaplicar ${n} (idempotente)`, true) } catch (e) { ok(`reaplicar ${n} (idempotente)`, false, `→ ${e.message}`) }
}
if (errosAnteriores.length) console.log(`\n(aviso) migrations antigas com dependências fora da simulação:\n  ${errosAnteriores.join('\n  ')}\n`)

// Dados fictícios
// O schema consolidado do staging usa cor_tema padrão 'auto', recusado pelo
// CHECK de 2026-10_cor_tema_modos (claro/escuro/automatico): na simulação,
// alinha o padrão ao da migration antes de criar os usuários fictícios.
// O schema do staging ainda tem o CHECK antigo de cores (azul/rosa/...);
// alinha ao formato atual (claro/escuro/automatico) só na simulação.
await db.exec(`ALTER TABLE public.perfis DROP CONSTRAINT IF EXISTS perfis_cor_tema_check;
  ALTER TABLE public.perfis ALTER COLUMN cor_tema SET DEFAULT 'claro';
  ALTER TABLE public.perfis ADD CONSTRAINT perfis_cor_tema_check CHECK (cor_tema IS NULL OR cor_tema IN ('claro', 'escuro', 'automatico'))`)
// O trigger de novo usuário do staging grava cor_tema = 'auto': cria os
// usuários fictícios com triggers desligados e o perfil explicitamente.
await db.exec(`SET session_replication_role = replica`)
await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${A}', 'a@exemplo.invalid'), ('${B}', 'b@exemplo.invalid') ON CONFLICT DO NOTHING;
  INSERT INTO public.perfis (id, nome, email) VALUES ('${A}', 'A', 'a@exemplo.invalid'), ('${B}', 'B', 'b@exemplo.invalid') ON CONFLICT DO NOTHING;`)
await db.exec(`SET session_replication_role = origin`) // triggers e FKs voltam a valer

// Executa como usuário autenticado (RLS ativa).
async function como(uid, sql, params) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)`, [uid || '', uid ? 'authenticated' : 'anon'])
    await db.exec(`SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}`)
    const r = await db.query(sql, params)
    await db.exec('COMMIT')
    return { linhas: r.rows, afetadas: r.affectedRows ?? 0 }
  } catch (e) { await db.exec('ROLLBACK'); return { erro: e.message } }
}

console.log('\n# pagamentos de fatura: dono, limite, exclusão, RPCs')
let r = await como(A, `INSERT INTO public.cartoes (usuario_id, nome, limite_total, dia_fechamento, dia_vencimento) VALUES ($1, 'Cartão A', 5000, 5, 12) RETURNING id`, [A])
ok('A cria cartão', !r.erro, r.erro || '')
const cartaoA = r.linhas?.[0]?.id
r = await como(A, `INSERT INTO public.faturas_cartao (usuario_id, cartao_id, ano_mes, valor_total) VALUES ($1, $2, '2026-12', 500) RETURNING id`, [A, cartaoA])
ok('A cria fatura de R$ 500', !r.erro, r.erro || '')
const fatA = r.linhas?.[0]?.id
r = await como(B, `INSERT INTO public.cartoes (usuario_id, nome, limite_total, dia_fechamento, dia_vencimento) VALUES ($1, 'Cartão B', 3000, 5, 12) RETURNING id`, [B])
const cartaoB = r.linhas?.[0]?.id
r = await como(B, `INSERT INTO public.faturas_cartao (usuario_id, cartao_id, ano_mes, valor_total) VALUES ($1, $2, '2026-12', 300) RETURNING id`, [B, cartaoB])
const fatB = r.linhas?.[0]?.id

const pagar = (uid, fat, valor) => como(uid, `INSERT INTO public.pagamentos_fatura (usuario_id, fatura_id, valor_pago, data_pagamento, tipo_pagamento) VALUES ($1, $2, $3, '2026-12-01', 'parcial') RETURNING id`, [uid, fat, valor])
r = await pagar(A, fatA, 200)
ok('A paga R$ 200 da própria fatura', !r.erro, r.erro || '')
const pagA = r.linhas?.[0]?.id
r = await pagar(A, fatA, 400)
ok('A não paga acima do que falta (200 + 400 > 500)', !!r.erro, r.erro || '')
r = await pagar(A, fatA, 300)
ok('A quita exatamente o restante (R$ 300)', !r.erro, r.erro || '')
r = await pagar(A, fatA, 0.01)
ok('A não paga fatura já quitada', !!r.erro)
r = await pagar(B, fatA, 10)
ok('B não paga a fatura de A', !!r.erro)
r = await como(B, `INSERT INTO public.pagamentos_fatura (usuario_id, fatura_id, valor_pago, data_pagamento, tipo_pagamento) VALUES ($1, $2, 10, '2026-12-01', 'parcial')`, [A, fatA])
ok('B não registra pagamento em nome de A', !!r.erro)

r = await como(B, `SELECT public.estornar_pagamento($1, 'tentativa indevida')`, [pagA])
// A função devolve json (sem erro SQL); o efeito é conferido na consulta seguinte.
r = await db.query(`SELECT estornado FROM public.pagamentos_fatura WHERE id = $1`, [pagA])
ok('pagamento de A continua válido após tentativa de B', r.rows[0]?.estornado === false)
r = await como(B, `SELECT public.buscar_historico_pagamentos(NULL, NULL, 1000) AS h`)
ok('B não enxerga pagamentos de A no histórico', !r.erro && JSON.stringify(r.linhas[0].h).indexOf(fatA) === -1, r.erro || '')
r = await como(null, `SELECT public.buscar_historico_pagamentos(NULL, NULL, 10)`)
ok('anônimo não executa buscar_historico_pagamentos', !!r.erro)
r = await como(null, `SELECT public.estornar_pagamento($1, 'anonimo tentando')`, [pagA])
ok('anônimo não executa estornar_pagamento', !!r.erro)

r = await como(A, `DELETE FROM public.pagamentos_fatura WHERE id = $1`, [pagA])
ok('A não apaga pagamento ativo (deve estornar)', !!r.erro, r.erro || '')
r = await como(A, `SELECT public.estornar_pagamento($1, 'motivo de teste')`, [pagA])
ok('A estorna o próprio pagamento', !r.erro, r.erro || '')
r = await db.query(`SELECT valor_pago_acumulado, pago FROM public.faturas_cartao WHERE id = $1`, [fatA])
ok('fatura recalculada após estorno (acumulado = 300, não quitada)', Number(r.rows[0].valor_pago_acumulado) === 300 && r.rows[0].pago === false, JSON.stringify(r.rows[0]))
r = await como(A, `DELETE FROM public.pagamentos_fatura WHERE id = $1`, [pagA])
ok('A pode apagar pagamento já estornado', !r.erro && r.afetadas === 1, r.erro || '')

// Exclusão em cascata continua funcionando (zerar dados, exclusão de cartão/conta).
r = await como(B, `SELECT public.zerar_dados_financeiros()`)
ok('zerar_dados_financeiros funciona com pagamento ativo (cascata liberada)', !r.erro, r.erro || '')
r = await pagar(A, fatA, 100)
r = await db.exec(`DELETE FROM auth.users WHERE id = '${A}'`).then(() => ({})).catch(e => ({ erro: e.message }))
ok('exclusão de conta com pagamento ativo funciona (cascata liberada)', !r.erro, r.erro || '')

console.log('\n# subscription_plans')
r = await como(null, `SELECT count(*)::int AS n FROM public.subscription_plans`)
ok('anônimo lê o catálogo de planos', !r.erro && r.linhas[0].n >= 1, r.erro || '')
r = await como(null, `UPDATE public.subscription_plans SET consultoria_acesso = true WHERE id = 'free'`)
ok('anônimo não altera planos', !!r.erro || r.afetadas === 0)
r = await como(B, `UPDATE public.subscription_plans SET consultoria_acesso = true WHERE id = 'free'`)
ok('usuário logado não altera planos', !!r.erro || r.afetadas === 0)
r = await como(B, `INSERT INTO public.subscription_plans (id, nome) VALUES ('hack', 'Hack')`)
ok('usuário logado não cria plano', !!r.erro)

console.log('\n# whatsapp_usage somente leitura')
await db.exec(`SET session_replication_role = replica; INSERT INTO public.whatsapp_usage (user_id, mes_referencia, total_mensagens) VALUES ('${B}', '2026-12-01', 50) ON CONFLICT DO NOTHING; SET session_replication_role = origin`)
r = await como(B, `UPDATE public.whatsapp_usage SET total_mensagens = 0 WHERE user_id = $1`, [B])
ok('usuário não zera o próprio contador de mensagens', !!r.erro || r.afetadas === 0, r.erro || '')
r = await como(B, `SELECT total_mensagens FROM public.whatsapp_usage WHERE user_id = $1`, [B])
ok('usuário ainda lê o próprio uso', !r.erro && r.linhas?.[0]?.total_mensagens === 50, r.erro || '')

console.log('\n# perfis: plano no INSERT')
// Depende de 20261119000002_perfis_security_fix.sql (trigger e policy de
// INSERT em perfis), que não roda no PGlite. Sem ela, o teste não mede a
// migration 202612010004: fica NÃO VALIDADO aqui e precisa rodar em DEV.
if (errosAnteriores.some(e => e.includes('20261119000002_perfis_security_fix.sql'))) {
  console.log('NÃO VALIDADO — 20261119000002_perfis_security_fix.sql não roda no PGlite; validar 202612010004 em DEV (supabase/tests/auditoria_2026_12_verificacao.sql)')
} else {
  await db.exec(`SET session_replication_role = replica; DELETE FROM public.perfis WHERE id = '${B}'; SET session_replication_role = origin`)
  r = await como(B, `INSERT INTO public.perfis (id, nome, email, subscription_plan) VALUES ($1, 'B', 'b@exemplo.invalid', 'plus')`, [B])
  ok('B recria o próprio perfil', !r.erro, r.erro || '')
  r = await db.query(`SELECT subscription_plan FROM public.perfis WHERE id = $1`, [B])
  ok('plano informado pelo cliente é ignorado (fica free)', r.rows[0]?.subscription_plan === 'free', JSON.stringify(r.rows[0]))
}

console.log(falhas === 0 ? '\nOK — simulação da auditoria aprovada' : `\n${falhas} FALHA(S) na simulação da auditoria`)
if (falhas) process.exitCode = 1

// Almeida Família — simulação isolada das migrations do módulo (PostgreSQL em memória, PGlite).
// Nada se conecta ao Supabase. Aplica o schema base do staging + a cadeia de migrations da
// Família na ordem real, reaplica as novas (idempotência) e testa RLS, permissões, RPCs e
// gatilhos com usuários FICTÍCIOS: A (titular/admin), B (integrante) e C (fora do grupo).
// Uso: node supabase/tests/familia-dev.mjs
import { PGlite } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import { readFileSync } from 'fs'

const dir = new URL('../', import.meta.url)
const ler = p => readFileSync(new URL(p, dir), 'utf8').replace(/CREATE EXTENSION IF NOT EXISTS "?pgcrypto"?[^;]*;/gi, '')
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', C = '00000000-0000-4000-8000-00000000000c'
const G = '00000000-0000-4000-8000-0000000000f1', G0 = '00000000-0000-4000-8000-0000000000f0'
const G2 = '00000000-0000-4000-8000-0000000000f2'
const CADEIA = ['202611270003_af_push_diario.sql', '202612030003_af_push_inteligente.sql',
  '20261119000001_familia_whatsapp_base.sql', '202611280001_af_acessos_familia.sql', '202611280003_af_familia_dados.sql',
  '202612030001_af_familia_financeiro.sql', '202612040001_af_familia_compartilhamento.sql',
  '202612040002_af_familia_compartilhamento_consistencia.sql', '202612040003_af_familia_parcelas_pagamento.sql']
const NOVAS = ['202612050001_af_familia_modelo_financeiro_DEV.sql', '202612050002_af_familia_renda_autorizada_DEV.sql',
  '202612060001_af_familia_acertos_DEV.sql', '202612060002_af_familia_compras_mesadas_DEV.sql', '202612060003_af_familia_notificacoes_DEV.sql']

let falhas = 0, total = 0
const ok = (nome, cond, det = '') => { total++; if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${det ? ` ${det}` : ''}`) }

const db = new PGlite({ extensions: { uuid_ossp } })
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now(), raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid);
  CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(name, '/') $$;
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
`)
for (const s of ['1-SCHEMA-COMPLETO-STAGING.sql', '2-FUNCOES-TRIGGERS.sql', '3-POLITICAS-RLS.sql', 'MIGRATION-PERMISSOES-STAGING.sql']) {
  try { await db.exec(ler(`../staging/${s}`)) } catch (e) { await db.exec('ROLLBACK').catch(() => {}); console.log(`(aviso) base ${s}: ${e.message.split('\n')[0]}`) }
}
// A migration base referencia family_members numa policy antes de criá-la; no banco real
// as tabelas já existiam. Aqui elas são criadas antes, com a mesma definição.
await db.exec(`
  CREATE OR REPLACE FUNCTION public.e_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  -- Colunas de faturas_cartao criadas por migrations do Pessoal fora desta cadeia.
  ALTER TABLE public.faturas_cartao ADD COLUMN IF NOT EXISTS pago boolean DEFAULT false, ADD COLUMN IF NOT EXISTS ano_mes text;
  -- push_subscriptions do staging é anterior às colunas de 2026-10_push_subscriptions.
  ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true, ADD COLUMN IF NOT EXISTS plataforma text,
    ADD COLUMN IF NOT EXISTS atualizado_em timestamptz DEFAULT now(), ADD COLUMN IF NOT EXISTS endpoint text, ADD COLUMN IF NOT EXISTS subscription jsonb;
  CREATE TABLE IF NOT EXISTS public.family_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text NOT NULL, descricao text, ativo boolean NOT NULL DEFAULT true, criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS public.family_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, papel text NOT NULL DEFAULT 'membro' CHECK (papel IN ('admin','membro')), ativo boolean NOT NULL DEFAULT true, juntou_em timestamptz NOT NULL DEFAULT now(), UNIQUE (group_id, user_id));
`)

async function aplicar(arq, rotulo) {
  try { await db.exec(ler(`migrations/${arq}`)); ok(rotulo || `aplica ${arq}`, true) }
  catch (e) { await db.exec('ROLLBACK').catch(() => {}); ok(rotulo || `aplica ${arq}`, false, `→ ${e.message.split('\n')[0]}`) }
}
console.log('# cadeia existente do Almeida Família')
for (const arq of CADEIA) await aplicar(arq)

// Dados fictícios (superusuário, gatilhos desligados para criar contas).
await db.exec(`SET session_replication_role = replica;
  INSERT INTO auth.users (id, email) VALUES ('${A}','a@exemplo.invalid'),('${B}','b@exemplo.invalid'),('${C}','c@exemplo.invalid');
  INSERT INTO public.perfis (id, nome, email, cor_tema) VALUES ('${A}','Ana','a@exemplo.invalid','claro'),('${B}','Bruno','b@exemplo.invalid','claro'),('${C}','Caio','c@exemplo.invalid','claro');
  UPDATE public.perfis SET subscription_plan = 'plus';
  SET session_replication_role = origin;
  INSERT INTO public.family_groups (id, nome, af_titular_id, saldo_inicial_centavos, saldo_inicial_data) VALUES ('${G0}','Grupo antigo','${A}',50000,'2026-11-01');
  INSERT INTO public.family_groups (id, nome, af_titular_id) VALUES ('${G}','Família Teste','${A}'), ('${G2}','Outra família','${C}');
  INSERT INTO public.family_members (group_id, user_id, papel) VALUES ('${G0}','${A}','admin'),('${G}','${A}','admin'),('${G}','${B}','membro'),('${G2}','${C}','admin');`)

console.log('\n# migrations novas (DEV)')
for (const arq of NOVAS) await aplicar(arq)
for (const arq of NOVAS) await aplicar(arq, `reaplicar ${arq} (idempotente)`)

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
const um = r => r.linhas?.[0] && Object.values(r.linhas[0])[0]

console.log('\n# Etapa 2 — modelo financeiro')
let r = await db.query(`SELECT id, modelo_financeiro FROM public.family_groups ORDER BY nome`)
ok('grupo com caixa configurado preservado como "parcial"', r.rows.find(x => x.id === G0)?.modelo_financeiro === 'parcial')
ok('grupo sem caixa começa em "separadas"', r.rows.find(x => x.id === G)?.modelo_financeiro === 'separadas')
r = await como(B, `SELECT public.af_familia_fin_config($1) c`, [G])
ok('integrante lê a configuração com modelo e papel', !r.erro && um(r)?.modelo_financeiro === 'separadas' && um(r)?.papel === 'membro', r.erro || '')
r = await como(C, `SELECT public.af_familia_fin_config($1)`, [G])
ok('quem não é do grupo não lê a configuração', !!r.erro)
r = await como(B, `SELECT public.af_familia_modelo_definir($1, 'tudo')`, [G])
ok('integrante comum não altera o modelo', !!r.erro)
r = await como(A, `SELECT public.af_familia_modelo_definir($1, 'invalido')`, [G])
ok('modelo inválido recusado', !!r.erro)
r = await como(A, `SELECT public.af_familia_modelo_definir($1, 'parcial')`, [G])
ok('administrador altera o modelo', !r.erro, r.erro || '')
r = await como(A, `SELECT public.af_familia_fin_definir($1, 100000, '2026-12-01', 20)`, [G])
ok('RPC antiga de saldo continua funcionando (sem sobrecarga ambígua)', !r.erro, r.erro || '')
r = await db.query(`SELECT count(*)::int n FROM pg_proc WHERE proname = 'af_familia_fin_definir'`)
ok('uma única versão de af_familia_fin_definir', r.rows[0].n === 1)

console.log('\n# Etapa 3 — renda autorizada (divisão proporcional)')
r = await como(B, `SELECT public.af_familia_renda_definir($1, 300000, false)`, [G])
ok('integrante grava a própria renda', !r.erro, r.erro || '')
r = await como(A, `SELECT public.af_familia_rendas_listar($1) l`, [G])
ok('renda não autorizada fica invisível aos outros', !r.erro && !um(r).some(x => x.user_id === B))
r = await como(B, `SELECT public.af_familia_rendas_listar($1) l`, [G])
ok('dono vê a própria renda mesmo sem autorizar', !r.erro && um(r).some(x => x.user_id === B && x.autorizada === false))
await como(B, `SELECT public.af_familia_renda_definir($1, 300000, true)`, [G])
await como(A, `SELECT public.af_familia_renda_definir($1, 200000, true)`, [G])
r = await como(A, `SELECT public.af_familia_rendas_listar($1) l`, [G])
ok('renda autorizada aparece para o grupo', !r.erro && um(r).length === 2)
r = await como(B, `SELECT * FROM public.af_familia_rendas`)
ok('sem leitura direta da tabela de rendas', !!r.erro)
r = await como(C, `SELECT public.af_familia_rendas_listar($1)`, [G])
ok('quem não é do grupo não lista rendas', !!r.erro)
r = await como(B, `SELECT public.af_familia_renda_definir($1, -5, true)`, [G])
ok('renda negativa recusada', !!r.erro)

console.log('\n# Etapa 4 — integração Pessoal → Família (gatilhos existentes continuam valendo)')
await db.exec(`INSERT INTO public.despesas (id, usuario_id, descricao, valor, data) VALUES ('00000000-0000-4000-8000-0000000000d1','${B}','Mercado',120.50,'2026-12-02')`)
r = await como(B, `SELECT public.af_familia_compartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d1')`, [G])
ok('integrante compartilha despesa pessoal', !r.erro, r.erro || '')
r = await como(B, `UPDATE public.despesas SET valor = 99.90 WHERE id = '00000000-0000-4000-8000-0000000000d1'`)
ok('editar a despesa pessoal não é bloqueado', !r.erro && r.afetadas === 1, r.erro || '')
r = await db.query(`SELECT valor_centavos FROM public.af_familia_lancamentos WHERE origem_id = '00000000-0000-4000-8000-0000000000d1'`)
ok('cópia da família acompanha o novo valor', r.rows[0]?.valor_centavos === 9990, JSON.stringify(r.rows))
r = await como(A, `UPDATE public.af_familia_lancamentos SET valor_centavos = 1 WHERE origem_id = '00000000-0000-4000-8000-0000000000d1'`)
ok('cópia compartilhada não é editável diretamente', !!r.erro)
r = await como(C, `SELECT count(*)::int n FROM public.af_familia_lancamentos`)
ok('quem não é do grupo não vê lançamentos', !r.erro && r.linhas[0].n === 0)
r = await como(B, `SELECT public.af_familia_compartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d1')`, [G])
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_lancamentos WHERE origem_id = '00000000-0000-4000-8000-0000000000d1'`)
ok('compartilhar de novo não duplica', r.rows[0].n === 1)
r = await como(A, `SELECT public.af_familia_compartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d1')`, [G])
ok('ninguém compartilha despesa pessoal de outra pessoa', !!r.erro)
r = await como(C, `SELECT public.af_familia_compartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d1')`, [G2])
ok('dono não pode ser imitado por quem é de outro grupo', !!r.erro)
r = await como(B, `SELECT public.af_familia_descompartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d1') d`, [G])
ok('desvincular remove só a cópia da família', !r.erro && um(r) === true, r.erro || '')
r = await db.query(`SELECT (SELECT count(*)::int FROM public.af_familia_lancamentos WHERE origem_id = '00000000-0000-4000-8000-0000000000d1') f, (SELECT count(*)::int FROM public.despesas WHERE id = '00000000-0000-4000-8000-0000000000d1') p`)
ok('item pessoal continua intacto após desvincular', r.rows[0].f === 0 && r.rows[0].p === 1)
await como(B, `SELECT public.af_familia_compartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d1')`, [G])
r = await como(B, `DELETE FROM public.despesas WHERE id = '00000000-0000-4000-8000-0000000000d1'`)
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_lancamentos WHERE origem_id = '00000000-0000-4000-8000-0000000000d1'`)
ok('excluir a despesa pessoal remove a cópia (sem órfão)', r.rows[0].n === 0)

console.log('\n# isolamento entre grupos')
r = await como(C, `INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data) VALUES ($1,'despesa','Invasão',100,'2026-12-01')`, [G])
ok('admin de outro grupo não lança no grupo alheio', !!r.erro)
r = await como(A, `SELECT public.af_familia_fin_config($1)`, [G2])
ok('admin de um grupo não lê a configuração de outro', !!r.erro)
r = await como(A, `SELECT public.af_familia_modelo_definir($1, 'tudo')`, [G2])
ok('admin de um grupo não altera o modelo de outro', !!r.erro)
r = await como(C, `SELECT public.af_familia_criar_divisao($1,'X',100,$2,null,$3::jsonb)`, [G2, C, JSON.stringify([{ user_id: A, valor_devido: 100 }])])
ok('não divide despesa com quem não é do grupo', !!r.erro)

console.log('\n# Etapa 7 — acertos entre integrantes')
r = await como(A, `SELECT public.af_familia_criar_divisao($1,'Aluguel',10000,$2,'moradia',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 5000 }, { user_id: B, valor_devido: 5000 }])])
ok('A cria divisão de R$ 100,00 (paga por A)', !r.erro, r.erro || '')
r = await como(B, `SELECT public.af_familia_criar_divisao($1,'Pizza',3001,$2,'lazer',$3::jsonb)`, [G, B, JSON.stringify([{ user_id: A, valor_devido: 1501 }, { user_id: B, valor_devido: 1500 }])])
ok('B cria divisão de R$ 30,01 (paga por B)', !r.erro, r.erro || '')
r = await como(C, `SELECT public.af_familia_quitar_acerto($1, $2)`, [G, A])
ok('quem não é do grupo não quita acertos', !!r.erro)
r = await como(B, `SELECT public.af_familia_quitar_acerto($1, $2) a`, [G, B])
ok('não quita acerto consigo mesmo', !!r.erro)
r = await como(B, `SELECT public.af_familia_pagar_acerto($1, $2, 0)`, [G, A])
ok('pagamento parcial de zero recusado', !!r.erro)
r = await como(B, `SELECT public.af_familia_pagar_acerto($1, $2, 3500)`, [G, A])
ok('pagar mais que o saldo (R$ 35,00 > R$ 34,99) é recusado', !!r.erro)
r = await como(B, `SELECT public.af_familia_pagar_acerto($1, $2, 1000) a`, [G, A])
ok('B paga R$ 10,00 parcial: restam R$ 24,99', !r.erro && um(r)?.quitado === false && Number(um(r)?.restante_centavos) === 2499, r.erro || JSON.stringify(um(r)))
const parcialId = um(r)?.id
r = await db.query(`SELECT count(*)::int n FROM public.family_split_participants WHERE NOT pago`)
ok('parcial não marca as partes como pagas', r.rows[0].n === 2)
r = await como(A, `SELECT public.af_familia_acerto_desfazer($1, $2)`, [G, parcialId])
ok('só quem registrou desfaz o parcial', !!r.erro)
r = await como(B, `SELECT public.af_familia_pagar_acerto($1, $2, 999) a`, [G, A])
ok('segundo parcial: restam R$ 15,00', !r.erro && Number(um(r)?.restante_centavos) === 1500, r.erro || '')
const parcial2 = um(r)?.id
r = await como(B, `SELECT public.af_familia_acerto_desfazer($1, $2)`, [G, parcial2])
ok('quem registrou desfaz o parcial em aberto', !r.erro, r.erro || '')
r = await como(A, `SELECT public.af_familia_pagar_acerto($1, $2, 2499) a`, [G, B])
ok('credor também pode registrar o recebimento do restante (quita)', !r.erro && um(r)?.quitado === true && Number(um(r)?.valor_centavos) === 2499 && um(r)?.de === B, r.erro || JSON.stringify(um(r)))
r = await db.query(`SELECT coalesce(sum(valor_centavos),0)::int total, count(*) FILTER (WHERE NOT consolidado)::int abertos FROM public.af_familia_acertos WHERE de_id = $1`, [B])
ok('total transferido = R$ 34,99 exatos e nenhum parcial em aberto', r.rows[0].total === 3499 && r.rows[0].abertos === 0, JSON.stringify(r.rows[0]))
r = await como(A, `SELECT public.af_familia_acerto_desfazer($1, $2)`, [G, parcialId])
ok('parcial consolidado não pode mais ser desfeito', !!r.erro)
// Nova rodada para testar a quitação direta.
await como(A, `SELECT public.af_familia_criar_divisao($1,'Mercado',3001,$2,'mercado',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 1501 }, { user_id: B, valor_devido: 1500 }])])
await como(B, `SELECT public.af_familia_criar_divisao($1,'Gás',10000,$2,'contas_casa',$3::jsonb)`, [G, B, JSON.stringify([{ user_id: A, valor_devido: 5000 }, { user_id: B, valor_devido: 5000 }])])
r = await como(B, `SELECT public.af_familia_quitar_acerto($1, $2) a`, [G, A])
const ac = um(r)
ok('quitar direto: 2 partes, líquido R$ 35,00 de A para B', !r.erro && ac?.partes === 2 && Number(ac?.valor_centavos) === 3500 && ac?.eu_pago === false && ac?.de === A, r.erro || JSON.stringify(ac))
r = await db.query(`SELECT count(*)::int n FROM public.family_split_participants WHERE NOT pago`)
ok('nenhuma parte pendente após o acerto', r.rows[0].n === 0)
r = await como(B, `SELECT public.af_familia_quitar_acerto($1, $2)`, [G, A])
ok('quitar de novo é recusado (sem pagamento duplicado)', !!r.erro)
r = await como(A, `SELECT de_id, para_id, valor_centavos FROM public.af_familia_acertos WHERE tipo = 'quitacao' ORDER BY criado_em DESC, valor_centavos DESC`)
ok('histórico visível ao grupo com sentido correto', !r.erro && r.linhas.length === 2 && r.linhas.some(x => x.de_id === A && x.para_id === B && Number(x.valor_centavos) === 3500))
r = await como(C, `SELECT count(*)::int n FROM public.af_familia_acertos`)
ok('histórico invisível fora do grupo', !r.erro && r.linhas[0].n === 0)
r = await como(A, `INSERT INTO public.af_familia_acertos (group_id, valor_centavos, partes) VALUES ($1, 1, 1)`, [G])
ok('histórico não pode ser forjado por INSERT direto', !!r.erro)

console.log('\n# Etapa 8 — lista de compras')
r = await como(B, `INSERT INTO public.af_familia_compras (group_id, item, quantidade, valor_estimado_centavos) VALUES ($1,'Arroz','5 kg',2890) RETURNING id`, [G])
ok('integrante adiciona item', !r.erro, r.erro || '')
const item = um(r)
r = await como(A, `UPDATE public.af_familia_compras SET comprado = true WHERE id = $1 RETURNING comprado_por`, [item])
ok('outro integrante marca como comprado e o banco registra quem', !r.erro && um(r) === A, r.erro || '')
r = await como(B, `UPDATE public.af_familia_compras SET comprado_por = $2 WHERE id = $1`, [item, B])
ok('"comprado por" não pode ser alterado pelo cliente', !!r.erro)
r = await como(C, `SELECT count(*)::int n FROM public.af_familia_compras`)
ok('lista invisível fora do grupo', !r.erro && r.linhas[0].n === 0)
r = await como(C, `INSERT INTO public.af_familia_compras (group_id, item) VALUES ($1,'Invasor')`, [G])
ok('quem não é do grupo não adiciona itens', !!r.erro)
r = await como(A, `INSERT INTO public.af_familia_compras (group_id, item) VALUES ($1,'Café') RETURNING id`, [G])
const itemA = um(r)
r = await como(B, `DELETE FROM public.af_familia_compras WHERE id = $1`, [itemA])
ok('integrante não remove item criado por outro', !r.erro && r.afetadas === 0)
r = await como(A, `DELETE FROM public.af_familia_compras WHERE id = $1`, [item])
ok('administrador remove qualquer item', !r.erro && r.afetadas === 1)

console.log('\n# Etapa 8 — mesadas')
r = await como(B, `INSERT INTO public.af_familia_mesadas (group_id, beneficiario, valor_centavos) VALUES ($1,'Lia',5000)`, [G])
ok('integrante comum não cadastra mesada', !!r.erro)
r = await como(A, `INSERT INTO public.af_familia_mesadas (group_id, beneficiario, valor_centavos, frequencia) VALUES ($1,'Lia',5000,'mensal') RETURNING id`, [G])
ok('administrador cadastra mesada', !r.erro, r.erro || '')
const mes1 = um(r)
r = await como(B, `SELECT public.af_familia_mesada_pagar($1,$2,current_date)`, [G, mes1])
ok('integrante comum não paga mesada', !!r.erro)
r = await como(A, `SELECT public.af_familia_mesada_pagar($1,$2,current_date) p`, [G, mes1])
const pag = um(r)
ok('modelo parcial: pagar lança despesa no caixa', !r.erro && !!pag?.lancamento_id, r.erro || '')
r = await db.query(`SELECT categoria, valor_centavos, origem_tipo FROM public.af_familia_lancamentos WHERE id = $1`, [pag?.lancamento_id])
ok('despesa da mesada no caixa (categoria mesada, R$ 50,00)', r.rows[0]?.categoria === 'mesada' && r.rows[0]?.valor_centavos === 5000 && r.rows[0]?.origem_tipo === null)
r = await como(A, `SELECT public.af_familia_mesada_pagar($1,$2,current_date)`, [G, mes1])
ok('mesma mesada no mesmo período não é paga duas vezes', !!r.erro)
r = await como(A, `SELECT public.af_familia_mesada_estornar($1,$2)`, [G, pag?.id])
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_lancamentos WHERE id = $1`, [pag?.lancamento_id])
ok('estorno remove o pagamento e a despesa do caixa', r.rows[0].n === 0)
await como(A, `SELECT public.af_familia_modelo_definir($1, 'separadas')`, [G])
r = await como(A, `SELECT public.af_familia_mesada_pagar($1,$2,current_date) p`, [G, mes1])
ok('modelo separadas: pagamento registrado sem mexer em caixa', !r.erro && um(r)?.lancamento_id === null, r.erro || '')
r = await db.query(`SELECT public.af_familia_mesada_periodo('semanal','2026-12-31') s, public.af_familia_mesada_periodo('quinzenal','2026-12-16') q, public.af_familia_mesada_periodo('mensal','2026-12-01') m`)
ok('períodos: semanal ISO, quinzenal e mensal', r.rows[0].s === '2026-W53' && r.rows[0].q === '2026-12-2' && r.rows[0].m === '2026-12', JSON.stringify(r.rows[0]))

console.log('\n# Etapa 6 — metas compartilhadas (family_goals, sem tabela paralela)')
r = await db.query(`SELECT count(*)::int n FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('af_familia_metas', 'af_familia_metas_contribuicoes')`)
ok('nenhuma tabela paralela de metas', r.rows[0].n === 0)
r = await como(B, `INSERT INTO public.family_goals (group_id, nome, valor_alvo) VALUES ($1, 'Viagem', 100000) RETURNING id`, [G])
ok('integrante cria meta da família', !r.erro, r.erro || '')
const meta = um(r)
r = await como(B, `INSERT INTO public.family_goals (group_id, nome, valor_alvo) VALUES ($1, 'Zero', 0)`, [G])
ok('meta com valor zero recusada', !!r.erro)
r = await como(C, `INSERT INTO public.family_goals (group_id, nome, valor_alvo) VALUES ($1, 'Invasor', 100)`, [G])
ok('quem é de outro grupo não cria meta', !!r.erro)
r = await como(A, `INSERT INTO public.family_goal_contributions (goal_id, contributor_id, valor) VALUES ($1, $2, 60000)`, [meta, A])
ok('integrante contribui em nome próprio', !r.erro, r.erro || '')
r = await como(A, `INSERT INTO public.family_goal_contributions (goal_id, contributor_id, valor) VALUES ($1, $2, 100)`, [meta, B])
ok('ninguém contribui em nome de outra pessoa', !!r.erro)
r = await como(A, `INSERT INTO public.family_goal_contributions (goal_id, contributor_id, valor) VALUES ($1, $2, -100)`, [meta, A])
ok('contribuição negativa recusada', !!r.erro)
r = await como(C, `SELECT count(*)::int n FROM public.family_goals`)
ok('metas invisíveis para outro grupo', !r.erro && r.linhas[0].n === 0)

console.log('\n# Etapa 9 — notificações da família')
r = await db.query(`SELECT destinatario, tipo, titulo, corpo FROM public.af_familia_notif_fila ORDER BY criado_em`)
const fila = r.rows
ok('eventos do grupo geram avisos na fila', fila.length > 0, `(${fila.length})`)
ok('quem gerou o evento não recebe aviso de si mesmo (contribuição de A)', !fila.some(f => f.tipo === 'metas' && f.destinatario === A && f.corpo.includes('contribuiu')))
ok('B foi avisado da contribuição de A', fila.some(f => f.tipo === 'metas' && f.destinatario === B))
ok('textos sem valores em dinheiro', fila.every(f => !/R\$|\d+,\d{2}/.test(f.titulo + f.corpo)), JSON.stringify(fila.find(f => /R\$|\d+,\d{2}/.test(f.titulo + f.corpo)) || ''))
ok('lista de compras desligada por padrão', !fila.some(f => f.tipo === 'compras'))
ok('outro grupo não recebe avisos deste grupo', !fila.some(f => f.destinatario === C))
r = await como(B, `INSERT INTO public.af_familia_notif_preferencias (usuario_id, acertos) VALUES ($1, false)`, [B])
ok('integrante grava as próprias preferências', !r.erro, r.erro || '')
r = await como(A, `UPDATE public.af_familia_notif_preferencias SET ativo = false WHERE usuario_id = $1`, [B])
ok('ninguém altera a preferência de outra pessoa', !r.erro && r.afetadas === 0)
const antes = (await db.query(`SELECT count(*)::int n FROM public.af_familia_notif_fila WHERE destinatario = $1 AND tipo = 'acertos'`, [B])).rows[0].n
await como(A, `SELECT public.af_familia_criar_divisao($1,'Farmácia',2000,$2,'saude',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 1000 }, { user_id: B, valor_devido: 1000 }])])
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_notif_fila WHERE destinatario = $1 AND tipo = 'acertos'`, [B])
ok('preferência desligada: B não recebe aviso de divisão', r.rows[0].n === antes)
await como(A, `SELECT public.af_familia_modelo_definir($1, 'parcial')`, [G])
await como(A, `SELECT public.af_familia_fin_definir($1, 100000, '2026-12-01', 20)`, [G])
await como(A, `INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, categoria, situacao) VALUES ($1,'despesa','Luz',15000,'2026-12-05','contas_casa','realizado')`, [G])
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_notif_fila WHERE destinatario = $1 AND tipo = 'despesas'`, [B])
ok('despesa da conta da família avisa os outros integrantes', r.rows[0].n === 1)
r = await como(B, `SELECT * FROM public.af_familia_notif_fila`)
ok('fila sem acesso pelo app', !!r.erro)
r = await como(B, `SELECT * FROM public.af_familia_notif_reservar(10)`)
ok('usuário comum não reserva envios', !!r.erro)
await db.exec(`SET session_replication_role = replica; INSERT INTO public.push_subscriptions (usuario_id, subscription, endpoint, plataforma, ativo, p256dh, auth) VALUES ('${B}', '{"endpoint":"https://fcm.googleapis.com/x","keys":{"p256dh":"a","auth":"b"}}', 'https://fcm.googleapis.com/x', 'android', true, 'a', 'b'); SET session_replication_role = origin;`)
await db.exec(`UPDATE public.af_familia_notif_preferencias SET silencio_inicio = '00:00', silencio_fim = '23:59' WHERE usuario_id = '${B}'`)
r = await db.query(`SELECT * FROM public.af_familia_notif_reservar(100)`)
ok('no horário de silêncio do destinatário nada é enviado', r.rows.length === 0)
// Horários iguais = sem silêncio (teste independente da hora em que roda).
await db.exec(`UPDATE public.af_familia_notif_preferencias SET silencio_inicio = '12:00', silencio_fim = '12:00' WHERE usuario_id = '${B}'`)
r = await db.query(`SELECT * FROM public.af_familia_notif_reservar(100)`)
ok('reserva só quem tem inscrição push ativa', r.rows.length > 0 && r.rows.every(x => x.destinatario === B), `(${r.rows.length})`)
const reservados = r.rows.length
r = await db.query(`SELECT * FROM public.af_familia_notif_reservar(100)`)
ok('segunda execução não reserva o mesmo aviso (sem envio duplicado)', r.rows.length === 0)
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_notif_fila WHERE destinatario = $1 AND status = 'sem_inscricao'`, [A])
ok('sem inscrição push: aviso encerrado sem envio', r.rows[0].n > 0)
const idRes = (await db.query(`SELECT id FROM public.af_familia_notif_fila WHERE status = 'reservado' LIMIT 1`)).rows[0]?.id
await db.query(`SELECT public.af_familia_notif_concluir($1, 'falha')`, [idRes])
r = await db.query(`SELECT status FROM public.af_familia_notif_fila WHERE id = $1`, [idRes])
ok('falha volta para a fila para nova tentativa', r.rows[0]?.status === 'pendente')
await db.query(`SELECT public.af_familia_notif_concluir(id, 'aceito') FROM public.af_familia_notif_fila WHERE status = 'reservado'`)
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_notif_fila WHERE status = 'aceito'`)
ok('envios aceitos registrados', r.rows[0].n === reservados - 1)
r = await db.query(`SELECT public.af_familia_notif_enfileirar($1, NULL, 'despesas', 'Teste', 'Teste', 'dup:1') a, public.af_familia_notif_enfileirar($1, NULL, 'despesas', 'Teste', 'Teste', 'dup:1') b`, [G])
ok('mesmo evento não entra duas vezes na fila', r.rows[0].a === 2 && r.rows[0].b === 0, JSON.stringify(r.rows[0]))
r = await db.query(`SELECT public.af_familia_notif_enfileirar($1, NULL, 'invalido', 'x', 'x', 'inv:1') n`, [G])
ok('tipo inválido não quebra quem chamou (retorna 0)', r.rows[0].n === 0)

console.log('\n# valores extremos e arredondamento')
r = await como(A, `SELECT public.af_familia_criar_divisao($1,'Casa',2147483647,$2,'moradia',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 1073741824 }, { user_id: B, valor_devido: 1073741823 }])])
ok('divisão no valor máximo (R$ 21.474.836,47) soma exata', !r.erro, r.erro || '')
r = await como(A, `SELECT public.af_familia_criar_divisao($1,'Bala',1,$2,'outros',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 1 }, { user_id: B, valor_devido: 0 }])])
ok('divisão de R$ 0,01 aceita (parte zero não gera dívida)', !r.erro, r.erro || '')
r = await como(A, `SELECT public.af_familia_criar_divisao($1,'Errada',100,$2,'outros',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 50 }, { user_id: B, valor_devido: 49 }])])
ok('partes que não somam o total são recusadas', !!r.erro)
r = await como(B, `SELECT public.af_familia_quitar_acerto($1, $2) a`, [G, A])
ok('acerto com valores máximos não estoura (bigint)', !r.erro && Number(um(r)?.valor_centavos) === 1073741823 + 1000, r.erro || JSON.stringify(um(r)))
r = await como(A, `INSERT INTO public.af_familia_compras (group_id, item, valor_estimado_centavos) VALUES ($1,'Carro',100000001)`, [G])
ok('preço estimado acima do limite recusado', !!r.erro)
r = await como(A, `INSERT INTO public.af_familia_mesadas (group_id, beneficiario, valor_centavos) VALUES ($1,'Teto',10000001)`, [G])
ok('mesada acima do limite recusada', !!r.erro)
r = await como(A, `INSERT INTO public.af_familia_compras (group_id, item) VALUES ($1, '   ')`, [G])
ok('item em branco recusado', !!r.erro)

console.log('\n# desempenho (PostgreSQL local)')
await db.exec(`INSERT INTO public.af_familia_lancamentos (group_id, tipo, descricao, valor_centavos, data, categoria, situacao, criado_por)
  SELECT '${G}', CASE WHEN i % 5 = 0 THEN 'receita' ELSE 'despesa' END, 'Item ' || i, 100 + i, date '2026-01-01' + (i % 365), 'mercado', 'realizado', '${A}' FROM generate_series(1, 3000) i`)
let t0 = performance.now()
r = await como(B, `SELECT id, valor_centavos FROM public.af_familia_lancamentos WHERE group_id = $1 ORDER BY data DESC LIMIT 2000`, [G])
const msLeitura = Math.round(performance.now() - t0)
ok('leitura de 2.000 lançamentos com RLS em menos de 1,5 s', !r.erro && r.linhas.length === 2000 && msLeitura < 1500, `(${msLeitura} ms)`)
for (let i = 0; i < 200; i++) await como(A, `SELECT public.af_familia_criar_divisao($1,'Lote',300,$2,'outros',$3::jsonb)`, [G, A, JSON.stringify([{ user_id: A, valor_devido: 150 }, { user_id: B, valor_devido: 150 }])])
t0 = performance.now()
r = await como(B, `SELECT public.af_familia_quitar_acerto($1, $2) a`, [G, A])
const msQuitar = Math.round(performance.now() - t0)
ok('quitar 200 partes de uma vez em menos de 1 s', !r.erro && um(r)?.partes === 200 && msQuitar < 1000, `(${msQuitar} ms) ${r.erro || ''}`)

console.log('\n# saída do grupo')
await db.exec(`UPDATE public.family_members SET ativo = false WHERE group_id = '${G}' AND user_id = '${B}'`)
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_rendas WHERE user_id = $1`, [B])
ok('quem sai do grupo leva a renda embora', r.rows[0].n === 0)
r = await como(B, `SELECT count(*)::int n FROM public.af_familia_compras`)
ok('ex-integrante perde acesso à lista', !r.erro && r.linhas[0].n === 0)
r = await como(B, `SELECT public.af_familia_fin_config($1)`, [G])
ok('ex-integrante perde acesso ao financeiro', !!r.erro)
r = await como(B, `SELECT public.af_familia_pagar_acerto($1, $2, 100)`, [G, A])
ok('ex-integrante não registra acertos', !!r.erro)
r = await como(B, `INSERT INTO public.family_goal_contributions (goal_id, contributor_id, valor) VALUES ($1, $2, 100)`, [meta, B])
ok('ex-integrante não contribui em metas', !!r.erro)
await db.query(`SELECT public.af_familia_notif_enfileirar($1, $2, 'despesas', 'Teste', 'Teste', 'saida:1', ARRAY[$3]::uuid[])`, [G, A, B])
r = await db.query(`SELECT count(*)::int n FROM public.af_familia_notif_fila WHERE destinatario = $1 AND chave = 'saida:1'`, [B])
ok('ex-integrante não entra na fila de avisos', r.rows[0].n === 0)
r = await db.query(`SELECT * FROM public.af_familia_notif_reservar(100)`)
ok('avisos pendentes de ex-integrante são cancelados, não enviados', r.rows.every(x => x.destinatario !== B))
r = await como(null, `SELECT count(*) FROM public.af_familia_mesadas`)
ok('anônimo sem acesso', !!r.erro)

console.log('\n# rollback e reaplicação')
try { await db.exec(ler('rollback/202612060000_rollback_familia_DEV.sql')); ok('rollback aplica sem erro', true) }
catch (e) { await db.exec('ROLLBACK').catch(() => {}); ok('rollback aplica sem erro', false, `→ ${e.message.split('\n')[0]}`) }
r = await db.query(`SELECT count(*)::int n FROM pg_proc WHERE proname IN ('af_familia_modelo_definir','af_familia_quitar_acerto','af_familia_pagar_acerto','af_familia_mesada_pagar','af_familia_notif_reservar','af_familia_rendas_listar','af_familia_notif_evento')`)
ok('rollback remove as RPCs e gatilhos novos', r.rows[0].n === 0)
r = await db.query(`SELECT (SELECT count(*)::int FROM public.af_familia_compras) c, (SELECT count(*)::int FROM public.af_familia_acertos) a, (SELECT count(*)::int FROM public.family_goals) g`)
ok('rollback preserva os dados', r.rows[0].a > 0 && r.rows[0].g > 0, JSON.stringify(r.rows[0]))
r = await como(A, `SELECT public.af_familia_fin_config($1) c`, [G])
ok('configuração volta ao formato anterior e continua funcionando', !r.erro && !('modelo_financeiro' in (um(r) || {})) && um(r)?.papel === 'admin', r.erro || '')
await db.exec(`INSERT INTO public.despesas (id, usuario_id, descricao, valor, data) VALUES ('00000000-0000-4000-8000-0000000000d2','${A}','Pós-rollback',10,'2026-12-03')`)
r = await como(A, `SELECT public.af_familia_compartilhar($1, 'despesa', '00000000-0000-4000-8000-0000000000d2')`, [G])
ok('compartilhamento Pessoal → Família intacto após o rollback', !r.erro, r.erro || '')
for (const arq of NOVAS) await aplicar(arq, `reaplicar ${arq} após rollback`)
r = await como(A, `SELECT public.af_familia_fin_config($1) c`, [G])
ok('reaplicação recupera o modelo financeiro gravado (parcial)', !r.erro && um(r)?.modelo_financeiro === 'parcial', r.erro || JSON.stringify(um(r)))

console.log(falhas === 0 ? `\nOK — ${total} verificações aprovadas` : `\n${falhas} FALHA(S) de ${total}`)
if (falhas) process.exitCode = 1

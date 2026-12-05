// Almeida Empresas — banco de testes ISOLADO (PGlite, em memória).
// Aplica a cadeia real de migrations do Empresas (acessos → financeiro v1 →
// limites → v2 → estornos → metas → v3), na ordem de dependência, e valida
// RLS, papéis, pagamentos, estornos, séries, reserva, idempotência e rollback.
// Cria só os objetos pré-existentes de que elas dependem (auth, perfis,
// tabelas da família vazias) com dados FICTÍCIOS. Nada conecta ao Supabase.
// Uso: node supabase/tests/empresas-completo.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'

const dir = new URL('../migrations/', import.meta.url)
const ler = n => readFileSync(new URL(n, dir), 'utf8')
const CADEIA = [
  '202611280002_af_acessos_empresas.sql',
  '2026-11_af_convites_financeiro_empresa.sql',
  '202611280004_af_planos_limites.sql',
  '202612010001_af_empresa_financeiro_v2.sql',
  '202612020001_af_empresa_estornos.sql',
  '202612030002_af_empresa_metas.sql',
]
const V3 = '202612070001_af_empresa_v3.sql'
const ROLLBACK = readFileSync(new URL('../rollback/202612070001_rollback_af_empresa_v3.sql', import.meta.url), 'utf8')

const U = n => `00000000-0000-4000-8000-0000000000${n}`
const T = U('a1'), A = U('a2'), G = U('a3'), C = U('a4'), X = U('a5'), T2 = U('a6')
let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`) }

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now());
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
  CREATE TABLE public.perfis (id uuid PRIMARY KEY REFERENCES auth.users(id), nome text, ativo boolean DEFAULT true, papel text DEFAULT 'user', subscription_plan text DEFAULT 'free', plano_override boolean DEFAULT false);
  CREATE TABLE public.subscription_plans (id text PRIMARY KEY, familia_grupos boolean DEFAULT false);
  INSERT INTO public.subscription_plans VALUES ('premium'), ('plus'), ('empresas');
  CREATE TABLE public.family_groups (id uuid PRIMARY KEY, ativo boolean DEFAULT true);
  CREATE TABLE public.family_members (group_id uuid, user_id uuid, papel text, ativo boolean DEFAULT true);
  CREATE TABLE public.family_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid, email_convidado text, status text DEFAULT 'pendente');
  CREATE FUNCTION public.af_acessos_usuario_ativo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id=auth.uid() AND p.ativo IS TRUE); $$;
  CREATE FUNCTION public.af_acessos_admin_real() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id=auth.uid() AND p.ativo IS TRUE AND p.papel='admin'); $$;
  CREATE FUNCTION public.af_familia_papel(p uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;
  INSERT INTO auth.users (id, email) VALUES ('${T}','titular@x.invalid'),('${A}','admin@x.invalid'),('${G}','gestor@x.invalid'),('${C}','colab@x.invalid'),('${X}','fora@x.invalid'),('${T2}','outra@x.invalid');
  INSERT INTO public.perfis (id, nome) VALUES ('${T}','Tânia Titular'),('${A}','Alice Admin'),('${G}','Gabriel Gestor'),('${C}','Carla Colab'),('${X}','Xavier'),('${T2}','Outra');
`)

console.log('# Migrations (cadeia real do Almeida Empresas)')
for (const m of [...CADEIA, V3]) {
  try { await db.exec(ler(m)); ok(`aplica ${m}`, true) } catch (e) { ok(`aplica ${m}`, false, e.message) }
}
try { await db.exec(ler(V3)); ok('reaplica v3 (idempotente)', true) } catch (e) { ok('reaplica v3 (idempotente)', false, e.message) }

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
const um = async (uid, sql, p) => { const r = await como(uid, sql, p); return { ...r, v: r.rows[0] ? Object.values(r.rows[0])[0] : undefined } }

console.log('\n# Acessos')
ok('sem habilitação NÃO cria empresa', !!(await como(T, `SELECT public.af_empresa_acao('criar', p_nome => 'Loja')`)).erro)
await db.exec(`INSERT INTO public.af_empresa_habilitacoes VALUES ('${T}', true), ('${T2}', true)`)
const criada = await um(T, `SELECT public.af_empresa_acao('criar', p_nome => 'Loja da Tânia')`)
const E = criada.v?.id
ok('titular habilitado cria a empresa', !!E, criada.erro)
ok('segunda empresa do mesmo titular recusada', !!(await como(T, `SELECT public.af_empresa_acao('criar', p_nome => 'Outra')`)).erro)
const E2 = (await um(T2, `SELECT public.af_empresa_acao('criar', p_nome => 'Empresa B')`)).v?.id
ok('outro titular cria a própria empresa', !!E2)
const conv = await como(T, `SELECT public.af_empresa_acao('convidar', '${E}', NULL, 'gestor@x.invalid', 'gestor')`)
ok('titular convida gestor', !conv.erro, conv.erro)
const lista = await um(G, `SELECT public.af_empresa_acao('listar')`)
const convId = lista.v?.convites?.[0]?.id
ok('convidado vê o convite', !!convId, JSON.stringify(lista))
ok('convidado aceita', !(await como(G, `SELECT public.af_empresa_acao('responder', NULL, '${convId}', NULL, 'aceito')`)).erro)
ok('limite de 2 usuários bloqueia novo convite', !!(await como(T, `SELECT public.af_empresa_acao('convidar', '${E}', NULL, 'colab@x.invalid', 'colaborador')`)).erro)
ok('gestor NÃO convida', !!(await como(G, `SELECT public.af_empresa_acao('convidar', '${E}', NULL, 'fora@x.invalid', 'colaborador')`)).erro)
ok('de fora NÃO vê detalhes', !!(await como(X, `SELECT public.af_empresa_acao('detalhes', '${E}')`)).erro)
ok('sem acesso direto à tabela de empresas', !!(await como(T, `SELECT * FROM public.af_empresas`)).erro)
// Papéis extras inseridos pelo operador (o piloto limita a 2 por convite).
await db.exec(`INSERT INTO public.af_empresa_membros (empresa_id, usuario_id, papel) VALUES ('${E}','${A}','admin'), ('${E}','${C}','colaborador')`)

console.log('\n# Lançamentos e isolamento')
const insL = (uid, extra = {}) => {
  const l = { empresa_id: E, tipo: 'receita', descricao: 'Venda', valor_centavos: 10000, data: '2026-12-01', categoria: 'vendas', situacao: 'realizado', vencimento: null, ...extra }
  const cols = Object.keys(l)
  return como(uid, `INSERT INTO public.af_empresa_lancamentos (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING id`, Object.values(l))
}
const l1 = await insL(G); ok('gestor registra receita', !l1.erro && l1.rows.length === 1, l1.erro)
ok('colaborador NÃO registra', !!(await insL(C)).erro)
ok('de fora NÃO registra', !!(await insL(X)).erro)
ok('anônimo NÃO registra', !!(await insL(null)).erro)
ok('titular NÃO registra em outra empresa', !!(await insL(T, { empresa_id: E2 })).erro)
ok('não grava em nome de outro usuário', !!(await insL(G, { criado_por: T })).erro)
ok('conta prevista sem vencimento recusada', !!(await insL(G, { situacao: 'previsto' })).erro)
ok('valor zero recusado', !!(await insL(G, { valor_centavos: 0 })).erro)
ok('situação inválida recusada', !!(await insL(G, { situacao: 'talvez' })).erro)
ok('colaborador lê', (await como(C, `SELECT id FROM public.af_empresa_lancamentos`)).rows.length === 1)
ok('de fora NÃO lê', (await como(X, `SELECT id FROM public.af_empresa_lancamentos`)).rows.length === 0)
ok('outra empresa NÃO lê', (await como(T2, `SELECT id FROM public.af_empresa_lancamentos`)).rows.length === 0)
ok('colaborador NÃO edita', (await como(C, `UPDATE public.af_empresa_lancamentos SET descricao='x' RETURNING id`)).rows.length === 0)
ok('NÃO move lançamento para outra empresa', !!(await como(T, `UPDATE public.af_empresa_lancamentos SET empresa_id='${E2}'`)).erro)
ok('NÃO altera o valor realizado direto', !!(await como(T, `UPDATE public.af_empresa_lancamentos SET valor_realizado_centavos=1`)).erro)
ok('NÃO apaga fisicamente', !!(await como(T, `DELETE FROM public.af_empresa_lancamentos`)).erro)

console.log('\n# Contas, pagamentos parciais e estornos')
const conta = (await insL(G, { tipo: 'despesa', descricao: 'Fornecedor', valor_centavos: 50000, categoria: 'fornecedores', situacao: 'previsto', vencimento: '2026-12-10' })).rows[0]?.id
const pagar = (uid, v, id = conta) => como(uid, `INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES ($1, $2, '2026-12-05') RETURNING id`, [id, v])
const p1 = await pagar(G, 20000); ok('gestor paga parcialmente', !p1.erro, p1.erro)
ok('pagamento acima do saldo recusado', !!(await pagar(G, 30001)).erro)
ok('colaborador NÃO paga', !!(await pagar(C, 100)).erro)
ok('de fora NÃO paga', !!(await pagar(X, 100)).erro)
ok('lançamento realizado NÃO aceita pagamento', !!(await pagar(G, 100, l1.rows[0].id)).erro)
const realizado = async () => Number((await db.query(`SELECT valor_realizado_centavos v FROM public.af_empresa_lancamentos WHERE id='${conta}'`)).rows[0].v)
ok('valor pago acumulado no servidor', await realizado() === 20000)
ok('valor abaixo do pago recusado', !!(await como(G, `UPDATE public.af_empresa_lancamentos SET valor_centavos=100 WHERE id='${conta}'`)).erro)
ok('tipo NÃO muda com pagamento registrado', !!(await como(G, `UPDATE public.af_empresa_lancamentos SET tipo='receita' WHERE id='${conta}'`)).erro)
ok('gestor NÃO exclui', !!(await como(G, `SELECT public.af_empresa_excluir_lancamento('${conta}')`)).erro)
ok('admin NÃO exclui com pagamento ativo', !!(await como(A, `SELECT public.af_empresa_excluir_lancamento('${conta}')`)).erro)
ok('gestor NÃO estorna', !!(await como(G, `SELECT public.af_empresa_estornar_movimento('${p1.rows[0].id}', 'erro de digitação')`)).erro)
ok('estorno sem motivo recusado', !!(await como(A, `SELECT public.af_empresa_estornar_movimento('${p1.rows[0].id}', 'x')`)).erro)
ok('admin estorna com motivo', !(await como(A, `SELECT public.af_empresa_estornar_movimento('${p1.rows[0].id}', 'erro de digitação')`)).erro)
ok('estorno devolve o valor em aberto', await realizado() === 0)
ok('estorno duplicado recusado', !!(await como(A, `SELECT public.af_empresa_estornar_movimento('${p1.rows[0].id}', 'de novo')`)).erro)
ok('admin exclui após estornar', !(await como(A, `SELECT public.af_empresa_excluir_lancamento('${conta}')`)).erro)
ok('excluído some da leitura', (await como(T, `SELECT id FROM public.af_empresa_lancamentos WHERE id='${conta}'`)).rows.length === 0)
const hist = await como(G, `SELECT acao, usuario_nome FROM public.af_empresa_historico('${E}', 50)`)
const acoes = new Set(hist.rows.map(h => h.acao))
ok('histórico registra criar, pagar, estornar e excluir', ['criou', 'pagamento', 'estorno', 'excluiu'].every(a => acoes.has(a)), [...acoes].join())
ok('histórico mostra o nome de quem fez', hist.rows.some(h => h.usuario_nome === 'Alice Admin'))
ok('colaborador NÃO vê histórico', !!(await como(C, `SELECT * FROM public.af_empresa_historico('${E}', 10)`)).erro)
ok('gestor NÃO define saldo inicial', !!(await como(G, `SELECT public.af_empresa_definir_saldo_inicial('${E}', 100000, '2026-12-01')`)).erro)
ok('admin define saldo inicial', !(await como(A, `SELECT public.af_empresa_definir_saldo_inicial('${E}', 100000, '2026-12-01')`)).erro)

console.log('\n# v3: cliente/fornecedor e séries')
const serie = '00000000-0000-4000-8000-00000000b001'
const parc = []
for (let i = 1; i <= 3; i++) {
  const r = await insL(G, { tipo: 'despesa', descricao: `Aluguel (${i}/3)`, valor_centavos: 300000, categoria: 'aluguel', situacao: 'previsto', vencimento: `2027-0${i}-05`, contraparte: 'Imobiliária Centro', serie_id: serie, parcela: i, parcelas: 3 })
  parc.push(r.rows[0]?.id)
}
ok('gestor cria série de 3 contas com fornecedor', parc.every(Boolean))
ok('parcela maior que o total recusada', !!(await insL(G, { situacao: 'previsto', vencimento: '2027-01-01', serie_id: serie, parcela: 4, parcelas: 3 })).erro)
ok('série com 1 parcela recusada', !!(await insL(G, { situacao: 'previsto', vencimento: '2027-01-01', serie_id: serie, parcela: 1, parcelas: 1 })).erro)
ok('série incompleta recusada', !!(await insL(G, { serie_id: serie })).erro)
ok('contraparte com mais de 80 caracteres recusada', !!(await insL(G, { contraparte: 'x'.repeat(81) })).erro)
ok('contraparte vazia recusada', !!(await insL(G, { contraparte: '   ' })).erro)
ok('gestor edita a contraparte', (await como(G, `UPDATE public.af_empresa_lancamentos SET contraparte='Imobiliária Sul' WHERE id='${parc[0]}' RETURNING id`)).rows.length === 1)
ok('NÃO troca a série pelo cliente', !!(await como(G, `UPDATE public.af_empresa_lancamentos SET serie_id=gen_random_uuid() WHERE id='${parc[0]}'`)).erro)
ok('NÃO troca a parcela pelo cliente', !!(await como(G, `UPDATE public.af_empresa_lancamentos SET parcela=2 WHERE id='${parc[0]}'`)).erro)
await pagar(G, 1000, parc[2])
ok('gestor NÃO exclui a série', !!(await como(G, `SELECT public.af_empresa_excluir_serie('${parc[1]}')`)).erro)
ok('de fora NÃO exclui a série', !!(await como(X, `SELECT public.af_empresa_excluir_serie('${parc[1]}')`)).erro)
ok('outra empresa NÃO exclui a série', !!(await como(T2, `SELECT public.af_empresa_excluir_serie('${parc[1]}')`)).erro)
ok('lançamento avulso NÃO é série', !!(await como(A, `SELECT public.af_empresa_excluir_serie('${l1.rows[0].id}')`)).erro)
const exc = await um(A, `SELECT public.af_empresa_excluir_serie('${parc[1]}')`)
ok('admin exclui desta parcela em diante, sem as pagas', exc.v === 1, `${exc.v} ${exc.erro}`)
const restam = (await como(T, `SELECT parcela FROM public.af_empresa_lancamentos WHERE serie_id='${serie}' ORDER BY parcela`)).rows.map(r => r.parcela)
ok('parcela anterior e parcela com pagamento permanecem', restam.join() === '1,3', restam.join())
ok('exclusão da série fica no histórico', (await como(T, `SELECT count(*)::int n FROM public.af_empresa_historico('${E}', 200) WHERE acao='excluiu'`)).rows[0].n === 2)

console.log('\n# v3: reserva de caixa')
ok('colaborador NÃO altera a reserva', !!(await como(C, `SELECT public.af_empresa_definir_reserva('${E}', 30)`)).erro)
ok('gestor NÃO altera a reserva', !!(await como(G, `SELECT public.af_empresa_definir_reserva('${E}', 30)`)).erro)
ok('reserva acima de 100% recusada', !!(await como(A, `SELECT public.af_empresa_definir_reserva('${E}', 150)`)).erro)
ok('admin define reserva de 30%', !(await como(A, `SELECT public.af_empresa_definir_reserva('${E}', 30)`)).erro)
const cfg = await um(C, `SELECT public.af_empresa_fin_config('${E}')`)
ok('colaborador lê saldo inicial e reserva', cfg.v?.reserva_pct === 30 && Number(cfg.v?.saldo_inicial_centavos) === 100000, JSON.stringify(cfg))
ok('de fora NÃO lê a configuração', !!(await como(X, `SELECT public.af_empresa_fin_config('${E}')`)).erro)
ok('empresa nova começa com reserva de 20%', (await um(T2, `SELECT public.af_empresa_fin_config('${E2}')`)).v?.reserva_pct === 20)

console.log('\n# Metas (continua igual)')
ok('gestor cria meta', !(await como(G, `INSERT INTO public.af_empresa_metas (empresa_id, nome, tipo, valor_alvo_centavos) VALUES ('${E}', 'Faturar 50 mil', 'faturamento', 5000000)`)).erro)
ok('colaborador NÃO cria meta', !!(await como(C, `INSERT INTO public.af_empresa_metas (empresa_id, nome, valor_alvo_centavos) VALUES ('${E}', 'x', 1)`)).erro)
ok('outra empresa NÃO lê metas', (await como(T2, `SELECT id FROM public.af_empresa_metas`)).rows.length === 0)

console.log('\n# Membro removido e conta desativada')
await db.exec(`UPDATE public.af_empresa_membros SET ativo=false WHERE usuario_id='${C}'`)
ok('membro removido perde a leitura', (await como(C, `SELECT id FROM public.af_empresa_lancamentos`)).rows.length === 0)
await db.exec(`UPDATE public.perfis SET ativo=false WHERE id='${G}'`)
ok('conta desativada NÃO registra', !!(await insL(G)).erro)
await db.exec(`UPDATE public.perfis SET ativo=true WHERE id='${G}'`)

console.log('\n# Rollback da v3 (sem perda de dados)')
const antes = Number((await db.query(`SELECT count(*) n FROM public.af_empresa_lancamentos`)).rows[0].n)
try { await db.exec(ROLLBACK); await db.exec(ROLLBACK); ok('rollback aplica e reaplica', true) } catch (e) { ok('rollback aplica e reaplica', false, e.message) }
ok('rollback preserva os lançamentos', Number((await db.query(`SELECT count(*) n FROM public.af_empresa_lancamentos`)).rows[0].n) === antes)
ok('rollback mantém a contraparte gravada', (await db.query(`SELECT count(*) n FROM public.af_empresa_lancamentos WHERE contraparte IS NOT NULL`)).rows[0].n > 0)
ok('após rollback, v2 continua funcionando', !(await insL(G, { descricao: 'Venda pós-rollback' })).erro)
ok('após rollback, sem gravar série', !!(await insL(G, { situacao: 'previsto', vencimento: '2027-01-01', serie_id: serie, parcela: 1, parcelas: 2 })).erro)
try { await db.exec(ler(V3)); ok('v3 reaplica após rollback', true) } catch (e) { ok('v3 reaplica após rollback', false, e.message) }
ok('reserva preservada após rollback e reaplicação', (await um(T, `SELECT public.af_empresa_fin_config('${E}')`)).v?.reserva_pct === 30)

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — Almeida Empresas aprovado no banco isolado')
process.exit(falhas ? 1 : 0)

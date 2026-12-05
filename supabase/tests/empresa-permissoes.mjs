// Almeida Empresas — simulação isolada (PGlite, nada se conecta ao Supabase) da
// migration 202612080001_af_empresa_permissoes_DEV.sql com dados FICTÍCIOS.
// Confere: Gestor fora dos novos convites, compatibilidade com gestores existentes,
// permissões individuais validadas no banco (RLS, gatilhos e RPCs), proteções do
// titular, saldo inicial zero, dados da empresa, idempotência e preservação de dados.
// Uso: node supabase/tests/empresa-permissoes.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'

const dir = new URL('../migrations/', import.meta.url)
const ler = f => readFileSync(new URL(f, dir), 'utf8')
const MIGRATIONS = ['202611280002_af_acessos_empresas.sql', '2026-11_af_convites_financeiro_empresa.sql', '202612010001_af_empresa_financeiro_v2.sql', '202612020001_af_empresa_estornos.sql', '202612030002_af_empresa_metas.sql']
const NOVA = '202612080001_af_empresa_permissoes_DEV.sql'
const id = n => `00000000-0000-4000-8000-0000000000${n}`
const T = id('a1'), G = id('b2'), C = id('c3'), C2 = id('d4'), X = id('e5'), AD = id('f6'), N = id('a7')

let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${det ? ` ${det}` : ''}`) }

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now());
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  -- Dependências mínimas de 202611280001 (família) usadas pelas migrations empresariais.
  CREATE TABLE public.perfis (id uuid PRIMARY KEY, nome text, ativo boolean NOT NULL DEFAULT true);
  CREATE TABLE public.family_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text);
  CREATE FUNCTION public.af_acessos_usuario_ativo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id = auth.uid() AND p.ativo IS TRUE) $$;
`)
for (const f of MIGRATIONS) await db.exec(ler(f))
// Só na simulação: limite de 9 acessos para caber todos os papéis testados
// (mesma técnica de troca de texto usada por 202611280004).
await db.exec(`DO $$ DECLARE f text; BEGIN
  SELECT pg_get_functiondef('public.af_empresa_acao(text,uuid,uuid,text,text,text)'::regprocedure) INTO f;
  EXECUTE replace(replace(f, 'v_total>=5', 'v_total>=9'), '''limite'',5', '''limite'',9');
END $$`)
await db.exec(`
  INSERT INTO auth.users (id, email) VALUES ('${T}','t@ex.invalid'),('${G}','g@ex.invalid'),('${C}','c@ex.invalid'),('${C2}','c2@ex.invalid'),('${X}','x@ex.invalid'),('${AD}','ad@ex.invalid'),('${N}','n@ex.invalid');
  INSERT INTO public.perfis (id, nome) SELECT id, split_part(email, '@', 1) FROM auth.users;
  INSERT INTO public.af_empresa_habilitacoes (usuario_id, ativo) VALUES ('${T}', true);
`)

async function como(uid, sql, params) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || ''])
    await db.exec(`SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}`)
    const r = await db.query(sql, params)
    await db.exec('COMMIT')
    return { linhas: r.rows, afetadas: r.affectedRows ?? 0 }
  } catch (e) { await db.exec('ROLLBACK'); return { erro: e.message } }
}
const acao = (uid, a, args = {}) => como(uid, `SELECT public.af_empresa_acao($1, $2, $3, $4, $5, $6) AS r`, [a, args.empresa ?? null, args.id ?? null, args.email ?? null, args.papel ?? null, args.nome ?? null])

// Empresa e integrantes existentes ANTES da migration (gestor legado incluído).
let r = await acao(T, 'criar', { nome: 'Empresa Teste' })
const E = r.linhas?.[0]?.r?.id
ok('empresa de teste criada', !!E, r.erro || '')
await db.exec(`INSERT INTO public.af_empresa_membros (empresa_id, usuario_id, papel) VALUES ('${E}','${G}','gestor'),('${E}','${C}','colaborador'),('${E}','${C2}','colaborador'),('${E}','${AD}','admin')`)
// Convite pendente de Gestor criado antes da migration.
await db.exec(`INSERT INTO public.af_empresa_convites (empresa_id, email, papel, criado_por) VALUES ('${E}','n@ex.invalid','gestor','${T}')`)
r = await como(G, `INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento) VALUES ($1,'despesa','Fornecedor',10000,current_date,'fornecedores','previsto',current_date) RETURNING id`, [E])
const L1 = r.linhas?.[0]?.id
ok('antes: gestor registra conta a pagar', !!L1, r.erro || '')
const antes = (await db.query(`SELECT (SELECT count(*) FROM public.af_empresa_lancamentos)::int l, (SELECT count(*) FROM public.af_empresa_membros)::int m, (SELECT count(*) FROM public.af_empresa_convites)::int c`)).rows[0]

// Aplica a migration duas vezes (idempotência).
try { await db.exec(ler(NOVA)); ok('aplica a migration', true) } catch (e) { ok('aplica a migration', false, e.message) }
try { await db.exec(ler(NOVA)); ok('reaplica a migration (idempotente)', true) } catch (e) { ok('reaplica a migration (idempotente)', false, e.message) }
const depois = (await db.query(`SELECT (SELECT count(*) FROM public.af_empresa_lancamentos)::int l, (SELECT count(*) FROM public.af_empresa_membros)::int m, (SELECT count(*) FROM public.af_empresa_convites)::int c, (SELECT count(*) FROM public.af_empresa_membros WHERE papel='gestor')::int g`)).rows[0]
ok('nenhum dado removido (lançamentos, integrantes, convites)', depois.l === antes.l && depois.m === antes.m && depois.c === antes.c, JSON.stringify({ antes, depois }))
ok('gestor existente preservado', depois.g === 1)

console.log('\n# convites: Administrador e Colaborador')
r = await acao(T, 'convidar', { empresa: E, email: 'novo1@ex.invalid', papel: 'gestor' })
ok('novo convite de Gestor recusado pelo banco', !!r.erro && /Gestor/.test(r.erro), r.erro || 'aceito')
r = await acao(T, 'convidar', { empresa: E, email: 'novo1@ex.invalid', papel: 'colaborador' })
ok('convite de Colaborador aceito', !r.erro, r.erro || '')
r = await acao(AD, 'convidar', { empresa: E, email: 'novo2@ex.invalid', papel: 'admin' })
ok('administrador não convida administrador (proteção existente)', !!r.erro)
const convG = (await db.query(`SELECT id FROM public.af_empresa_convites WHERE email='n@ex.invalid' AND status='pendente'`)).rows[0]?.id
r = await como(T, `SELECT public.af_renovar_convite('empresa', $1, $2)`, [convG, E])
ok('renovar convite de Gestor existente continua funcionando', !r.erro, r.erro || '')
const convG2 = (await db.query(`SELECT id, papel FROM public.af_empresa_convites WHERE email='n@ex.invalid' AND status='pendente'`)).rows[0]
ok('convite renovado mantém o papel original', convG2?.papel === 'gestor')
r = await acao(N, 'responder', { id: convG2?.id, papel: 'aceito' })
ok('convite antigo de Gestor pode ser aceito (compatibilidade)', !r.erro, r.erro || '')
const memN = (await db.query(`SELECT id, papel FROM public.af_empresa_membros WHERE usuario_id='${N}'`)).rows[0]

console.log('\n# papéis')
const mem = Object.fromEntries((await db.query(`SELECT usuario_id, id FROM public.af_empresa_membros WHERE empresa_id='${E}'`)).rows.map(x => [x.usuario_id, x.id]))
r = await acao(T, 'papel', { empresa: E, id: mem[C], papel: 'gestor' })
ok('colaborador não passa a ser Gestor', !!r.erro)
r = await acao(AD, 'papel', { empresa: E, id: mem[T], papel: 'colaborador' })
ok('titular não pode ser rebaixado', !!r.erro)
r = await acao(AD, 'remover', { empresa: E, id: mem[T] })
ok('titular não pode ser removido', !!r.erro)

console.log('\n# permissões padrão (sem ampliação)')
const perms = async uid => (await como(uid, `SELECT public.af_empresa_minhas_permissoes($1) AS p`, [E])).linhas?.[0]?.p
const pt = await perms(T)
ok('titular: acesso total', pt?.ver_financeiro && pt?.lancar && pt?.pagar && pt?.relatorios, JSON.stringify(pt))
const pg = await perms(G)
ok('gestor existente mantém ver, lançar, pagar e relatórios', pg?.ver_financeiro && pg?.lancar && pg?.pagar && pg?.relatorios)
const pc = await perms(C)
ok('colaborador: só visualizar (como antes)', pc?.ver_financeiro === true && !pc.lancar && !pc.pagar && !pc.relatorios, JSON.stringify(pc))
const px = await perms(X)
ok('pessoa de fora: nada', px && !px.ver_financeiro && !px.lancar)
r = await como(C, `SELECT count(*)::int n FROM public.af_empresa_lancamentos WHERE empresa_id=$1`, [E])
ok('colaborador vê os lançamentos', r.linhas?.[0]?.n === 1, r.erro || '')
r = await como(C, `INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data) VALUES ($1,'receita','X',100,current_date)`, [E])
ok('colaborador não lança (RLS)', !!r.erro)
r = await como(C, `SELECT * FROM public.af_empresa_historico($1, 10)`, [E])
ok('colaborador não vê o histórico de auditoria', !!r.erro)
r = await como(G, `SELECT count(*)::int n FROM public.af_empresa_historico($1, 10)`, [E])
ok('gestor existente vê o histórico', !r.erro, r.erro || '')
r = await como(X, `SELECT count(*)::int n FROM public.af_empresa_lancamentos`)
ok('pessoa de fora não vê lançamentos', r.linhas?.[0]?.n === 0)
r = await como(X, `SELECT public.af_empresa_fin_config($1)`, [E])
ok('pessoa de fora não lê a configuração', !!r.erro)

console.log('\n# permissões individuais (administrador define)')
const definir = (uid, membro, p) => como(uid, `SELECT public.af_empresa_permissoes_acao('definir', $1, $2, $3::jsonb) AS r`, [E, membro, JSON.stringify(p)])
r = await definir(C, mem[C2], { ver_financeiro: true, lancar: true, pagar: true, relatorios: true })
ok('colaborador não define permissões', !!r.erro)
r = await definir(C2, mem[C2], { ver_financeiro: true, lancar: true, pagar: true, relatorios: true })
ok('ninguém amplia as próprias permissões', !!r.erro)
r = await definir(AD, mem[T], { ver_financeiro: false, lancar: false, pagar: false, relatorios: false })
ok('titular não recebe permissões individuais', !!r.erro)
r = await definir(T, mem[AD], { ver_financeiro: false, lancar: false, pagar: false, relatorios: false })
ok('administrador não recebe permissões individuais', !!r.erro)
r = await definir(T, mem[C2], { ver_financeiro: false, lancar: true, pagar: false, relatorios: false })
ok('lançar sem visualizar é recusado', !!r.erro)
r = await definir(T, mem[C2], { ver_financeiro: true, lancar: 'sim', pagar: false, relatorios: false })
ok('valor não booleano é recusado', !!r.erro)
r = await definir(AD, mem[C2], { ver_financeiro: true, lancar: true, pagar: false, relatorios: false })
ok('administrador libera lançamentos para o colaborador', !r.erro, r.erro || '')
r = await como(C2, `INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data) VALUES ($1,'receita','Venda',5000,current_date) RETURNING id`, [E])
ok('colaborador com "lançamentos" registra receita', !r.erro, r.erro || '')
r = await como(C2, `INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES ($1, 1000, current_date)`, [L1])
ok('sem "pagamentos" o pagamento é recusado', !!r.erro)
r = await como(C2, `SELECT * FROM public.af_empresa_historico($1, 10)`, [E])
ok('sem "relatórios" o histórico é recusado', !!r.erro)
r = await definir(T, mem[C2], { ver_financeiro: true, lancar: true, pagar: true, relatorios: true })
r = await como(C2, `INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES ($1, 1000, current_date)`, [L1])
ok('com "pagamentos" o pagamento parcial é aceito', !r.erro, r.erro || '')
r = await como(C2, `SELECT count(*)::int n FROM public.af_empresa_historico($1, 10)`, [E])
ok('com "relatórios" o histórico é liberado', !r.erro, r.erro || '')
r = await como(C2, `SELECT public.af_empresa_excluir_lancamento($1)`, [L1])
ok('exclusão continua restrita a titular e administrador', !!r.erro)
r = await definir(T, mem[G], { ver_financeiro: true, lancar: false, pagar: false, relatorios: false })
ok('administrador restringe um gestor existente', !r.erro, r.erro || '')
r = await como(G, `INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data) VALUES ($1,'receita','X',100,current_date)`, [E])
ok('gestor restringido não lança', !!r.erro)
r = await definir(T, mem[C], { ver_financeiro: false, lancar: false, pagar: false, relatorios: false })
r = await como(C, `SELECT count(*)::int n FROM public.af_empresa_lancamentos WHERE empresa_id=$1`, [E])
ok('sem "visualização financeira" o colaborador não lê lançamentos', r.linhas?.[0]?.n === 0, r.erro || '')
r = await como(C, `SELECT public.af_empresa_fin_config($1) AS c`, [E])
ok('sem visualização, o saldo não é exposto na configuração', !r.erro && Number(r.linhas[0].c.saldo_inicial_centavos) === 0, r.erro || '')
r = await como(C, `SELECT public.af_empresa_permissoes_acao('listar', $1) AS r`, [E])
ok('colaborador lista só as próprias permissões', !r.erro && r.linhas[0].r.membros.length === 1, r.erro || '')
r = await como(T, `SELECT public.af_empresa_permissoes_acao('listar', $1) AS r`, [E])
ok('titular lista as permissões da equipe', !r.erro && r.linhas[0].r.membros.length >= 6, r.erro || '')
r = await como(C2, `SELECT count(*)::int n FROM public.af_empresa_permissoes`)
ok('tabela de permissões sem acesso direto', !!r.erro)

console.log('\n# mudança de papel e retorno não reaproveitam permissões antigas')
r = await acao(T, 'papel', { empresa: E, id: mem[C2], papel: 'admin' })
ok('titular promove colaborador a administrador', !r.erro, r.erro || '')
r = await acao(T, 'papel', { empresa: E, id: mem[C2], papel: 'colaborador' })
const pc2 = await perms(C2)
ok('ao voltar a colaborador, volta ao padrão (só visualizar)', pc2?.ver_financeiro && !pc2.lancar && !pc2.pagar && !pc2.relatorios, JSON.stringify(pc2))
r = await acao(T, 'papel', { empresa: E, id: memN?.id, papel: 'colaborador' })
r = await acao(T, 'papel', { empresa: E, id: memN?.id, papel: 'gestor' })
ok('quem deixou de ser Gestor não volta a ser Gestor', !!r.erro)

console.log('\n# configuração da empresa')
r = await como(T, `SELECT public.af_empresa_definir_saldo_inicial($1, 0, NULL)`, [E])
ok('saldo inicial zero aceito (sem data)', !r.erro, r.erro || '')
r = await como(T, `SELECT public.af_empresa_fin_config($1) AS c`, [E])
ok('saldo zero conta como informado', r.linhas?.[0]?.c?.saldo_informado === true, JSON.stringify(r.linhas?.[0]?.c || r.erro))
ok('configuração mantém as chaves antigas', r.linhas?.[0]?.c && 'saldo_inicial_centavos' in r.linhas[0].c && 'saldo_inicial_data' in r.linhas[0].c && 'papel' in r.linhas[0].c)
r = await como(C2, `SELECT public.af_empresa_definir_saldo_inicial($1, 100, NULL)`, [E])
ok('colaborador não altera o saldo inicial', !!r.erro)
r = await como(C2, `SELECT public.af_empresa_definir_dados($1, 'Outro nome', NULL, NULL)`, [E])
ok('colaborador não altera os dados da empresa', !!r.erro)
r = await como(T, `SELECT public.af_empresa_definir_dados($1, 'Empresa Teste', '12.345', 'Comércio')`, [E])
ok('CNPJ incompleto recusado', !!r.erro)
r = await como(T, `SELECT public.af_empresa_definir_dados($1, 'Empresa Teste Ltda', '12.345.678/0001-90', 'Comércio')`, [E])
ok('titular informa os dados (CNPJ opcional, com máscara)', !r.erro, r.erro || '')
r = await como(T, `SELECT public.af_empresa_fin_config($1) AS c`, [E])
ok('dados marcados como informados', r.linhas?.[0]?.c?.dados_informados === true && r.linhas[0].c.cnpj === '12345678000190' && r.linhas[0].c.nome === 'Empresa Teste Ltda')
r = await como(C2, `SELECT public.af_empresa_fin_config($1) AS c`, [E])
ok('CNPJ visível só para titular e administrador', !r.erro && r.linhas[0].c.cnpj == null)

r = await como(T, `SELECT public.af_empresa_nao_possui($1, 'cartoes', true), public.af_empresa_nao_possui($1, 'cartoes', true), public.af_empresa_nao_possui($1, 'pro_labore', true)`, [E])
ok('titular marca "Não possuo" (sem duplicar)', !r.erro, r.erro || '')
r = await como(T, `SELECT public.af_empresa_fin_config($1) AS c`, [E])
ok('"Não possuo" devolvido na configuração', JSON.stringify(r.linhas?.[0]?.c?.nao_possui) === JSON.stringify(['cartoes', 'pro_labore']), JSON.stringify(r.linhas?.[0]?.c?.nao_possui))
r = await como(T, `SELECT public.af_empresa_nao_possui($1, 'cartoes', false)`, [E])
r = await como(T, `SELECT public.af_empresa_fin_config($1) AS c`, [E])
ok('"Não possuo" pode ser desfeito', JSON.stringify(r.linhas?.[0]?.c?.nao_possui) === JSON.stringify(['pro_labore']))
r = await como(T, `SELECT public.af_empresa_nao_possui($1, 'equipe', true)`, [E])
ok('etapa desconhecida recusada', !!r.erro)
r = await como(C2, `SELECT public.af_empresa_nao_possui($1, 'receitas', true)`, [E])
ok('colaborador não marca "Não possuo"', !!r.erro)

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — permissões empresariais aprovadas na simulação')
if (falhas) process.exitCode = 1

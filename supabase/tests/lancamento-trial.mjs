// Relançamento — simulação isolada (PGlite; nada se conecta ao Supabase) da
// migration 202612090001_af_lancamento_trial_identidade_DEV.sql com dados FICTÍCIOS.
// Confere concessão do teste de 30 dias, vencimento no servidor, preservação
// de dados, proteção contra autoatribuição e reutilização, administração da
// campanha, recadastro com o mesmo e-mail e isolamento das fotos dos ambientes.
// Uso: node supabase/tests/lancamento-trial.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'

const falhaGeral = e => { console.log(`ERRO — ${e?.message} ${e?.where || ''}`); process.exit(1) }
process.on('unhandledRejection', falhaGeral)
process.on('uncaughtException', falhaGeral)
const dir = new URL('../migrations/', import.meta.url)
const ler = f => readFileSync(new URL(f, dir), 'utf8')
const NOVA = '202612090001_af_lancamento_trial_identidade_DEV.sql'
const ROLLBACK = '202612090001_rollback_af_lancamento_trial_identidade.sql'
const id = n => `00000000-0000-4000-8000-0000000000${n}`
const ADM = id('a1'), U1 = id('b1'), U2 = id('b2'), PAGO = id('b3'), PERM = id('b4'), M1 = id('c1'), FORA = id('c2'), NOVO = id('d1')

let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${det ? ` ${det}` : ''}`) }

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth; CREATE SCHEMA storage;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, created_at timestamptz NOT NULL DEFAULT clock_timestamp());
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  -- perfis e proteções existentes (mesmas regras de 20261119000002 / 202612010004)
  CREATE TABLE public.perfis (id uuid PRIMARY KEY, nome text, papel text NOT NULL DEFAULT 'user', ativo boolean NOT NULL DEFAULT true,
    subscription_plan text NOT NULL DEFAULT 'free', plano_override boolean NOT NULL DEFAULT false, preferencias jsonb);
  CREATE FUNCTION public.e_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis WHERE id = auth.uid() AND papel = 'admin') $$;
  CREATE FUNCTION public.af_acessos_admin_real() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id = auth.uid() AND p.ativo IS TRUE AND p.papel = 'admin') $$;
  CREATE FUNCTION public.af_acessos_usuario_ativo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id = auth.uid() AND p.ativo IS TRUE) $$;
  CREATE FUNCTION public.prevenir_escalacao_privilegios() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
  BEGIN
    IF NOT public.e_admin() THEN
      IF OLD.papel IS DISTINCT FROM NEW.papel THEN RAISE EXCEPTION 'papel'; END IF;
      IF OLD.subscription_plan IS DISTINCT FROM NEW.subscription_plan THEN RAISE EXCEPTION 'Apenas administradores podem alterar o plano de assinatura.'; END IF;
      IF OLD.plano_override IS DISTINCT FROM NEW.plano_override THEN RAISE EXCEPTION 'override'; END IF;
      IF OLD.ativo IS DISTINCT FROM NEW.ativo THEN RAISE EXCEPTION 'ativo'; END IF;
    END IF;
    RETURN NEW;
  END; $$;
  CREATE TRIGGER trg_prevenir_escalacao_privilegios BEFORE UPDATE ON public.perfis FOR EACH ROW EXECUTE FUNCTION public.prevenir_escalacao_privilegios();
  CREATE FUNCTION public.validar_insert_perfil() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
  BEGIN
    IF NOT public.e_admin() THEN
      NEW.papel := 'usuario'; -- mesmo valor usado em produção
      IF auth.uid() IS NOT NULL THEN NEW.subscription_plan := 'free'; ELSE NEW.subscription_plan := COALESCE(NEW.subscription_plan, 'free'); END IF;
      NEW.plano_override := FALSE; NEW.ativo := TRUE;
    END IF;
    RETURN NEW;
  END; $$;
  CREATE TRIGGER trg_validar_insert_perfil BEFORE INSERT ON public.perfis FOR EACH ROW EXECUTE FUNCTION public.validar_insert_perfil();
  -- Família (mínimo usado pela migration)
  CREATE TABLE public.family_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text, ativo boolean NOT NULL DEFAULT true, af_titular_id uuid);
  CREATE TABLE public.family_members (group_id uuid REFERENCES public.family_groups(id), user_id uuid, papel text, ativo boolean NOT NULL DEFAULT true);
  CREATE TABLE public.family_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text);
  -- Push, CRM e importações (mínimo usado pela migration)
  CREATE TABLE public.push_subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid, ativo boolean DEFAULT true, af_diario boolean DEFAULT true);
  CREATE TABLE public.consultoria_interesses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid, nome text, status text DEFAULT 'novo');
  CREATE TABLE public.importacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL, contexto text, formato text, origem text,
    qtd_lidas int DEFAULT 0, qtd_importadas int DEFAULT 0, qtd_ignoradas int DEFAULT 0, status text DEFAULT 'concluida', CONSTRAINT importacoes_id_usuario_unico UNIQUE (id, usuario_id));
  CREATE TABLE public.investimentos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL, nome text, categoria text,
    valor_aplicado numeric(14,2) DEFAULT 0, valor_atual numeric(14,2) NOT NULL DEFAULT 0, reserva_valor numeric(14,2) NOT NULL DEFAULT 0, CHECK (reserva_valor <= valor_atual));
  CREATE TABLE public.investimentos_movimentacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), investimento_id uuid, usuario_id uuid);
  ALTER TABLE public.investimentos ENABLE ROW LEVEL SECURITY;
  CREATE POLICY dono ON public.investimentos FOR ALL TO authenticated USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());
  ALTER TABLE public.importacoes ENABLE ROW LEVEL SECURITY;
  CREATE POLICY dono ON public.importacoes FOR ALL TO authenticated USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());
  -- Storage (mínimo)
  CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;
  CREATE POLICY pessoal ON storage.objects FOR ALL TO authenticated USING (bucket_id = 'avatares' AND split_part(name, '/', 1) = auth.uid()::text)
    WITH CHECK (bucket_id = 'avatares' AND split_part(name, '/', 1) = auth.uid()::text);
`)
await db.exec(ler('202611280002_af_acessos_empresas.sql'))

// Contas existentes ANTES da migration.
await db.exec(`
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    ('${ADM}','adm@ex.invalid',now()),('${PAGO}','pago@ex.invalid',now()),('${PERM}','perm@ex.invalid',now()),
    ('${M1}','m1@ex.invalid',now()),('${FORA}','fora@ex.invalid',now());
  INSERT INTO public.perfis (id, nome) SELECT id, split_part(email,'@',1) FROM auth.users;
  SET session_replication_role = replica; -- só para semear papéis/planos existentes
  UPDATE public.perfis SET papel = 'admin' WHERE id = '${ADM}';
  UPDATE public.perfis SET subscription_plan = 'plus' WHERE id = '${PAGO}';
  UPDATE public.perfis SET subscription_plan = 'empresas', plano_override = true WHERE id = '${PERM}';
  SET session_replication_role = origin;
`)

await db.exec(ler(NOVA))
ok('migration aplicada', true)
await db.exec(ler(NOVA))
ok('migration idempotente (segunda aplicação sem erro)', true)

async function como(uid, sql, params) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || ''])
    await db.exec(`SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}`)
    const r = await db.query(sql, params)
    await db.exec('COMMIT')
    return { linhas: r.rows }
  } catch (e) { await db.exec('ROLLBACK'); return { erro: e.message } }
}
const perfil = async uid => (await db.query(`SELECT * FROM public.perfis WHERE id = $1`, [uid])).rows[0]
const hab = async uid => (await db.query(`SELECT ativo FROM public.af_empresa_habilitacoes WHERE usuario_id = $1`, [uid])).rows[0]?.ativo
const cadastrar = async (uid, email, confirmado = true) => {
  await db.query(`INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ($1, $2, ${confirmado ? 'now()' : 'NULL'})`, [uid, email])
  await db.query(`INSERT INTO public.perfis (id, nome) VALUES ($1, 'Fict')`, [uid])
}

console.log('# Contas existentes preservadas')
ok('admin não recebe teste', (await perfil(ADM)).trial_status === null && (await perfil(ADM)).papel === 'admin')
ok('assinatura ativa preservada', (await perfil(PAGO)).subscription_plan === 'plus' && (await perfil(PAGO)).trial_status === null)
ok('acesso permanente preservado', (await perfil(PERM)).plano_override === true && (await perfil(PERM)).trial_status === null)

const rAntiga = await como(M1, `SELECT public.af_trial_meu_status() AS s`)
ok('conta anterior à campanha não consome o teste ao entrar', (await perfil(M1)).trial_status === null && !(await db.query(`SELECT 1 FROM public.af_trial_registros`)).rows.length, rAntiga.erro || '')

console.log('\n# Novo cadastro confirmado')
await cadastrar(U1, 'Novo.Usuario@Ex.invalid')
let p = await perfil(U1)
const dias = (Date.parse(p.trial_fim) - Date.parse(p.trial_inicio)) / 86400000
ok('teste ativo no plano mais completo (empresas)', p.trial_status === 'ativo' && p.subscription_plan === 'empresas' && p.trial_plano === 'empresas')
ok('30 dias registrados no servidor', Math.abs(dias - 30) < 0.001, `(${dias})`)
ok('Almeida Empresas habilitado', (await hab(U1)) === true)
let r = await como(U1, `SELECT public.af_trial_meu_status() AS s`)
ok('status consultado pelo usuário: 30 dias restantes', r.linhas?.[0]?.s?.dias_restantes === 30, r.erro || JSON.stringify(r.linhas?.[0]?.s?.dias_restantes))

console.log('\n# Proteções')
r = await como(U1, `UPDATE public.perfis SET trial_fim = now() + interval '365 days' WHERE id = $1`, [U1])
ok('usuário não prorroga o próprio teste', !!r.erro, r.erro || '')
r = await como(U1, `UPDATE public.perfis SET subscription_plan = 'empresas', trial_status = NULL WHERE id = $1`, [U1])
ok('usuário não altera plano/estado do teste', !!r.erro)
r = await como(U1, `SELECT public.af_trial_conceder_interno($1)`, [U1])
ok('função interna de concessão fechada para a API', !!r.erro)
r = await como(U1, `SELECT * FROM public.af_trial_registros`)
ok('hashes de e-mail inacessíveis à API', !!r.erro)
r = await como(U1, `SELECT public.af_admin_trial_prorrogar($1, 30)`, [U1])
ok('não admin não prorroga', !!r.erro)

console.log('\n# Confirmação de e-mail posterior')
await cadastrar(U2, 'pendente@ex.invalid', false)
ok('sem confirmação: sem teste', (await perfil(U2)).trial_status === null && (await perfil(U2)).subscription_plan === 'free')
await db.query(`UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1`, [U2])
ok('ao confirmar: teste concedido', (await perfil(U2)).trial_status === 'ativo')

console.log('\n# Avisos de 7, 3 e 1 dia sem duplicidade')
r = await como(U1, `SELECT public.af_trial_marcar_aviso(7) AS a`)
const r2 = await como(U1, `SELECT public.af_trial_marcar_aviso(7) AS a`)
ok('primeiro aviso registrado, repetição ignorada', r.linhas?.[0]?.a === true && r2.linhas?.[0]?.a === false)

console.log('\n# Vencimento no servidor preserva os dados')
await db.exec(`INSERT INTO public.family_groups (id, nome, af_titular_id) VALUES ('${id('f1')}', 'Família Teste', '${U1}');
  INSERT INTO public.family_members (group_id, user_id, papel) VALUES ('${id('f1')}', '${U1}', 'admin'), ('${id('f1')}', '${M1}', 'membro')`)
r = await como(U1, `SELECT public.af_empresa_acao('criar', NULL, NULL, NULL, NULL, 'Empresa Teste') AS r`)
const EMP = r.linhas?.[0]?.r?.id
ok('empresa criada durante o teste', !!EMP, r.erro || '')
await db.exec(`SET session_replication_role = replica; UPDATE public.perfis SET trial_fim = now() - interval '1 minute' WHERE id = '${U1}'; SET session_replication_role = origin;`)
r = await como(U1, `SELECT public.af_trial_meu_status() AS s`)
p = await perfil(U1)
ok('vencido: volta para o plano gratuito', p.subscription_plan === 'free' && p.trial_status === 'expirado', r.erro || '')
ok('vencido: dias restantes 0', r.linhas?.[0]?.s?.dias_restantes === 0)
ok('vencido: habilitação de novas empresas desligada', (await hab(U1)) === false)
const fam = (await db.query(`SELECT count(*)::int n FROM public.family_groups WHERE id = $1 AND ativo`, [id('f1')])).rows[0].n
const emp = (await db.query(`SELECT count(*)::int n FROM public.af_empresas WHERE id = $1 AND ativo`, [EMP])).rows[0].n
ok('família e empresa preservadas (nada apagado)', fam === 1 && emp === 1)
r = await como(U1, `SELECT public.af_trial_meu_status() AS s`)
ok('não concede novo teste após o vencimento', (await perfil(U1)).trial_status === 'expirado')

console.log('\n# Administração')
r = await como(ADM, `SELECT public.af_admin_trial_prorrogar($1, 10) AS r`, [U1])
p = await perfil(U1)
ok('admin prorroga: teste reativado com acesso completo', !r.erro && p.trial_status === 'ativo' && p.subscription_plan === 'empresas', r.erro || '')
r = await como(ADM, `SELECT public.af_admin_atribuir_plano($1, 'premium')`, [U1])
p = await perfil(U1)
ok('plano atribuído durante o teste vira convertido', p.subscription_plan === 'premium' && p.trial_status === 'convertido', r.erro || '')
await db.exec(`SELECT public.af_trial_expirar()`)
ok('vencimento não desfaz plano atribuído', (await perfil(U1)).subscription_plan === 'premium')
r = await como(ADM, `SELECT public.af_admin_trial_encerrar($1)`, [U2])
ok('admin encerra teste: volta ao gratuito', (await perfil(U2)).subscription_plan === 'free' && (await perfil(U2)).trial_status === 'encerrado', r.erro || '')
r = await como(ADM, `SELECT public.af_admin_trial_prorrogar($1, 5)`, [PERM])
ok('acesso permanente não é alterado pela prorrogação', !!r.erro)
r = await como(ADM, `SELECT public.af_admin_acesso_permanente($1)`, [U2])
ok('acesso permanente concedido', (await perfil(U2)).plano_override === true && (await perfil(U2)).subscription_plan === 'empresas', r.erro || '')
r = await como(ADM, `SELECT public.af_admin_campanha(false, NULL) AS c`)
ok('campanha desativada pelo admin', r.linhas?.[0]?.c?.ativa === false, r.erro || '')
await cadastrar(id('d9'), 'semcampanha@ex.invalid')
ok('campanha desativada: novo cadastro sem teste', (await perfil(id('d9'))).trial_status === null)
r = await como(ADM, `SELECT public.af_admin_campanha(true, 30) AS c`)
r = await como(U1, `SELECT public.af_admin_campanha(true, 90)`)
ok('não admin não altera a campanha', !!r.erro)

console.log('\n# Recadastro com o mesmo e-mail')
// Conta antiga encerrada ANTES do relançamento (nunca teve teste): recebe os 30 dias.
await cadastrar(NOVO, 'antigo@ex.invalid')
ok('usuário antigo recriado recebe os 30 dias', (await perfil(NOVO)).trial_status === 'ativo')
// Encerramento definitivo e novo cadastro com o mesmo e-mail: sem reutilizar o benefício.
await db.exec(`DELETE FROM public.af_empresa_habilitacoes WHERE usuario_id = '${NOVO}'; DELETE FROM public.perfis WHERE id = '${NOVO}'; DELETE FROM auth.users WHERE id = '${NOVO}'`)
const NOVO2 = id('d2')
await cadastrar(NOVO2, ' ANTIGO@ex.invalid ')
p = await perfil(NOVO2)
ok('novo identificador criado', p.id === NOVO2 && p.id !== NOVO)
ok('mesmo e-mail não reutiliza o teste após já ter recebido', p.trial_status === null && p.subscription_plan === 'free')

console.log('\n# Identidade dos ambientes')
r = await como(U1, `SELECT public.af_ambiente_definir_foto('familia', $1, $2)`, [id('f1'), `familia/${id('f1')}/foto-1.jpg`])
ok('admin da família define a foto', !r.erro, r.erro || '')
r = await como(M1, `SELECT public.af_ambiente_definir_foto('familia', $1, NULL)`, [id('f1')])
ok('integrante comum não altera a foto', !!r.erro)
r = await como(M1, `SELECT public.af_ambiente_identidade('familia', $1) AS i`, [id('f1')])
ok('integrante vê a foto e o nome da família', r.linhas?.[0]?.i?.foto === `familia/${id('f1')}/foto-1.jpg` && r.linhas?.[0]?.i?.pode_editar === false, r.erro || '')
r = await como(FORA, `SELECT public.af_ambiente_identidade('familia', $1) AS i`, [id('f1')])
ok('quem não é da família não vê', !!r.erro)
r = await como(U1, `SELECT public.af_ambiente_definir_foto('familia', $1, $2)`, [id('f1'), `${U1}/perfil-1.jpg`])
ok('caminho fora da pasta da família é recusado', !!r.erro)
r = await como(U1, `SELECT public.af_ambiente_definir_foto('empresa', $1, $2)`, [EMP, `empresa/${EMP}/logo-1.jpg`])
ok('titular define a logo da empresa', !r.erro, r.erro || '')
r = await como(U1, `INSERT INTO storage.objects (bucket_id, name) VALUES ('avatares', $1) RETURNING id`, [`familia/${id('f1')}/foto-2.jpg`])
ok('storage: admin envia na pasta da família', !r.erro, r.erro || '')
r = await como(M1, `INSERT INTO storage.objects (bucket_id, name) VALUES ('avatares', $1) RETURNING id`, [`familia/${id('f1')}/foto-3.jpg`])
ok('storage: integrante comum não envia', !!r.erro)
r = await como(M1, `SELECT count(*)::int n FROM storage.objects WHERE name LIKE 'familia/%'`)
ok('storage: integrante lê a foto da família', r.linhas?.[0]?.n === 1)
r = await como(FORA, `SELECT count(*)::int n FROM storage.objects WHERE name LIKE 'familia/%'`)
ok('storage: fora da família não lê', r.linhas?.[0]?.n === 0)
ok('foto pessoal não foi alterada', (await perfil(U1)).preferencias === null)

console.log('\n# Push de vencimento (7, 3 e 1 dia)')
const P1 = id('e1')
await cadastrar(P1, 'push@ex.invalid')
await db.query(`INSERT INTO public.push_subscriptions (usuario_id) VALUES ($1), ($1)`, [P1])
await db.exec(`SET session_replication_role = replica; UPDATE public.perfis SET trial_fim = now() + interval '6 days 2 hours' WHERE id = '${P1}'; SET session_replication_role = origin;`)
let pr = (await db.query(`SELECT * FROM public.af_trial_avisos_reservar()`)).rows.filter(x => x.uid === P1)
ok('aviso de 7 dias para os 2 aparelhos', pr.length === 2 && pr.every(x => x.marco === 7), JSON.stringify(pr.map(x => x.marco)))
pr = (await db.query(`SELECT * FROM public.af_trial_avisos_reservar()`)).rows.filter(x => x.uid === P1)
ok('mesmo marco não é enviado de novo', pr.length === 0)
await db.exec(`SET session_replication_role = replica; UPDATE public.perfis SET trial_fim = now() + interval '20 hours' WHERE id = '${P1}'; UPDATE public.push_subscriptions SET af_diario = false WHERE usuario_id = '${P1}'; SET session_replication_role = origin;`)
pr = (await db.query(`SELECT * FROM public.af_trial_avisos_reservar()`)).rows.filter(x => x.uid === P1)
ok('preferência desligada: nada enviado', pr.length === 0)
r = await como(P1, `SELECT * FROM public.af_trial_avisos_reservar()`)
ok('reserva de push fechada para usuários', !!r.erro)

console.log('\n# Histórico de posições e desfazer seguro')
const INV = id('f9'), INV2 = id('f8')
await db.query(`INSERT INTO public.investimentos (id, usuario_id, nome, valor_atual, reserva_valor) VALUES ($1, $2, 'CDB', 1100, 0), ($3, $2, 'LCI', 2000, 0)`, [INV, U2, INV2])
r = await como(U2, `INSERT INTO public.importacoes (usuario_id, contexto, formato, origem) VALUES ($1, 'investimentos', 'pdf', 'Posição consolidada') RETURNING id`, [U2])
const IMP = r.linhas?.[0]?.id
r = await como(U2, `INSERT INTO public.af_importacao_posicoes (importacao_id, usuario_id, investimento_id, acao, valor_anterior, valor_novo) VALUES ($1, $2, $3, 'atualizado', 1000, 1100), ($1, $2, $4, 'atualizado', 1900, 2000)`, [IMP, U2, INV, INV2])
ok('histórico gravado pelo dono', !r.erro, r.erro || '')
r = await como(U1, `INSERT INTO public.af_importacao_posicoes (importacao_id, usuario_id, investimento_id, acao, valor_novo) VALUES ($1, $2, $3, 'atualizado', 1)`, [IMP, U1, INV])
ok('outro usuário não grava no histórico alheio', !!r.erro)
await db.query(`UPDATE public.investimentos SET valor_atual = 2500 WHERE id = $1`, [INV2])
r = await como(U2, `SELECT public.af_importacao_posicoes_desfazer($1) AS d`, [IMP])
const d = r.linhas?.[0]?.d
const vals = (await db.query(`SELECT id, valor_atual::float v FROM public.investimentos`)).rows
ok('sem conflito: valor anterior restaurado', vals.find(x => x.id === INV)?.v === 1000, r.erro || JSON.stringify(d))
ok('alterado depois: preservado e listado como conflito', vals.find(x => x.id === INV2)?.v === 2500 && d?.conflitos?.length === 1)
r = await como(U1, `SELECT public.af_importacao_posicoes_desfazer($1) AS d`, [IMP])
ok('outro usuário não desfaz', (r.linhas?.[0]?.d?.desfeitos || 0) === 0)

console.log('\n# CRM')
const cols = (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'consultoria_interesses'`)).rows.map(x => x.column_name)
ok('colunas de último e próximo contato', cols.includes('ultimo_contato_em') && cols.includes('proximo_contato'))

console.log('\n# Rollback')
await db.exec(ler(ROLLBACK))
r = await como(U1, `SELECT public.af_trial_meu_status()`)
ok('rollback remove as funções', !!r.erro)
ok('rollback preserva dados do teste', (await perfil(U2)).trial_status !== undefined)

console.log(falhas ? `\n${falhas} falha(s)` : '\nOK — período experimental e identidade dos ambientes')
process.exit(falhas ? 1 : 0)

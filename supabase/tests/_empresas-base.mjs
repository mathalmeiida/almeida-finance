// Base dos testes isolados do Almeida Empresas (PGlite em memória, dados fictícios).
// Cria os objetos pré-existentes (auth, perfis, receitas, push, storage) e
// aplica a cadeia real de migrations do Empresas. Nada conecta ao Supabase.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'

const dir = new URL('../migrations/', import.meta.url)
export const ler = n => readFileSync(new URL(n, dir), 'utf8')
export const lerRollback = n => readFileSync(new URL('../rollback/' + n, import.meta.url), 'utf8')
export const CADEIA = [
  '202611280002_af_acessos_empresas.sql',
  '2026-11_af_convites_financeiro_empresa.sql',
  '202611280004_af_planos_limites.sql',
  '202612010001_af_empresa_financeiro_v2.sql',
  '202612020001_af_empresa_estornos.sql',
  '202612030002_af_empresa_metas.sql',
  '202612070001_af_empresa_v3.sql',
]
export const U = n => `00000000-0000-4000-8000-0000000000${n}`

export function placar() {
  let falhas = 0
  const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`) }
  return { ok, falhas: () => falhas }
}

export async function criarBanco(usuarios) {
  const db = new PGlite()
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
    CREATE TABLE public.perfis (id uuid PRIMARY KEY REFERENCES auth.users(id), nome text, ativo boolean DEFAULT true, papel text DEFAULT 'user', subscription_plan text DEFAULT 'free', plano_override boolean DEFAULT false);
    CREATE TABLE public.subscription_plans (id text PRIMARY KEY, familia_grupos boolean DEFAULT false);
    INSERT INTO public.subscription_plans VALUES ('premium'), ('plus'), ('empresas');
    CREATE TABLE public.family_groups (id uuid PRIMARY KEY, ativo boolean DEFAULT true);
    CREATE TABLE public.family_members (group_id uuid, user_id uuid, papel text, ativo boolean DEFAULT true);
    CREATE TABLE public.family_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid, email_convidado text, status text DEFAULT 'pendente');
    -- Receitas do Almeida Pessoal: cada um só vê e grava as próprias.
    CREATE TABLE public.receitas (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), descricao text, valor numeric NOT NULL, data date NOT NULL, categoria text, recorrente boolean DEFAULT false, frequencia text DEFAULT 'nao_repete');
    ALTER TABLE public.receitas ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.receitas TO authenticated;
    CREATE POLICY receitas_dono ON public.receitas FOR ALL TO authenticated USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());
    CREATE TABLE public.push_subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid NOT NULL REFERENCES auth.users(id), subscription jsonb NOT NULL, endpoint text UNIQUE NOT NULL, plataforma text, ativo boolean DEFAULT true, af_diario boolean DEFAULT false, atualizado_em timestamptz DEFAULT now());
    -- Storage simplificado (mesmas colunas usadas pelas policies).
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text, owner uuid DEFAULT auth.uid());
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;
    CREATE FUNCTION public.af_acessos_usuario_ativo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id=auth.uid() AND p.ativo IS TRUE); $$;
    CREATE FUNCTION public.af_acessos_admin_real() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT EXISTS(SELECT 1 FROM public.perfis p WHERE p.id=auth.uid() AND p.ativo IS TRUE AND p.papel='admin'); $$;
    CREATE FUNCTION public.af_familia_papel(p uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;
  `)
  for (const [id, email, nome] of usuarios) {
    await db.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, email])
    await db.query('INSERT INTO public.perfis (id, nome) VALUES ($1, $2)', [id, nome])
  }
  for (const m of CADEIA) await db.exec(ler(m))
  return db
}

export function sessao(db) {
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
  const inserir = (uid, tabela, linha, retorno = 'id') => {
    const cols = Object.keys(linha)
    return como(uid, `INSERT INTO public.${tabela} (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING ${retorno}`, Object.values(linha).map(v => (v && typeof v === 'object' ? JSON.stringify(v) : v)))
  }
  return { como, um, inserir }
}

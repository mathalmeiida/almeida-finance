-- Auditoria do CATÁLOGO real do banco (somente leitura). Rodar no SQL Editor do DEV
-- (e, depois de validado, em PROD com permissão somente leitura). Não altera nada.
-- Complementa supabase/tests/analisar-rls-estatico.mjs, que lê só os arquivos .sql.
-- Resultado esperado: TODAS as consultas abaixo devolvem 0 linhas, exceto as marcadas "informativa".

-- 1) Tabelas do schema public SEM row level security (esperado: 0 linhas)
select c.relname as tabela
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
order by 1;

-- 2) Policies de escrita sem condição ou com USING/CHECK (true) (esperado: 0 linhas)
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and (
    (cmd in ('ALL','UPDATE','DELETE') and coalesce(trim(qual), 'true') in ('true','(true)'))
    or coalesce(trim(with_check), '') in ('true','(true)')
  )
order by 1, 2;

-- 3) Funções SECURITY DEFINER sem search_path fixo (esperado: 0 linhas)
select p.oid::regprocedure as funcao
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
order by 1;

-- 4) Funções SECURITY DEFINER que o papel anon consegue executar (informativa)
--    Esperado: apenas e_admin, tem_acesso_premium e af_acessos_admin_real.
select p.oid::regprocedure as funcao
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef and not p.prorettype = 'trigger'::regtype
  and has_function_privilege('anon', p.oid, 'execute')
order by 1;

-- 5) Tabelas em que anon tem qualquer privilégio de escrita (esperado: 0 linhas)
select table_name, string_agg(privilege_type, ', ') as privilegios
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon'
  and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')
group by 1 order by 1;

-- 6) Tabelas em que authenticated pode escrever mas que NÃO têm policy de escrita
--    (informativa: pode ser intencional quando só RPCs SECURITY DEFINER escrevem)
select t.table_name
from (select distinct table_name from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'authenticated'
        and privilege_type in ('INSERT','UPDATE','DELETE')) t
where not exists (select 1 from pg_policies p
                  where p.schemaname = 'public' and p.tablename = t.table_name
                    and p.cmd in ('ALL','INSERT','UPDATE','DELETE'))
order by 1;

-- 7) Todas as policies, para revisão manual (informativa)
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' order by 1, 2;

-- 8) Colunas sensíveis de perfis graváveis pelo cliente (informativa; conferir papel/plano/ativo)
select column_name, privilege_type
from information_schema.column_privileges
where table_schema = 'public' and table_name = 'perfis' and grantee = 'authenticated'
  and privilege_type = 'UPDATE'
order by 1;

-- 9) Triggers de pagamentos_fatura (esperado: atualizar_fatura, validar dono/limite, bloquear exclusão)
select tgname, pg_get_triggerdef(oid) as definicao
from pg_trigger where tgrelid = 'public.pagamentos_fatura'::regclass and not tgisinternal order by 1;

-- 10) Faturas com valor_pago_acumulado diferente da soma real dos pagamentos não estornados
--     (esperado: 0 linhas; qualquer linha indica fatura inconsistente por exclusão ou edição direta)
select f.id, f.cartao_id, f.ano_mes, f.valor_total, f.valor_pago_acumulado,
       coalesce(sum(p.valor_pago) filter (where not p.estornado), 0) as soma_real
from public.faturas_cartao f
left join public.pagamentos_fatura p on p.fatura_id = f.id
group by f.id
having coalesce(f.valor_pago_acumulado, 0) <> coalesce(sum(p.valor_pago) filter (where not p.estornado), 0)
order by f.ano_mes desc;

-- 11) Pagamentos ativos sem despesa vinculada (o trigger cria uma despesa por pagamento)
--     (esperado: 0 linhas)
select p.id as pagamento_id, p.despesa_id
from public.pagamentos_fatura p
where not p.estornado and p.despesa_id is null;

-- 12) Tabelas usadas pelo app mas SEM migration versionada ("schema drift").
--     Para cada uma: existe? tem RLS? quais policies? (informativa; exportar o DDL e versionar)
--     O código usa: beneficios_cestas_13, beneficios_limites_diarios, metas_economia_mensal, subcategorias.
select t.nome as tabela,
       c.oid is not null as existe,
       coalesce(c.relrowsecurity, false) as rls_ligada,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.nome) as qtd_policies
from (values ('beneficios_cestas_13'), ('beneficios_limites_diarios'), ('metas_economia_mensal'), ('subcategorias'), ('contas'), ('usuarios')) as t(nome)
left join pg_class c on c.relname = t.nome and c.relnamespace = 'public'::regnamespace
order by 1;
-- Esperado: as quatro primeiras existem com rls_ligada = true e qtd_policies > 0.
-- "contas" e "usuarios" NÃO devem existir/ser usadas: o código foi corrigido para não consultá-las.

-- 13) Policies dessas tabelas (informativa)
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('beneficios_cestas_13', 'beneficios_limites_diarios', 'metas_economia_mensal', 'subcategorias')
order by 1, 2;

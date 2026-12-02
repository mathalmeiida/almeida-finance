-- ============================================================
-- Reparo 360°: verificação SOMENTE LEITURA no banco real (DEV e PROD)
-- Rode no SQL Editor do Supabase. Não altera dados nem estrutura.
-- Cada linha devolve: item, situação (OK / FALTA / ATENÇÃO) e detalhe.
-- ============================================================

with
colunas(tabela, coluna, migration) as (values
  ('perfis', 'preferencias', '20250128000000_perfis_preferencias.sql'),
  ('perfis', 'subscription_plan', '20261119000001_familia_whatsapp_base.sql'),
  ('perfis', 'plano_override', '20261119000001_familia_whatsapp_base.sql'),
  ('perfis', 'reserva_atual', 'Home: valor guardado da reserva'),
  ('perfis', 'saldo_base', '2026-11_perfis_saldo_base.sql'),
  ('perfis', 'saldo_base_data', '2026-11_perfis_saldo_base.sql'),
  ('receitas', 'frequencia', '2026-10_receitas_recorrencia.sql'),
  ('receitas', 'dias_do_mes', '202612030002_receitas_frequencias_dias_do_mes.sql (NOVA)'),
  ('despesas', 'pago_em', '2026-10_editar_tipo_e_antecipar_pagamento.sql'),
  ('despesas', 'cartao_id', '2026-10_despesa_cartao_vinculo.sql'),
  ('compras_cartao', 'competencia_fatura', '202611270001_competencia_importacao_fatura.sql'),
  ('compras_cartao', 'credito_fatura', '202611270001_competencia_importacao_fatura.sql'),
  ('faturas_cartao', 'pago', '2026-10_faturas_cartao_pagamento.sql'),
  ('faturas_cartao', 'valor_pago_acumulado', '2026-10_sistema_pagamentos_final.sql'),
  ('faturas_cartao', 'limite_liberado', '2026-10_sistema_pagamentos_final.sql'),
  ('pagamentos_fatura', 'despesa_id', '202612030001_pagamentos_fatura_despesa_id.sql (NOVA)'),
  ('investimentos', 'reserva_valor', '2026-10_investimentos.sql')
),
tabelas(tabela, migration) as (values
  ('investimentos', '2026-10_investimentos.sql'),
  ('metas_investimentos', '2026-10_metas_investimentos.sql (corrigida no reparo)'),
  ('pagamentos_fatura', '2026-10_sistema_pagamentos_final.sql'),
  ('subscription_plans', '20261119000001_familia_whatsapp_base.sql'),
  ('whatsapp_usage', '20261119000001_familia_whatsapp_base.sql')
)
select 'tabela ' || t.tabela as item,
       case when to_regclass('public.' || t.tabela) is null then 'FALTA' else 'OK' end as situacao,
       t.migration as detalhe
from tabelas t
union all
select 'coluna ' || c.tabela || '.' || c.coluna,
       case
         when to_regclass('public.' || c.tabela) is null then 'FALTA (tabela)'
         when exists (select 1 from information_schema.columns i
                      where i.table_schema = 'public' and i.table_name = c.tabela and i.column_name = c.coluna)
           then 'OK' else 'FALTA' end,
       c.migration
from colunas c
union all
-- CHECK de frequência das receitas aceita as opções do app?
select 'check receitas.frequencia aceita a_cada_10_dias/dias_especificos',
       case when exists (
         select 1 from pg_constraint
         where conrelid = 'public.receitas'::regclass and contype = 'c'
           and pg_get_constraintdef(oid) ilike '%frequencia%'
           and pg_get_constraintdef(oid) ilike '%dias_especificos%')
       then 'OK' else 'FALTA' end,
       '202612030002_receitas_frequencias_dias_do_mes.sql (NOVA)'
union all
-- RLS ligada nas tabelas financeiras
select 'rls ' || c.relname,
       case when c.relrowsecurity then 'OK' else 'ATENÇÃO: RLS DESLIGADA' end,
       'isolamento entre usuários'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and c.relname in ('perfis','receitas','despesas','cartoes','compras_cartao','faturas_cartao',
                    'pagamentos_fatura','parcelamentos','metas','investimentos','metas_investimentos',
                    'subscription_plans','whatsapp_usage')
union all
-- Permissões de perfis para o papel do app (investigação do PGlite:
-- INSERT em perfis como authenticated foi negado na simulação)
select 'privilégio authenticated ' || p.priv || ' em perfis',
       case when has_table_privilege('authenticated', 'public.perfis', p.priv) then 'CONCEDIDO' else 'NEGADO' end,
       case p.priv
         when 'INSERT' then 'o perfil é criado por trigger no cadastro; NEGADO é aceitável se a trigger existir'
         when 'UPDATE' then 'NEGADO na tabela é esperado: o app usa GRANT UPDATE por coluna'
         else 'leitura do próprio perfil' end
from (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(priv)
union all
select 'trigger de criação de perfil no cadastro',
       case when exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                         join pg_namespace n on n.oid = c.relnamespace
                         where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal)
       then 'OK' else 'ATENÇÃO' end,
       'auth.users precisa de trigger que cria public.perfis'
union all
select 'anon sem escrita em perfis',
       case when has_table_privilege('anon', 'public.perfis', 'INSERT')
              or has_table_privilege('anon', 'public.perfis', 'UPDATE')
              or has_table_privilege('anon', 'public.perfis', 'DELETE')
            then 'ATENÇÃO: anon pode escrever' else 'OK' end,
       'usuário não logado não deve gravar perfis'
order by 2 desc, 1;

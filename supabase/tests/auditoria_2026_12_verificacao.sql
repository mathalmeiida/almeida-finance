-- Verificação (somente leitura) das migrations 202612010002, 202612010003 e 202612010004.
-- Rodar no SQL Editor do projeto DEV depois de aplicar as migrations.
-- Cada linha deve retornar ok = true.

select 'RPCs de pagamento sao SECURITY INVOKER' as checagem,
       bool_and(not p.prosecdef) as ok
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('validar_pagamento_fatura','buscar_resumo_fatura','buscar_historico_pagamentos','estornar_pagamento')

union all
select 'anon NAO executa estornar_pagamento',
       not has_function_privilege('anon', 'public.estornar_pagamento(uuid,text)', 'execute')

union all
select 'anon NAO executa buscar_historico_pagamentos',
       not has_function_privilege('anon', 'public.buscar_historico_pagamentos(uuid,uuid,integer)', 'execute')

union all
select 'authenticated executa validar_pagamento_fatura',
       has_function_privilege('authenticated', 'public.validar_pagamento_fatura(uuid,numeric)', 'execute')

union all
select 'trigger de dono/limite existe em pagamentos_fatura',
       exists (select 1 from pg_trigger
               where tgname = 'af_trg_validar_pagamento_fatura_dono' and not tgisinternal)

union all
select 'RLS ligada em subscription_plans',
       (select relrowsecurity from pg_class where oid = 'public.subscription_plans'::regclass)

union all
select 'anon NAO escreve em subscription_plans',
       not has_table_privilege('anon', 'public.subscription_plans', 'INSERT')
   and not has_table_privilege('anon', 'public.subscription_plans', 'UPDATE')
   and not has_table_privilege('anon', 'public.subscription_plans', 'DELETE')

union all
select 'authenticated NAO escreve em subscription_plans',
       not has_table_privilege('authenticated', 'public.subscription_plans', 'INSERT')
   and not has_table_privilege('authenticated', 'public.subscription_plans', 'UPDATE')
   and not has_table_privilege('authenticated', 'public.subscription_plans', 'DELETE')

union all
select 'validar_insert_perfil forca plano free para usuario logado',
       pg_get_functiondef('public.validar_insert_perfil()'::regprocedure) like '%auth.uid() IS NOT NULL%'

union all
select 'trigger bloqueia DELETE de pagamento ativo',
       exists (select 1 from pg_trigger
               where tgname = 'af_trg_bloquear_exclusao_pagamento_fatura' and not tgisinternal)

union all
select 'anon NAO executa RPCs de movimentacao de investimento',
       not has_function_privilege('anon', 'public.registrar_movimentacao_investimento(uuid,text,numeric,date,text)', 'execute')
   and not has_function_privilege('anon', 'public.excluir_movimentacao_investimento(uuid)', 'execute')

union all
select 'cliente NAO escreve em whatsapp_usage',
       not has_table_privilege('authenticated', 'public.whatsapp_usage', 'INSERT')
   and not has_table_privilege('authenticated', 'public.whatsapp_usage', 'UPDATE')
   and not has_table_privilege('authenticated', 'public.whatsapp_usage', 'DELETE')

union all
select 'policy de escrita de whatsapp_usage removida',
       not exists (select 1 from pg_policies
                   where schemaname = 'public' and tablename = 'whatsapp_usage' and policyname = 'Sistema atualiza uso');

-- ALMEIDA CONSULTORIA — leitura de investimentos pelo consultor autorizado (C1).
-- O consultor com acesso autorizado (consultor_autorizado) já lê receitas, despesas,
-- cartões e metas do cliente (202611280001). Faltavam investimentos, movimentações e
-- vínculos meta↔investimento: no modo consultoria o patrimônio e o progresso do plano
-- apareciam zerados. Somente SELECT; nenhum privilégio de escrita. Idempotente.
-- Rollback: supabase/rollback/202612070103_rollback_af_consultoria_leitura_investimentos.sql
BEGIN;

DO $$ BEGIN
  IF to_regprocedure('public.consultor_autorizado(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Pré-requisito ausente: public.consultor_autorizado(uuid) (202611280001)';
  END IF;
END $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['investimentos','investimentos_movimentacoes','metas_investimentos'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'Tabela % ausente: policy não criada', t;
      CONTINUE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                   WHERE n.nspname = 'public' AND c.relname = t AND c.relrowsecurity) THEN
      RAISE EXCEPTION 'RLS não ativa na tabela %', t;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS af_pro_leitura_autorizada ON public.%I', t);
    EXECUTE format('CREATE POLICY af_pro_leitura_autorizada ON public.%I FOR SELECT TO authenticated USING (public.consultor_autorizado(usuario_id))', t);
  END LOOP;
END $$;

COMMIT;
NOTIFY pgrst, 'reload schema';

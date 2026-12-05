-- Rollback NÃO destrutivo de 202612070106: desliga o pagamento de fatura sem apagar dados.
-- Mantém a tabela pagamentos_fatura, as colunas novas de faturas_cartao e as despesas
-- já geradas. Remove gatilhos e o acesso do app (o front volta a só registrar o erro de
-- leitura, como antes). Reativar: reaplicar 202612070106. Idempotente.
BEGIN;
DO $$ BEGIN
  IF to_regclass('public.pagamentos_fatura') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trigger_atualizar_fatura ON public.pagamentos_fatura;
    DROP TRIGGER IF EXISTS af_trg_validar_pagamento_fatura_dono ON public.pagamentos_fatura;
    DROP TRIGGER IF EXISTS af_trg_bloquear_exclusao_pagamento_fatura ON public.pagamentos_fatura;
    REVOKE ALL ON public.pagamentos_fatura FROM anon, authenticated;
  END IF;
END $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname IN ('validar_pagamento_fatura','buscar_resumo_fatura','buscar_historico_pagamentos','estornar_pagamento') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';

-- Rollback não destrutivo de 202612070103: remove só as policies de leitura do consultor.
-- Nenhum dado é alterado. Idempotente.
BEGIN;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['investimentos','investimentos_movimentacoes','metas_investimentos'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS af_pro_leitura_autorizada ON public.%I', t);
    END IF;
  END LOOP;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';

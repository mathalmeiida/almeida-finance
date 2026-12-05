-- Rollback de 202612070002_af_empresa_v4.sql (somente DEV). Idempotente.
-- Remove regras, funções e acessos da v4 e MANTÉM os dados já gravados
-- (contatos, orçamentos, cobranças, fechamentos, documentos e vínculos de
-- pró-labore). A v3 e a v2 continuam funcionando.
BEGIN;
DROP TRIGGER IF EXISTS af_emp_lanc_fechamento ON public.af_empresa_lancamentos;
DROP TRIGGER IF EXISTS af_emp_lanc_contato_ck ON public.af_empresa_lancamentos;
DROP TRIGGER IF EXISTS af_emp_mov_fechamento ON public.af_empresa_movimentos;
DROP TRIGGER IF EXISTS af_emp_prolab_estorno ON public.af_empresa_movimentos;
DROP FUNCTION IF EXISTS public.af_empresa_converter_orcamento(uuid, date, integer, text);
DROP FUNCTION IF EXISTS public.af_empresa_fechar_mes(uuid, date, jsonb);
DROP FUNCTION IF EXISTS public.af_empresa_reabrir_mes(uuid, date, text);
DROP FUNCTION IF EXISTS public.af_empresa_prolabore_para_pessoal(uuid);
DROP FUNCTION IF EXISTS public.af_push_empresa_reservar();
DROP POLICY IF EXISTS af_emp_docs_leitura ON storage.objects;
DROP POLICY IF EXISTS af_emp_docs_envio ON storage.objects;
DROP POLICY IF EXISTS af_emp_docs_exclusao ON storage.objects;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['af_empresa_contatos', 'af_empresa_orcamentos', 'af_empresa_cobrancas', 'af_empresa_fechamentos', 'af_empresa_documentos', 'af_empresa_prolabore_pessoal', 'af_empresa_notif_pref'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', t);
    END IF;
  END LOOP;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'af_empresa_lancamentos' AND column_name = 'contato_id') THEN
    REVOKE INSERT (contato_id), UPDATE (contato_id) ON public.af_empresa_lancamentos FROM authenticated;
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;

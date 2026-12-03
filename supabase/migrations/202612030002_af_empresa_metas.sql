-- Almeida Empresas — metas empresariais. Isolamento por empresa via
-- af_empresa_fin_papel (mesma regra do financeiro empresarial).
-- Leitura: todos os papéis; escrita: titular, admin e gestor. Idempotente.
BEGIN;
CREATE TABLE IF NOT EXISTS public.af_empresa_metas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 80),
  tipo text NOT NULL DEFAULT 'reserva' CHECK (tipo IN ('faturamento', 'reserva', 'reducao_custos', 'outro')),
  valor_alvo_centavos bigint NOT NULL CHECK (valor_alvo_centavos > 0 AND valor_alvo_centavos <= 100000000000),
  valor_atual_centavos bigint NOT NULL DEFAULT 0 CHECK (valor_atual_centavos >= 0 AND valor_atual_centavos <= 100000000000),
  prazo date,
  criado_por uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_empresa_metas_emp_idx ON public.af_empresa_metas (empresa_id);
ALTER TABLE public.af_empresa_metas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_metas FROM anon, authenticated;
GRANT SELECT, DELETE ON public.af_empresa_metas TO authenticated;
GRANT INSERT (empresa_id, nome, tipo, valor_alvo_centavos, valor_atual_centavos, prazo) ON public.af_empresa_metas TO authenticated;
GRANT UPDATE (nome, tipo, valor_alvo_centavos, valor_atual_centavos, prazo) ON public.af_empresa_metas TO authenticated;
GRANT ALL ON public.af_empresa_metas TO service_role;
DROP POLICY IF EXISTS af_emp_metas_leitura ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_leitura ON public.af_empresa_metas FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_metas_insercao ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_insercao ON public.af_empresa_metas FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_metas_edicao ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_edicao ON public.af_empresa_metas FOR UPDATE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'))
  WITH CHECK (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_metas_exclusao ON public.af_empresa_metas;
CREATE POLICY af_emp_metas_exclusao ON public.af_empresa_metas FOR DELETE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin'));
NOTIFY pgrst, 'reload schema';
COMMIT;

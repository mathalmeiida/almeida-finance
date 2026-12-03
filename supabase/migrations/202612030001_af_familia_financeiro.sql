-- Almeida Família — financeiro compartilhado do grupo (receitas, despesas,
-- contas a pagar/receber, cartões, parcelamentos e investimentos).
-- Isolamento: somente integrantes ATIVOS do grupo (af_familia_papel) leem.
-- Nada aqui toca as tabelas pessoais (receitas/despesas/perfis.saldo_base).
-- Idempotente. Aplicar primeiro no DEV.
BEGIN;

ALTER TABLE public.family_groups
  ADD COLUMN IF NOT EXISTS saldo_inicial_centavos bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS saldo_inicial_data date,
  ADD COLUMN IF NOT EXISTS reserva_percentual integer NOT NULL DEFAULT 20;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_fam_reserva_ck') THEN
    ALTER TABLE public.family_groups ADD CONSTRAINT af_fam_reserva_ck CHECK (reserva_percentual BETWEEN 0 AND 100);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.af_familia_lancamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  descricao text NOT NULL CHECK (length(trim(descricao)) BETWEEN 1 AND 160),
  valor_centavos integer NOT NULL CHECK (valor_centavos > 0),
  data date NOT NULL,
  categoria text NOT NULL DEFAULT 'outros' CHECK (length(trim(categoria)) BETWEEN 1 AND 40),
  situacao text NOT NULL DEFAULT 'realizado' CHECK (situacao IN ('realizado', 'previsto')),
  vencimento date,
  valor_realizado_centavos integer NOT NULL DEFAULT 0,
  cartao text CHECK (cartao IS NULL OR length(trim(cartao)) BETWEEN 1 AND 60),
  parcelamento_id uuid,
  parcela smallint,
  parcelas smallint,
  responsavel_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_por uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz,
  CONSTRAINT af_fam_lanc_venc_ck CHECK (situacao = 'realizado' OR vencimento IS NOT NULL),
  CONSTRAINT af_fam_lanc_realizado_ck CHECK (valor_realizado_centavos = 0),
  CONSTRAINT af_fam_lanc_parcela_ck CHECK ((parcela IS NULL AND parcelas IS NULL) OR (parcela BETWEEN 1 AND parcelas AND parcelas BETWEEN 2 AND 48))
);
CREATE INDEX IF NOT EXISTS af_fam_lanc_grupo_idx ON public.af_familia_lancamentos (group_id, data DESC);
CREATE INDEX IF NOT EXISTS af_fam_lanc_abertos_idx ON public.af_familia_lancamentos (group_id, vencimento) WHERE situacao = 'previsto';

ALTER TABLE public.af_familia_lancamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_lancamentos FROM anon, authenticated;
GRANT SELECT, DELETE ON public.af_familia_lancamentos TO authenticated;
GRANT INSERT (group_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento, cartao, parcelamento_id, parcela, parcelas, responsavel_id) ON public.af_familia_lancamentos TO authenticated;
GRANT UPDATE (tipo, descricao, valor_centavos, data, categoria, situacao, vencimento, cartao, responsavel_id) ON public.af_familia_lancamentos TO authenticated;
GRANT ALL ON public.af_familia_lancamentos TO service_role;

DROP POLICY IF EXISTS af_fam_lanc_leitura ON public.af_familia_lancamentos;
CREATE POLICY af_fam_lanc_leitura ON public.af_familia_lancamentos FOR SELECT TO authenticated
  USING (public.af_familia_papel(group_id) IS NOT NULL);
DROP POLICY IF EXISTS af_fam_lanc_insercao ON public.af_familia_lancamentos;
CREATE POLICY af_fam_lanc_insercao ON public.af_familia_lancamentos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_familia_papel(group_id) IS NOT NULL);
-- Administrador do grupo altera qualquer lançamento; integrante altera os próprios.
DROP POLICY IF EXISTS af_fam_lanc_edicao ON public.af_familia_lancamentos;
CREATE POLICY af_fam_lanc_edicao ON public.af_familia_lancamentos FOR UPDATE TO authenticated
  USING (public.af_familia_papel(group_id) = 'admin' OR (criado_por = auth.uid() AND public.af_familia_papel(group_id) IS NOT NULL))
  WITH CHECK (public.af_familia_papel(group_id) = 'admin' OR (criado_por = auth.uid() AND public.af_familia_papel(group_id) IS NOT NULL));
DROP POLICY IF EXISTS af_fam_lanc_exclusao ON public.af_familia_lancamentos;
CREATE POLICY af_fam_lanc_exclusao ON public.af_familia_lancamentos FOR DELETE TO authenticated
  USING (public.af_familia_papel(group_id) = 'admin' OR (criado_por = auth.uid() AND public.af_familia_papel(group_id) IS NOT NULL));

-- Responsável precisa ser integrante ativo do mesmo grupo; carimba a edição.
CREATE OR REPLACE FUNCTION public.af_fam_lanc_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id; NEW.group_id := OLD.group_id; NEW.criado_por := OLD.criado_por; NEW.criado_em := OLD.criado_em;
    NEW.parcelamento_id := OLD.parcelamento_id; NEW.parcela := OLD.parcela; NEW.parcelas := OLD.parcelas;
    NEW.atualizado_em := now();
  END IF;
  IF NEW.responsavel_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.family_members m WHERE m.group_id = NEW.group_id AND m.user_id = NEW.responsavel_id AND m.ativo
  ) THEN
    RAISE EXCEPTION 'Responsável não pertence ao grupo' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.af_fam_lanc_guarda() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_fam_lanc_guarda ON public.af_familia_lancamentos;
CREATE TRIGGER af_fam_lanc_guarda BEFORE INSERT OR UPDATE ON public.af_familia_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_fam_lanc_guarda();

-- Configuração financeira do grupo (saldo inicial e reserva).
CREATE OR REPLACE FUNCTION public.af_familia_fin_config(p_group uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object('saldo_inicial_centavos', g.saldo_inicial_centavos, 'saldo_inicial_data', g.saldo_inicial_data, 'reserva_percentual', g.reserva_percentual, 'papel', public.af_familia_papel(p_group))
    INTO r FROM public.family_groups g WHERE g.id = p_group AND g.ativo;
  IF r IS NULL THEN RAISE EXCEPTION 'Grupo não encontrado' USING ERRCODE = 'P0002'; END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_fin_config(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_fin_config(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_fin_definir(p_group uuid, p_saldo_centavos bigint, p_data date, p_reserva integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Somente o administrador do grupo pode alterar' USING ERRCODE = '42501'; END IF;
  IF p_saldo_centavos IS NULL OR abs(p_saldo_centavos) > 100000000000 OR p_data IS NULL OR p_reserva IS NULL OR p_reserva NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Valores inválidos' USING ERRCODE = '22023'; END IF;
  UPDATE public.family_groups SET saldo_inicial_centavos = p_saldo_centavos, saldo_inicial_data = p_data, reserva_percentual = p_reserva WHERE id = p_group AND ativo;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_fin_definir(uuid, bigint, date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_fin_definir(uuid, bigint, date, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

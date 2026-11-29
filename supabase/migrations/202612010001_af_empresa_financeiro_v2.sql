-- ============================================================
-- Almeida Empresas — financeiro v2
-- Edição e exclusão auditadas, contas a pagar e receber, pagamentos parciais,
-- categorias personalizadas, saldo inicial e histórico de movimentações.
-- Aplicar SOMENTE no DEV (gxfcfpdwyjqcrfssxgbi) até a validação completa.
-- Idempotente. Lançamentos existentes ficam como 'realizado', categoria 'outros'.
-- Depende de: 202611280002_af_acessos_empresas.sql e
--             2026-11_af_convites_financeiro_empresa.sql
-- ============================================================
BEGIN;

ALTER TABLE public.af_empresas
  ADD COLUMN IF NOT EXISTS saldo_inicial_centavos bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS saldo_inicial_data date;

ALTER TABLE public.af_empresa_lancamentos
  ADD COLUMN IF NOT EXISTS categoria text NOT NULL DEFAULT 'outros',
  ADD COLUMN IF NOT EXISTS situacao text NOT NULL DEFAULT 'realizado',
  ADD COLUMN IF NOT EXISTS vencimento date,
  ADD COLUMN IF NOT EXISTS valor_realizado_centavos integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS atualizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS atualizado_em timestamptz,
  ADD COLUMN IF NOT EXISTS excluido_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS excluido_em timestamptz;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_lanc_situacao_ck') THEN
    ALTER TABLE public.af_empresa_lancamentos ADD CONSTRAINT af_emp_lanc_situacao_ck CHECK (situacao IN ('realizado', 'previsto'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_lanc_categoria_ck') THEN
    ALTER TABLE public.af_empresa_lancamentos ADD CONSTRAINT af_emp_lanc_categoria_ck CHECK (length(trim(categoria)) BETWEEN 1 AND 40);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_lanc_realizado_ck') THEN
    ALTER TABLE public.af_empresa_lancamentos ADD CONSTRAINT af_emp_lanc_realizado_ck CHECK (valor_realizado_centavos >= 0 AND valor_realizado_centavos <= valor_centavos);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_lanc_vencimento_ck') THEN
    ALTER TABLE public.af_empresa_lancamentos ADD CONSTRAINT af_emp_lanc_vencimento_ck CHECK (situacao = 'realizado' OR vencimento IS NOT NULL);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS af_emp_lanc_empresa_venc ON public.af_empresa_lancamentos(empresa_id, vencimento) WHERE excluido_em IS NULL;

-- Auditoria: lida apenas pela função af_empresa_historico.
CREATE TABLE IF NOT EXISTS public.af_empresa_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  lancamento_id uuid REFERENCES public.af_empresa_lancamentos(id) ON DELETE SET NULL,
  acao text NOT NULL CHECK (acao IN ('criou', 'editou', 'excluiu', 'pagamento')),
  usuario_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  antes jsonb,
  depois jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_emp_aud_empresa ON public.af_empresa_auditoria(empresa_id, criado_em DESC);
ALTER TABLE public.af_empresa_auditoria ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_auditoria FROM PUBLIC, anon, authenticated;

-- Categorias personalizadas por empresa.
CREATE TABLE IF NOT EXISTS public.af_empresa_categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 40),
  tipo text NOT NULL DEFAULT 'ambos' CHECK (tipo IN ('receita', 'despesa', 'ambos')),
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS af_emp_cat_unica ON public.af_empresa_categorias(empresa_id, lower(trim(nome)));
ALTER TABLE public.af_empresa_categorias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_categorias FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_empresa_categorias TO authenticated;
GRANT INSERT (empresa_id, nome, tipo) ON public.af_empresa_categorias TO authenticated;
DROP POLICY IF EXISTS af_emp_cat_leitura ON public.af_empresa_categorias;
CREATE POLICY af_emp_cat_leitura ON public.af_empresa_categorias FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_cat_insercao ON public.af_empresa_categorias;
CREATE POLICY af_emp_cat_insercao ON public.af_empresa_categorias FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_cat_exclusao ON public.af_empresa_categorias;
CREATE POLICY af_emp_cat_exclusao ON public.af_empresa_categorias FOR DELETE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin'));

-- Pagamentos e recebimentos parciais (imutáveis, viram histórico).
CREATE TABLE IF NOT EXISTS public.af_empresa_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lancamento_id uuid NOT NULL REFERENCES public.af_empresa_lancamentos(id) ON DELETE CASCADE,
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  valor_centavos integer NOT NULL CHECK (valor_centavos > 0),
  data date NOT NULL,
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_emp_mov_lanc ON public.af_empresa_movimentos(lancamento_id);
CREATE INDEX IF NOT EXISTS af_emp_mov_empresa ON public.af_empresa_movimentos(empresa_id, data);
ALTER TABLE public.af_empresa_movimentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_movimentos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.af_empresa_movimentos TO authenticated;
GRANT INSERT (lancamento_id, valor_centavos, data) ON public.af_empresa_movimentos TO authenticated;
DROP POLICY IF EXISTS af_emp_mov_leitura ON public.af_empresa_movimentos;
CREATE POLICY af_emp_mov_leitura ON public.af_empresa_movimentos FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_mov_insercao ON public.af_empresa_movimentos;
CREATE POLICY af_emp_mov_insercao ON public.af_empresa_movimentos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));

-- Lançamentos: excluídos somem da leitura; titular, admin e gestor editam.
GRANT INSERT (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento) ON public.af_empresa_lancamentos TO authenticated;
GRANT UPDATE (tipo, descricao, valor_centavos, data, categoria, situacao, vencimento) ON public.af_empresa_lancamentos TO authenticated;
DROP POLICY IF EXISTS af_empresa_fin_leitura ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_leitura ON public.af_empresa_lancamentos FOR SELECT TO authenticated
  USING (excluido_em IS NULL AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_empresa_fin_edicao ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_edicao ON public.af_empresa_lancamentos FOR UPDATE TO authenticated
  USING (excluido_em IS NULL AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'))
  WITH CHECK (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));

-- Trava de edição (executa com o papel de quem chama). Pagamentos e exclusão
-- só mudam pelas funções do servidor, que rodam com outro papel.
CREATE OR REPLACE FUNCTION public.af_emp_lanc_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Lançamento excluído não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  NEW.id := OLD.id;
  NEW.empresa_id := OLD.empresa_id;
  NEW.criado_por := OLD.criado_por;
  NEW.criado_em := OLD.criado_em;
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.valor_realizado_centavos := OLD.valor_realizado_centavos;
    NEW.excluido_em := OLD.excluido_em;
    NEW.excluido_por := OLD.excluido_por;
    IF NEW.valor_centavos < OLD.valor_realizado_centavos THEN
      RAISE EXCEPTION 'O valor não pode ficar abaixo do que já foi pago ou recebido' USING ERRCODE = '22023';
    END IF;
    IF OLD.valor_realizado_centavos > 0 AND (NEW.situacao <> OLD.situacao OR NEW.tipo <> OLD.tipo) THEN
      RAISE EXCEPTION 'Conta com pagamentos registrados: registre o restante como pagamento para quitar' USING ERRCODE = '22023';
    END IF;
    NEW.atualizado_por := auth.uid();
    NEW.atualizado_em := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_lanc_guarda ON public.af_empresa_lancamentos;
CREATE TRIGGER af_emp_lanc_guarda BEFORE UPDATE ON public.af_empresa_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_lanc_guarda();

-- Auditoria de criação, edição e exclusão (quem e quando).
CREATE OR REPLACE FUNCTION public.af_emp_lanc_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_acao text;
  v_ignorar text[] := ARRAY['valor_realizado_centavos', 'atualizado_por', 'atualizado_em'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_acao := 'criou';
  ELSIF NEW.excluido_em IS NOT NULL AND OLD.excluido_em IS NULL THEN
    v_acao := 'excluiu';
  ELSIF (to_jsonb(NEW) - v_ignorar) IS DISTINCT FROM (to_jsonb(OLD) - v_ignorar) THEN
    v_acao := 'editou';
  ELSE
    RETURN NULL;
  END IF;
  INSERT INTO public.af_empresa_auditoria (empresa_id, lancamento_id, acao, usuario_id, antes, depois)
  VALUES (NEW.empresa_id, NEW.id, v_acao, auth.uid(), CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS af_emp_lanc_auditar ON public.af_empresa_lancamentos;
CREATE TRIGGER af_emp_lanc_auditar AFTER INSERT OR UPDATE ON public.af_empresa_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_lanc_auditar();

-- Pagamento parcial: trava a conta (FOR UPDATE) para impedir pagar além do saldo.
CREATE OR REPLACE FUNCTION public.af_emp_mov_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l record;
  v_papel text;
BEGIN
  SELECT id, empresa_id, situacao, valor_centavos, valor_realizado_centavos, excluido_em INTO l
    FROM public.af_empresa_lancamentos WHERE id = NEW.lancamento_id FOR UPDATE;
  IF NOT FOUND OR l.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  v_papel := public.af_empresa_papel_interno(l.empresa_id);
  IF v_papel IS NULL OR v_papel NOT IN ('titular', 'admin', 'gestor') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF l.situacao <> 'previsto' THEN
    RAISE EXCEPTION 'Somente contas a pagar ou receber aceitam pagamentos parciais' USING ERRCODE = '22023';
  END IF;
  IF NEW.valor_centavos > l.valor_centavos - l.valor_realizado_centavos THEN
    RAISE EXCEPTION 'Valor maior que o saldo em aberto' USING ERRCODE = '22023';
  END IF;
  NEW.empresa_id := l.empresa_id;
  NEW.criado_por := auth.uid();
  NEW.criado_em := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_mov_validar ON public.af_empresa_movimentos;
CREATE TRIGGER af_emp_mov_validar BEFORE INSERT ON public.af_empresa_movimentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_mov_validar();

CREATE OR REPLACE FUNCTION public.af_emp_mov_aplicar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.af_empresa_lancamentos
     SET valor_realizado_centavos = valor_realizado_centavos + NEW.valor_centavos
   WHERE id = NEW.lancamento_id;
  INSERT INTO public.af_empresa_auditoria (empresa_id, lancamento_id, acao, usuario_id, depois)
  VALUES (NEW.empresa_id, NEW.lancamento_id, 'pagamento', auth.uid(), jsonb_build_object('valor_centavos', NEW.valor_centavos, 'data', NEW.data));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS af_emp_mov_aplicar ON public.af_empresa_movimentos;
CREATE TRIGGER af_emp_mov_aplicar AFTER INSERT ON public.af_empresa_movimentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_mov_aplicar();

-- Exclusão lógica: o lançamento some das telas e permanece na auditoria.
CREATE OR REPLACE FUNCTION public.af_empresa_excluir_lancamento(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l record;
  v_papel text;
BEGIN
  SELECT id, empresa_id INTO l FROM public.af_empresa_lancamentos WHERE id = p_id AND excluido_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  v_papel := public.af_empresa_papel_interno(l.empresa_id);
  IF v_papel IS NULL OR v_papel NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Somente titular ou administrador exclui lançamentos' USING ERRCODE = '42501';
  END IF;
  UPDATE public.af_empresa_lancamentos SET excluido_em = now(), excluido_por = auth.uid() WHERE id = p_id;
END $$;

-- Configuração lida por qualquer participante ativo da empresa.
CREATE OR REPLACE FUNCTION public.af_empresa_fin_config(p_empresa uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_papel text := public.af_empresa_papel_interno(p_empresa);
  e record;
BEGIN
  IF v_papel IS NULL THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  SELECT saldo_inicial_centavos, saldo_inicial_data INTO e FROM public.af_empresas WHERE id = p_empresa;
  RETURN jsonb_build_object('papel', v_papel, 'saldo_inicial_centavos', e.saldo_inicial_centavos, 'saldo_inicial_data', e.saldo_inicial_data);
END $$;

CREATE OR REPLACE FUNCTION public.af_empresa_definir_saldo_inicial(p_empresa uuid, p_valor bigint, p_data date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF p_valor IS NULL OR abs(p_valor) > 99999999999 THEN
    RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023';
  END IF;
  UPDATE public.af_empresas SET saldo_inicial_centavos = p_valor, saldo_inicial_data = p_data WHERE id = p_empresa AND ativo;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'editou', auth.uid(), jsonb_build_object('descricao', 'Saldo inicial', 'valor_centavos', p_valor, 'data', p_data));
END $$;

-- Histórico com o nome de quem criou, editou, excluiu ou pagou.
CREATE OR REPLACE FUNCTION public.af_empresa_historico(p_empresa uuid, p_limite integer DEFAULT 100)
RETURNS TABLE (id uuid, lancamento_id uuid, acao text, usuario_nome text, descricao text, valor_centavos bigint, criado_em timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin', 'gestor') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.lancamento_id, a.acao,
         coalesce(nullif(trim(p.nome), ''), 'Usuário')::text,
         coalesce(a.depois->>'descricao', a.antes->>'descricao', l.descricao)::text,
         coalesce((a.depois->>'valor_centavos')::bigint, (a.antes->>'valor_centavos')::bigint),
         a.criado_em
    FROM public.af_empresa_auditoria a
    LEFT JOIN public.perfis p ON p.id = a.usuario_id
    LEFT JOIN public.af_empresa_lancamentos l ON l.id = a.lancamento_id
   WHERE a.empresa_id = p_empresa
   ORDER BY a.criado_em DESC
   LIMIT least(greatest(coalesce(p_limite, 100), 1), 500);
END $$;

REVOKE ALL ON FUNCTION public.af_emp_lanc_guarda(), public.af_emp_lanc_auditar(), public.af_emp_mov_validar(), public.af_emp_mov_aplicar() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.af_empresa_excluir_lancamento(uuid), public.af_empresa_fin_config(uuid), public.af_empresa_definir_saldo_inicial(uuid, bigint, date), public.af_empresa_historico(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_empresa_excluir_lancamento(uuid), public.af_empresa_fin_config(uuid), public.af_empresa_definir_saldo_inicial(uuid, bigint, date), public.af_empresa_historico(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- ============================================================
-- ROLLBACK (somente DEV; preserva os lançamentos):
-- DROP TRIGGER IF EXISTS af_emp_mov_aplicar ON public.af_empresa_movimentos;
-- DROP TRIGGER IF EXISTS af_emp_mov_validar ON public.af_empresa_movimentos;
-- DROP TRIGGER IF EXISTS af_emp_lanc_auditar ON public.af_empresa_lancamentos;
-- DROP TRIGGER IF EXISTS af_emp_lanc_guarda ON public.af_empresa_lancamentos;
-- REVOKE UPDATE ON public.af_empresa_lancamentos FROM authenticated;
-- ============================================================

-- ============================================================
-- Almeida Empresas — v4 (gestão comercial e contábil)
-- 1. Clientes e fornecedores (af_empresa_contatos) + vínculo no lançamento.
-- 2. Orçamentos comerciais com itens, numeração por empresa e conversão
--    atômica em conta(s) a receber (sem duplicar).
-- 3. Registro de cobranças de contas a receber.
-- 4. Fechamento mensal: mês fechado não aceita lançamento, pagamento ou
--    estorno com data nele; reabertura só pelo titular.
-- 5. Central de documentos (bucket privado + metadados por empresa).
-- 6. Pró-labore → Almeida Pessoal pelo servidor: uma receita por pagamento,
--    removida automaticamente se o pagamento for estornado.
-- 7. Preferências e reserva das notificações push empresariais.
-- Depende de: 202612010001 (v2), 202612020001 (estornos), 202612070001 (v3).
-- Aplicar SOMENTE no DEV após coordenação. Idempotente.
-- Rollback: supabase/rollback/202612070002_rollback_af_empresa_v4.sql
-- ============================================================
BEGIN;

-- ---------------------------------------------------------------- auditoria
ALTER TABLE public.af_empresa_auditoria DROP CONSTRAINT IF EXISTS af_empresa_auditoria_acao_check;
ALTER TABLE public.af_empresa_auditoria ADD CONSTRAINT af_empresa_auditoria_acao_check
  CHECK (acao IN ('criou', 'editou', 'excluiu', 'pagamento', 'estorno', 'fechamento', 'reabertura', 'conversao'));

-- ---------------------------------------------------------------- 1. contatos
CREATE TABLE IF NOT EXISTS public.af_empresa_contatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 80),
  tipo text NOT NULL DEFAULT 'cliente' CHECK (tipo IN ('cliente', 'fornecedor', 'ambos')),
  documento text CHECK (documento IS NULL OR documento ~ '^([0-9]{11}|[0-9]{14})$'),
  email text CHECK (email IS NULL OR (length(email) <= 254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  telefone text CHECK (telefone IS NULL OR telefone ~ '^[0-9]{10,13}$'),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 300),
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS af_emp_contato_nome ON public.af_empresa_contatos(empresa_id, lower(trim(nome)));
CREATE UNIQUE INDEX IF NOT EXISTS af_emp_contato_doc ON public.af_empresa_contatos(empresa_id, documento) WHERE documento IS NOT NULL;

CREATE OR REPLACE FUNCTION public.af_emp_contato_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.nome := trim(NEW.nome);
  NEW.documento := nullif(regexp_replace(coalesce(NEW.documento, ''), '[^0-9]', '', 'g'), '');
  NEW.telefone := nullif(regexp_replace(coalesce(NEW.telefone, ''), '[^0-9]', '', 'g'), '');
  NEW.email := nullif(lower(trim(coalesce(NEW.email, ''))), '');
  NEW.observacao := nullif(trim(coalesce(NEW.observacao, '')), '');
  IF TG_OP = 'UPDATE' THEN
    NEW.id := OLD.id; NEW.empresa_id := OLD.empresa_id; NEW.criado_por := OLD.criado_por; NEW.criado_em := OLD.criado_em;
    NEW.atualizado_em := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_contato_guarda ON public.af_empresa_contatos;
CREATE TRIGGER af_emp_contato_guarda BEFORE INSERT OR UPDATE ON public.af_empresa_contatos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_contato_guarda();

ALTER TABLE public.af_empresa_contatos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_contatos FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_empresa_contatos TO authenticated;
GRANT INSERT (empresa_id, nome, tipo, documento, email, telefone, observacao) ON public.af_empresa_contatos TO authenticated;
GRANT UPDATE (nome, tipo, documento, email, telefone, observacao, ativo) ON public.af_empresa_contatos TO authenticated;
DROP POLICY IF EXISTS af_emp_contato_leitura ON public.af_empresa_contatos;
CREATE POLICY af_emp_contato_leitura ON public.af_empresa_contatos FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_contato_insercao ON public.af_empresa_contatos;
CREATE POLICY af_emp_contato_insercao ON public.af_empresa_contatos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_contato_edicao ON public.af_empresa_contatos;
CREATE POLICY af_emp_contato_edicao ON public.af_empresa_contatos FOR UPDATE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'))
  WITH CHECK (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_contato_exclusao ON public.af_empresa_contatos;
CREATE POLICY af_emp_contato_exclusao ON public.af_empresa_contatos FOR DELETE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin'));

-- Vínculo opcional do lançamento com o contato da MESMA empresa.
ALTER TABLE public.af_empresa_lancamentos
  ADD COLUMN IF NOT EXISTS contato_id uuid REFERENCES public.af_empresa_contatos(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS af_emp_lanc_contato ON public.af_empresa_lancamentos(contato_id) WHERE contato_id IS NOT NULL;
GRANT INSERT (contato_id) ON public.af_empresa_lancamentos TO authenticated;
GRANT UPDATE (contato_id) ON public.af_empresa_lancamentos TO authenticated;
CREATE OR REPLACE FUNCTION public.af_emp_lanc_contato_ck() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.contato_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.af_empresa_contatos c WHERE c.id = NEW.contato_id AND c.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'Cliente ou fornecedor não pertence a esta empresa' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_lanc_contato_ck ON public.af_empresa_lancamentos;
CREATE TRIGGER af_emp_lanc_contato_ck BEFORE INSERT OR UPDATE OF contato_id ON public.af_empresa_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_lanc_contato_ck();

-- ---------------------------------------------------------------- 2. orçamentos
CREATE TABLE IF NOT EXISTS public.af_empresa_orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  numero integer NOT NULL DEFAULT 0,
  contato_id uuid REFERENCES public.af_empresa_contatos(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL CHECK (length(trim(cliente_nome)) BETWEEN 1 AND 80),
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 120),
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  desconto_centavos bigint NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
  total_centavos bigint NOT NULL DEFAULT 0 CHECK (total_centavos >= 0 AND total_centavos <= 2147483647),
  validade date,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'enviado', 'aprovado', 'recusado', 'convertido')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 500),
  convertido_em timestamptz,
  serie_id uuid,
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS af_emp_orc_numero ON public.af_empresa_orcamentos(empresa_id, numero);
CREATE INDEX IF NOT EXISTS af_emp_orc_status ON public.af_empresa_orcamentos(empresa_id, status);

-- Valida itens, calcula o total no servidor, numera por empresa e trava o
-- orçamento convertido. Executa com o papel de quem chama (current_user).
CREATE OR REPLACE FUNCTION public.af_emp_orc_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  it jsonb;
  v_total numeric := 0;
  v_cliente boolean := current_user IN ('authenticated', 'anon');
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'convertido' AND v_cliente THEN
      RAISE EXCEPTION 'Orçamento convertido em venda não pode ser alterado' USING ERRCODE = '42501';
    END IF;
    NEW.id := OLD.id; NEW.empresa_id := OLD.empresa_id; NEW.numero := OLD.numero;
    NEW.criado_por := OLD.criado_por; NEW.criado_em := OLD.criado_em;
    NEW.atualizado_em := now();
  END IF;
  IF v_cliente THEN
    IF NEW.status = 'convertido' THEN
      RAISE EXCEPTION 'Use "Converter em venda" para converter o orçamento' USING ERRCODE = '42501';
    END IF;
    NEW.convertido_em := CASE WHEN TG_OP = 'UPDATE' THEN OLD.convertido_em END;
    NEW.serie_id := CASE WHEN TG_OP = 'UPDATE' THEN OLD.serie_id END;
  END IF;
  IF jsonb_typeof(NEW.itens) <> 'array' OR jsonb_array_length(NEW.itens) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Informe de 1 a 50 itens' USING ERRCODE = '22023';
  END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(NEW.itens) LOOP
    IF jsonb_typeof(it) <> 'object'
       OR length(trim(coalesce(it->>'descricao', ''))) NOT BETWEEN 1 AND 120
       OR coalesce(it->>'quantidade', '') !~ '^[0-9]+(\.[0-9]{1,3})?$'
       OR (it->>'quantidade')::numeric <= 0 OR (it->>'quantidade')::numeric > 100000
       OR coalesce(it->>'valor_unit_centavos', '') !~ '^[0-9]{1,10}$' THEN
      RAISE EXCEPTION 'Item do orçamento inválido' USING ERRCODE = '22023';
    END IF;
    v_total := v_total + round((it->>'quantidade')::numeric * (it->>'valor_unit_centavos')::bigint);
  END LOOP;
  IF NEW.desconto_centavos > v_total THEN
    RAISE EXCEPTION 'O desconto não pode ser maior que o total' USING ERRCODE = '22023';
  END IF;
  IF v_total - NEW.desconto_centavos > 2147483647 THEN
    RAISE EXCEPTION 'Total do orçamento acima do limite' USING ERRCODE = '22023';
  END IF;
  NEW.total_centavos := v_total - NEW.desconto_centavos;
  NEW.cliente_nome := trim(NEW.cliente_nome);
  NEW.titulo := trim(NEW.titulo);
  IF NEW.contato_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.af_empresa_contatos c WHERE c.id = NEW.contato_id AND c.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'Cliente não pertence a esta empresa' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    -- Numeração sequencial sem corrida: trava por empresa na transação.
    PERFORM pg_advisory_xact_lock(hashtext('af_emp_orc:' || NEW.empresa_id::text));
    SELECT coalesce(max(o.numero), 0) + 1 INTO NEW.numero FROM public.af_empresa_orcamentos o WHERE o.empresa_id = NEW.empresa_id;
    NEW.convertido_em := NULL; NEW.serie_id := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_orc_guarda ON public.af_empresa_orcamentos;
CREATE TRIGGER af_emp_orc_guarda BEFORE INSERT OR UPDATE ON public.af_empresa_orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_orc_guarda();

ALTER TABLE public.af_empresa_orcamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_orcamentos FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_empresa_orcamentos TO authenticated;
GRANT INSERT (empresa_id, contato_id, cliente_nome, titulo, itens, desconto_centavos, validade, status, observacao) ON public.af_empresa_orcamentos TO authenticated;
GRANT UPDATE (contato_id, cliente_nome, titulo, itens, desconto_centavos, validade, status, observacao) ON public.af_empresa_orcamentos TO authenticated;
DROP POLICY IF EXISTS af_emp_orc_leitura ON public.af_empresa_orcamentos;
CREATE POLICY af_emp_orc_leitura ON public.af_empresa_orcamentos FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_orc_insercao ON public.af_empresa_orcamentos;
CREATE POLICY af_emp_orc_insercao ON public.af_empresa_orcamentos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_orc_edicao ON public.af_empresa_orcamentos;
CREATE POLICY af_emp_orc_edicao ON public.af_empresa_orcamentos FOR UPDATE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'))
  WITH CHECK (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_orc_exclusao ON public.af_empresa_orcamentos;
CREATE POLICY af_emp_orc_exclusao ON public.af_empresa_orcamentos FOR DELETE TO authenticated
  USING (status <> 'convertido' AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin'));

-- Converte um orçamento APROVADO em conta(s) a receber, uma única vez.
CREATE OR REPLACE FUNCTION public.af_empresa_converter_orcamento(p_id uuid, p_primeiro_vencimento date, p_parcelas integer DEFAULT 1, p_categoria text DEFAULT 'vendas')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  o record;
  v_serie uuid;
  v_base bigint; v_resto bigint;
  v_ultimo integer; v_venc date;
  v_ids uuid[] := '{}';
  v_id uuid;
  i integer;
  v_cat text := trim(coalesce(p_categoria, 'vendas'));
BEGIN
  SELECT * INTO o FROM public.af_empresa_orcamentos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(public.af_empresa_papel_interno(o.empresa_id), '') NOT IN ('titular', 'admin', 'gestor') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF o.status = 'convertido' THEN
    RAISE EXCEPTION 'Este orçamento já foi convertido em venda' USING ERRCODE = '22023';
  END IF;
  IF o.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Marque o orçamento como aprovado antes de converter' USING ERRCODE = '22023';
  END IF;
  IF p_primeiro_vencimento IS NULL OR p_parcelas IS NULL OR p_parcelas < 1 OR p_parcelas > 24 THEN
    RAISE EXCEPTION 'Informe o vencimento e de 1 a 24 parcelas' USING ERRCODE = '22023';
  END IF;
  IF length(v_cat) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Categoria inválida' USING ERRCODE = '22023';
  END IF;
  IF o.total_centavos < p_parcelas THEN
    RAISE EXCEPTION 'Valor insuficiente para essa quantidade de parcelas' USING ERRCODE = '22023';
  END IF;
  v_base := o.total_centavos / p_parcelas;
  v_resto := o.total_centavos - v_base * p_parcelas;
  v_serie := CASE WHEN p_parcelas > 1 THEN gen_random_uuid() END;
  FOR i IN 1..p_parcelas LOOP
    v_ultimo := extract(day FROM (date_trunc('month', p_primeiro_vencimento) + make_interval(months => i) - interval '1 day'))::integer;
    v_venc := (date_trunc('month', p_primeiro_vencimento) + make_interval(months => i - 1))::date + (least(extract(day FROM p_primeiro_vencimento)::integer, v_ultimo) - 1);
    INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento, contraparte, contato_id, serie_id, parcela, parcelas, criado_por)
    VALUES (o.empresa_id, 'receita',
      left('Orçamento nº ' || o.numero || ' • ' || o.titulo, 150) || CASE WHEN p_parcelas > 1 THEN ' (' || i || '/' || p_parcelas || ')' ELSE '' END,
      v_base + CASE WHEN i = 1 THEN v_resto ELSE 0 END, current_date, v_cat, 'previsto', v_venc,
      left(o.cliente_nome, 80), o.contato_id, v_serie, CASE WHEN p_parcelas > 1 THEN i END, CASE WHEN p_parcelas > 1 THEN p_parcelas END, auth.uid())
    RETURNING id INTO v_id;
    v_ids := v_ids || v_id;
  END LOOP;
  UPDATE public.af_empresa_orcamentos SET status = 'convertido', convertido_em = now(), serie_id = coalesce(v_serie, v_ids[1]) WHERE id = p_id;
  INSERT INTO public.af_empresa_auditoria (empresa_id, lancamento_id, acao, usuario_id, depois)
  VALUES (o.empresa_id, v_ids[1], 'conversao', auth.uid(), jsonb_build_object('descricao', 'Orçamento nº ' || o.numero || ' convertido em venda', 'valor_centavos', o.total_centavos, 'parcelas', p_parcelas));
  RETURN jsonb_build_object('lancamentos', to_jsonb(v_ids), 'serie_id', v_serie, 'total_centavos', o.total_centavos);
END $$;

-- ---------------------------------------------------------------- 3. cobranças
CREATE TABLE IF NOT EXISTS public.af_empresa_cobrancas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  lancamento_id uuid NOT NULL REFERENCES public.af_empresa_lancamentos(id) ON DELETE CASCADE,
  canal text NOT NULL CHECK (canal IN ('whatsapp', 'email', 'telefone', 'presencial', 'outro')),
  observacao text CHECK (observacao IS NULL OR length(observacao) <= 300),
  promessa_data date,
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_emp_cob_lanc ON public.af_empresa_cobrancas(lancamento_id, criado_em DESC);
CREATE OR REPLACE FUNCTION public.af_emp_cob_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE l record;
BEGIN
  SELECT empresa_id, tipo, situacao, excluido_em INTO l FROM public.af_empresa_lancamentos WHERE id = NEW.lancamento_id;
  IF NOT FOUND OR l.excluido_em IS NOT NULL OR l.tipo <> 'receita' OR l.situacao <> 'previsto' THEN
    RAISE EXCEPTION 'Cobrança só vale para contas a receber' USING ERRCODE = '22023';
  END IF;
  IF coalesce(public.af_empresa_papel_interno(l.empresa_id), '') NOT IN ('titular', 'admin', 'gestor') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  NEW.empresa_id := l.empresa_id;
  NEW.criado_por := auth.uid();
  NEW.criado_em := now();
  NEW.observacao := nullif(trim(coalesce(NEW.observacao, '')), '');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_cob_guarda ON public.af_empresa_cobrancas;
CREATE TRIGGER af_emp_cob_guarda BEFORE INSERT ON public.af_empresa_cobrancas
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_cob_guarda();
ALTER TABLE public.af_empresa_cobrancas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_cobrancas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.af_empresa_cobrancas TO authenticated;
GRANT INSERT (lancamento_id, canal, observacao, promessa_data) ON public.af_empresa_cobrancas TO authenticated;
DROP POLICY IF EXISTS af_emp_cob_leitura ON public.af_empresa_cobrancas;
CREATE POLICY af_emp_cob_leitura ON public.af_empresa_cobrancas FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_cob_insercao ON public.af_empresa_cobrancas;
CREATE POLICY af_emp_cob_insercao ON public.af_empresa_cobrancas FOR INSERT TO authenticated
  -- empresa_id e criado_por vêm do trigger (BEFORE), avaliado antes desta checagem.
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));

-- ---------------------------------------------------------------- 4. fechamento mensal
CREATE TABLE IF NOT EXISTS public.af_empresa_fechamentos (
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  mes date NOT NULL CHECK (extract(day FROM mes) = 1),
  fechado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  fechado_em timestamptz NOT NULL DEFAULT now(),
  resumo jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (empresa_id, mes)
);
ALTER TABLE public.af_empresa_fechamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_fechamentos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.af_empresa_fechamentos TO authenticated;
DROP POLICY IF EXISTS af_emp_fech_leitura ON public.af_empresa_fechamentos;
CREATE POLICY af_emp_fech_leitura ON public.af_empresa_fechamentos FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));

CREATE OR REPLACE FUNCTION public.af_emp_mes_fechado(p_empresa uuid, p_data date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_data IS NOT NULL AND EXISTS (SELECT 1 FROM public.af_empresa_fechamentos f WHERE f.empresa_id = p_empresa AND f.mes = date_trunc('month', p_data)::date);
$$;

-- Lançamento realizado conta no caixa pela própria data: bloqueado em mês fechado.
-- Contas previstas contam pelos pagamentos, que têm a própria trava.
CREATE OR REPLACE FUNCTION public.af_emp_lanc_fechamento() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_ignorar text[] := ARRAY['valor_realizado_centavos', 'atualizado_por', 'atualizado_em', 'contato_id', 'contraparte'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.situacao = 'realizado' AND public.af_emp_mes_fechado(NEW.empresa_id, NEW.data) THEN
      RAISE EXCEPTION 'O mês % está fechado. Peça ao titular para reabrir.', to_char(NEW.data, 'MM/YYYY') USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - v_ignorar) IS NOT DISTINCT FROM (to_jsonb(OLD) - v_ignorar) THEN
    RETURN NEW;
  END IF;
  IF (OLD.situacao = 'realizado' AND public.af_emp_mes_fechado(OLD.empresa_id, OLD.data))
     OR (NEW.situacao = 'realizado' AND public.af_emp_mes_fechado(NEW.empresa_id, NEW.data)) THEN
    RAISE EXCEPTION 'Lançamento de mês fechado. Peça ao titular para reabrir o mês.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_lanc_fechamento ON public.af_empresa_lancamentos;
CREATE TRIGGER af_emp_lanc_fechamento BEFORE INSERT OR UPDATE ON public.af_empresa_lancamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_lanc_fechamento();

CREATE OR REPLACE FUNCTION public.af_emp_mov_fechamento() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_empresa uuid;
BEGIN
  SELECT empresa_id INTO v_empresa FROM public.af_empresa_lancamentos WHERE id = NEW.lancamento_id;
  IF TG_OP = 'INSERT' AND public.af_emp_mes_fechado(v_empresa, NEW.data) THEN
    RAISE EXCEPTION 'O mês % está fechado. Use uma data de mês aberto.', to_char(NEW.data, 'MM/YYYY') USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.estornado AND NOT OLD.estornado AND public.af_emp_mes_fechado(v_empresa, OLD.data) THEN
    RAISE EXCEPTION 'Pagamento de mês fechado não pode ser estornado. Peça ao titular para reabrir o mês.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_mov_fechamento ON public.af_empresa_movimentos;
CREATE TRIGGER af_emp_mov_fechamento BEFORE INSERT OR UPDATE ON public.af_empresa_movimentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_mov_fechamento();

CREATE OR REPLACE FUNCTION public.af_empresa_fechar_mes(p_empresa uuid, p_mes date, p_resumo jsonb DEFAULT '{}'::jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_mes date := date_trunc('month', p_mes)::date;
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Somente titular ou administrador fecha o mês' USING ERRCODE = '42501';
  END IF;
  IF p_mes IS NULL OR v_mes >= date_trunc('month', current_date)::date THEN
    RAISE EXCEPTION 'Só é possível fechar meses que já terminaram' USING ERRCODE = '22023';
  END IF;
  IF p_resumo IS NULL OR jsonb_typeof(p_resumo) <> 'object' OR length(p_resumo::text) > 20000 THEN
    RAISE EXCEPTION 'Resumo inválido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.af_empresa_fechamentos (empresa_id, mes, fechado_por, resumo) VALUES (p_empresa, v_mes, auth.uid(), p_resumo)
    ON CONFLICT (empresa_id, mes) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este mês já está fechado' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'fechamento', auth.uid(), jsonb_build_object('descricao', 'Mês ' || to_char(v_mes, 'MM/YYYY')));
END $$;

CREATE OR REPLACE FUNCTION public.af_empresa_reabrir_mes(p_empresa uuid, p_mes date, p_motivo text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_mes date := date_trunc('month', p_mes)::date; v_motivo text := trim(coalesce(p_motivo, ''));
BEGIN
  IF coalesce(public.af_empresa_papel_interno(p_empresa), '') <> 'titular' THEN
    RAISE EXCEPTION 'Somente o titular reabre um mês fechado' USING ERRCODE = '42501';
  END IF;
  IF length(v_motivo) NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'Informe o motivo da reabertura (3 a 200 caracteres)' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.af_empresa_fechamentos WHERE empresa_id = p_empresa AND mes = v_mes;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este mês não está fechado' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.af_empresa_auditoria (empresa_id, acao, usuario_id, depois)
  VALUES (p_empresa, 'reabertura', auth.uid(), jsonb_build_object('descricao', 'Mês ' || to_char(v_mes, 'MM/YYYY') || ': ' || v_motivo));
END $$;

-- ---------------------------------------------------------------- 5. documentos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('af-empresa-documentos', 'af-empresa-documentos', false, 10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/xml', 'text/xml', 'text/csv'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Papel do usuário na empresa dona do arquivo (1ª pasta do caminho = id da empresa).
CREATE OR REPLACE FUNCTION public.af_empresa_papel_caminho(p_nome text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN split_part(coalesce(p_nome, ''), '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.af_empresa_fin_papel(split_part(p_nome, '/', 1)::uuid) END;
$$;
DROP POLICY IF EXISTS af_emp_docs_leitura ON storage.objects;
CREATE POLICY af_emp_docs_leitura ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'af-empresa-documentos' AND public.af_empresa_papel_caminho(name) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_docs_envio ON storage.objects;
CREATE POLICY af_emp_docs_envio ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'af-empresa-documentos' AND public.af_empresa_papel_caminho(name) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_docs_exclusao ON storage.objects;
CREATE POLICY af_emp_docs_exclusao ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'af-empresa-documentos' AND public.af_empresa_papel_caminho(name) IN ('titular', 'admin'));

CREATE TABLE IF NOT EXISTS public.af_empresa_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
  categoria text NOT NULL DEFAULT 'outro' CHECK (categoria IN ('nota_fiscal', 'boleto', 'recibo', 'contrato', 'extrato', 'imposto', 'outro')),
  competencia date CHECK (competencia IS NULL OR extract(day FROM competencia) = 1),
  lancamento_id uuid REFERENCES public.af_empresa_lancamentos(id) ON DELETE SET NULL,
  caminho text NOT NULL UNIQUE CHECK (length(caminho) <= 300),
  tamanho_bytes integer NOT NULL CHECK (tamanho_bytes BETWEEN 1 AND 10485760),
  tipo_mime text NOT NULL CHECK (tipo_mime IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/xml', 'text/xml', 'text/csv')),
  criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_emp_docs_empresa ON public.af_empresa_documentos(empresa_id, competencia DESC, criado_em DESC);
CREATE OR REPLACE FUNCTION public.af_emp_doc_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF split_part(NEW.caminho, '/', 1) <> NEW.empresa_id::text OR NEW.caminho ~ '\.\.' THEN
    RAISE EXCEPTION 'Caminho do arquivo inválido' USING ERRCODE = '42501';
  END IF;
  IF NEW.lancamento_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.af_empresa_lancamentos l WHERE l.id = NEW.lancamento_id AND l.empresa_id = NEW.empresa_id) THEN
    RAISE EXCEPTION 'Lançamento não pertence a esta empresa' USING ERRCODE = '42501';
  END IF;
  NEW.nome := trim(NEW.nome);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_doc_guarda ON public.af_empresa_documentos;
CREATE TRIGGER af_emp_doc_guarda BEFORE INSERT ON public.af_empresa_documentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_doc_guarda();
ALTER TABLE public.af_empresa_documentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_documentos FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_empresa_documentos TO authenticated;
GRANT INSERT (empresa_id, nome, categoria, competencia, lancamento_id, caminho, tamanho_bytes, tipo_mime) ON public.af_empresa_documentos TO authenticated;
DROP POLICY IF EXISTS af_emp_doc_leitura ON public.af_empresa_documentos;
CREATE POLICY af_emp_doc_leitura ON public.af_empresa_documentos FOR SELECT TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor', 'colaborador'));
DROP POLICY IF EXISTS af_emp_doc_insercao ON public.af_empresa_documentos;
CREATE POLICY af_emp_doc_insercao ON public.af_empresa_documentos FOR INSERT TO authenticated
  WITH CHECK (criado_por = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin', 'gestor'));
DROP POLICY IF EXISTS af_emp_doc_exclusao ON public.af_empresa_documentos;
CREATE POLICY af_emp_doc_exclusao ON public.af_empresa_documentos FOR DELETE TO authenticated
  USING (public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin'));

-- ---------------------------------------------------------------- 6. pró-labore → Pessoal
CREATE TABLE IF NOT EXISTS public.af_empresa_prolabore_pessoal (
  movimento_id uuid PRIMARY KEY REFERENCES public.af_empresa_movimentos(id) ON DELETE CASCADE,
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  receita_id text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.af_empresa_prolabore_pessoal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_prolabore_pessoal FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.af_empresa_prolabore_pessoal TO authenticated;
DROP POLICY IF EXISTS af_emp_prolab_leitura ON public.af_empresa_prolabore_pessoal;
CREATE POLICY af_emp_prolab_leitura ON public.af_empresa_prolabore_pessoal FOR SELECT TO authenticated
  USING (usuario_id = auth.uid() OR public.af_empresa_fin_papel(empresa_id) IN ('titular', 'admin'));

-- Idempotente: o mesmo pagamento nunca gera duas receitas pessoais.
CREATE OR REPLACE FUNCTION public.af_empresa_prolabore_para_pessoal(p_movimento uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  m record;
  v_receita text;
  v_link record;
BEGIN
  IF v_uid IS NULL OR NOT public.af_acessos_usuario_ativo() THEN
    RAISE EXCEPTION 'Sessão inválida' USING ERRCODE = '42501';
  END IF;
  SELECT mv.id, mv.valor_centavos, mv.data, mv.estornado, l.empresa_id, l.categoria, l.tipo, l.excluido_em, e.nome AS empresa_nome
    INTO m
    FROM public.af_empresa_movimentos mv
    JOIN public.af_empresa_lancamentos l ON l.id = mv.lancamento_id
    JOIN public.af_empresas e ON e.id = l.empresa_id
   WHERE mv.id = p_movimento
   FOR UPDATE OF mv;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pagamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(public.af_empresa_papel_interno(m.empresa_id), '') NOT IN ('titular', 'admin', 'gestor') THEN
    RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
  END IF;
  IF m.categoria <> 'pro_labore' OR m.tipo <> 'despesa' OR m.excluido_em IS NOT NULL OR m.estornado THEN
    RAISE EXCEPTION 'Só pagamentos de pró-labore ativos vão para o Almeida Pessoal' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_link FROM public.af_empresa_prolabore_pessoal WHERE movimento_id = p_movimento;
  IF FOUND THEN
    IF v_link.usuario_id <> v_uid THEN
      RAISE EXCEPTION 'Este pró-labore já foi lançado por outra pessoa' USING ERRCODE = '22023';
    END IF;
    RETURN v_link.receita_id;
  END IF;
  INSERT INTO public.receitas (usuario_id, descricao, valor, data, categoria, recorrente, frequencia)
  VALUES (v_uid, left('Pró-labore • ' || m.empresa_nome, 120), round(m.valor_centavos / 100.0, 2), m.data, 'Salário', false, 'nao_repete')
  RETURNING id::text INTO v_receita;
  INSERT INTO public.af_empresa_prolabore_pessoal (movimento_id, empresa_id, usuario_id, receita_id) VALUES (p_movimento, m.empresa_id, v_uid, v_receita);
  RETURN v_receita;
END $$;

-- Estorno do pagamento remove a receita pessoal criada a partir dele.
CREATE OR REPLACE FUNCTION public.af_emp_prolab_estorno() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_link record;
BEGIN
  IF NEW.estornado AND NOT OLD.estornado THEN
    SELECT * INTO v_link FROM public.af_empresa_prolabore_pessoal WHERE movimento_id = NEW.id;
    IF FOUND THEN
      DELETE FROM public.receitas r WHERE r.id::text = v_link.receita_id AND r.usuario_id = v_link.usuario_id;
      DELETE FROM public.af_empresa_prolabore_pessoal WHERE movimento_id = NEW.id;
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS af_emp_prolab_estorno ON public.af_empresa_movimentos;
CREATE TRIGGER af_emp_prolab_estorno AFTER UPDATE ON public.af_empresa_movimentos
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_prolab_estorno();

-- ---------------------------------------------------------------- 7. notificações empresariais
CREATE TABLE IF NOT EXISTS public.af_empresa_notif_pref (
  usuario_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  horario time NOT NULL DEFAULT '08:30' CHECK (horario BETWEEN '05:00' AND '11:00'),
  antecedencia_dias smallint NOT NULL DEFAULT 1 CHECK (antecedencia_dias BETWEEN 0 AND 7),
  avisar_pagar boolean NOT NULL DEFAULT true,
  avisar_receber boolean NOT NULL DEFAULT true,
  avisar_atrasos boolean NOT NULL DEFAULT true,
  fuso text NOT NULL DEFAULT 'America/Sao_Paulo',
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, empresa_id)
);
CREATE OR REPLACE FUNCTION public.af_emp_notif_validar() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = NEW.fuso) THEN
    RAISE EXCEPTION 'Fuso horário inválido' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.usuario_id := OLD.usuario_id; NEW.empresa_id := OLD.empresa_id; END IF;
  NEW.atualizado_em := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_emp_notif_validar ON public.af_empresa_notif_pref;
CREATE TRIGGER af_emp_notif_validar BEFORE INSERT OR UPDATE ON public.af_empresa_notif_pref
  FOR EACH ROW EXECUTE FUNCTION public.af_emp_notif_validar();
ALTER TABLE public.af_empresa_notif_pref ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_notif_pref FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_empresa_notif_pref TO authenticated;
GRANT INSERT (usuario_id, empresa_id, ativo, horario, antecedencia_dias, avisar_pagar, avisar_receber, avisar_atrasos, fuso) ON public.af_empresa_notif_pref TO authenticated;
GRANT UPDATE (usuario_id, empresa_id, ativo, horario, antecedencia_dias, avisar_pagar, avisar_receber, avisar_atrasos, fuso) ON public.af_empresa_notif_pref TO authenticated;
GRANT ALL ON public.af_empresa_notif_pref TO service_role;
DROP POLICY IF EXISTS af_emp_notif_dono ON public.af_empresa_notif_pref;
CREATE POLICY af_emp_notif_dono ON public.af_empresa_notif_pref FOR ALL TO authenticated
  USING (usuario_id = auth.uid())
  WITH CHECK (usuario_id = auth.uid() AND public.af_empresa_fin_papel(empresa_id) IS NOT NULL);

CREATE TABLE IF NOT EXISTS public.af_push_empresa_log (
  usuario_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
  dia date NOT NULL,
  subscription_id uuid,
  status text NOT NULL DEFAULT 'reservado',
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, empresa_id, dia)
);
ALTER TABLE public.af_push_empresa_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_push_empresa_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.af_push_empresa_log TO service_role;

-- Reserva atômica: uma notificação por usuário, empresa e data local, só
-- quando há algo a avisar. Valores calculados agora, no banco.
CREATE OR REPLACE FUNCTION public.af_push_empresa_reservar()
RETURNS TABLE(uid uuid, empresa_id uuid, empresa_nome text, sub_id uuid, sub jsonb, dia date, primeiro_nome text, resumo jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  DELETE FROM public.af_push_empresa_log l WHERE l.dia < (now() AT TIME ZONE 'UTC')::date - 30;
  RETURN QUERY
  WITH base AS (
    SELECT pr.usuario_id, pr.empresa_id AS emp, e.nome AS enome, pr.antecedencia_dias AS ant,
      pr.avisar_pagar, pr.avisar_receber, pr.avisar_atrasos, p.nome AS pnome,
      (now() AT TIME ZONE pr.fuso) AS agora_local, pr.horario,
      (SELECT s.id FROM public.push_subscriptions s WHERE s.usuario_id = pr.usuario_id AND s.ativo AND s.plataforma IN ('ios', 'android') ORDER BY s.atualizado_em DESC NULLS LAST, s.id LIMIT 1) AS sid
    FROM public.af_empresa_notif_pref pr
    JOIN public.af_empresas e ON e.id = pr.empresa_id AND e.ativo
    JOIN public.af_empresa_membros m ON m.empresa_id = pr.empresa_id AND m.usuario_id = pr.usuario_id AND m.ativo
    JOIN public.perfis p ON p.id = pr.usuario_id AND p.ativo IS TRUE
    WHERE pr.ativo
  ), janela AS (
    SELECT b.*, b.agora_local::date AS dia_local FROM base b
    WHERE b.sid IS NOT NULL AND b.agora_local::time >= b.horario AND b.agora_local::time < b.horario + interval '1 hour'
      AND NOT EXISTS (SELECT 1 FROM public.af_push_empresa_log l WHERE l.usuario_id = b.usuario_id AND l.empresa_id = b.emp AND l.dia = b.agora_local::date)
  ), calc AS (
    SELECT j.*, (
      SELECT jsonb_build_object(
        'pagar_qtd', count(*) FILTER (WHERE j.avisar_pagar AND l.tipo = 'despesa' AND l.vencimento BETWEEN j.dia_local AND j.dia_local + j.ant),
        'pagar_centavos', coalesce(sum(l.valor_centavos - l.valor_realizado_centavos) FILTER (WHERE j.avisar_pagar AND l.tipo = 'despesa' AND l.vencimento BETWEEN j.dia_local AND j.dia_local + j.ant), 0),
        'receber_qtd', count(*) FILTER (WHERE j.avisar_receber AND l.tipo = 'receita' AND l.vencimento BETWEEN j.dia_local AND j.dia_local + j.ant),
        'receber_centavos', coalesce(sum(l.valor_centavos - l.valor_realizado_centavos) FILTER (WHERE j.avisar_receber AND l.tipo = 'receita' AND l.vencimento BETWEEN j.dia_local AND j.dia_local + j.ant), 0),
        'atrasadas_pagar_qtd', count(*) FILTER (WHERE j.avisar_atrasos AND l.tipo = 'despesa' AND l.vencimento < j.dia_local),
        'atrasadas_pagar_centavos', coalesce(sum(l.valor_centavos - l.valor_realizado_centavos) FILTER (WHERE j.avisar_atrasos AND l.tipo = 'despesa' AND l.vencimento < j.dia_local), 0),
        'atrasadas_receber_qtd', count(*) FILTER (WHERE j.avisar_atrasos AND j.avisar_receber AND l.tipo = 'receita' AND l.vencimento < j.dia_local),
        'atrasadas_receber_centavos', coalesce(sum(l.valor_centavos - l.valor_realizado_centavos) FILTER (WHERE j.avisar_atrasos AND j.avisar_receber AND l.tipo = 'receita' AND l.vencimento < j.dia_local), 0),
        'antecedencia_dias', j.ant)
      FROM public.af_empresa_lancamentos l
      WHERE l.empresa_id = j.emp AND l.excluido_em IS NULL AND l.situacao = 'previsto' AND l.valor_centavos > l.valor_realizado_centavos
    ) AS res
    FROM janela j
  ), candidatos AS (
    SELECT c.* FROM calc c
    WHERE (c.res->>'pagar_qtd')::int + (c.res->>'receber_qtd')::int + (c.res->>'atrasadas_pagar_qtd')::int + (c.res->>'atrasadas_receber_qtd')::int > 0
    LIMIT 200
  ), reservas AS (
    INSERT INTO public.af_push_empresa_log (usuario_id, empresa_id, dia, subscription_id)
    SELECT c.usuario_id, c.emp, c.dia_local, c.sid FROM candidatos c
    ON CONFLICT ON CONSTRAINT af_push_empresa_log_pkey DO NOTHING
    RETURNING usuario_id, empresa_id, dia
  )
  SELECT c.usuario_id, c.emp, c.enome, c.sid, s.subscription, c.dia_local,
    nullif(split_part(trim(coalesce(c.pnome, '')), ' ', 1), ''), c.res
  FROM candidatos c
  JOIN reservas r ON r.usuario_id = c.usuario_id AND r.empresa_id = c.emp AND r.dia = c.dia_local
  JOIN public.push_subscriptions s ON s.id = c.sid;
END $$;

REVOKE ALL ON FUNCTION public.af_emp_contato_guarda(), public.af_emp_lanc_contato_ck(), public.af_emp_orc_guarda(), public.af_emp_cob_guarda(),
  public.af_emp_lanc_fechamento(), public.af_emp_mov_fechamento(), public.af_emp_doc_guarda(), public.af_emp_prolab_estorno(), public.af_emp_notif_validar()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.af_push_empresa_reservar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_push_empresa_reservar() TO service_role;
-- af_emp_mes_fechado: só usada pelos triggers (dono do banco).
REVOKE ALL ON FUNCTION public.af_emp_mes_fechado(uuid, date) FROM PUBLIC, anon, authenticated;
-- af_empresa_papel_caminho: usada nas policies do Storage, avaliadas como authenticated.
REVOKE ALL ON FUNCTION public.af_empresa_papel_caminho(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_empresa_papel_caminho(text) TO authenticated;
REVOKE ALL ON FUNCTION public.af_empresa_converter_orcamento(uuid, date, integer, text), public.af_empresa_fechar_mes(uuid, date, jsonb),
  public.af_empresa_reabrir_mes(uuid, date, text), public.af_empresa_prolabore_para_pessoal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_empresa_converter_orcamento(uuid, date, integer, text), public.af_empresa_fechar_mes(uuid, date, jsonb),
  public.af_empresa_reabrir_mes(uuid, date, text), public.af_empresa_prolabore_para_pessoal(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

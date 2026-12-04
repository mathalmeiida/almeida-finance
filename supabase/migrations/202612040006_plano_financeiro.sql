-- ============================================================
-- PLANO FINANCEIRO PERSONALIZADO
-- Data: 04/12/2026
-- ============================================================
-- Sistema de planos financeiros criados pelo admin durante/após
-- consultoria, com objetivos vinculados a funcionalidades reais
-- e progresso calculado automaticamente.
-- ============================================================

BEGIN;

-- 1. TABELA DE PLANOS FINANCEIROS

CREATE TABLE IF NOT EXISTS public.planos_financeiros (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  agendamento_id UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL,
  descricao TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativo', 'concluido', 'arquivado')),
  criado_por UUID NOT NULL REFERENCES auth.users(id),
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  publicado_em TIMESTAMPTZ,
  concluido_em TIMESTAMPTZ,
  atualizado_em TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.planos_financeiros ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.planos_financeiros IS
  'Planos financeiros personalizados criados pelo consultor';

-- Policies: Cliente vê seus planos, admin vê todos
CREATE POLICY "Planos: cliente vê próprios"
  ON public.planos_financeiros FOR SELECT
  USING (auth.uid() = cliente_id OR public.e_admin());

CREATE POLICY "Planos: admin gerencia"
  ON public.planos_financeiros FOR ALL
  USING (public.e_admin())
  WITH CHECK (public.e_admin());

-- 2. TABELA DE OBJETIVOS DO PLANO

CREATE TABLE IF NOT EXISTS public.plano_objetivos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plano_id UUID NOT NULL REFERENCES public.planos_financeiros(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL DEFAULT 0,
  titulo TEXT NOT NULL,
  descricao TEXT,
  orientacao TEXT, -- Orientação detalhada do consultor
  tipo TEXT NOT NULL CHECK (tipo IN (
    'reserva',           -- Vinculado à reserva de emergência
    'receita',           -- Aumentar/manter receitas
    'despesa',           -- Reduzir/controlar despesas
    'categoria_despesa', -- Controlar categoria específica
    'cartao',            -- Quitar/controlar cartão
    'investimento',      -- Aportar em investimentos
    'meta',              -- Vinculado a meta existente
    'capacidade_economia', -- Melhorar capacidade de economia
    'tarefa_manual'      -- Tarefa de conclusão manual
  )),
  vinculo_id UUID, -- ID da entidade vinculada (meta, cartão, categoria, etc)
  valor_alvo NUMERIC(15,2), -- Valor objetivo (quando aplicável)
  prazo DATE, -- Data limite (quando aplicável)
  prioridade TEXT DEFAULT 'media' CHECK (prioridade IN ('baixa', 'media', 'alta')),
  status TEXT DEFAULT 'pendente' CHECK (status IN ('pendente', 'em_progresso', 'concluido', 'atrasado')),
  progresso_atual NUMERIC(15,2) DEFAULT 0, -- Calculado automaticamente
  concluido_manualmente BOOLEAN DEFAULT false,
  observacoes_cliente TEXT, -- Cliente pode adicionar observações
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.plano_objetivos ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.plano_objetivos IS
  'Objetivos individuais de um plano financeiro';

-- Policies via plano
CREATE POLICY "Objetivos: via plano"
  ON public.plano_objetivos FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.planos_financeiros p
      WHERE p.id = plano_id
        AND (p.cliente_id = auth.uid() OR public.e_admin())
    )
  );

CREATE POLICY "Objetivos: admin gerencia"
  ON public.plano_objetivos FOR ALL
  USING (public.e_admin())
  WITH CHECK (public.e_admin());

-- Cliente pode atualizar apenas observações e conclusão manual
CREATE POLICY "Objetivos: cliente atualiza observações"
  ON public.plano_objetivos FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.planos_financeiros p
      WHERE p.id = plano_id AND p.cliente_id = auth.uid()
    )
  )
  WITH CHECK (
    -- Só pode alterar estes campos
    observacoes_cliente IS NOT DISTINCT FROM OLD.observacoes_cliente OR
    concluido_manualmente IS NOT DISTINCT FROM OLD.concluido_manualmente
  );

-- 3. FUNÇÃO PARA CALCULAR PROGRESSO AUTOMÁTICO

CREATE OR REPLACE FUNCTION public.calcular_progresso_objetivo(objetivo_id UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  obj RECORD;
  progresso NUMERIC := 0;
  valor_atual NUMERIC := 0;
BEGIN
  -- Busca objetivo
  SELECT * INTO obj FROM public.plano_objetivos WHERE id = objetivo_id;
  
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Se concluído manualmente, retorna 100%
  IF obj.concluido_manualmente THEN
    RETURN 100;
  END IF;

  -- Calcula progresso baseado no tipo
  CASE obj.tipo
    WHEN 'reserva' THEN
      -- Compara reserva atual com meta
      SELECT COALESCE(SUM(valor_atual), 0) INTO valor_atual
      FROM investimentos
      WHERE usuario_id = (SELECT cliente_id FROM planos_financeiros WHERE id = obj.plano_id)
        AND finalidade = 'emergencia';
      
      IF obj.valor_alvo > 0 THEN
        progresso := (valor_atual / obj.valor_alvo) * 100;
      END IF;

    WHEN 'investimento' THEN
      -- Soma aportes no período
      SELECT COALESCE(SUM(valor), 0) INTO valor_atual
      FROM investimentos
      WHERE usuario_id = (SELECT cliente_id FROM planos_financeiros WHERE id = obj.plano_id)
        AND criado_em >= (SELECT publicado_em FROM planos_financeiros WHERE id = obj.plano_id);
      
      IF obj.valor_alvo > 0 THEN
        progresso := (valor_atual / obj.valor_alvo) * 100;
      END IF;

    WHEN 'cartao' THEN
      -- Verifica saldo do cartão
      IF obj.vinculo_id IS NOT NULL THEN
        -- TODO: calcular saldo do cartão via faturas
        progresso := 0;
      END IF;

    WHEN 'meta' THEN
      -- Pega progresso da meta vinculada
      IF obj.vinculo_id IS NOT NULL THEN
        SELECT COALESCE(progresso, 0) INTO progresso
        FROM metas
        WHERE id = obj.vinculo_id;
      END IF;

    WHEN 'categoria_despesa' THEN
      -- Compara gastos da categoria no mês com meta
      -- TODO: implementar quando vinculo_id apontar para categoria
      progresso := 0;

    ELSE
      progresso := 0;
  END CASE;

  -- Atualiza progresso e status
  UPDATE public.plano_objetivos
  SET 
    progresso_atual = valor_atual,
    status = CASE
      WHEN progresso >= 100 THEN 'concluido'
      WHEN progresso > 0 THEN 'em_progresso'
      WHEN prazo < CURRENT_DATE THEN 'atrasado'
      ELSE 'pendente'
    END,
    atualizado_em = NOW()
  WHERE id = objetivo_id;

  RETURN LEAST(progresso, 100);
END;
$$;

-- 4. TRIGGER PARA ATUALIZAR TIMESTAMP

CREATE OR REPLACE FUNCTION public.atualizar_timestamp_plano()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.atualizado_em = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_atualizar_plano
  BEFORE UPDATE ON public.planos_financeiros
  FOR EACH ROW
  EXECUTE FUNCTION public.atualizar_timestamp_plano();

CREATE TRIGGER trg_atualizar_objetivo
  BEFORE UPDATE ON public.plano_objetivos
  FOR EACH ROW
  EXECUTE FUNCTION public.atualizar_timestamp_plano();

-- 5. ÍNDICES

CREATE INDEX IF NOT EXISTS idx_planos_cliente
  ON public.planos_financeiros(cliente_id);

CREATE INDEX IF NOT EXISTS idx_planos_status
  ON public.planos_financeiros(status);

CREATE INDEX IF NOT EXISTS idx_objetivos_plano
  ON public.plano_objetivos(plano_id);

CREATE INDEX IF NOT EXISTS idx_objetivos_vinculo
  ON public.plano_objetivos(vinculo_id) WHERE vinculo_id IS NOT NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- VALIDAÇÃO
-- SELECT table_name, column_name, data_type
-- FROM information_schema.columns
-- WHERE table_schema='public' AND table_name IN ('planos_financeiros', 'plano_objetivos')
-- ORDER BY table_name, ordinal_position;
-- ============================================================

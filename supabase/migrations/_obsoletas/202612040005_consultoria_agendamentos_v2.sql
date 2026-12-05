-- ============================================================
-- ALMEIDA CONSULTORIA — AGENDAMENTOS V2
-- Data: 04/12/2026
-- ============================================================
-- Evolução do sistema de agendamentos com:
-- - Objetivos detalhados da consultoria
-- - Controle de disponibilidade de horários
-- - Reagendamento e cancelamento
-- - Histórico de consultorias
-- - Validações de conflitos e duplicações
-- - Suporte a videochamadas
-- ============================================================

BEGIN;

-- 1. TABELA DE AGENDAMENTOS (evolução da existente)
-- Adiciona novos campos sem remover os existentes

ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS objetivo TEXT CHECK (objetivo IN (
    'organizacao_financeira',
    'sair_dividas',
    'planejamento_investimentos',
    'planejamento_familiar',
    'gestao_empresarial',
    'outros'
  )),
  ADD COLUMN IF NOT EXISTS duracao_minutos INTEGER DEFAULT 60 CHECK (duracao_minutos > 0),
  ADD COLUMN IF NOT EXISTS confirmado BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS reagendado_de UUID REFERENCES public.agendamentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento TEXT,
  ADD COLUMN IF NOT EXISTS sala_video_url TEXT,
  ADD COLUMN IF NOT EXISTS sala_video_token TEXT,
  ADD COLUMN IF NOT EXISTS sala_criada_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS iniciado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finalizado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMPTZ DEFAULT NOW();

-- Atualiza status para incluir novos estados
ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_status_check;

ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_status_check CHECK (status IN (
    'pendente',      -- Aguardando confirmação do admin
    'confirmado',    -- Confirmado pelo admin
    'em_andamento',  -- Consultoria em andamento
    'concluido',     -- Consultoria finalizada
    'cancelado',     -- Cancelado por cliente ou admin
    'reagendado'     -- Reagendado (aponta para novo agendamento)
  ));

-- Atualiza agendamentos antigos para novo esquema
UPDATE public.agendamentos
SET status = CASE
  WHEN status = 'agendado' THEN 'confirmado'
  WHEN status = 'concluido' THEN 'concluido'
  WHEN status = 'cancelado' THEN 'cancelado'
  ELSE 'pendente'
END
WHERE status IN ('agendado', 'concluido', 'cancelado');

COMMENT ON COLUMN public.agendamentos.objetivo IS
  'Objetivo da consultoria: organizacao_financeira, sair_dividas, planejamento_investimentos, planejamento_familiar, gestao_empresarial, outros';

COMMENT ON COLUMN public.agendamentos.duracao_minutos IS
  'Duração do atendimento em minutos (padrão: 60)';

COMMENT ON COLUMN public.agendamentos.confirmado IS
  'Se true, admin confirmou o agendamento';

COMMENT ON COLUMN public.agendamentos.reagendado_de IS
  'ID do agendamento original quando este é um reagendamento';

-- 2. TABELA DE DISPONIBILIDADE (horários configuráveis)

CREATE TABLE IF NOT EXISTS public.consultoria_disponibilidade (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dia_semana INTEGER NOT NULL CHECK (dia_semana >= 0 AND dia_semana <= 6), -- 0=dom, 6=sab
  hora_inicio TIME NOT NULL,
  hora_fim TIME NOT NULL,
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT horario_valido CHECK (hora_fim > hora_inicio)
);

ALTER TABLE public.consultoria_disponibilidade ENABLE ROW LEVEL SECURITY;

-- Policy: somente admin gerencia
CREATE POLICY "Disponibilidade: admin gerencia"
  ON public.consultoria_disponibilidade FOR ALL
  USING (public.e_admin())
  WITH CHECK (public.e_admin());

COMMENT ON TABLE public.consultoria_disponibilidade IS
  'Horários disponíveis para agendamento configurados pelo admin';

-- 3. TABELA DE BLOQUEIOS (datas/horários indisponíveis)

CREATE TABLE IF NOT EXISTS public.consultoria_bloqueios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  data_inicio DATE NOT NULL,
  data_fim DATE NOT NULL,
  hora_inicio TIME,
  hora_fim TIME,
  motivo TEXT,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT datas_validas CHECK (data_fim >= data_inicio),
  CONSTRAINT horarios_validos CHECK (
    (hora_inicio IS NULL AND hora_fim IS NULL) OR
    (hora_inicio IS NOT NULL AND hora_fim IS NOT NULL AND hora_fim > hora_inicio)
  )
);

ALTER TABLE public.consultoria_bloqueios ENABLE ROW LEVEL SECURITY;

-- Policy: somente admin gerencia
CREATE POLICY "Bloqueios: admin gerencia"
  ON public.consultoria_bloqueios FOR ALL
  USING (public.e_admin())
  WITH CHECK (public.e_admin());

COMMENT ON TABLE public.consultoria_bloqueios IS
  'Períodos bloqueados (férias, feriados, compromissos)';

-- 4. ATUALIZA POLICIES DE AGENDAMENTOS

-- Remove policies antigas se existirem
DROP POLICY IF EXISTS "Agenda: admin gerencia tudo" ON public.agendamentos;

-- Usuário pode ver seus próprios agendamentos
CREATE POLICY "Agendamentos: usuário vê próprios"
  ON public.agendamentos FOR SELECT
  USING (auth.uid() = cliente_id OR public.e_admin());

-- Usuário pode criar agendamento para si mesmo
CREATE POLICY "Agendamentos: usuário cria próprio"
  ON public.agendamentos FOR INSERT
  WITH CHECK (auth.uid() = cliente_id);

-- Usuário pode atualizar próprio agendamento (apenas observações e cancelamento)
CREATE POLICY "Agendamentos: usuário atualiza próprio"
  ON public.agendamentos FOR UPDATE
  USING (auth.uid() = cliente_id)
  WITH CHECK (
    auth.uid() = cliente_id AND
    -- Só pode alterar observações e status (para cancelamento)
    objetivo = OLD.objetivo AND
    data = OLD.data AND
    horario = OLD.horario
  );

-- Admin gerencia tudo
CREATE POLICY "Agendamentos: admin gerencia"
  ON public.agendamentos FOR ALL
  USING (public.e_admin())
  WITH CHECK (public.e_admin());

-- 5. FUNÇÃO PARA VALIDAR CONFLITOS DE AGENDAMENTO

CREATE OR REPLACE FUNCTION public.validar_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conflito_count INTEGER;
  bloqueio_count INTEGER;
BEGIN
  -- Valida data não passada (apenas para novos)
  IF TG_OP = 'INSERT' THEN
    IF NEW.data < CURRENT_DATE THEN
      RAISE EXCEPTION 'Não é possível agendar em data passada';
    END IF;
  END IF;

  -- Valida duração mínima
  IF NEW.duracao_minutos < 15 THEN
    RAISE EXCEPTION 'Duração mínima do atendimento é 15 minutos';
  END IF;

  -- Valida conflitos com outros agendamentos ativos
  -- (mesmo horário, não cancelados nem reagendados)
  SELECT COUNT(*) INTO conflito_count
  FROM public.agendamentos
  WHERE id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID)
    AND data = NEW.data
    AND status NOT IN ('cancelado', 'reagendado')
    AND (
      -- Novo agendamento inicia durante outro existente
      (NEW.horario >= horario AND NEW.horario < (horario + (duracao_minutos || ' minutes')::INTERVAL))
      OR
      -- Novo agendamento termina durante outro existente
      ((NEW.horario + (NEW.duracao_minutos || ' minutes')::INTERVAL) > horario 
        AND (NEW.horario + (NEW.duracao_minutos || ' minutes')::INTERVAL) <= (horario + (duracao_minutos || ' minutes')::INTERVAL))
      OR
      -- Novo agendamento engloba outro existente
      (NEW.horario <= horario AND (NEW.horario + (NEW.duracao_minutos || ' minutes')::INTERVAL) >= (horario + (duracao_minutos || ' minutes')::INTERVAL))
    );

  IF conflito_count > 0 THEN
    RAISE EXCEPTION 'Já existe um agendamento neste horário';
  END IF;

  -- Valida bloqueios
  SELECT COUNT(*) INTO bloqueio_count
  FROM public.consultoria_bloqueios
  WHERE NEW.data >= data_inicio
    AND NEW.data <= data_fim
    AND (
      -- Bloqueio de dia inteiro
      (hora_inicio IS NULL AND hora_fim IS NULL)
      OR
      -- Bloqueio de horário específico
      (NEW.horario >= hora_inicio AND NEW.horario < hora_fim)
    );

  IF bloqueio_count > 0 THEN
    RAISE EXCEPTION 'Este horário está bloqueado';
  END IF;

  -- Valida duplicação para mesmo cliente
  IF NEW.cliente_id IS NOT NULL THEN
    SELECT COUNT(*) INTO conflito_count
    FROM public.agendamentos
    WHERE id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::UUID)
      AND cliente_id = NEW.cliente_id
      AND data = NEW.data
      AND horario = NEW.horario
      AND status NOT IN ('cancelado', 'reagendado');

    IF conflito_count > 0 THEN
      RAISE EXCEPTION 'Você já possui um agendamento neste horário';
    END IF;
  END IF;

  -- Atualiza timestamp
  NEW.atualizado_em = NOW();

  RETURN NEW;
END;
$$;

-- Trigger de validação
DROP TRIGGER IF EXISTS trg_validar_agendamento ON public.agendamentos;

CREATE TRIGGER trg_validar_agendamento
  BEFORE INSERT OR UPDATE ON public.agendamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_agendamento();

-- 6. ÍNDICES PARA PERFORMANCE

CREATE INDEX IF NOT EXISTS idx_agendamentos_cliente
  ON public.agendamentos(cliente_id) WHERE cliente_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_agendamentos_status
  ON public.agendamentos(status);

CREATE INDEX IF NOT EXISTS idx_agendamentos_data_horario
  ON public.agendamentos(data, horario) WHERE status NOT IN ('cancelado', 'reagendado');

CREATE INDEX IF NOT EXISTS idx_disponibilidade_dia
  ON public.consultoria_disponibilidade(dia_semana) WHERE ativo = true;

CREATE INDEX IF NOT EXISTS idx_bloqueios_periodo
  ON public.consultoria_bloqueios(data_inicio, data_fim);

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- VALIDAÇÃO
-- SELECT column_name, data_type, column_default
-- FROM information_schema.columns
-- WHERE table_schema='public' AND table_name='agendamentos'
-- ORDER BY ordinal_position;
-- ============================================================

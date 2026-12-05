-- ============================================================
-- ALMEIDA CONSULTORIA — Central do Cliente (agenda, plano, notificações)
-- Substitui 202612040005 e 202612040006 (movidas para _obsoletas): elas nunca
-- puderam ser aplicadas, porque usavam OLD dentro de policies (o PostgreSQL
-- recusa) e referenciavam colunas inexistentes.
--
-- Pré-requisitos: public.e_admin(), 2026-10_consultoria_e_agenda.sql e
-- 2026-10_consultoria_acessos.sql. Idempotente. Não apaga dados.
--
-- Modelo de segurança
--   • agendamentos: o cliente LÊ os próprios; agenda, cancela e reagenda só
--     pelas funções af_cons_* (validam dono, prazo e horário livre). O admin
--     gerencia tudo pela policy existente "Agenda: admin gerencia tudo".
--   • Disponibilidade e bloqueios: só o admin lê/grava. O cliente consulta
--     horários livres por af_cons_horarios_livres, que não expõe dados de
--     outros clientes.
--   • Planos: o cliente vê os próprios planos publicados (rascunho nunca).
--     Só conclui/observa tarefas pelo af_cons_objetivo_atualizar.
--   • Notas internas do consultor ficam em tabela própria, só do admin.
--   • Notificações: geradas por triggers no banco (o cliente não cria nem
--     forja notificações); o cliente só lê e marca como lidas.
-- ============================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.e_admin()') IS NULL THEN
    RAISE EXCEPTION 'Pré-requisito ausente: public.e_admin()';
  END IF;
  IF to_regclass('public.agendamentos') IS NULL OR to_regclass('public.consultoria_interesses') IS NULL THEN
    RAISE EXCEPTION 'Pré-requisito ausente: aplique 2026-10_consultoria_e_agenda.sql';
  END IF;
  IF to_regprocedure('public.consultor_autorizado(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Pré-requisito ausente: aplique 2026-10_consultoria_acessos.sql';
  END IF;
END $$;

-- Hora local da consultoria (o horário gravado é de Brasília).
CREATE OR REPLACE FUNCTION public.af_cons_inicio(p_data date, p_horario time)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (p_data + p_horario) AT TIME ZONE 'America/Sao_Paulo'
$$;

-- ------------------------------------------------------------
-- 1. agendamentos: evolução
-- ------------------------------------------------------------
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS objetivo            text,
  ADD COLUMN IF NOT EXISTS duracao_minutos     integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS reagendado_de       uuid REFERENCES public.agendamentos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text,
  ADD COLUMN IF NOT EXISTS cancelado_por       text,
  ADD COLUMN IF NOT EXISTS sala_video_url      text,
  ADD COLUMN IF NOT EXISTS sala_criada_em      timestamptz,
  ADD COLUMN IF NOT EXISTS confirmado_em       timestamptz,
  ADD COLUMN IF NOT EXISTS iniciado_em         timestamptz,
  ADD COLUMN IF NOT EXISTS finalizado_em       timestamptz,
  ADD COLUMN IF NOT EXISTS resumo_cliente      text,
  ADD COLUMN IF NOT EXISTS proximos_passos     text,
  ADD COLUMN IF NOT EXISTS atualizado_em       timestamptz NOT NULL DEFAULT now();

-- Status legado 'agendado' (criado pelo admin) equivale a 'confirmado'.
ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_status_check;
UPDATE public.agendamentos SET status = 'confirmado' WHERE status = 'agendado';
ALTER TABLE public.agendamentos ALTER COLUMN status SET DEFAULT 'pendente';
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_status_check CHECK (status IN
  ('pendente','confirmado','em_andamento','concluido','cancelado','reagendado'));

ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_objetivo_check;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_objetivo_check CHECK (objetivo IS NULL OR objetivo IN
  ('organizacao_financeira','sair_dividas','planejamento_investimentos','planejamento_familiar','gestao_empresarial','outros'));

ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_duracao_check;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_duracao_check CHECK (duracao_minutos BETWEEN 15 AND 240);

ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_cancelado_por_check;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_cancelado_por_check CHECK (cancelado_por IS NULL OR cancelado_por IN ('cliente','consultor'));

ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_textos_check;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_textos_check CHECK (
  length(coalesce(observacoes,'')) <= 1000 AND length(coalesce(motivo_cancelamento,'')) <= 500
  AND length(coalesce(resumo_cliente,'')) <= 5000 AND length(coalesce(proximos_passos,'')) <= 5000);

ALTER TABLE public.agendamentos DROP CONSTRAINT IF EXISTS agendamentos_sala_https_check;
ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_sala_https_check CHECK (sala_video_url IS NULL OR sala_video_url ~ '^https://[a-z0-9-]+\.daily\.co/[A-Za-z0-9_-]+$');

CREATE INDEX IF NOT EXISTS idx_agendamentos_cliente ON public.agendamentos (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_agendamentos_ativos ON public.agendamentos (data, horario) WHERE status IN ('pendente','confirmado','em_andamento');

-- Cliente lê só os próprios agendamentos (o admin já tem a policy FOR ALL).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='agendamentos'
                 AND policyname='Agenda: admin gerencia tudo') THEN
    CREATE POLICY "Agenda: admin gerencia tudo" ON public.agendamentos FOR ALL
      USING (public.e_admin()) WITH CHECK (public.e_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='agendamentos'
                 AND policyname='Agenda: cliente vê os próprios') THEN
    CREATE POLICY "Agenda: cliente vê os próprios" ON public.agendamentos FOR SELECT
      USING (cliente_id = auth.uid());
  END IF;
END $$;

-- ------------------------------------------------------------
-- 2. Disponibilidade e bloqueios (somente admin)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultoria_disponibilidade (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dia_semana  integer NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_inicio time NOT NULL,
  hora_fim    time NOT NULL,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT disponibilidade_horario_valido CHECK (hora_fim > hora_inicio)
);
ALTER TABLE public.consultoria_disponibilidade ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.consultoria_bloqueios (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_inicio date NOT NULL,
  data_fim    date NOT NULL,
  hora_inicio time,
  hora_fim    time,
  motivo      text CHECK (length(coalesce(motivo,'')) <= 200),
  criado_em   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bloqueio_datas_validas CHECK (data_fim >= data_inicio),
  CONSTRAINT bloqueio_horas_validas CHECK ((hora_inicio IS NULL AND hora_fim IS NULL)
    OR (hora_inicio IS NOT NULL AND hora_fim IS NOT NULL AND hora_fim > hora_inicio))
);
ALTER TABLE public.consultoria_bloqueios ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_cons_disponibilidade_dia ON public.consultoria_disponibilidade (dia_semana) WHERE ativo;
CREATE INDEX IF NOT EXISTS idx_cons_bloqueios_periodo ON public.consultoria_bloqueios (data_inicio, data_fim);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='consultoria_disponibilidade'
                 AND policyname='Disponibilidade: admin gerencia') THEN
    CREATE POLICY "Disponibilidade: admin gerencia" ON public.consultoria_disponibilidade FOR ALL
      USING (public.e_admin()) WITH CHECK (public.e_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='consultoria_bloqueios'
                 AND policyname='Bloqueios: admin gerencia') THEN
    CREATE POLICY "Bloqueios: admin gerencia" ON public.consultoria_bloqueios FOR ALL
      USING (public.e_admin()) WITH CHECK (public.e_admin());
  END IF;
END $$;

-- ------------------------------------------------------------
-- 3. Validação de conflitos (trigger). Serializa por data para que dois
--    clientes não reservem o mesmo horário ao mesmo tempo.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.af_cons_validar_agendamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_ini integer; v_fim integer;
BEGIN
  NEW.atualizado_em := now();
  IF NEW.status NOT IN ('pendente','confirmado','em_andamento') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.data = OLD.data AND NEW.horario = OLD.horario
     AND NEW.duracao_minutos = OLD.duracao_minutos AND OLD.status IN ('pendente','confirmado','em_andamento') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND public.af_cons_inicio(NEW.data, NEW.horario) < now() THEN
    RAISE EXCEPTION 'Não é possível agendar em data ou horário que já passou' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('af_cons_agenda'), hashtext(NEW.data::text));

  v_ini := extract(epoch FROM NEW.horario)::integer / 60;
  v_fim := v_ini + NEW.duracao_minutos;

  IF EXISTS (
    SELECT 1 FROM public.agendamentos a
    WHERE a.id <> NEW.id AND a.data = NEW.data
      AND a.status IN ('pendente','confirmado','em_andamento')
      AND (extract(epoch FROM a.horario)::integer / 60) < v_fim
      AND (extract(epoch FROM a.horario)::integer / 60) + a.duracao_minutos > v_ini
  ) THEN
    RAISE EXCEPTION 'Este horário acabou de ser reservado. Escolha outro horário.' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.consultoria_bloqueios b
    WHERE NEW.data BETWEEN b.data_inicio AND b.data_fim
      AND (b.hora_inicio IS NULL
           OR ((extract(epoch FROM b.hora_inicio)::integer / 60) < v_fim
               AND (extract(epoch FROM b.hora_fim)::integer / 60) > v_ini))
  ) THEN
    RAISE EXCEPTION 'Este horário está bloqueado na agenda' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_validar_agendamento ON public.agendamentos;
DROP TRIGGER IF EXISTS trg_af_cons_validar_agendamento ON public.agendamentos;
CREATE TRIGGER trg_af_cons_validar_agendamento
  BEFORE INSERT OR UPDATE ON public.agendamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_cons_validar_agendamento();

-- ------------------------------------------------------------
-- 4. Horários livres (para o cliente escolher). Não revela quem agendou.
--    Antecedência mínima de 2 horas; janela máxima de 62 dias.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.af_cons_horarios_livres(p_inicio date, p_fim date, p_duracao integer DEFAULT 60)
RETURNS TABLE (data date, horario time)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio OR p_fim - p_inicio > 62 THEN
    RAISE EXCEPTION 'Período inválido' USING ERRCODE = 'P0001';
  END IF;
  IF p_duracao IS NULL OR p_duracao NOT BETWEEN 15 AND 240 THEN
    RAISE EXCEPTION 'Duração inválida' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
  WITH dias AS (
    SELECT d::date AS dia FROM generate_series(greatest(p_inicio, v_hoje), least(p_fim, v_hoje + 62), interval '1 day') d
  ), slots AS (
    SELECT DISTINCT dd.dia, (disp.hora_inicio + make_interval(mins => s * p_duracao))::time AS h
    FROM dias dd
    JOIN public.consultoria_disponibilidade disp ON disp.ativo AND disp.dia_semana = extract(dow FROM dd.dia)::integer
    CROSS JOIN LATERAL generate_series(0,
      ((extract(epoch FROM disp.hora_fim - disp.hora_inicio)::integer / 60) - p_duracao) / p_duracao) s
    WHERE (extract(epoch FROM disp.hora_fim - disp.hora_inicio)::integer / 60) >= p_duracao
  )
  SELECT sl.dia, sl.h FROM slots sl
  WHERE public.af_cons_inicio(sl.dia, sl.h) >= now() + interval '2 hours'
    AND NOT EXISTS (
      SELECT 1 FROM public.agendamentos a
      WHERE a.data = sl.dia AND a.status IN ('pendente','confirmado','em_andamento')
        AND (extract(epoch FROM a.horario)::integer / 60) < (extract(epoch FROM sl.h)::integer / 60) + p_duracao
        AND (extract(epoch FROM a.horario)::integer / 60) + a.duracao_minutos > (extract(epoch FROM sl.h)::integer / 60))
    AND NOT EXISTS (
      SELECT 1 FROM public.consultoria_bloqueios b
      WHERE sl.dia BETWEEN b.data_inicio AND b.data_fim
        AND (b.hora_inicio IS NULL
             OR ((extract(epoch FROM b.hora_inicio)::integer / 60) < (extract(epoch FROM sl.h)::integer / 60) + p_duracao
                 AND (extract(epoch FROM b.hora_fim)::integer / 60) > (extract(epoch FROM sl.h)::integer / 60))))
  ORDER BY 1, 2;
END $$;

-- ------------------------------------------------------------
-- 5. Ações do cliente
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.af_cons_agendar(p_objetivo text, p_data date, p_horario time, p_observacoes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_nome text; v_whats text; v_id uuid; v_ativo boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(nullif(trim(p.nome), ''), split_part(u.email, '@', 1)), coalesce(p.ativo, true)
    INTO v_nome, v_ativo
    FROM auth.users u LEFT JOIN public.perfis p ON p.id = u.id WHERE u.id = v_uid;
  IF v_ativo IS NOT TRUE THEN RAISE EXCEPTION 'Conta indisponível' USING ERRCODE = '42501'; END IF;
  IF p_objetivo IS NULL OR p_objetivo NOT IN ('organizacao_financeira','sair_dividas','planejamento_investimentos','planejamento_familiar','gestao_empresarial','outros') THEN
    RAISE EXCEPTION 'Selecione o objetivo da consultoria' USING ERRCODE = 'P0001';
  END IF;
  IF length(coalesce(p_observacoes, '')) > 1000 THEN
    RAISE EXCEPTION 'Observações com no máximo 1000 caracteres' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.agendamentos a WHERE a.cliente_id = v_uid
        AND a.status IN ('pendente','confirmado','em_andamento')) >= 2 THEN
    RAISE EXCEPTION 'Você já tem duas consultorias marcadas. Cancele ou conclua uma para agendar outra.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.af_cons_horarios_livres(p_data, p_data, 60) l WHERE l.horario = p_horario) THEN
    RAISE EXCEPTION 'Este horário não está mais disponível. Escolha outro horário.' USING ERRCODE = 'P0001';
  END IF;
  SELECT i.whatsapp INTO v_whats FROM public.consultoria_interesses i
    WHERE i.usuario_id = v_uid ORDER BY i.criado_em DESC LIMIT 1;

  INSERT INTO public.agendamentos (cliente_id, nome, whatsapp, data, horario, objetivo, observacoes, status, duracao_minutos)
  VALUES (v_uid, left(v_nome, 120), v_whats, p_data, p_horario, p_objetivo, nullif(trim(p_observacoes), ''), 'pendente', 60)
  RETURNING id INTO v_id;

  UPDATE public.consultoria_interesses SET status = 'agendado'
    WHERE usuario_id = v_uid AND status IN ('novo','contatado');
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.af_cons_cancelar(p_id uuid, p_motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.agendamentos%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.agendamentos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR a.cliente_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Agendamento não encontrado' USING ERRCODE = '42501';
  END IF;
  IF a.status NOT IN ('pendente','confirmado') THEN
    RAISE EXCEPTION 'Esta consultoria não pode mais ser cancelada' USING ERRCODE = 'P0001';
  END IF;
  IF nullif(trim(p_motivo), '') IS NULL OR length(p_motivo) > 500 THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento (até 500 caracteres)' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.agendamentos
     SET status = 'cancelado', cancelado_por = 'cliente', motivo_cancelamento = trim(p_motivo)
   WHERE id = p_id;
END $$;

-- Reagendar: cliente (dono, antes do início) ou admin. O original fica como
-- 'reagendado' e o novo aponta para ele. O novo horário passa pelas mesmas
-- validações; pedido do cliente volta a 'pendente', do admin já 'confirmado'.
CREATE OR REPLACE FUNCTION public.af_cons_reagendar(p_id uuid, p_data date, p_horario time)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.agendamentos%ROWTYPE; v_admin boolean := public.e_admin(); v_novo uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.agendamentos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR (NOT v_admin AND a.cliente_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Agendamento não encontrado' USING ERRCODE = '42501';
  END IF;
  IF a.status NOT IN ('pendente','confirmado') THEN
    RAISE EXCEPTION 'Esta consultoria não pode ser reagendada' USING ERRCODE = 'P0001';
  END IF;
  IF NOT v_admin AND public.af_cons_inicio(a.data, a.horario) <= now() THEN
    RAISE EXCEPTION 'O horário desta consultoria já passou' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.agendamentos SET status = 'reagendado' WHERE id = p_id;
  IF NOT v_admin AND NOT EXISTS (SELECT 1 FROM public.af_cons_horarios_livres(p_data, p_data, a.duracao_minutos) l WHERE l.horario = p_horario) THEN
    RAISE EXCEPTION 'Este horário não está mais disponível. Escolha outro horário.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.agendamentos (interesse_id, cliente_id, nome, whatsapp, data, horario, objetivo, observacoes,
                                   status, duracao_minutos, reagendado_de, confirmado_em)
  VALUES (a.interesse_id, a.cliente_id, a.nome, a.whatsapp, p_data, p_horario, a.objetivo, a.observacoes,
          CASE WHEN v_admin THEN 'confirmado' ELSE 'pendente' END, a.duracao_minutos, a.id,
          CASE WHEN v_admin THEN now() END)
  RETURNING id INTO v_novo;
  RETURN v_novo;
END $$;

-- ------------------------------------------------------------
-- 6. Notas internas do consultor (nunca visíveis ao cliente)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultoria_notas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  agendamento_id uuid REFERENCES public.agendamentos(id) ON DELETE SET NULL,
  texto          text NOT NULL CHECK (length(trim(texto)) BETWEEN 1 AND 5000),
  criado_por     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  criado_em      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.consultoria_notas ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_cons_notas_cliente ON public.consultoria_notas (cliente_id, criado_em DESC);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='consultoria_notas'
                 AND policyname='Notas: somente admin') THEN
    CREATE POLICY "Notas: somente admin" ON public.consultoria_notas FOR ALL
      USING (public.e_admin()) WITH CHECK (public.e_admin());
  END IF;
END $$;

-- ------------------------------------------------------------
-- 7. Plano financeiro
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.planos_financeiros (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  agendamento_id uuid REFERENCES public.agendamentos(id) ON DELETE SET NULL,
  titulo         text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 120),
  descricao      text CHECK (length(coalesce(descricao,'')) <= 2000),
  diagnostico    text CHECK (length(coalesce(diagnostico,'')) <= 5000),
  status         text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','ativo','concluido','arquivado')),
  data_inicio    date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date),
  data_fim       date,
  criado_por     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  criado_em      timestamptz NOT NULL DEFAULT now(),
  publicado_em   timestamptz,
  concluido_em   timestamptz,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plano_periodo_valido CHECK (data_fim IS NULL OR data_fim >= data_inicio)
);
ALTER TABLE public.planos_financeiros ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_planos_cliente ON public.planos_financeiros (cliente_id);
-- Um único plano ativo por cliente.
CREATE UNIQUE INDEX IF NOT EXISTS uq_planos_um_ativo ON public.planos_financeiros (cliente_id) WHERE status = 'ativo';

CREATE TABLE IF NOT EXISTS public.plano_objetivos (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plano_id            uuid NOT NULL REFERENCES public.planos_financeiros(id) ON DELETE CASCADE,
  ordem               integer NOT NULL DEFAULT 0,
  titulo              text NOT NULL CHECK (length(trim(titulo)) BETWEEN 1 AND 160),
  orientacao          text CHECK (length(coalesce(orientacao,'')) <= 3000),
  tipo                text NOT NULL CHECK (tipo IN ('reserva','meta','investimento','gasto_categoria','gastos_mes','renda_mes','tarefa')),
  vinculo_id          text CHECK (length(coalesce(vinculo_id,'')) <= 80),
  valor_alvo          numeric(14,2) CHECK (valor_alvo IS NULL OR valor_alvo > 0),
  prazo               date,
  prioridade          text NOT NULL DEFAULT 'media' CHECK (prioridade IN ('baixa','media','alta')),
  concluido_em        timestamptz,
  observacoes_cliente text CHECK (length(coalesce(observacoes_cliente,'')) <= 1000),
  criado_em           timestamptz NOT NULL DEFAULT now(),
  atualizado_em       timestamptz NOT NULL DEFAULT now(),
  -- Tipos automáticos precisam de valor de referência; meta e categoria, de vínculo.
  CONSTRAINT objetivo_alvo_necessario CHECK (tipo IN ('tarefa','reserva','meta') OR valor_alvo IS NOT NULL),
  CONSTRAINT objetivo_vinculo_necessario CHECK (tipo NOT IN ('meta','gasto_categoria') OR vinculo_id IS NOT NULL)
);
ALTER TABLE public.plano_objetivos ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_objetivos_plano ON public.plano_objetivos (plano_id, ordem);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planos_financeiros'
                 AND policyname='Planos: admin gerencia') THEN
    CREATE POLICY "Planos: admin gerencia" ON public.planos_financeiros FOR ALL
      USING (public.e_admin()) WITH CHECK (public.e_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='planos_financeiros'
                 AND policyname='Planos: cliente vê os publicados') THEN
    CREATE POLICY "Planos: cliente vê os publicados" ON public.planos_financeiros FOR SELECT
      USING (cliente_id = auth.uid() AND status <> 'rascunho');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='plano_objetivos'
                 AND policyname='Objetivos: admin gerencia') THEN
    CREATE POLICY "Objetivos: admin gerencia" ON public.plano_objetivos FOR ALL
      USING (public.e_admin()) WITH CHECK (public.e_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='plano_objetivos'
                 AND policyname='Objetivos: cliente vê os do plano publicado') THEN
    CREATE POLICY "Objetivos: cliente vê os do plano publicado" ON public.plano_objetivos FOR SELECT
      USING (EXISTS (SELECT 1 FROM public.planos_financeiros p
                     WHERE p.id = plano_id AND p.cliente_id = auth.uid() AND p.status <> 'rascunho'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.af_cons_tocar_atualizado()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN NEW.atualizado_em := now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_af_cons_plano_atualizado ON public.planos_financeiros;
CREATE TRIGGER trg_af_cons_plano_atualizado BEFORE UPDATE ON public.planos_financeiros
  FOR EACH ROW EXECUTE FUNCTION public.af_cons_tocar_atualizado();
DROP TRIGGER IF EXISTS trg_af_cons_objetivo_atualizado ON public.plano_objetivos;
CREATE TRIGGER trg_af_cons_objetivo_atualizado BEFORE UPDATE ON public.plano_objetivos
  FOR EACH ROW EXECUTE FUNCTION public.af_cons_tocar_atualizado();

-- Publica um plano (admin): arquiva o ativo anterior do mesmo cliente.
CREATE OR REPLACE FUNCTION public.af_cons_publicar_plano(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cliente uuid;
BEGIN
  IF NOT public.e_admin() THEN RAISE EXCEPTION 'Acesso restrito ao consultor' USING ERRCODE = '42501'; END IF;
  SELECT cliente_id INTO v_cliente FROM public.planos_financeiros WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plano não encontrado' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plano_objetivos WHERE plano_id = p_id) THEN
    RAISE EXCEPTION 'Adicione ao menos um objetivo antes de publicar' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.planos_financeiros SET status = 'arquivado'
    WHERE cliente_id = v_cliente AND status = 'ativo' AND id <> p_id;
  UPDATE public.planos_financeiros SET status = 'ativo', publicado_em = coalesce(publicado_em, now()), concluido_em = NULL
    WHERE id = p_id;
END $$;

-- Cliente conclui (ou reabre) uma tarefa e registra observação. Para os
-- objetivos automáticos só a observação é aceita.
CREATE OR REPLACE FUNCTION public.af_cons_objetivo_atualizar(p_id uuid, p_concluido boolean, p_observacao text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.plano_objetivos%ROWTYPE; v_status text; v_cliente uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.plano_objetivos WHERE id = p_id FOR UPDATE;
  SELECT p.status, p.cliente_id INTO v_status, v_cliente FROM public.planos_financeiros p WHERE p.id = o.plano_id;
  IF o.id IS NULL OR v_cliente IS DISTINCT FROM auth.uid() OR v_status <> 'ativo' THEN
    RAISE EXCEPTION 'Objetivo não encontrado' USING ERRCODE = '42501';
  END IF;
  IF length(coalesce(p_observacao, '')) > 1000 THEN
    RAISE EXCEPTION 'Observação com no máximo 1000 caracteres' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.plano_objetivos
     SET observacoes_cliente = coalesce(nullif(trim(p_observacao), ''), observacoes_cliente),
         concluido_em = CASE WHEN o.tipo <> 'tarefa' OR p_concluido IS NULL THEN concluido_em
                             WHEN p_concluido THEN coalesce(concluido_em, now()) ELSE NULL END
   WHERE id = p_id;
END $$;

-- ------------------------------------------------------------
-- 8. Notificações da consultoria
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.consultoria_notificacoes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo            text NOT NULL CHECK (tipo IN ('solicitacao_recebida','novo_agendamento','confirmacao','reagendamento',
                    'cancelamento','lembrete_24h','lembrete_15min','sala_aberta','atendimento_concluido',
                    'novo_plano','tarefa_concluida')),
  titulo          text NOT NULL,
  mensagem        text NOT NULL,
  rota            text NOT NULL DEFAULT '/consultoria/agendar' CHECK (rota ~ '^/[a-z0-9/_-]*$'),
  agendamento_id  uuid REFERENCES public.agendamentos(id) ON DELETE CASCADE,
  plano_id        uuid REFERENCES public.planos_financeiros(id) ON DELETE CASCADE,
  enviar_em       timestamptz NOT NULL DEFAULT now(),
  lida_em         timestamptz,
  push_enviado_em timestamptz,
  criado_em       timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.consultoria_notificacoes ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_cons_notif_usuario ON public.consultoria_notificacoes (usuario_id, enviar_em DESC);
CREATE INDEX IF NOT EXISTS idx_cons_notif_push ON public.consultoria_notificacoes (enviar_em) WHERE push_enviado_em IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cons_notif_lembrete ON public.consultoria_notificacoes (agendamento_id, tipo)
  WHERE tipo IN ('lembrete_24h','lembrete_15min');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='consultoria_notificacoes'
                 AND policyname='Notificações: dono vê as já liberadas') THEN
    CREATE POLICY "Notificações: dono vê as já liberadas" ON public.consultoria_notificacoes FOR SELECT
      USING (usuario_id = auth.uid() AND enviar_em <= now());
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.af_cons_notificacoes_marcar_lidas(p_ids uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501'; END IF;
  UPDATE public.consultoria_notificacoes SET lida_em = now()
   WHERE usuario_id = auth.uid() AND lida_em IS NULL AND enviar_em <= now()
     AND (p_ids IS NULL OR id = ANY (p_ids));
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
END $$;

-- Texto "dd/mm às hh:mm".
CREATE OR REPLACE FUNCTION public.af_cons_quando(p_data date, p_horario time)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT to_char(p_data, 'DD/MM') || ' às ' || to_char(p_horario, 'HH24:MI')
$$;

CREATE OR REPLACE FUNCTION public.af_cons_notificar_admins(p_tipo text, p_titulo text, p_msg text, p_ag uuid, p_plano uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id, plano_id)
  SELECT p.id, p_tipo, p_titulo, p_msg, '/admin/agenda', p_ag, p_plano
  FROM public.perfis p WHERE p.papel = 'admin' AND coalesce(p.ativo, true)
$$;

CREATE OR REPLACE FUNCTION public.af_cons_notificar_agendamento()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_ini timestamptz := public.af_cons_inicio(NEW.data, NEW.horario);
  v_quando text := public.af_cons_quando(NEW.data, NEW.horario);
  v_rota constant text := '/consultoria/agendar';
BEGIN
  IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.status = OLD.status THEN RETURN NEW; END IF;

  -- Saiu de um estado ativo: lembretes futuros deixam de valer.
  IF NEW.status IN ('cancelado','reagendado','concluido') THEN
    DELETE FROM public.consultoria_notificacoes
     WHERE agendamento_id = NEW.id AND tipo IN ('lembrete_24h','lembrete_15min') AND enviar_em > now();
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status = 'pendente' THEN
    INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id)
    VALUES (NEW.cliente_id, CASE WHEN NEW.reagendado_de IS NULL THEN 'solicitacao_recebida' ELSE 'reagendamento' END,
            CASE WHEN NEW.reagendado_de IS NULL THEN 'Pedido de consultoria recebido' ELSE 'Novo horário solicitado' END,
            'Consultoria em ' || v_quando || '. Você será avisado quando o consultor confirmar.', v_rota, NEW.id);
    PERFORM public.af_cons_notificar_admins('novo_agendamento',
      CASE WHEN NEW.reagendado_de IS NULL THEN 'Nova solicitação de consultoria' ELSE 'Cliente reagendou a consultoria' END,
      coalesce(NEW.nome, 'Cliente') || ' — ' || v_quando || '. Confirme na agenda.', NEW.id, NULL);
  END IF;

  IF NEW.status = 'confirmado' AND (TG_OP = 'INSERT' OR OLD.status <> 'confirmado') THEN
    INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id)
    VALUES (NEW.cliente_id, CASE WHEN NEW.reagendado_de IS NOT NULL AND TG_OP = 'INSERT' THEN 'reagendamento' ELSE 'confirmacao' END,
            CASE WHEN NEW.reagendado_de IS NOT NULL AND TG_OP = 'INSERT' THEN 'Consultoria reagendada' ELSE 'Consultoria confirmada' END,
            'Sua consultoria está marcada para ' || v_quando || '.', v_rota, NEW.id);
    INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id, enviar_em)
    SELECT NEW.cliente_id, l.tipo, l.titulo, l.msg, v_rota, NEW.id, l.quando
    FROM (VALUES
      ('lembrete_24h',   'Consultoria amanhã',          'Lembrete: sua consultoria é ' || v_quando || '.', v_ini - interval '24 hours'),
      ('lembrete_15min', 'Consultoria em 15 minutos',   'Prepare-se: a sala abre em instantes.',          v_ini - interval '15 minutes')
    ) AS l(tipo, titulo, msg, quando)
    WHERE l.quando > now()
    ON CONFLICT DO NOTHING;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status = 'em_andamento' THEN
    INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id)
    VALUES (NEW.cliente_id, 'sala_aberta', 'Sua consultoria começou', 'O consultor abriu a sala. Toque para entrar.', v_rota, NEW.id);
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status = 'cancelado' THEN
    IF NEW.cancelado_por = 'cliente' THEN
      PERFORM public.af_cons_notificar_admins('cancelamento', 'Cliente cancelou a consultoria',
        coalesce(NEW.nome, 'Cliente') || ' — ' || v_quando || '.', NEW.id, NULL);
    ELSE
      INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id)
      VALUES (NEW.cliente_id, 'cancelamento', 'Consultoria cancelada',
              'A consultoria de ' || v_quando || ' foi cancelada' ||
              coalesce(': ' || nullif(trim(NEW.motivo_cancelamento), ''), '.'), v_rota, NEW.id);
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status = 'concluido' THEN
    INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, agendamento_id)
    VALUES (NEW.cliente_id, 'atendimento_concluido', 'Atendimento concluído',
            'O resumo e os próximos passos estão no seu histórico de atendimentos.', v_rota, NEW.id);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_af_cons_notificar_agendamento ON public.agendamentos;
CREATE TRIGGER trg_af_cons_notificar_agendamento
  AFTER INSERT OR UPDATE OF status ON public.agendamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_cons_notificar_agendamento();

CREATE OR REPLACE FUNCTION public.af_cons_notificar_plano()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'ativo' AND (TG_OP = 'INSERT' OR OLD.status <> 'ativo') THEN
    INSERT INTO public.consultoria_notificacoes (usuario_id, tipo, titulo, mensagem, rota, plano_id)
    VALUES (NEW.cliente_id, 'novo_plano', 'Seu plano financeiro está disponível',
            left(NEW.titulo, 120), '/planos/meu', NEW.id);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_af_cons_notificar_plano ON public.planos_financeiros;
CREATE TRIGGER trg_af_cons_notificar_plano
  AFTER INSERT OR UPDATE OF status ON public.planos_financeiros
  FOR EACH ROW EXECUTE FUNCTION public.af_cons_notificar_plano();

CREATE OR REPLACE FUNCTION public.af_cons_notificar_tarefa()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_nome text;
BEGIN
  IF NEW.concluido_em IS NOT NULL AND OLD.concluido_em IS NULL AND NOT public.e_admin() THEN
    SELECT coalesce(nullif(trim(pf.nome), ''), 'Cliente') INTO v_nome
      FROM public.planos_financeiros p LEFT JOIN public.perfis pf ON pf.id = p.cliente_id WHERE p.id = NEW.plano_id;
    PERFORM public.af_cons_notificar_admins('tarefa_concluida', 'Tarefa do plano concluída',
      v_nome || ' concluiu: ' || left(NEW.titulo, 100), NULL, NEW.plano_id);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_af_cons_notificar_tarefa ON public.plano_objetivos;
CREATE TRIGGER trg_af_cons_notificar_tarefa
  AFTER UPDATE OF concluido_em ON public.plano_objetivos
  FOR EACH ROW EXECUTE FUNCTION public.af_cons_notificar_tarefa();

-- Fila do push (somente service_role, usada pela Edge Function push-consultoria).
-- Reserva as notificações liberadas há menos de 6 horas e ainda não enviadas.
CREATE OR REPLACE FUNCTION public.af_cons_push_reservar(p_limite integer DEFAULT 200)
RETURNS TABLE (notificacao_id uuid, usuario_id uuid, titulo text, mensagem text, rota text, tipo text)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.consultoria_notificacoes n SET push_enviado_em = now()
   WHERE n.id IN (SELECT x.id FROM public.consultoria_notificacoes x
                   WHERE x.push_enviado_em IS NULL AND x.enviar_em <= now() AND x.enviar_em > now() - interval '6 hours'
                   ORDER BY x.enviar_em LIMIT least(greatest(coalesce(p_limite, 200), 1), 500)
                   FOR UPDATE SKIP LOCKED)
  RETURNING n.id, n.usuario_id, n.titulo, n.mensagem, n.rota, n.tipo
$$;

-- ------------------------------------------------------------
-- 9. Privilégios
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.af_cons_horarios_livres(date, date, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.af_cons_agendar(text, date, time, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.af_cons_cancelar(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.af_cons_reagendar(uuid, date, time) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.af_cons_publicar_plano(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.af_cons_objetivo_atualizar(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.af_cons_notificacoes_marcar_lidas(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_cons_horarios_livres(date, date, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_agendar(text, date, time, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_cancelar(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_reagendar(uuid, date, time) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_publicar_plano(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_objetivo_atualizar(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_notificacoes_marcar_lidas(uuid[]) TO authenticated;
-- Funções internas: ninguém chama diretamente pela API.
REVOKE ALL ON FUNCTION public.af_cons_notificar_admins(text, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.af_cons_push_reservar(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_cons_push_reservar(integer) TO service_role;

GRANT SELECT ON public.consultoria_notificacoes TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.consultoria_notificacoes FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.consultoria_disponibilidade, public.consultoria_bloqueios,
  public.consultoria_notas, public.planos_financeiros, public.plano_objetivos TO authenticated;
REVOKE ALL ON public.consultoria_disponibilidade, public.consultoria_bloqueios, public.consultoria_notas,
  public.planos_financeiros, public.plano_objetivos, public.consultoria_notificacoes FROM anon;

COMMIT;
NOTIFY pgrst, 'reload schema';

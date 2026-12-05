-- Almeida Família — notificações push da família (Etapa 9).
-- Eventos do grupo entram numa fila por destinatário, respeitando as preferências
-- individuais (af_familia_notif_preferencias) e o fuso de af_notificacao_preferencias.
-- A Edge Function push-familia reserva e envia (service_role). Os textos nunca trazem
-- valores em dinheiro (aparecem na tela bloqueada). Quem gerou o evento não é avisado.
-- Falha ao enfileirar nunca bloqueia a operação original.
-- Aplicar depois de 202612060002 e de 202612030003. Idempotente. Somente DEV.
BEGIN;

CREATE TABLE IF NOT EXISTS public.af_familia_notif_preferencias (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  despesas boolean NOT NULL DEFAULT true,
  acertos boolean NOT NULL DEFAULT true,
  compras boolean NOT NULL DEFAULT false,
  mesadas boolean NOT NULL DEFAULT true,
  metas boolean NOT NULL DEFAULT true,
  silencio_inicio time NOT NULL DEFAULT '22:00',
  silencio_fim time NOT NULL DEFAULT '07:00',
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.af_familia_notif_preferencias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_notif_preferencias FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.af_familia_notif_preferencias TO authenticated;
GRANT INSERT (usuario_id, ativo, despesas, acertos, compras, mesadas, metas, silencio_inicio, silencio_fim) ON public.af_familia_notif_preferencias TO authenticated;
GRANT UPDATE (usuario_id, ativo, despesas, acertos, compras, mesadas, metas, silencio_inicio, silencio_fim) ON public.af_familia_notif_preferencias TO authenticated;
GRANT ALL ON public.af_familia_notif_preferencias TO service_role;
DROP POLICY IF EXISTS af_fam_notif_pref_dono ON public.af_familia_notif_preferencias;
CREATE POLICY af_fam_notif_pref_dono ON public.af_familia_notif_preferencias FOR ALL TO authenticated
  USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.af_familia_notif_fila (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  destinatario uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('despesas', 'acertos', 'compras', 'mesadas', 'metas')),
  titulo text NOT NULL CHECK (length(titulo) BETWEEN 1 AND 80),
  corpo text NOT NULL CHECK (length(corpo) BETWEEN 1 AND 180),
  chave text NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'reservado', 'aceito', 'falha', 'cancelado', 'sem_inscricao', 'expirado')),
  tentativas smallint NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  enviado_em timestamptz,
  UNIQUE (destinatario, chave)
);
CREATE INDEX IF NOT EXISTS af_fam_notif_fila_pend_idx ON public.af_familia_notif_fila (criado_em) WHERE status = 'pendente';
ALTER TABLE public.af_familia_notif_fila ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_notif_fila FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.af_familia_notif_fila TO service_role;

-- Enfileira para os integrantes ativos (exceto o autor), conforme a preferência do tipo.
CREATE OR REPLACE FUNCTION public.af_familia_notif_enfileirar(p_group uuid, p_autor uuid, p_tipo text, p_titulo text, p_corpo text, p_chave text, p_destinos uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n integer := 0;
BEGIN
  BEGIN
    INSERT INTO public.af_familia_notif_fila (group_id, destinatario, tipo, titulo, corpo, chave)
    SELECT p_group, m.user_id, p_tipo, left(p_titulo, 80), left(p_corpo, 180), p_chave
      FROM public.family_members m
      LEFT JOIN public.af_familia_notif_preferencias pr ON pr.usuario_id = m.user_id
     WHERE m.group_id = p_group AND m.ativo AND m.user_id IS DISTINCT FROM p_autor
       AND (p_destinos IS NULL OR m.user_id = ANY (p_destinos))
       AND coalesce(pr.ativo, true)
       AND CASE p_tipo WHEN 'despesas' THEN coalesce(pr.despesas, true) WHEN 'acertos' THEN coalesce(pr.acertos, true)
                       WHEN 'compras' THEN coalesce(pr.compras, false) WHEN 'mesadas' THEN coalesce(pr.mesadas, true)
                       WHEN 'metas' THEN coalesce(pr.metas, true) ELSE false END
    ON CONFLICT (destinatario, chave) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'af_familia_notif_enfileirar: %', SQLERRM;
    RETURN 0;
  END;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_notif_enfileirar(uuid, uuid, text, text, text, text, uuid[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_primeiro_nome(p_uid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(nullif(split_part(trim(coalesce(p.nome, '')), ' ', 1), ''), 'Alguém') FROM (SELECT p_uid AS id) x LEFT JOIN public.perfis p ON p.id = x.id
$$;
REVOKE ALL ON FUNCTION public.af_familia_primeiro_nome(uuid) FROM PUBLIC, anon, authenticated;

-- Gatilhos dos eventos. Itens compartilhados do Pessoal não geram aviso (o dono já sabe e a
-- descrição pode estar oculta).
CREATE OR REPLACE FUNCTION public.af_familia_notif_evento() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_g uuid; v_nome text; v_meta record; v_total bigint;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'af_familia_lancamentos' THEN
      IF NEW.origem_tipo IS NULL AND NEW.tipo = 'despesa' AND NEW.categoria <> 'mesada' THEN
        PERFORM public.af_familia_notif_enfileirar(NEW.group_id, NEW.criado_por, 'despesas', 'Nova despesa da família',
          public.af_familia_primeiro_nome(NEW.criado_por) || ' registrou: ' || NEW.descricao, 'lanc:' || coalesce(NEW.parcelamento_id, NEW.id)::text);
      END IF;
    ELSIF TG_TABLE_NAME = 'family_expense_splits' THEN
      PERFORM public.af_familia_notif_enfileirar(NEW.group_id, NEW.paid_by, 'acertos', 'Nova despesa dividida',
        public.af_familia_primeiro_nome(NEW.paid_by) || ' pagou "' || NEW.descricao || '". Confira sua parte.', 'div:' || NEW.id::text);
    ELSIF TG_TABLE_NAME = 'af_familia_acertos' THEN
      PERFORM public.af_familia_notif_enfileirar(NEW.group_id, NEW.criado_por, 'acertos',
        CASE WHEN NEW.tipo = 'parcial' THEN 'Pagamento parcial registrado' ELSE 'Acerto registrado' END,
        public.af_familia_primeiro_nome(NEW.criado_por) || CASE WHEN NEW.tipo = 'parcial' THEN ' registrou um pagamento parcial com você.' ELSE ' registrou o acerto de contas com você.' END,
        'acerto:' || NEW.id::text, ARRAY[CASE WHEN NEW.de_id = NEW.criado_por THEN NEW.para_id ELSE NEW.de_id END]);
    ELSIF TG_TABLE_NAME = 'af_familia_compras' THEN
      -- No máximo um aviso por hora e grupo, para não incomodar a cada item.
      PERFORM public.af_familia_notif_enfileirar(NEW.group_id, NEW.criado_por, 'compras', 'Lista de compras',
        public.af_familia_primeiro_nome(NEW.criado_por) || ' adicionou itens à lista.', 'compras:' || NEW.group_id::text || ':' || to_char(now(), 'YYYYMMDDHH24'));
    ELSIF TG_TABLE_NAME = 'af_familia_mesadas_pagamentos' THEN
      SELECT beneficiario INTO v_nome FROM public.af_familia_mesadas WHERE id = NEW.mesada_id;
      PERFORM public.af_familia_notif_enfileirar(NEW.group_id, NEW.pago_por, 'mesadas', 'Mesada paga',
        'A mesada de ' || coalesce(v_nome, 'um integrante') || ' foi paga.', 'mesada:' || NEW.id::text);
    ELSIF TG_TABLE_NAME = 'family_goal_contributions' THEN
      SELECT g.id, g.group_id, g.nome, g.valor_alvo INTO v_meta FROM public.family_goals g WHERE g.id = NEW.goal_id;
      SELECT coalesce(sum(c.valor), 0) INTO v_total FROM public.family_goal_contributions c WHERE c.goal_id = NEW.goal_id;
      IF v_total >= v_meta.valor_alvo AND v_total - NEW.valor < v_meta.valor_alvo THEN
        PERFORM public.af_familia_notif_enfileirar(v_meta.group_id, NULL, 'metas', 'Meta atingida! 🎉', 'A família completou a meta "' || v_meta.nome || '".', 'meta-ok:' || v_meta.id::text);
      ELSE
        PERFORM public.af_familia_notif_enfileirar(v_meta.group_id, NEW.contributor_id, 'metas', 'Nova contribuição',
          public.af_familia_primeiro_nome(NEW.contributor_id) || ' contribuiu para a meta "' || v_meta.nome || '".', 'meta:' || NEW.id::text);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'af_familia_notif_evento: %', SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_notif_evento() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_lancamentos;
-- Parcelamento: um aviso só (a chave usa o parcelamento_id).
CREATE TRIGGER af_fam_notif AFTER INSERT ON public.af_familia_lancamentos FOR EACH ROW EXECUTE FUNCTION public.af_familia_notif_evento();
DROP TRIGGER IF EXISTS af_fam_notif ON public.family_expense_splits;
CREATE TRIGGER af_fam_notif AFTER INSERT ON public.family_expense_splits FOR EACH ROW EXECUTE FUNCTION public.af_familia_notif_evento();
DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_acertos;
CREATE TRIGGER af_fam_notif AFTER INSERT ON public.af_familia_acertos FOR EACH ROW EXECUTE FUNCTION public.af_familia_notif_evento();
DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_compras;
CREATE TRIGGER af_fam_notif AFTER INSERT ON public.af_familia_compras FOR EACH ROW EXECUTE FUNCTION public.af_familia_notif_evento();
DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_mesadas_pagamentos;
CREATE TRIGGER af_fam_notif AFTER INSERT ON public.af_familia_mesadas_pagamentos FOR EACH ROW EXECUTE FUNCTION public.af_familia_notif_evento();
DROP TRIGGER IF EXISTS af_fam_notif ON public.family_goal_contributions;
CREATE TRIGGER af_fam_notif AFTER INSERT ON public.family_goal_contributions FOR EACH ROW EXECUTE FUNCTION public.af_familia_notif_evento();

-- Reserva para envio (service_role). Fora do horário de silêncio do destinatário (no fuso
-- dele), com inscrição push ativa. Itens com mais de 24 h expiram. SKIP LOCKED: duas
-- execuções simultâneas nunca reservam o mesmo aviso.
CREATE OR REPLACE FUNCTION public.af_familia_notif_reservar(p_limite integer DEFAULT 100)
RETURNS TABLE(id uuid, destinatario uuid, sub_id uuid, subscription jsonb, titulo text, corpo text, tipo text, group_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.af_familia_notif_fila f SET status = 'expirado' WHERE f.status IN ('pendente', 'reservado') AND f.criado_em < now() - interval '24 hours';
  -- Ex-integrante não recebe avisos pendentes do grupo.
  UPDATE public.af_familia_notif_fila f SET status = 'cancelado' WHERE f.status = 'pendente'
     AND NOT EXISTS (SELECT 1 FROM public.family_members m WHERE m.group_id = f.group_id AND m.user_id = f.destinatario AND m.ativo);
  UPDATE public.af_familia_notif_fila f SET status = 'sem_inscricao' WHERE f.status = 'pendente'
     AND NOT EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.usuario_id = f.destinatario AND s.ativo);
  RETURN QUERY
  WITH cand AS (
    SELECT f.id FROM public.af_familia_notif_fila f
      LEFT JOIN public.af_familia_notif_preferencias pr ON pr.usuario_id = f.destinatario
      LEFT JOIN public.af_notificacao_preferencias np ON np.usuario_id = f.destinatario
     WHERE f.status = 'pendente'
       AND NOT (CASE WHEN coalesce(pr.silencio_inicio, time '22:00') > coalesce(pr.silencio_fim, time '07:00')
                     THEN (now() AT TIME ZONE coalesce(np.fuso, 'America/Sao_Paulo'))::time >= coalesce(pr.silencio_inicio, time '22:00')
                       OR (now() AT TIME ZONE coalesce(np.fuso, 'America/Sao_Paulo'))::time < coalesce(pr.silencio_fim, time '07:00')
                     ELSE (now() AT TIME ZONE coalesce(np.fuso, 'America/Sao_Paulo'))::time >= pr.silencio_inicio
                       AND (now() AT TIME ZONE coalesce(np.fuso, 'America/Sao_Paulo'))::time < pr.silencio_fim END)
     ORDER BY f.criado_em
     LIMIT greatest(1, least(coalesce(p_limite, 100), 500))
     FOR UPDATE OF f SKIP LOCKED
  ), res AS (
    UPDATE public.af_familia_notif_fila f SET status = 'reservado', tentativas = f.tentativas + 1
      FROM cand WHERE f.id = cand.id
    RETURNING f.id, f.destinatario, f.titulo, f.corpo, f.tipo, f.group_id
  )
  SELECT r.id, r.destinatario, s.id, s.subscription, r.titulo, r.corpo, r.tipo, r.group_id
    FROM res r
    JOIN LATERAL (SELECT s.id, s.subscription FROM public.push_subscriptions s WHERE s.usuario_id = r.destinatario AND s.ativo
                   ORDER BY s.atualizado_em DESC NULLS LAST, s.id LIMIT 1) s ON true;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_notif_reservar(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_notif_reservar(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.af_familia_notif_concluir(p_id uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_status NOT IN ('aceito', 'falha', 'expirado', 'cancelado') THEN RAISE EXCEPTION 'Status inválido' USING ERRCODE = '22023'; END IF;
  -- Falha volta para a fila (até 3 tentativas).
  UPDATE public.af_familia_notif_fila SET
    status = CASE WHEN p_status = 'falha' AND tentativas < 3 THEN 'pendente' ELSE p_status END,
    enviado_em = CASE WHEN p_status = 'aceito' THEN now() END
   WHERE id = p_id AND status = 'reservado';
END $$;
REVOKE ALL ON FUNCTION public.af_familia_notif_concluir(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_notif_concluir(uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;

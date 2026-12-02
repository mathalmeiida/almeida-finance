-- ============================================================
-- Auditoria 2026-12: segurança do sistema de pagamento de faturas
--
-- Problemas corrigidos (origem: 2026-10_sistema_pagamentos_final.sql):
--  1) validar_pagamento_fatura, buscar_resumo_fatura, buscar_historico_pagamentos
--     e estornar_pagamento eram SECURITY DEFINER, sem checagem de dono, sem
--     search_path e executáveis por PUBLIC/anon. Qualquer pessoa podia ler
--     pagamentos/faturas de outros usuários (buscar_historico_pagamentos com
--     parâmetros NULL) ou estornar pagamento alheio (estornar_pagamento).
--     Correção: passam a SECURITY INVOKER (a RLS de faturas_cartao e
--     pagamentos_fatura filtra pelo dono), com search_path fixo, sem acesso
--     de anon.
--  2) A policy de INSERT em pagamentos_fatura só conferia usuario_id; um
--     usuário podia apontar fatura_id de outro usuário e o trigger SECURITY
--     DEFINER atualizava a fatura alheia. Correção: trigger BEFORE que exige
--     que a fatura pertença a quem paga.
--  3) Só o RPC (cliente) impedia pagamento maior que o saldo da fatura, o que
--     permitia pagar a mais em duplo clique/concorrência. Correção: o mesmo
--     trigger BEFORE trava a fatura (FOR UPDATE) e recusa soma > valor_total.
--
-- Idempotente. Aplicar primeiro em DEV.
-- ============================================================

-- 1) Funções expostas via RPC: invoker + search_path + sem anon -------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('validar_pagamento_fatura', 'buscar_resumo_fatura',
                        'buscar_historico_pagamentos', 'estornar_pagamento')
  LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY INVOKER SET search_path = public, pg_temp', r.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
  END LOOP;
END $$;

-- A função de trigger não deve ser chamável como RPC e precisa de search_path.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'atualizar_fatura_apos_pagamento'
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END $$;

-- 2 e 3) Dono da fatura + limite de pagamento, com trava de concorrência -----
CREATE OR REPLACE FUNCTION public.af_validar_pagamento_fatura_dono()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_dono        uuid;
  v_total       numeric;
  v_ja_pago     numeric;
BEGIN
  -- Lock da fatura: serializa pagamentos simultâneos da mesma fatura.
  SELECT usuario_id, valor_total INTO v_dono, v_total
  FROM public.faturas_cartao
  WHERE id = NEW.fatura_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fatura não encontrada' USING ERRCODE = 'P0002';
  END IF;

  IF v_dono IS DISTINCT FROM NEW.usuario_id THEN
    RAISE EXCEPTION 'Fatura não pertence ao usuário do pagamento' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' AND COALESCE(NEW.estornado, FALSE) = FALSE THEN
    SELECT COALESCE(SUM(valor_pago), 0) INTO v_ja_pago
    FROM public.pagamentos_fatura
    WHERE fatura_id = NEW.fatura_id AND COALESCE(estornado, FALSE) = FALSE;

    IF v_ja_pago + NEW.valor_pago > v_total + 0.005 THEN
      RAISE EXCEPTION 'O pagamento ultrapassa o valor que falta pagar da fatura'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.af_validar_pagamento_fatura_dono() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS af_trg_validar_pagamento_fatura_dono ON public.pagamentos_fatura;
CREATE TRIGGER af_trg_validar_pagamento_fatura_dono
  BEFORE INSERT OR UPDATE OF fatura_id, usuario_id ON public.pagamentos_fatura
  FOR EACH ROW
  EXECUTE FUNCTION public.af_validar_pagamento_fatura_dono();

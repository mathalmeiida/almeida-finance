-- ROLLBACK das migrations do Almeida Família 202612050001..202612060004.
-- Não apaga dados: tabelas e colunas novas ficam (sem uso pelo app anterior).
-- Desfaz o que muda comportamento: agendamento e avisos push, gatilhos novos em tabelas
-- existentes, RPCs novas, e restaura af_familia_fin_config da 202612030001.
-- Não toca a sincronização Pessoal → Família (202612040002/0003) nem family_goals.
-- Depois deste SQL: remover a função push-familia (supabase functions delete push-familia)
-- e publicar o front anterior (main). O front da branch também tolera a ausência das RPCs.
-- Reaplicar as migrations depois do rollback é seguro (todas idempotentes).
BEGIN;

-- 202612060004: agendamento
DO $$ BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'af-push-familia';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.af_familia_push_disparar();

-- 202612060003: avisos (gatilhos em tabelas já existentes primeiro)
DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_lancamentos;
DROP TRIGGER IF EXISTS af_fam_notif ON public.family_expense_splits;
DROP TRIGGER IF EXISTS af_fam_notif ON public.family_goal_contributions;
DO $$ BEGIN
  IF to_regclass('public.af_familia_acertos') IS NOT NULL THEN DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_acertos; END IF;
  IF to_regclass('public.af_familia_compras') IS NOT NULL THEN DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_compras; END IF;
  IF to_regclass('public.af_familia_mesadas_pagamentos') IS NOT NULL THEN DROP TRIGGER IF EXISTS af_fam_notif ON public.af_familia_mesadas_pagamentos; END IF;
END $$;
DROP FUNCTION IF EXISTS public.af_familia_notif_evento();
DROP FUNCTION IF EXISTS public.af_familia_notif_enfileirar(uuid, uuid, text, text, text, text, uuid[]);
DROP FUNCTION IF EXISTS public.af_familia_notif_reservar(integer);
DROP FUNCTION IF EXISTS public.af_familia_notif_concluir(uuid, text);
DROP FUNCTION IF EXISTS public.af_familia_primeiro_nome(uuid);
DO $$ BEGIN
  IF to_regclass('public.af_familia_notif_fila') IS NOT NULL THEN
    UPDATE public.af_familia_notif_fila SET status = 'cancelado' WHERE status IN ('pendente', 'reservado');
  END IF;
END $$;

-- 202612060002: mesadas (RPCs)
DROP FUNCTION IF EXISTS public.af_familia_mesada_pagar(uuid, uuid, date);
DROP FUNCTION IF EXISTS public.af_familia_mesada_estornar(uuid, uuid);
DROP FUNCTION IF EXISTS public.af_familia_mesada_periodo(text, date);

-- 202612060001: acertos (RPCs)
DROP FUNCTION IF EXISTS public.af_familia_pagar_acerto(uuid, uuid, bigint);
DROP FUNCTION IF EXISTS public.af_familia_quitar_acerto(uuid, uuid);
DROP FUNCTION IF EXISTS public.af_familia_acerto_desfazer(uuid, uuid);
DROP FUNCTION IF EXISTS public.af_familia_acerto_registrar(uuid, uuid, bigint);

-- 202612050002: renda (gatilho em family_members e RPCs)
DROP TRIGGER IF EXISTS af_fam_renda_membro_saiu ON public.family_members;
DROP FUNCTION IF EXISTS public.af_familia_renda_membro_saiu();
DROP FUNCTION IF EXISTS public.af_familia_renda_definir(uuid, bigint, boolean);
DROP FUNCTION IF EXISTS public.af_familia_rendas_listar(uuid);

-- 202612050001: modelo financeiro. Restaura a versão de 202612030001 (sem modelo_financeiro).
DROP FUNCTION IF EXISTS public.af_familia_modelo_definir(uuid, text);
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

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Remoção definitiva dos dados (SOMENTE com autorização explícita, depois de backup):
-- DROP TABLE IF EXISTS public.af_familia_notif_fila, public.af_familia_notif_preferencias,
--   public.af_familia_mesadas_pagamentos, public.af_familia_mesadas, public.af_familia_compras,
--   public.af_familia_acertos, public.af_familia_rendas;
-- ALTER TABLE public.family_groups DROP COLUMN IF EXISTS modelo_financeiro;

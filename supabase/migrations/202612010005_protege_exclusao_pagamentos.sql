-- ============================================================
-- Auditoria 2026-12 (fase 2): exclusão indevida de pagamentos de fatura
--
-- O trigger atualizar_fatura_apos_pagamento só roda em INSERT/UPDATE. Um DELETE
-- direto em pagamentos_fatura (a RLS permite ao dono) deixava a fatura com
-- valor_pago_acumulado/pago/limite_liberado desatualizados e a despesa gerada
-- pelo pagamento órfã. O caminho correto é o ESTORNO (UPDATE estornado = true),
-- que recalcula a fatura e remove a despesa.
--
-- Regra desta migration: apagar um pagamento NÃO estornado é recusado, exceto
-- quando a própria fatura (ou o usuário) está sendo apagada em cascata, como em
-- zerar_dados_financeiros(), exclusão de cartão ou exclusão de conta.
-- Pagamentos já estornados podem ser apagados (não entram na soma da fatura).
--
-- Como detecta a cascata: o DELETE em cascata roda depois da exclusão do pai na
-- mesma transação; então a fatura (ou o usuário) já não existe quando o
-- trigger dispara. A função é SECURITY DEFINER só para poder consultar
-- auth.users; ela apenas lê e levanta erro.
--
-- Também: as RPCs de movimentação de investimento tinham REVOKE só de PUBLIC;
-- no Supabase o papel anon recebe EXECUTE por privilégio padrão, então precisa
-- ser revogado explicitamente.
--
-- Idempotente. Aplicar primeiro em DEV e rodar
-- supabase/tests/auditoria_2026_12_verificacao.sql.
-- ============================================================

CREATE OR REPLACE FUNCTION public.af_bloquear_exclusao_pagamento_fatura()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF COALESCE(OLD.estornado, FALSE) = FALSE
     AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.usuario_id)
     AND EXISTS (SELECT 1 FROM public.faturas_cartao f WHERE f.id = OLD.fatura_id)
  THEN
    RAISE EXCEPTION 'Este pagamento não pode ser apagado. Use "Estornar pagamento" para desfazê-lo.'
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.af_bloquear_exclusao_pagamento_fatura() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS af_trg_bloquear_exclusao_pagamento_fatura ON public.pagamentos_fatura;
CREATE TRIGGER af_trg_bloquear_exclusao_pagamento_fatura
  BEFORE DELETE ON public.pagamentos_fatura
  FOR EACH ROW
  EXECUTE FUNCTION public.af_bloquear_exclusao_pagamento_fatura();

-- RPCs de investimento: sem acesso do anon -------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('registrar_movimentacao_investimento', 'excluir_movimentacao_investimento')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
  END LOOP;
END $$;

-- Rollback de 202612070001_af_empresa_v3.sql (somente DEV).
-- Volta funções e permissões ao estado da v2 + estornos. Mantém as colunas
-- novas e seus dados (contraparte, série, reserva) para não perder informação.
-- Idempotente.
BEGIN;
REVOKE INSERT (contraparte, serie_id, parcela, parcelas) ON public.af_empresa_lancamentos FROM authenticated;
REVOKE UPDATE (contraparte) ON public.af_empresa_lancamentos FROM authenticated;
DROP FUNCTION IF EXISTS public.af_empresa_excluir_serie(uuid);
DROP FUNCTION IF EXISTS public.af_empresa_definir_reserva(uuid, integer);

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
REVOKE ALL ON FUNCTION public.af_emp_lanc_guarda() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;

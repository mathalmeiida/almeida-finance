-- ============================================================
-- Auditoria 2026-12: autoatribuição de plano no INSERT em perfis
--
-- validar_insert_perfil (20261119000002_perfis_security_fix.sql) usava
-- COALESCE(NEW.subscription_plan, 'free'): um usuário comum que conseguisse
-- inserir a própria linha em perfis (por exemplo após a linha ser apagada)
-- poderia informar subscription_plan = 'plus' e ganhar recursos pagos.
--
-- Correção: para chamadas feitas por um usuário autenticado que não é admin,
-- o plano de um INSERT é sempre 'free'. Fluxos de backend (auth.uid() nulo,
-- como o trigger de signup e service_role) continuam livres.
--
-- Idempotente. Aplicar primeiro em DEV.
-- ============================================================

CREATE OR REPLACE FUNCTION public.validar_insert_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.e_admin() THEN
    NEW.papel := 'user';
    IF auth.uid() IS NOT NULL THEN
      NEW.subscription_plan := 'free';
    ELSE
      NEW.subscription_plan := COALESCE(NEW.subscription_plan, 'free');
    END IF;
    NEW.plano_override := FALSE;
    NEW.ativo := TRUE;
  END IF;

  RETURN NEW;
END;
$$;

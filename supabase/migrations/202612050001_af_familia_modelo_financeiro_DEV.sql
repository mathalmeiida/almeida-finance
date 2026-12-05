-- Almeida Família — modelo financeiro do grupo (Etapa 2).
--   separadas: cada integrante mantém as próprias contas; a família só divide despesas.
--   parcial:   caixa familiar para despesas comuns + contas pessoais independentes.
--   tudo:      renda e despesas totalmente compartilhadas no caixa familiar.
-- Grupos que já têm saldo do caixa configurado ficam em 'parcial' (nada some da tela).
-- Mantém af_familia_fin_definir intacta; o modelo tem RPC própria, só do administrador.
-- Aplicar depois de 202612030001. Idempotente. Somente DEV até validação.
BEGIN;

ALTER TABLE public.family_groups ADD COLUMN IF NOT EXISTS modelo_financeiro text;
UPDATE public.family_groups SET modelo_financeiro = CASE WHEN saldo_inicial_data IS NOT NULL THEN 'parcial' ELSE 'separadas' END
 WHERE modelo_financeiro IS NULL;
ALTER TABLE public.family_groups ALTER COLUMN modelo_financeiro SET DEFAULT 'separadas';
ALTER TABLE public.family_groups ALTER COLUMN modelo_financeiro SET NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_fam_modelo_ck') THEN
    ALTER TABLE public.family_groups ADD CONSTRAINT af_fam_modelo_ck CHECK (modelo_financeiro IN ('separadas', 'parcial', 'tudo'));
  END IF;
END $$;

-- Mesma assinatura e mesmas regras de acesso da versão de 202612030001, com o modelo no retorno.
CREATE OR REPLACE FUNCTION public.af_familia_fin_config(p_group uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object('saldo_inicial_centavos', g.saldo_inicial_centavos, 'saldo_inicial_data', g.saldo_inicial_data,
           'reserva_percentual', g.reserva_percentual, 'modelo_financeiro', g.modelo_financeiro, 'papel', public.af_familia_papel(p_group))
    INTO r FROM public.family_groups g WHERE g.id = p_group AND g.ativo;
  IF r IS NULL THEN RAISE EXCEPTION 'Grupo não encontrado' USING ERRCODE = 'P0002'; END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_fin_config(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_fin_config(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_modelo_definir(p_group uuid, p_modelo text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Somente o administrador do grupo pode alterar' USING ERRCODE = '42501';
  END IF;
  IF p_modelo IS NULL OR p_modelo NOT IN ('separadas', 'parcial', 'tudo') THEN RAISE EXCEPTION 'Modelo financeiro inválido' USING ERRCODE = '22023'; END IF;
  -- Trocar de modelo não apaga nada: o caixa e o histórico continuam guardados.
  UPDATE public.family_groups SET modelo_financeiro = p_modelo, atualizado_em = now() WHERE id = p_group AND ativo;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_modelo_definir(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_modelo_definir(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

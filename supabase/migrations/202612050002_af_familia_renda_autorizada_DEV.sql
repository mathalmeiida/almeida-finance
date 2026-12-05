-- Almeida Família — renda informada e autorizada por integrante (divisão proporcional).
-- A renda fica numa tabela própria, sem acesso direto: cada integrante grava a sua e
-- os demais só a enxergam (pela RPC) quando o dono autoriza. Nunca lê dados pessoais.
-- Quem sai do grupo leva a renda embora.
-- Aplicar depois de 202612050001. Idempotente. Somente DEV até validação.
BEGIN;

CREATE TABLE IF NOT EXISTS public.af_familia_rendas (
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  renda_centavos bigint NOT NULL CHECK (renda_centavos > 0 AND renda_centavos <= 100000000000),
  autorizada boolean NOT NULL DEFAULT false,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
ALTER TABLE public.af_familia_rendas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_rendas FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.af_familia_rendas TO service_role;

-- Grava (ou remove, com renda nula) a própria renda no grupo.
CREATE OR REPLACE FUNCTION public.af_familia_renda_definir(p_group uuid, p_renda_centavos bigint, p_autorizada boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  IF p_renda_centavos IS NULL THEN
    DELETE FROM public.af_familia_rendas WHERE group_id = p_group AND user_id = auth.uid();
    RETURN;
  END IF;
  IF p_renda_centavos <= 0 OR p_renda_centavos > 100000000000 THEN RAISE EXCEPTION 'Renda inválida' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.af_familia_rendas (group_id, user_id, renda_centavos, autorizada)
  VALUES (p_group, auth.uid(), p_renda_centavos, coalesce(p_autorizada, false))
  ON CONFLICT (group_id, user_id) DO UPDATE SET renda_centavos = EXCLUDED.renda_centavos, autorizada = EXCLUDED.autorizada, atualizado_em = now();
END $$;
REVOKE ALL ON FUNCTION public.af_familia_renda_definir(uuid, bigint, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_renda_definir(uuid, bigint, boolean) TO authenticated;

-- Rendas visíveis ao integrante: a própria (autorizada ou não) e as autorizadas dos demais ativos.
CREATE OR REPLACE FUNCTION public.af_familia_rendas_listar(p_group uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('user_id', r.user_id, 'renda_centavos', r.renda_centavos, 'autorizada', r.autorizada) ORDER BY r.user_id)
      FROM public.af_familia_rendas r
      JOIN public.family_members m ON m.group_id = r.group_id AND m.user_id = r.user_id AND m.ativo
     WHERE r.group_id = p_group AND (r.autorizada OR r.user_id = auth.uid())
  ), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.af_familia_rendas_listar(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_rendas_listar(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_renda_membro_saiu() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (NEW.ativo IS NOT TRUE AND OLD.ativo IS TRUE) THEN
    DELETE FROM public.af_familia_rendas WHERE group_id = OLD.group_id AND user_id = OLD.user_id;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_renda_membro_saiu() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS af_fam_renda_membro_saiu ON public.family_members;
CREATE TRIGGER af_fam_renda_membro_saiu AFTER UPDATE OF ativo OR DELETE ON public.family_members
  FOR EACH ROW EXECUTE FUNCTION public.af_familia_renda_membro_saiu();

NOTIFY pgrst, 'reload schema';
COMMIT;

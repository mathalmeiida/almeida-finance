BEGIN;
ALTER TABLE public.family_invitations ADD COLUMN IF NOT EXISTS expira_em timestamptz DEFAULT (now()+interval '7 days');
ALTER TABLE public.af_empresa_convites ADD COLUMN IF NOT EXISTS expira_em timestamptz DEFAULT (now()+interval '7 days');
CREATE OR REPLACE FUNCTION public.af_validar_expiracao_convite() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$ BEGIN
 IF OLD.status='pendente' AND NEW.status='aceito' AND (OLD.expira_em IS NULL OR OLD.expira_em<=now()) THEN RAISE EXCEPTION 'Este convite expirou. Solicite um novo convite.'; END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS af_validar_convite_familia ON public.family_invitations;
CREATE TRIGGER af_validar_convite_familia BEFORE UPDATE ON public.family_invitations FOR EACH ROW EXECUTE FUNCTION public.af_validar_expiracao_convite();
DROP TRIGGER IF EXISTS af_validar_convite_empresa ON public.af_empresa_convites;
CREATE TRIGGER af_validar_convite_empresa BEFORE UPDATE ON public.af_empresa_convites FOR EACH ROW EXECUTE FUNCTION public.af_validar_expiracao_convite();
REVOKE ALL ON FUNCTION public.af_validar_expiracao_convite() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.af_renovar_convite(p_tipo text,p_id uuid,p_ambiente uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e text; papel text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.af_acessos_usuario_ativo() THEN RAISE EXCEPTION 'Acesso negado'; END IF;
 IF p_tipo='familia' THEN
   IF public.af_familia_papel(p_ambiente) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Acesso negado'; END IF;
   PERFORM 1 FROM public.family_groups WHERE id=p_ambiente FOR UPDATE;
   SELECT email_convidado INTO e FROM public.family_invitations WHERE id=p_id AND group_id=p_ambiente AND status='pendente';
   IF NOT FOUND THEN RAISE EXCEPTION 'Convite indisponível'; END IF;
   PERFORM public.af_familia_acao('cancelar',p_ambiente,p_id);
   PERFORM public.af_familia_acao('convidar',p_ambiente,NULL,e);
 ELSIF p_tipo='empresa' THEN
   IF coalesce(public.af_empresa_papel_interno(p_ambiente),'') NOT IN ('titular','admin') THEN RAISE EXCEPTION 'Acesso negado'; END IF;
   PERFORM 1 FROM public.af_empresas WHERE id=p_ambiente FOR UPDATE;
   SELECT email,c.papel INTO e,papel FROM public.af_empresa_convites c WHERE id=p_id AND empresa_id=p_ambiente AND status='pendente';
   IF NOT FOUND THEN RAISE EXCEPTION 'Convite indisponível'; END IF;
   PERFORM public.af_empresa_acao('cancelar',p_ambiente,p_id);
   PERFORM public.af_empresa_acao('convidar',p_ambiente,NULL,e,papel);
 ELSE RAISE EXCEPTION 'Tipo inválido'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.af_renovar_convite(text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.af_renovar_convite(text,uuid,uuid) TO authenticated;
CREATE TABLE IF NOT EXISTS public.af_empresa_lancamentos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), empresa_id uuid NOT NULL REFERENCES public.af_empresas(id) ON DELETE CASCADE,
 tipo text NOT NULL CHECK(tipo IN ('receita','despesa')), descricao text NOT NULL CHECK(length(trim(descricao)) BETWEEN 1 AND 160),
 valor_centavos integer NOT NULL CHECK(valor_centavos>0), data date NOT NULL, criado_por uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS af_empresa_lancamentos_empresa_data ON public.af_empresa_lancamentos(empresa_id,data);
ALTER TABLE public.af_empresa_lancamentos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_empresa_lancamentos FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.af_empresa_lancamentos TO authenticated;
GRANT INSERT(empresa_id,tipo,descricao,valor_centavos,data) ON public.af_empresa_lancamentos TO authenticated;
CREATE OR REPLACE FUNCTION public.af_empresa_fin_papel(p_empresa uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT public.af_empresa_papel_interno(p_empresa) WHERE auth.uid() IS NOT NULL $$;
REVOKE ALL ON FUNCTION public.af_empresa_fin_papel(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.af_empresa_fin_papel(uuid) TO authenticated;
DROP POLICY IF EXISTS af_empresa_fin_leitura ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_leitura ON public.af_empresa_lancamentos FOR SELECT TO authenticated USING(public.af_empresa_fin_papel(empresa_id) IN ('titular','admin','gestor','colaborador'));
DROP POLICY IF EXISTS af_empresa_fin_insercao ON public.af_empresa_lancamentos;
CREATE POLICY af_empresa_fin_insercao ON public.af_empresa_lancamentos FOR INSERT TO authenticated WITH CHECK(criado_por=auth.uid() AND public.af_empresa_fin_papel(empresa_id) IN ('titular','admin','gestor'));
NOTIFY pgrst,'reload schema';
COMMIT;

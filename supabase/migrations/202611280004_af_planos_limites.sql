BEGIN;
CREATE OR REPLACE FUNCTION public.af_familia_limite_interno(p_titular uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT coalesce((SELECT CASE WHEN p.ativo IS NOT TRUE THEN 0 WHEN p.subscription_plan IN ('plus','empresas') THEN 3 ELSE 0 END FROM public.perfis p WHERE p.id=p_titular),0);
$$;
REVOKE ALL ON FUNCTION public.af_familia_limite_interno(uuid) FROM PUBLIC,anon,authenticated;
UPDATE public.subscription_plans SET familia_grupos=(id IN ('plus','empresas')) WHERE id IN ('premium','plus','empresas');
DO $$ DECLARE f text; BEGIN
 SELECT pg_get_functiondef('public.af_empresa_acao(text,uuid,uuid,text,text,text)'::regprocedure) INTO f;
 IF position('v_total>=5' in f)>0 AND position('''limite'',5' in f)>0 THEN
 f:=replace(replace(replace(f,'v_total>=5','v_total>=2'),'5 usuários','2 usuários'),'''limite'',5','''limite'',2');
 EXECUTE f;
 ELSIF position('v_total>=2' in f)=0 OR position('''limite'',2' in f)=0 THEN RAISE EXCEPTION 'Versão da função empresarial diferente; revisar antes de aplicar'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.af_admin_atribuir_plano(p_usuario uuid,p_plano text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF NOT public.af_acessos_admin_real() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF p_plano IS NULL OR p_plano NOT IN ('free','premium','plus','empresas') THEN RAISE EXCEPTION 'Plano inválido'; END IF;
 UPDATE public.perfis SET subscription_plan=p_plano,plano_override=false WHERE id=p_usuario;
 IF NOT FOUND THEN RAISE EXCEPTION 'Usuário não encontrado'; END IF;
 INSERT INTO public.af_empresa_habilitacoes(usuario_id,ativo) VALUES(p_usuario,p_plano='empresas') ON CONFLICT(usuario_id) DO UPDATE SET ativo=excluded.ativo;
END $$;
REVOKE ALL ON FUNCTION public.af_admin_atribuir_plano(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.af_admin_atribuir_plano(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.af_meus_ambientes() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); p text; email_atual text; fam boolean; emp boolean;
BEGIN
 IF NOT public.af_acessos_usuario_ativo() THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 SELECT subscription_plan INTO p FROM public.perfis WHERE id=u;
 SELECT lower(trim(email)) INTO email_atual FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL;
 fam:=p IN ('plus','empresas') OR EXISTS(SELECT 1 FROM public.family_members m JOIN public.family_groups g ON g.id=m.group_id WHERE m.user_id=u AND m.ativo AND g.ativo) OR EXISTS(SELECT 1 FROM public.family_invitations i JOIN public.family_groups g ON g.id=i.group_id WHERE lower(trim(i.email_convidado))=email_atual AND i.status='pendente' AND g.ativo);
 emp:=EXISTS(SELECT 1 FROM public.af_empresa_habilitacoes WHERE usuario_id=u AND ativo) OR EXISTS(SELECT 1 FROM public.af_empresa_membros m JOIN public.af_empresas e ON e.id=m.empresa_id WHERE m.usuario_id=u AND m.ativo AND e.ativo) OR EXISTS(SELECT 1 FROM public.af_empresa_convites i JOIN public.af_empresas e ON e.id=i.empresa_id WHERE i.email=email_atual AND i.status='pendente' AND e.ativo);
 RETURN jsonb_build_object('pessoal',true,'familia',coalesce(fam,false),'empresas',coalesce(emp,false));
END $$;
REVOKE ALL ON FUNCTION public.af_meus_ambientes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.af_meus_ambientes() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

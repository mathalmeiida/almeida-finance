-- Rollback de 202612080001_af_empresa_permissoes (preserva todos os dados).
-- Ordem: este arquivo → 2026-11_af_convites_financeiro_empresa.sql → 202612010001_af_empresa_financeiro_v2.sql
--        → 202612030002_af_empresa_metas.sql (restauram políticas e funções anteriores).
-- A tabela af_empresa_permissoes e as colunas novas de af_empresas permanecem (sem efeito).
-- Reativação: reaplicar 202612080001 (idempotente).
BEGIN;
DROP TRIGGER IF EXISTS af_emp_convite_sem_gestor ON public.af_empresa_convites;
DROP TRIGGER IF EXISTS af_emp_membro_papel_guarda ON public.af_empresa_membros;
DROP TRIGGER IF EXISTS af_emp_membro_permissoes_reset ON public.af_empresa_membros;
REVOKE EXECUTE ON FUNCTION public.af_empresa_permissoes_acao(text, uuid, uuid, jsonb), public.af_empresa_definir_dados(uuid, text, text, text), public.af_empresa_nao_possui(uuid, text, boolean) FROM authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;

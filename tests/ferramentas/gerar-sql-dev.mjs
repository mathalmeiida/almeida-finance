// Gera supabase/dev/APLICAR_AMBIENTES_DEV.sql: pré-validação + as 4 migrations
// (na ordem) + verificação final, para colar no SQL Editor do projeto DEV.
// O arquivo não contém segredos. Uso: node tests/ferramentas/gerar-sql-dev.mjs
// Com --prod gera supabase/prod/APLICAR_AMBIENTES_PROD.sql, travado no projeto
// de produção (aplicar somente com autorização e após o backup).
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
const raiz = new URL('../../', import.meta.url)
const PROD = process.argv.includes('--prod')
const ALVO = PROD
  ? { nome: 'PRODUÇÃO', ref: 'ievccupeijzuzhomphwn', pasta: 'supabase/prod/', arquivo: 'APLICAR_AMBIENTES_PROD.sql', aviso: 'Somente com autorização e após o backup.' }
  : { nome: 'DEV', ref: 'gxfcfpdwyjqcrfssxgbi', pasta: 'supabase/dev/', arquivo: 'APLICAR_AMBIENTES_DEV.sql', aviso: 'NÃO executar em produção.' }
const MIGS = ['202612030001_af_familia_financeiro.sql', '202612030002_af_empresa_metas.sql', '202612030003_af_push_inteligente.sql', '202612030005_af_push_dados_financeiros.sql', '202612030004_af_push_agendamento.sql']
const pre = `-- ALMEIDA FINANCE — ${ALVO.nome} (${ALVO.ref}). ${ALVO.aviso}
-- 1) Pré-validação: interrompe se faltar qualquer dependência.
DO $$
DECLARE faltando text[] := ARRAY[]::text[];
BEGIN
  IF to_regclass('public.perfis') IS NULL THEN faltando := faltando || 'tabela perfis'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='perfis' AND column_name='ativo') THEN faltando := faltando || 'perfis.ativo'; END IF;
  IF to_regclass('public.family_groups') IS NULL THEN faltando := faltando || 'family_groups'; END IF;
  IF to_regclass('public.family_members') IS NULL THEN faltando := faltando || 'family_members'; END IF;
  IF to_regprocedure('public.af_familia_papel(uuid)') IS NULL THEN faltando := faltando || 'af_familia_papel(uuid)'; END IF;
  IF to_regclass('public.af_empresas') IS NULL THEN faltando := faltando || 'af_empresas'; END IF;
  IF to_regprocedure('public.af_empresa_fin_papel(uuid)') IS NULL THEN faltando := faltando || 'af_empresa_fin_papel(uuid)'; END IF;
  IF to_regclass('public.push_subscriptions') IS NULL THEN faltando := faltando || 'push_subscriptions'; END IF;
  IF to_regclass('public.af_push_diario_log') IS NULL THEN faltando := faltando || 'af_push_diario_log (migration 202611270003)'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name='pg_cron') THEN faltando := faltando || 'extensão pg_cron'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name='pg_net') THEN faltando := faltando || 'extensão pg_net'; END IF;
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN faltando := faltando || 'Supabase Vault'; END IF;
  -- Trava de projeto: o segredo de URL, se existir, precisa ser deste projeto.
  IF to_regclass('vault.decrypted_secrets') IS NOT NULL AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name='af_push_url' AND decrypted_secret NOT LIKE 'https://${ALVO.ref}.supabase.co/%') THEN
    RAISE EXCEPTION 'af_push_url não aponta para o projeto ${ALVO.nome}. Execução interrompida.';
  END IF;
  IF array_length(faltando, 1) > 0 THEN RAISE EXCEPTION 'Dependências ausentes: %', array_to_string(faltando, ', '); END IF;
  RAISE NOTICE 'Pré-validação OK';
END $$;
`
const pos = `
-- 3) Verificação final (somente leitura).
SELECT 'tabela' AS tipo, c.relname AS nome, c.relrowsecurity AS rls
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname IN ('af_familia_lancamentos','af_empresa_metas','af_notificacao_preferencias')
UNION ALL SELECT 'policy', tablename || '.' || policyname, NULL FROM pg_policies WHERE tablename IN ('af_familia_lancamentos','af_empresa_metas','af_notificacao_preferencias')
UNION ALL SELECT 'agendamento', jobname || ' ' || schedule, active FROM cron.job WHERE jobname='af-push-notificacoes'
-- Deve ser 1: outro job chamando a mesma função geraria envios em dobro (a reserva ainda impede duplicar a notificação).
UNION ALL SELECT 'jobs de push (esperado 1)', count(*)::text, count(*) = 1 FROM cron.job WHERE command ILIKE '%af_push_disparar%' OR command ILIKE '%push-notificacoes%'
-- Só os nomes; o valor do segredo nunca é exibido.
UNION ALL SELECT 'segredo', name, true FROM vault.secrets WHERE name IN ('af_push_url','af_push_cron_secret')
ORDER BY 1, 2;
`
const corpo = MIGS.map(m => `\n-- 2) ${m}\n` + readFileSync(new URL(`supabase/migrations/${m}`, raiz), 'utf8')).join('\n')
mkdirSync(new URL(ALVO.pasta, raiz), { recursive: true })
writeFileSync(new URL(ALVO.pasta + ALVO.arquivo, raiz), pre + corpo + pos)
console.log(`Gerado ${ALVO.pasta}${ALVO.arquivo}`)

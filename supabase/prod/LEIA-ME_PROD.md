# Publicação em produção (somente com autorização)

Projeto de produção esperado: `ievccupeijzuzhomphwn` (usado em `.env.production`).
Atenção: a conta do Supabase CLI autenticada nesta máquina só enxerga os projetos
`gxfcfpdwyjqcrfssxgbi` (DEV) e `fzawugbjojmtrthmshcc` (antigo "almeidafinance").
Antes de qualquer passo, confirme qual é o projeto de produção e entre no CLI com a
conta dona dele. Não use o projeto antigo.

## 1. Backup
```cmd
supabase db dump --remote=ievccupeijzuzhomphwn -f backup_prod_schema.sql
supabase db dump --remote=ievccupeijzuzhomphwn --data-only -f backup_prod_dados.sql
```
Guarde os dois arquivos fora do repositório. O painel também mantém backups diários
(Database → Backups).

## 2. Diferenças com o DEV (somente leitura)
```cmd
supabase db query --remote=ievccupeijzuzhomphwn --read-only "select name from vault.secrets order by name"
supabase db query --remote=ievccupeijzuzhomphwn --read-only "select jobname, schedule from cron.job"
supabase db query --remote=ievccupeijzuzhomphwn --read-only "select extname from pg_extension where extname in ('pg_cron','pg_net')"
supabase secrets list --project-ref ievccupeijzuzhomphwn
```
O DEV tinha um job manual `af-push-diario` (a cada 5 minutos). A migration 0004 o
substitui pelo `af-push-notificacoes` (a cada 15 minutos). Confira o mesmo no PROD.

## 3. Banco
```cmd
node tests/ferramentas/gerar-sql-dev.mjs --prod
supabase db query --remote=ievccupeijzuzhomphwn --yes -f supabase/prod/APLICAR_AMBIENTES_PROD.sql
```
Antes, crie no Vault só o que faltar (mesmo bloco de `supabase/dev/LEIA-ME_DEV.md`,
trocando o endereço pelo do projeto de produção).

## 4. Edge Function (logo após o banco)
```cmd
npm run sync:motor
supabase functions deploy push-notificacoes --project-ref ievccupeijzuzhomphwn --use-api
```

## 5. Site
```cmd
git checkout main
git merge --no-ff feature/ambientes-notificacoes
git push origin main
npx vercel --prod
```
Confirme que `almeida-finance.vercel.app` aponta para o novo deploy.

## Rollback
1. `supabase db query --remote=ievccupeijzuzhomphwn --yes -f supabase/rollback/202612030000_rollback_ambientes_notificacoes.sql`
   (não apaga dados; recria o job anterior e a função de envio anterior).
2. `git checkout 7e7f416 -- supabase/functions/push-notificacoes` e publicar a função.
3. Vercel → Deployments → promover o deploy anterior.

# Aplicar ambientes e notificações no Supabase DEV

Projeto DEV: `gxfcfpdwyjqcrfssxgbi`. Não execute nada disto no projeto de produção (`ievccupeijzuzhomphwn`).

**Estado em 03/12/2026: já aplicado no DEV** (5 migrations, `af_push_url` criado no Vault, job antigo `af-push-diario` substituído por `af-push-notificacoes`, Edge Function publicada). Para conferir ou repetir: `node tests/ferramentas/validar-dev-real.mjs` e `node tests/ferramentas/validar-telas-dev.mjs`.

Nenhum passo apaga dados. As migrations só criam tabelas, colunas com valor padrão, funções, políticas e o agendamento. O único `DELETE` é a limpeza de registros de envio com mais de 30 dias, que já existia.

O `service_role` do DEV não tem SELECT nas tabelas financeiras. A Edge Function lê os dados pela função `af_push_dados_financeiros` (migration 0005), que só o `service_role` executa e que devolve apenas as linhas do usuário pedido.

## 1. Extensões
Dashboard do DEV → Database → Extensions: ative `pg_cron` e `pg_net`. O Vault já vem ativo.

## 2. Migrations
Gere o arquivo e cole no SQL Editor do DEV:
```cmd
node tests/ferramentas/gerar-sql-dev.mjs
```
Execute `supabase/dev/APLICAR_AMBIENTES_DEV.sql`. Ele valida as dependências, interrompe se o segredo `af_push_url` apontar para outro projeto, aplica as 4 migrations e lista o resultado. Pode ser executado de novo sem efeito colateral.

Resultado esperado no fim: 3 tabelas com RLS, as políticas, `af-push-notificacoes */15 * * * *` e `jobs de push (esperado 1) | 1 | true`.

## 3. Segredos

Primeiro, veja o que já existe (mostra só os nomes):
```sql
select name from vault.secrets where name in ('af_push_url','af_push_cron_secret');
```
```cmd
npx supabase login
npx supabase secrets list --project-ref gxfcfpdwyjqcrfssxgbi
```

Se `AF_PUSH_CRON_SECRET` ainda não existir na função, gere um valor e grave-o. Se já existir, reutilize o valor atual e pule este passo.
```cmd
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npx supabase secrets set AF_PUSH_CRON_SECRET=<valor> --project-ref gxfcfpdwyjqcrfssxgbi
```
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` devem aparecer na lista. A chave pública precisa ser igual à de `af_push_config`.

Grave os segredos do Vault sem duplicar. Cada um só é criado se não existir e nunca é sobrescrito. Troque `<valor>` pelo mesmo `AF_PUSH_CRON_SECRET`:
```sql
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'af_push_url') then
    perform vault.create_secret('https://gxfcfpdwyjqcrfssxgbi.supabase.co/functions/v1/push-notificacoes', 'af_push_url');
  end if;
  if not exists (select 1 from vault.secrets where name = 'af_push_cron_secret') then
    perform vault.create_secret('<valor>', 'af_push_cron_secret');
  end if;
end $$;
```
Para trocar um valor existente, use `vault.update_secret` em vez de criar um novo:
```sql
select vault.update_secret((select id from vault.secrets where name = 'af_push_cron_secret'), '<novo valor>');
```

## 4. Edge Function
A função e a migration 0003 precisam ser atualizadas juntas: a função nova lê o formato novo de `af_push_reservar`.
```cmd
npm run sync:motor
npx supabase functions deploy push-notificacoes --project-ref gxfcfpdwyjqcrfssxgbi
```
O deploy inclui `supabase/functions/_shared/financeiro`, que é o mesmo motor de cálculo da Home.

## 5. Conferir o agendamento
```sql
select jobname, schedule, active from cron.job where command ilike '%af_push_disparar%' or command ilike '%push-notificacoes%';
select status_code, created from net._http_response order by created desc limit 5;
```
O esperado é uma única linha. Uma resposta 200 indica que a função foi chamada. Se houver outro job antigo chamando a função, remova só esse job antigo com `select cron.unschedule('<nome>');`.

## 6. Teste com o aplicativo fechado
Faça o teste em um celular Android, ou em um iPhone com o app instalado na Tela de Início.
1. Entre no DEV com a conta de teste e ative as notificações em Configurações.
2. Ajuste o horário da manhã para o próximo quarto de hora, dentro da faixa 04:00–12:00, e salve.
3. Feche o aplicativo e aguarde até 15 minutos.
4. Ao chegar a notificação, toque nela. A Home deve abrir mostrando o mesmo valor de "Disponível hoje", desde que nenhum lançamento tenha sido feito entre o envio e a abertura.
5. Repita com o horário da noite, na faixa 16:00–22:45. Ao tocar, deve abrir `/registrar`.
6. Rode `select * from af_push_diario_log order by criado_em desc limit 5;`. Deve haver um registro por turno e por dia, com status `aceito`.

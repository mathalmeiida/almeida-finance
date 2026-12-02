# Checklist para finalizar a auditoria no computador

Marque cada item só depois de executar. Itens sem resultado registrado continuam **não testados**.
Ordem recomendada: A → B → C → D → E → F → G. Nada vai para PROD antes do bloco G.

## A. Segurança imediata (10 minutos, sem código)

- [ ] **Rotacionar a chave `service_role`** do projeto `gxfcfpdwyjqcrfssxgbi` (Supabase → Project Settings → API → regenerar).
- [ ] Procurar onde a chave antiga era usada (Vercel, GitHub Actions, scripts locais, Edge Functions) e atualizar.
- [ ] Trocar as senhas dos usuários de teste de DEV citadas nos scripts da raiz (`Teste123!@#` etc.).
- [ ] Decidir se vai reescrever o histórico do Git (opcional; a rotação já invalida a chave).
- [ ] Decidir a senha mínima do cadastro (hoje 6; sugestão: 8) em Supabase → Authentication → Policies e em `Cadastro.jsx`.

## B. Ambiente local

```bash
git fetch && git checkout audit/almeida-finance-2026-12
npm ci
npm i -D typescript            # só para o verificador estático
```

- [ ] `npm ci` termina sem erro.
- [ ] `npm run test:unit` → esperado: tudo passa, **incluindo** `icones` (precisa do `sharp`).
- [ ] `npm run verificar:codigo` → "0 problemas".
- [ ] `npm run test:rls:estatico` → sem achados ALTA/MÉDIA.
- [ ] `npm run test:migrations` (PGlite, schema antigo) → "simulação aprovada".
- [ ] `npm run test:migrations:auditoria` (PGlite, 5 migrations novas) → **primeira execução real**. Se algum cenário falhar, o problema pode estar na migration **ou** no cenário (foi escrito sem poder rodar). Investigar antes de seguir.
- [ ] `npm run build` → sem erro; anotar o tamanho dos chunks.

## C. Banco DEV (projeto `fzawugbiojmtrthmshcc`; confirme o `project_ref` na URL do painel antes de colar qualquer SQL)

1. [ ] Backup do DEV (`supabase db dump` ou snapshot do painel).
2. [ ] Rodar `supabase/tests/auditoria_catalogo_dev.sql` **antes** das migrations e salvar a saída (estado inicial).
   - Anotar: consultas 1, 2, 3, 5 (devem estar vazias), 10 e 11 (faturas/pagamentos já inconsistentes), 12 e 13 (tabelas sem migration).
3. [ ] Aplicar, uma por vez, no SQL Editor do DEV, nesta ordem:
   - [ ] `202612010002_seguranca_pagamentos_fatura.sql`
   - [ ] `202612010003_rls_subscription_plans.sql`
   - [ ] `202612010004_perfis_insert_plano_free.sql`
   - [ ] `202612010005_protege_exclusao_pagamentos.sql`
   - [ ] `202612010006_whatsapp_usage_somente_leitura.sql`
4. [ ] Reaplicar cada uma de novo (todas devem ser idempotentes, sem erro).
5. [ ] Rodar `auditoria_2026_12_verificacao.sql` → **todas as linhas `ok = true`**.
6. [ ] Rodar `auditoria_catalogo_dev.sql` de novo e comparar com o passo 2.
7. [ ] Se a função vigente de zerar dados não estiver em DEV: aplicar `2026-11_rpc_zerar_dados_financeiros_FINAL_LIMPO.sql`.
8. [ ] Exportar o DDL das 4 tabelas sem migration (`beneficios_cestas_13`, `beneficios_limites_diarios`, `metas_economia_mensal`, `subcategorias`) e versionar em uma migration nova; conferir RLS e policies (consulta 12/13).

### Testes manuais de banco em DEV (dois usuários de teste, A e B)

- [ ] A paga R$ 200 de uma fatura de R$ 500 → ok. A tenta pagar R$ 400 → **recusado** ("O pagamento ultrapassa...").
- [ ] A clica duas vezes rápido em "Pagar" com valor que quita → só um pagamento é criado.
- [ ] B (outra conta) tenta `select estornar_pagamento('<id de A>', 'teste teste')` → sem efeito no pagamento de A.
- [ ] Sem login: `select public.buscar_historico_pagamentos(null, null, 50)` → erro de permissão.
- [ ] A tenta `delete from pagamentos_fatura where id = ...` (pagamento ativo) → **recusado**. Estornar pelo app → ok, fatura recalculada.
- [ ] A usa "Zerar dados" com pagamento ativo → conclui sem erro (confirma a liberação em cascata).
- [ ] Excluir um cartão que tem fatura com pagamento → conclui sem erro.
- [ ] Excluir uma conta de teste que tem pagamento ativo → conclui sem erro.
- [ ] Sem login: `update subscription_plans set consultoria_acesso = true where id = 'free'` → sem efeito/erro. A tela de planos continua listando os planos.
- [ ] Usuário comum recria o próprio perfil com `subscription_plan = 'plus'` → fica `free`.
- [ ] Usuário comum tenta `update whatsapp_usage set total_mensagens = 0` → sem efeito; leitura do próprio uso continua.

## D. App rodando em DEV (`npm run dev` com `.env.development.local` apontando para DEV)

Garanta que o app recusa iniciar contra PROD (`src/lib/supabase.js` já bloqueia).

### Jornada do primeiro uso (12 passos; usuário novo, sem conhecimento financeiro)

- [ ] 1. Criar conta (e-mail novo) e confirmar e-mail.
- [ ] 2. Concluir o onboarding sem ajuda. Anotar onde parou ou hesitou.
- [ ] 3. Informar saldo disponível.
- [ ] 4. Cadastrar uma receita e uma despesa.
- [ ] 5. Cadastrar um cartão (fechamento dia 31 e vencimento dia 31, para testar mês curto).
- [ ] 6. Registrar compra parcelada em 3x.
- [ ] 7. Pagar a fatura (parcial, depois total).
- [ ] 8. Ver "Quanto posso gastar" e entender o número.
- [ ] 9. Simular uma compra em "Posso comprar?". **Comparar o "por dia" com o da Home** (agora usam a mesma contagem de dias).
- [ ] 10. Criar uma meta.
- [ ] 11. Editar e excluir um lançamento (e desfazer, se houver).
- [ ] 12. Sair e entrar de novo; os dados continuam.

### Telas corrigidas nesta auditoria (nunca foram abertas por mim)

- [ ] **Fechamento mensal**: receitas, despesas e categorias batem com **Custo de vida** no mesmo mês; troca de mês funciona; mês sem dados mostra a mensagem amigável.
- [ ] **Alertas**: crie cenários e confira cada regra (conta vencendo em 7 dias, cartão acima de 80%, reserva baixa, gasto 20% acima da média, meta atrasada, parcelamento acabando). Sem dados: "Tudo sob controle".
- [ ] **Saúde financeira**: usuário sem parcelamentos não vê "endividamento alto"; usuário com parcelamento mostra o valor "Falta pagar em parcelamentos" correto. **Aprovar a mudança de regra** (indicador "Contas em dia" removido, nota proporcional).
- [ ] **Planejador de dívidas**: valores sem `NaN`; extra reduz prazo; ordem de quitação coerente.
- [ ] **Exportar dados**: CSV e JSON baixam; abrir o CSV no Excel (acentos corretos); uma despesa com descrição `=1+1` aparece como texto.
- [ ] **Posso comprar? → "Análise até o fim do mês"** coerente com a previsão da Home.
- [ ] **Trocar a foto de perfil** na Home: a foto atualiza sem recarregar a página.
- [ ] Cartão com vencimento dia 31: no calendário da Home e em "próximos 7 dias" aparece no último dia dos meses de 30/28 dias.
- [ ] Filtro "Últimos 3/6 meses" às 22h (horário de Brasília) usa a data certa.

### Situações extremas

- [ ] Usuário sem renda; com saldo negativo; desempregado; endividado; com 5 cartões; com 300+ lançamentos (medir tempo de carregamento da Home).
- [ ] Preencher valores inválidos (negativo, texto, 99999999999) em cada formulário; a mensagem deve ser compreensível.
- [ ] Clicar 5x seguidas em Salvar/Pagar/Excluir.
- [ ] DevTools → Network → Offline durante um salvamento; voltar online e tentar de novo.
- [ ] Apagar o token do `localStorage` com o app aberto e salvar algo: deve pedir novo login com mensagem clara.
- [ ] Fechar a aba no meio do onboarding e reabrir (o rascunho deve voltar).
- [ ] Virada de mês e de ano: mudar a data do computador para 31/12 23:59 e 01/01 00:01 e conferir Home, Calendário, Fatura e Custo de vida.

## E. Dispositivos (nunca testados)

- [ ] iPhone/Safari: safe areas (notch e barra inferior), teclado numérico nos campos de valor, sem zoom ao focar campos, sem rolagem horizontal.
- [ ] PWA instalado na tela inicial (iOS e Android): abrir, fechar, retomar; atualização de versão.
- [ ] Biometria/passkey no domínio real (só funciona em `almeida-finance.vercel.app`).
- [ ] Android/Chrome: mesmos itens do iPhone.
- [ ] Temas claro, escuro e automático em todas as telas principais; contraste do texto cinza claro.
- [ ] Áreas de toque de pelo menos 44 px (ícones pequenos de editar/excluir).
- [ ] Leitor de tela (VoiceOver/TalkBack) nos botões que receberam `aria-label`; revisar os botões de ícone dentro de expressões condicionais que ainda não têm rótulo.

## F. Revisões que dependem de decisão sua

- [ ] "Dias específicos" de receita pula o dia 31 em meses de 30 dias: manter ou usar o último dia do mês?
- [ ] Compra feita no dia do fechamento do cartão: entra na fatura atual (hoje) ou na próxima?
- [ ] "Posso comprar?": usar sempre o saldo (como a Home) ou manter também o orçamento do mês?
- [ ] Remover código sem uso: `OnboardingNovo.jsx`, `OnboardingSimples.jsx`, `DiagnosticoAuth.jsx`, `TesteTokens.jsx`, `ConciliacaoPrevia.jsx`, `useWhatsAppUsage.js`, `whatsappWebhook.js`, `utils.calcularLimiteDiario`, e a flag `almeida_configurando_onboarding` (hoje só o `OnboardingSimples` a ligava).
- [ ] Content-Security-Policy: testar em um deploy de preview com OCR (WASM/worker), Supabase e fontes antes de ativar.
- [ ] Dashboard.jsx (3.400 linhas, calendário duplicado em mobile e desktop): extrair o calendário para um componente.

## G. Publicação (somente depois de A–D concluídos em DEV)

1. [ ] Revisar o PR #5 inteiro (12 commits). Mesclar só com build e testes verdes.
2. [ ] Backup de PROD (`ievccupeijzuzhomphwn`) e janela de baixa movimentação.
3. [ ] Rodar `auditoria_catalogo_dev.sql` em PROD (somente leitura) e comparar com DEV; **corrigir antes** qualquer diferença nas consultas 1, 2, 3, 5, 10 e 11.
4. [ ] Aplicar as 5 migrations em PROD, na ordem, e rodar `auditoria_2026_12_verificacao.sql`.
5. [ ] Deploy do front (Vercel). Conferir cabeçalhos: `curl -I https://almeida-finance.vercel.app/ | grep -iE "x-frame|nosniff|referrer"`.
6. [ ] Teste de fumaça em PROD com **uma conta sua**: login, ver Home, registrar e apagar um lançamento, abrir Fechamento, Alertas e Saúde.
7. [ ] Monitorar erros por 24 horas.

### Rollback

| Mudança | Como desfazer |
|---------|---------------|
| 202612010002 | Reaplicar `2026-10_sistema_pagamentos_final.sql` restaura as funções antigas **(reabre a falha de segurança; só em emergência)**. `DROP TRIGGER af_trg_validar_pagamento_fatura_dono ON public.pagamentos_fatura;` remove a validação. |
| 202612010003 | `ALTER TABLE public.subscription_plans DISABLE ROW LEVEL SECURITY;` e `GRANT ALL ON public.subscription_plans TO authenticated;` (reabre a falha). |
| 202612010004 | Reaplicar a função de `20261119000002_perfis_security_fix.sql`. |
| 202612010005 | `DROP TRIGGER af_trg_bloquear_exclusao_pagamento_fatura ON public.pagamentos_fatura;` e `GRANT EXECUTE` das duas RPCs de investimento a `anon`. |
| 202612010006 | `GRANT INSERT, UPDATE ON public.whatsapp_usage TO authenticated;` e recriar a policy `"Sistema atualiza uso"`. |
| Código | `git revert` dos commits do PR, ou desfazer o merge. |

## H. Limites desta auditoria (para registrar no fechamento)

- Nada foi executado contra Supabase DEV ou PROD, nem contra Vercel.
- `npm ci`, `vite build`, E2E (Playwright), `test:migrations` e `icones.test.mjs` **não rodaram** no ambiente da auditoria.
- Nenhuma tela foi aberta; layout, mobile, PWA e biometria **não foram testados**.
- Não atribuí notas de 0 a 10 por módulo: só haverá nota com evidência dos blocos B–E.

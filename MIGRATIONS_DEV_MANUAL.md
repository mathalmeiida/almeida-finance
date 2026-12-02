# Aplicação Manual de Migrations no Supabase DEV

**Projeto DEV:** `gxfcfpdwyjqcrfssxgbi`  
**Região:** São Paulo, Brazil  
**Dashboard:** https://supabase.com/dashboard/project/gxfcfpdwyjqcrfssxgbi

---

## ⚠️ IMPORTANTE

- Aplicar APENAS no ambiente DEV
- NÃO aplicar em produção (`ievccupeijzuzhomphwn`) ainda
- Aplicar uma por vez, na ordem listada
- Testar cada funcionalidade após aplicar
- Se houver erro, anotar e prosseguir (algumas podem estar parcialmente aplicadas)

---

## 🔍 Passo 1: Verificar estado atual

**Acessar:** SQL Editor do DEV  
**Executar:** `supabase/tests/reparo_360_verificacao.sql`

Este script lista o que está faltando sem alterar nada.

---

## 📋 Passo 2: Aplicar migrations na ordem

### 1. Investimentos (base)

**Arquivo:** `supabase/migrations/2026-10_investimentos.sql`  
**Habilita:** Tabela `investimentos`, reserva vinculada  
**Teste após aplicar:** Acessar Investimentos no app (deve carregar sem erro 404)

---

### 2. RPCs de Investimentos

**Arquivo:** `supabase/migrations/2026-10_investimentos_rpc.sql`  
**Habilita:** Funções auxiliares para rentabilidade  
**Teste:** (automático, usado pelos cálculos)

---

### 3. Metas vinculadas a investimentos

**Arquivo:** `supabase/migrations/2026-10_metas_investimentos.sql`  
**Habilita:** Vínculo meta↔investimento  
**Teste:** Criar meta vinculada a investimento (deve salvar sem erro)

**⚠️ NOTA:** Esta migration foi corrigida no reparo 360° (linha 42: `::text` adicionado)

---

### 4. Recorrência de receitas (se ausente)

**Arquivo:** `supabase/migrations/2026-10_receitas_recorrencia.sql`  
**Habilita:** Campo `frequencia` em `receitas`  
**Teste:** Criar receita mensal (deve salvar)

**Verificar antes:** Se a coluna `receitas.frequencia` já existe, pular

---

### 5. Frequências avançadas de receitas

**Arquivo:** `supabase/migrations/202612030002_receitas_frequencias_dias_do_mes.sql`  
**Habilita:** Receitas com dias específicos do mês, a cada 10/20 dias  
**Teste:** Criar receita "dias específicos" (ex: dias 5, 15, 25)

---

### 6. Preferências do perfil

**Arquivo:** `supabase/migrations/20250128000000_perfis_preferencias.sql`  
**Habilita:** Ocultar valores sensíveis  
**Teste:** Home → ⋮ → Ocultar valores (deve funcionar sem erro 400)

---

### 7. Competência de fatura na importação

**Arquivo:** `supabase/migrations/202611270001_competencia_importacao_fatura.sql`  
**Habilita:** Importação de fatura com competência detectada  
**Teste:** Importar fatura de cartão (deve detectar mês/ano)

---

### 8. Sistema de pagamento de faturas (base)

**Arquivo:** `supabase/migrations/2026-10_faturas_cartao_pagamento.sql`  
**Habilita:** Campo `pago` em `faturas_cartao`  
**Teste:** (preparação para pagamentos)

---

### 9. Sistema de pagamento de faturas (completo)

**Arquivo:** `supabase/migrations/2026-10_sistema_pagamentos_final.sql`  
**Habilita:** Tabela `pagamentos_fatura`, campos `valor_pago_acumulado`, `limite_liberado`  
**Teste:** Cartões → Ver fatura → Pagar (botão deve aparecer)

---

### 10. Segurança dos pagamentos

**Arquivo:** `supabase/migrations/202612010002_seguranca_pagamentos_fatura.sql`  
**Habilita:** RLS para `pagamentos_fatura`  
**Teste:** (automático, proteção de dados)

---

### 11. Proteção contra exclusão de pagamentos

**Arquivo:** `supabase/migrations/202612010005_protege_exclusao_pagamentos.sql`  
**Habilita:** Constraints para integridade referencial  
**Teste:** (automático)

---

### 12. Link despesa↔pagamento

**Arquivo:** `supabase/migrations/202612030001_pagamentos_fatura_despesa_id.sql`  
**Habilita:** Coluna `despesa_id` em `pagamentos_fatura`  
**Teste:** Pagar fatura → criar despesa → verificar vínculo

---

## 🔍 Passo 3: Verificar novamente

**Executar:** `supabase/tests/reparo_360_verificacao.sql` novamente

Todas as linhas devem mostrar "OK" exceto:
- `subscription_plans` (pode faltar, depende de outra migration)
- `whatsapp_usage` (pode faltar, investigar separadamente)

---

## ⚠️ Migrations que podem falhar (NÃO aplicar ainda)

### `202612010003_rls_subscription_plans.sql`
Depende de `subscription_plans` existir. Se faltar, investigar `20261119000001`.

### `202612010004_perfis_insert_plano_free.sql`
Adiciona plano padrão. Aplicar só se `subscription_plans` existir.

### `202612010006_whatsapp_usage_somente_leitura.sql`
Depende de `whatsapp_usage` existir. Tabela está ausente em produção também.

---

## 🧪 Passo 4: Criar conta de teste

### Opção A: Desligar confirmação de e-mail (recomendado)

1. Dashboard DEV → Authentication → Providers → Email
2. Desmarcar "Confirm email"
3. Salvar
4. No app local (`npm run dev`): acessar `/cadastro`
5. Criar conta com e-mail fictício (ex: `teste@auditoria.local`)
6. Login deve funcionar imediatamente

### Opção B: Criar usuário manualmente

1. Dashboard DEV → Authentication → Users
2. "Add user"
3. E-mail: `teste@auditoria.local`
4. Senha: (qualquer, anotar)
5. Marcar "Auto Confirm User"
6. Create user

### Executar script para guardar credenciais

```bash
node tests/ferramentas/criar-conta-teste-dev.mjs
```

Isso cria `.env.auditoria.local` com as credenciais (fora do Git).

---

## 🎭 Passo 5: Executar Playwright

**Com servidor local rodando (`npm run dev` apontando para DEV):**

```bash
npm run auditoria:e2e
```

**Resultado esperado:**
- Screenshots em `auditoria-visual/depois/`
- Relatório de problemas visuais
- Testes funcionais (criar, editar, excluir receita)

---

## 📊 Funcionalidades para testar manualmente no DEV

Após aplicar as migrations:

### 1. Pagamento de fatura
- Cartões → Ver fatura → Pagar
- Pagar valor total
- Pagar valor parcial
- Verificar saldo descontado
- Verificar fatura marcada como paga

### 2. Importação de fatura
- Cartões → Importar fatura
- Upload de PDF/OFX
- Verificar competência detectada (mês/ano)
- Verificar compras importadas

### 3. Ocultar valores
- Home → ⋮ → Ocultar valores
- Verificar que valores aparecem como "••••"
- Desligar → valores voltam

### 4. Receitas com dias específicos
- Receitas → Adicionar
- Frequência: "Dias específicos do mês"
- Informar dias (ex: 5, 15, 25)
- Salvar → verificar na projeção

### 5. Investimentos
- Investimentos → Adicionar
- Preencher campos
- Verificar cálculo de rentabilidade
- Vincular meta → verificar progresso

---

## 🔧 Troubleshooting

### "relation does not exist"
A tabela ainda não foi criada. Aplicar a migration correspondente.

### "column does not exist"
A coluna ainda não foi adicionada. Verificar se a migration foi aplicada completamente.

### "permission denied"
Problema de RLS. Verificar se a migration de segurança foi aplicada.

### "violates check constraint"
Dados inválidos. Verificar validação no frontend e corrigir.

---

## 📝 Registro de aplicação

Anotar aqui conforme for aplicando:

- [ ] `2026-10_investimentos.sql` → ___/___/___ às ___:___
- [ ] `2026-10_investimentos_rpc.sql` → ___/___/___ às ___:___
- [ ] `2026-10_metas_investimentos.sql` → ___/___/___ às ___:___
- [ ] `2026-10_receitas_recorrencia.sql` → ___/___/___ às ___:___
- [ ] `202612030002_receitas_frequencias_dias_do_mes.sql` → ___/___/___ às ___:___
- [ ] `20250128000000_perfis_preferencias.sql` → ___/___/___ às ___:___
- [ ] `202611270001_competencia_importacao_fatura.sql` → ___/___/___ às ___:___
- [ ] `2026-10_faturas_cartao_pagamento.sql` → ___/___/___ às ___:___
- [ ] `2026-10_sistema_pagamentos_final.sql` → ___/___/___ às ___:___
- [ ] `202612010002_seguranca_pagamentos_fatura.sql` → ___/___/___ às ___:___
- [ ] `202612010005_protege_exclusao_pagamentos.sql` → ___/___/___ às ___:___
- [ ] `202612030001_pagamentos_fatura_despesa_id.sql` → ___/___/___ às ___:___

---

**Preparado em:** 03/12/2026  
**Auditoria:** Reparo Geral 360° — Fase 2 (DEV)

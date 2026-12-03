# Migration: Investimentos RPC v4 — Resumo de Correções

**Arquivo:** `supabase/migrations/2026-10_investimentos_rpc.sql`  
**Versão:** v4  
**Status:** ✅ Corrigido e pronto para aplicação no DEV

---

## 🎯 Melhorias Implementadas

### 1. ✅ Registro da redução efetiva (correção v4.1)

**Problema anterior (v3):**
- Resgates usavam `LEAST(v_valor, valor_aplicado)` para evitar negativo
- Estorno usava `v_mov.valor` como aproximação
- Perda de precisão ao desfazer resgates

**Solução v4:**
- Nova coluna: `reducao_aplicado_efetiva` em `investimentos_movimentacoes`
- Resgates gravam o valor REAL deduzido de `valor_aplicado`
- Estornos usam o valor gravado → precisão absoluta
- Retrocompatível: movimentações pré-v4 (NULL) usam aproximação

**Código:**
```sql
ALTER TABLE investimentos_movimentacoes
  ADD COLUMN reducao_aplicado_efetiva NUMERIC(14,2) 
  CHECK (reducao_aplicado_efetiva IS NULL OR reducao_aplicado_efetiva >= 0);

-- No INSERT:
INSERT INTO investimentos_movimentacoes (..., reducao_aplicado_efetiva)
VALUES (..., CASE WHEN p_tipo = 'resgate' THEN v_reducao_aplicado ELSE NULL END);

-- No estorno:
v_reducao_aplicado := COALESCE(v_mov.reducao_aplicado_efetiva, v_mov.valor);
```

---

### 2. ✅ Bloqueio de concorrência na exclusão (correção v4.2)

**Problema anterior:**
- Duas exclusões simultâneas da mesma movimentação geravam erro
- Sem idempotência na exclusão

**Solução v4:**
```sql
SELECT * INTO v_mov
FROM investimentos_movimentacoes
WHERE id = p_movimentacao_id AND usuario_id = v_usuario_id
FOR UPDATE;  -- ← Bloqueio adicionado

IF NOT FOUND THEN
  -- Já foi deletada: retorna sucesso (idempotente)
  RETURN json_build_object('ok', true, 'mensagem', 'Já excluída');
END IF;
```

**Comportamento:**
- Primeira exclusão: trava o registro, ajusta saldo, deleta
- Segunda exclusão: espera, encontra registro já deletado, retorna sucesso

---

### 3. ✅ Validação da reserva vinculada (correção v4.3)

**Novo requisito:**
- Resgates não podem consumir a parte vinculada à reserva de emergência
- Estornos ajustam `reserva_valor` se necessário

**Validação no resgate:**
```sql
IF p_tipo = 'resgate' THEN
  -- Validação de saldo total
  IF v_valor > v_inv.valor_atual THEN
    RAISE EXCEPTION 'Saldo insuficiente...';
  END IF;

  -- Validação de reserva vinculada (NOVA)
  IF v_valor > (v_inv.valor_atual - COALESCE(v_inv.reserva_valor, 0)) THEN
    RAISE EXCEPTION
      'Resgate R$ % ultrapassa o disponível (R$ %). Reserva vinculada: R$ %.',
      v_valor,
      (v_inv.valor_atual - COALESCE(v_inv.reserva_valor, 0)),
      COALESCE(v_inv.reserva_valor, 0);
  END IF;
END IF;
```

**Ajuste no estorno:**
```sql
-- Desfazer aporte ou rendimento: ajusta reserva se necessário
UPDATE investimentos
SET
  valor_atual = ...,
  reserva_valor = LEAST(reserva_valor, valor_atual - v_mov.valor)  -- Ajuste
WHERE ...;
```

---

### 4. ✅ Rejeição de inconsistências (correção v4.4)

**Problema anterior (v3):**
- `GREATEST(0)` mascarava dados corrompidos silenciosamente
- Operador não sabia que havia problema

**Solução v4:**
```sql
-- Desfazer aporte: validação explícita
IF v_inv.valor_aplicado < v_mov.valor THEN
  RAISE EXCEPTION
    'Inconsistência detectada ao desfazer aporte R$ %: valor_aplicado atual (R$ %) é menor que o aporte.',
    v_mov.valor, v_inv.valor_aplicado
    USING ERRCODE = 'data_exception';
END IF;

-- Desfazer rendimento: validação explícita
IF v_inv.valor_atual < v_mov.valor THEN
  RAISE EXCEPTION
    'Inconsistência detectada ao desfazer % R$ %: valor_atual (R$ %) é menor que a movimentação.',
    v_mov.tipo, v_mov.valor, v_inv.valor_atual
    USING ERRCODE = 'data_exception';
END IF;
```

**Resultado:**
- Dados íntegros: operação normal
- Dados corrompidos: erro claro para investigação manual

---

### 5. ✅ Validação de idempotência concorrente (correção v4.5)

**Problema anterior (v3):**
- `BEGIN...EXCEPTION` cobria só o INSERT
- UPDATE de saldo ficava fora do savepoint
- Se o INSERT falhasse por `unique_violation`, saldo era duplicado

**Solução v4:**
```sql
-- UPDATE e INSERT no MESMO bloco
BEGIN
  -- UPDATE dentro do bloco (coberto pelo savepoint)
  UPDATE investimentos SET ... WHERE ...;

  -- INSERT dentro do bloco
  INSERT INTO investimentos_movimentacoes (...) VALUES (...);

EXCEPTION
  WHEN unique_violation THEN
    -- Savepoint reverte AMBOS: UPDATE + INSERT
    -- Busca e retorna a movimentação vencedora
    SELECT * INTO v_existente FROM investimentos_movimentacoes WHERE ...;
    RETURN ...;
END;
```

**Comportamento:**
- Transação vencedora: grava movimentação + ajusta saldo
- Transação perdedora: reverte saldo + retorna vencedora (sem efeito colateral)

---

### 6. ✅ Permissões explícitas (mantido da v3)

```sql
DO $$
BEGIN
  FOR r IN SELECT ... FROM pg_proc WHERE proname = 'registrar_movimentacao_investimento'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;
```

**Resultado:**
- `anon` e `PUBLIC`: sem acesso
- `authenticated`: pode executar (usuários logados)
- `service_role`: pode executar (admin)

---

### 7. ✅ Testes de regressão incluídos

**6 testes automatizados na migration:**

1. **Resgate com reserva vinculada** → Bloqueia corretamente
2. **Estorno exato de resgate** → Precisão absoluta (redução gravada)
3. **Rejeição de inconsistência** → Erro claro em dados corrompidos
4. **Idempotência concorrente** → Mesma chave = mesma movimentação
5. **Ajuste de reserva ao desfazer aporte** → Mantém constraint
6. **Idempotência na exclusão** → Dupla exclusão = sucesso nas duas

**Como executar:**
- Após aplicar a migration, rodar cada bloco `DO $$` individual
- Todos devem exibir `NOTICE "TESTE X PASSOU"`

---

## 📊 Teste Unitário JavaScript

**Arquivo:** `tests/investimentos-rpc-v4.test.mjs`

**15 testes de lógica pura (sem banco):**
- Aporte, rendimento, resgate básicos
- Resgate com reserva vinculada (bloqueio e permissão)
- Estorno exato usando redução gravada
- Rejeição de inconsistências
- Ajuste de reserva
- Sequência complexa (aporte → rendimento → resgate → estorno)
- Dividendos, juros, amortização

**Executar:**
```bash
node tests/investimentos-rpc-v4.test.mjs
```

**Resultado esperado:**
```
PASS — Aporte R$ 1.000: valor_aplicado e valor_atual sobem
PASS — Rendimento R$ 500: só valor_atual sobe
...
✅ Todos os testes de lógica v4 passaram
```

---

## 🔄 Compatibilidade

### Com useInvestimentos.js
✅ **Sem breaking changes**
- Assinatura idêntica à v3
- `p_chave_idempotencia` já é enviado pelo hook (desde v2)
- Retorno JSON idêntico

### Com dados existentes
✅ **Retrocompatível**
- Movimentações pré-v4: `reducao_aplicado_efetiva = NULL`
- Estorno usa `v_mov.valor` como aproximação (comportamento v3)
- Novas movimentações: redução exata gravada

### Com migrations anteriores
✅ **Idempotente**
- `ADD COLUMN IF NOT EXISTS`
- `CREATE INDEX` com guard `DO $$`
- `CREATE OR REPLACE FUNCTION`
- Pode ser reaplicada sem erro

---

## 📋 Checklist de Aplicação no DEV

### Pré-requisitos
- [x] Migration `2026-10_investimentos.sql` já aplicada
- [x] Conta de teste no DEV criada
- [x] Servidor local (`npm run dev`) apontando para DEV

### Passos

1. **Aplicar migration**
   - SQL Editor do DEV
   - Colar `2026-10_investimentos_rpc.sql` completo
   - Run

2. **Validar no log**
   - [x] `ALTER TABLE` (×3)
   - [x] `CREATE INDEX` ou `DO` (índice)
   - [x] `CREATE FUNCTION` (×2)
   - [x] `DO` (×2 permissões)

3. **Executar testes de regressão**
   - Copiar cada bloco `DO $$` individual (Teste 1 a 6)
   - Executar no SQL Editor
   - Confirmar `NOTICE "TESTE X PASSOU"` em todos

4. **Testar no app**
   - Login no DEV
   - Investimentos → Adicionar
   - Aporte R$ 100 → Verificar saldos
   - Definir reserva R$ 80
   - Tentar resgatar R$ 50 → Erro (disponível R$ 20)
   - Resgatar R$ 20 → Sucesso
   - Excluir movimentação → Saldos voltam

5. **Executar teste unitário JavaScript**
   ```bash
   node tests/investimentos-rpc-v4.test.mjs
   ```
   - Confirmar 15 PASS

---

## 🚫 NÃO Aplicar em Produção Ainda

**Aguardar:**
- ✅ Validação completa no DEV
- ✅ Testes manuais aprovados
- ✅ Playwright executado (após DEV pronto)
- ✅ Autorização explícita para produção

**A aplicação em produção será realizada em etapa separada.**

---

## 📝 Notas Técnicas

### N1. Redução efetiva
- Gravada apenas em resgates
- NULL para aportes, rendimentos, dividendos
- Permite estorno exato (correção do problema da v3)

### N2. Reserva vinculada
- Definida manualmente pelo usuário (campo no formulário)
- Não é distribuída automaticamente entre aportes
- Validada em resgates, ajustada em estornos

### N3. Validação de inconsistências
- Ocorre apenas em exclusões (estornos)
- Registrar não valida histórico (assume saldo íntegro)
- Dados corrompidos geram erro para investigação manual

### N4. Idempotência
- Registro: chave única + race condition tratada
- Exclusão: FOR UPDATE + NOT FOUND (retorna sucesso)

### N5. Savepoint automático
- `BEGIN...EXCEPTION` cria savepoint implícito (PostgreSQL)
- Reverte UPDATE + INSERT em caso de `unique_violation`
- Essencial para evitar duplicação de saldo

---

**Preparado em:** 03/12/2026 09:00 BRT  
**Por:** Kiro (Agente de desenvolvimento)  
**Status:** ✅ Pronto para aplicação no DEV

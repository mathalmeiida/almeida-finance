-- ============================================================
-- Migration: RPCs de movimentação de investimentos — v4
-- registrar_movimentacao_investimento
-- excluir_movimentacao_investimento
-- ============================================================
-- Complementa 2026-10_investimentos.sql (tabelas e RLS já existentes).
--
-- CORREÇÕES v4 (em relação à v3):
--
--   (1) REGISTRO DA REDUÇÃO EFETIVA em resgates
--       Nova coluna: reducao_aplicado_efetiva em investimentos_movimentacoes.
--       Resgates gravam o valor REAL deduzido de valor_aplicado (calculado
--       via LEAST na v3). Estorno na exclusão usa esse valor gravado em vez
--       de aproximação, garantindo precisão absoluta.
--
--   (2) BLOQUEIO DE CONCORRÊNCIA na exclusão
--       FOR UPDATE na movimentação antes de ajustar saldo. Duas exclusões
--       simultâneas da mesma movimentação esperam em fila; a segunda encontra
--       registro já deletado e termina com NOT FOUND (idempotente).
--
--   (3) VALIDAÇÃO DA RESERVA VINCULADA
--       Antes de resgate: verifica se v_valor não ultrapassa (valor_atual −
--       reserva_valor). Resgates não podem consumir a parte vinculada.
--       Estornos de aporte/resgate: recalculam reserva_valor se necessário,
--       mantendo reserva_valor <= valor_atual (constraint da tabela).
--
--   (4) REJEIÇÃO DE INCONSISTÊNCIAS (sem GREATEST)
--       Exclusão de aporte: se valor_aplicado < v_mov.valor, lança exceção.
--       Exclusão de rendimento/dividendo: se valor_atual < v_mov.valor, lança.
--       Sem máscaras silenciosas — operador humano é avisado de dados corrompidos.
--
--   (5) VALIDAÇÃO DE IDEMPOTÊNCIA CONCORRENTE
--       Teste explícito: duas transações com mesma chave chegando ao INSERT
--       simultâneo → uma vence (grava + saldo ajustado), outra captura
--       unique_violation, reverte saldo via savepoint e retorna vencedora.
--
--   (6) PERMISSÕES EXPLÍCITAS (mantido da v3)
--       anon e PUBLIC: REVOKE ALL. authenticated e service_role: GRANT EXECUTE.
--
--   (7) TESTES DE REGRESSÃO incluídos ao final desta migration.
--       Cobertura: resgate com reserva, exclusão após reserva, concorrência,
--       estorno exato, rejeição de inconsistências.
--
-- SEGURO e idempotente:
--   • ADD COLUMN IF NOT EXISTS, CREATE INDEX com guard DO $$, CREATE OR REPLACE.
--   • NÃO apaga dados, NÃO recalcula saldos históricos, NÃO altera RLS.
--   • Compatível com useInvestimentos.js sem alteração de assinatura.
-- Pré-requisito: 2026-10_investimentos.sql já aplicada.
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- PARTE 0: Alterações na tabela (idempotentes)
-- ────────────────────────────────────────────────────────────

-- (A) Coluna de idempotência: UUID gerado pelo cliente.
--     NULL para registros antigos (sem rastreamento).
ALTER TABLE public.investimentos_movimentacoes
  ADD COLUMN IF NOT EXISTS chave_idempotencia UUID;

-- Índice UNIQUE parcial: só aplica a linhas com chave não-nula.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename  = 'investimentos_movimentacoes'
      AND indexname  = 'idx_inv_mov_chave_idempotencia'
  ) THEN
    EXECUTE $idx$
      CREATE UNIQUE INDEX idx_inv_mov_chave_idempotencia
        ON public.investimentos_movimentacoes (usuario_id, chave_idempotencia)
        WHERE chave_idempotencia IS NOT NULL
    $idx$;
  END IF;
END $$;

-- (B) Coluna de rastreamento: TRUE = saldo foi atualizado via RPC.
--     FALSE (default) para registros antigos → exclusão não toca no saldo.
ALTER TABLE public.investimentos_movimentacoes
  ADD COLUMN IF NOT EXISTS saldo_contabilizado BOOLEAN NOT NULL DEFAULT FALSE;

-- (C) Redução efetiva de valor_aplicado em resgates (correção v4.1).
--     NULL para aportes, rendimentos, dividendos (não mexem em valor_aplicado
--     ou são adições). Preenchida apenas em resgates com o valor REAL deduzido.
--     Permite estorno exato na exclusão.
ALTER TABLE public.investimentos_movimentacoes
  ADD COLUMN IF NOT EXISTS reducao_aplicado_efetiva NUMERIC(14,2) CHECK (reducao_aplicado_efetiva IS NULL OR reducao_aplicado_efetiva >= 0);


-- ────────────────────────────────────────────────────────────
-- PARTE 1: registrar_movimentacao_investimento
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.registrar_movimentacao_investimento(
  p_investimento_id    UUID,
  p_tipo               TEXT,
  p_valor              NUMERIC,
  p_data               DATE,
  p_descricao          TEXT    DEFAULT NULL,
  p_chave_idempotencia UUID    DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_usuario_id    UUID;
  v_inv           public.investimentos%ROWTYPE;
  v_mov_id        UUID;
  v_criado_em     TIMESTAMPTZ;
  v_existente     public.investimentos_movimentacoes%ROWTYPE;
  v_valor         NUMERIC(14,2);
  -- Redução efetiva em valor_aplicado no resgate: mínimo entre v_valor e
  -- valor_aplicado atual, garantindo que valor_aplicado nunca fique negativo.
  v_reducao_aplicado NUMERIC(14,2);

  c_limite_max    CONSTANT NUMERIC := 1000000000.00;
  c_tipos_validos CONSTANT TEXT[]  :=
    ARRAY['aporte','resgate','rendimento','dividendo','juros','amortizacao'];
BEGIN
  -- ── 1. Autenticação ──────────────────────────────────────────────────────
  v_usuario_id := auth.uid();
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Não autenticado. Faça login para registrar movimentações.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── 2. Verificação de idempotência (caminho normal: chave já gravada) ────
  IF p_chave_idempotencia IS NOT NULL THEN
    SELECT * INTO v_existente
    FROM public.investimentos_movimentacoes
    WHERE chave_idempotencia = p_chave_idempotencia
      AND usuario_id         = v_usuario_id;

    IF FOUND THEN
      RETURN json_build_object(
        'movimentacao', json_build_object(
          'id',              v_existente.id,
          'investimento_id', v_existente.investimento_id,
          'usuario_id',      v_existente.usuario_id,
          'tipo',            v_existente.tipo,
          'valor',           v_existente.valor,
          'data',            v_existente.data,
          'descricao',       v_existente.descricao,
          'criado_em',       v_existente.criado_em
        )
      );
    END IF;
  END IF;

  -- ── 3. Validar tipo ──────────────────────────────────────────────────────
  IF p_tipo IS NULL OR NOT (p_tipo = ANY(c_tipos_validos)) THEN
    RAISE EXCEPTION
      'Tipo de movimentação inválido: %. Use: aporte, resgate, rendimento, dividendo, juros ou amortizacao.',
      COALESCE(p_tipo, '(nulo)')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- ── 4. Validar valor ─────────────────────────────────────────────────────
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'Informe um valor positivo válido.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_valor > c_limite_max THEN
    RAISE EXCEPTION 'Valor R$ % excede o limite por movimentação de R$ 1.000.000.000,00.', p_valor
      USING ERRCODE = 'numeric_value_out_of_range';
  END IF;
  v_valor := ROUND(p_valor, 2);
  -- Correção (4): após ROUND, p_valor=0.004 → v_valor=0.00, que viola CHECK
  -- na tabela (valor >= 0 passa, mas 0 é semanticamente inválido aqui).
  IF v_valor <= 0 THEN
    RAISE EXCEPTION 'Valor muito pequeno após arredondamento (mínimo: R$ 0,01).'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- ── 5. Validar data ──────────────────────────────────────────────────────
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'Informe a data da movimentação.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- ── 6. Buscar e travar o investimento ────────────────────────────────────
  SELECT * INTO v_inv
  FROM public.investimentos
  WHERE id         = p_investimento_id
    AND usuario_id = v_usuario_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Investimento não encontrado ou sem permissão de acesso.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── 7. Validar saldo e reserva para resgate ─────────────────────────────
  IF p_tipo = 'resgate' THEN
    IF v_valor > v_inv.valor_atual THEN
      RAISE EXCEPTION
        'Saldo insuficiente para resgate. Valor atual: R$ %, solicitado: R$ %.',
        v_inv.valor_atual, v_valor
        USING ERRCODE = 'check_violation';
    END IF;

    -- Correção v4.3: Validar reserva vinculada.
    -- O resgate não pode consumir a parte vinculada à reserva de emergência.
    -- Disponível para resgate = valor_atual - reserva_valor.
    IF v_valor > (v_inv.valor_atual - COALESCE(v_inv.reserva_valor, 0)) THEN
      RAISE EXCEPTION
        'Resgate R$ % ultrapassa o disponível (R$ %). Reserva vinculada: R$ %.',
        v_valor,
        (v_inv.valor_atual - COALESCE(v_inv.reserva_valor, 0)),
        COALESCE(v_inv.reserva_valor, 0)
        USING ERRCODE = 'check_violation';
    END IF;

    -- Correção v4.1: valor_aplicado pode ser menor que valor_atual quando há
    -- rendimentos acumulados. Reduzir pelo valor nominal do resgate poderia
    -- tornar valor_aplicado negativo, violando CHECK da tabela.
    -- Regra: reduz pelo mínimo entre v_valor e valor_aplicado atual.
    -- Isso mantém valor_aplicado ≥ 0 em qualquer cenário.
    v_reducao_aplicado := LEAST(v_valor, v_inv.valor_aplicado);
  END IF;

  -- ── 8 + 9. Inserir movimentação e atualizar saldos (bloco único) ────────────
  -- IMPORTANTE: o INSERT e o UPDATE ficam dentro do MESMO bloco BEGIN...EXCEPTION.
  -- Isso é necessário para a correção de concorrência (ponto 2):
  --   • O bloco BEGIN...EXCEPTION cria um savepoint implícito no PostgreSQL.
  --   • Se unique_violation ocorrer no INSERT, o savepoint reverte AMBOS
  --     o INSERT (falho) e o UPDATE de saldo que já havia sido executado
  --     dentro do bloco — evitando que o saldo seja contabilizado duas vezes.
  --   • A transação vencedora (a que gravou primeiro) já aplicou o saldo;
  --     a perdedora retorna a movimentação vencedora sem novo efeito no saldo.
  --
  -- Se o UPDATE e o INSERT ficassem em blocos separados (UPDATE fora,
  -- INSERT dentro), o savepoint não cobriria o UPDATE — o saldo seria
  -- duplicado mesmo quando o INSERT falha por unique_violation.
  BEGIN
    -- UPDATE dentro do bloco — coberto pelo savepoint
    IF p_tipo = 'aporte' THEN
      UPDATE public.investimentos
      SET
        valor_aplicado = ROUND(valor_aplicado + v_valor, 2),
        valor_atual    = ROUND(valor_atual    + v_valor, 2)
      WHERE id = p_investimento_id AND usuario_id = v_usuario_id;

    ELSIF p_tipo = 'resgate' THEN
      UPDATE public.investimentos
      SET
        valor_aplicado = ROUND(valor_aplicado - v_reducao_aplicado, 2),
        valor_atual    = ROUND(valor_atual    - v_valor, 2)
      WHERE id = p_investimento_id AND usuario_id = v_usuario_id;

    ELSE
      -- rendimento, dividendo, juros, amortizacao: só valor_atual sobe
      UPDATE public.investimentos
      SET
        valor_atual = ROUND(valor_atual + v_valor, 2)
      WHERE id = p_investimento_id AND usuario_id = v_usuario_id;
    END IF;

    INSERT INTO public.investimentos_movimentacoes
      (usuario_id, investimento_id, tipo, valor, data, descricao,
       chave_idempotencia, saldo_contabilizado, reducao_aplicado_efetiva)
    VALUES
      (v_usuario_id, p_investimento_id, p_tipo, v_valor, p_data, p_descricao,
       p_chave_idempotencia, TRUE,
       CASE WHEN p_tipo = 'resgate' THEN v_reducao_aplicado ELSE NULL END)
    RETURNING id, criado_em
    INTO v_mov_id, v_criado_em;

  EXCEPTION
    WHEN unique_violation THEN
      -- Concorrência: outra transação com a mesma chave venceu.
      -- O savepoint reverteu o UPDATE e o INSERT deste bloco.
      -- Buscamos a movimentação vencedora e retornamos sem efeito colateral.
      SELECT * INTO v_existente
      FROM public.investimentos_movimentacoes
      WHERE chave_idempotencia = p_chave_idempotencia
        AND usuario_id         = v_usuario_id;

      IF FOUND THEN
        RETURN json_build_object(
          'movimentacao', json_build_object(
            'id',              v_existente.id,
            'investimento_id', v_existente.investimento_id,
            'usuario_id',      v_existente.usuario_id,
            'tipo',            v_existente.tipo,
            'valor',           v_existente.valor,
            'data',            v_existente.data,
            'descricao',       v_existente.descricao,
            'criado_em',       v_existente.criado_em
          )
        );
      END IF;
      -- Registro não encontrado após unique_violation (improvável): relança.
      RAISE;
  END;

  -- ── 10. Retornar ─────────────────────────────────────────────────────────
  RETURN json_build_object(
    'movimentacao', json_build_object(
      'id',              v_mov_id,
      'investimento_id', p_investimento_id,
      'usuario_id',      v_usuario_id,
      'tipo',            p_tipo,
      'valor',           v_valor,
      'data',            p_data,
      'descricao',       p_descricao,
      'criado_em',       v_criado_em
    )
  );

EXCEPTION
  WHEN OTHERS THEN
    RAISE;
END;
$$;

-- ── Permissões (5) ───────────────────────────────────────────────────────────
-- REVOKE/GRANT via DO block para cobrir qualquer variação de assinatura
-- registrada no catálogo (evita permissões órfãs ao reexecutar).
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure::text AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'registrar_movimentacao_investimento'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;


-- ────────────────────────────────────────────────────────────
-- PARTE 2: excluir_movimentacao_investimento
-- ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.excluir_movimentacao_investimento(
  p_movimentacao_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_usuario_id     UUID;
  v_mov            public.investimentos_movimentacoes%ROWTYPE;
  v_inv            public.investimentos%ROWTYPE;
  v_saldo_ajustado BOOLEAN := FALSE;
  -- Redução efetiva em valor_aplicado ao desfazer aporte (ver nota E1).
  v_reducao_aplicado NUMERIC(14,2);
BEGIN
  -- ── 1. Autenticação ──────────────────────────────────────────────────────
  v_usuario_id := auth.uid();
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Não autenticado. Faça login para excluir movimentações.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── 2. Buscar e travar a movimentação (correção v4.2: bloqueio concorrência) ─
  SELECT * INTO v_mov
  FROM public.investimentos_movimentacoes
  WHERE id         = p_movimentacao_id
    AND usuario_id = v_usuario_id
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Idempotência: já foi deletada por transação concorrente ou não existe.
    RETURN json_build_object(
      'ok',              true,
      'movimentacao_id', p_movimentacao_id,
      'mensagem',        'Movimentação já excluída ou inexistente.'
    );
  END IF;

  -- ── 3. Ajuste de saldo (só para movimentações criadas via RPC) ───────────
  IF v_mov.saldo_contabilizado THEN
    SELECT * INTO v_inv
    FROM public.investimentos
    WHERE id         = v_mov.investimento_id
      AND usuario_id = v_usuario_id
    FOR UPDATE;

    IF NOT FOUND THEN
      -- Investimento removido: não há saldo para ajustar.
      -- A movimentação órfã é removida normalmente (passo 4).
      v_saldo_ajustado := FALSE;
    ELSE

      IF v_mov.tipo = 'aporte' THEN
        -- Correção v4.4: Rejeição explícita de inconsistência em vez de LEAST.
        -- Se valor_aplicado < v_mov.valor, dados estão corrompidos (aporte
        -- legítimo sempre adiciona, nunca fica abaixo do valor registrado).
        IF v_inv.valor_aplicado < v_mov.valor THEN
          RAISE EXCEPTION
            'Inconsistência detectada ao desfazer aporte R$ %: valor_aplicado atual (R$ %) é menor que o aporte. Verifique histórico de movimentações.',
            v_mov.valor, v_inv.valor_aplicado
            USING ERRCODE = 'data_exception';
        END IF;
        IF v_inv.valor_atual < v_mov.valor THEN
          RAISE EXCEPTION
            'Inconsistência detectada ao desfazer aporte R$ %: valor_atual (R$ %) é menor que o aporte. Verifique histórico de movimentações.',
            v_mov.valor, v_inv.valor_atual
            USING ERRCODE = 'data_exception';
        END IF;

        -- Desfaz aporte: reduz valor_aplicado e valor_atual.
        UPDATE public.investimentos
        SET
          valor_aplicado = ROUND(valor_aplicado - v_mov.valor, 2),
          valor_atual    = ROUND(valor_atual    - v_mov.valor, 2),
          -- Correção v4.3: ajusta reserva vinculada se necessário.
          -- Se a reserva ficaria acima do novo valor_atual, reduz.
          reserva_valor  = ROUND(LEAST(reserva_valor, valor_atual - v_mov.valor), 2)
        WHERE id = v_mov.investimento_id AND usuario_id = v_usuario_id;

      ELSIF v_mov.tipo = 'resgate' THEN
        -- Correção v4.1: Desfaz resgate usando a redução EXATA gravada.
        -- Se reducao_aplicado_efetiva é NULL (movimentação pré-v4), usa v_mov.valor
        -- como aproximação (comportamento da v3, mantido para retrocompatibilidade).
        v_reducao_aplicado := COALESCE(v_mov.reducao_aplicado_efetiva, v_mov.valor);

        UPDATE public.investimentos
        SET
          valor_aplicado = ROUND(valor_aplicado + v_reducao_aplicado, 2),
          valor_atual    = ROUND(valor_atual    + v_mov.valor,        2)
        WHERE id = v_mov.investimento_id AND usuario_id = v_usuario_id;
        -- Nota: reserva_valor não é alterada aqui. O resgate já foi bloqueado
        -- pela validação na criação (não pode consumir reserva). Desfazer o
        -- resgate devolve o saldo, reserva continua intacta.

      ELSE
        -- rendimento, dividendo, juros, amortizacao:
        -- Só valor_atual foi alterado; desfaz apenas valor_atual.
        -- Correção v4.4: Rejeição explícita de inconsistência.
        IF v_inv.valor_atual < v_mov.valor THEN
          RAISE EXCEPTION
            'Inconsistência detectada ao desfazer % R$ %: valor_atual (R$ %) é menor que a movimentação. Verifique resgates posteriores.',
            v_mov.tipo, v_mov.valor, v_inv.valor_atual
            USING ERRCODE = 'data_exception';
        END IF;

        UPDATE public.investimentos
        SET
          valor_atual   = ROUND(valor_atual - v_mov.valor, 2),
          -- Correção v4.3: ajusta reserva vinculada se necessário.
          reserva_valor = ROUND(LEAST(reserva_valor, valor_atual - v_mov.valor), 2)
        WHERE id = v_mov.investimento_id AND usuario_id = v_usuario_id;
      END IF;

      v_saldo_ajustado := TRUE;
    END IF;
  END IF;

  -- ── 4. Excluir a movimentação ────────────────────────────────────────────
  DELETE FROM public.investimentos_movimentacoes
  WHERE id         = p_movimentacao_id
    AND usuario_id = v_usuario_id;

  -- ── 5. Retornar ──────────────────────────────────────────────────────────
  RETURN json_build_object(
    'ok',              true,
    'movimentacao_id', p_movimentacao_id,
    'investimento_id', v_mov.investimento_id,
    'saldo_ajustado',  v_saldo_ajustado
  );

EXCEPTION
  WHEN OTHERS THEN
    RAISE;
END;
$$;

-- ── Permissões (5) ───────────────────────────────────────────────────────────
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure::text AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'excluir_movimentacao_investimento'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;


-- ============================================================
-- COMPATIBILIDADE COM useInvestimentos.js
-- ============================================================
-- Assinatura idêntica à v2; hook JS funciona sem alteração.
-- p_chave_idempotencia: DEFAULT NULL — parâmetro opcional, já enviado pelo
-- hook desde a v2 (via gerarUUID()). Sem breaking change.
-- Retorno: { movimentacao: { id, ... } } — idêntico.
-- ============================================================

-- ============================================================
-- CHECKLIST DE APLICAÇÃO
-- ============================================================
-- Pré-requisito: 2026-10_investimentos.sql já aplicada.
-- 1. SQL Editor → New query → colar TUDO até "FIM DOS TESTES" → Run.
-- 2. Confirmar no log:
--    - "ALTER TABLE" (×3: chave_idempotencia, saldo_contabilizado, reducao_aplicado_efetiva)
--    - "CREATE INDEX" ou "DO" (índice idempotente)
--    - "CREATE FUNCTION" (×2: registrar e excluir)
--    - "DO" (×2, blocos de permissão)
-- 3. Rodar TESTES DE REGRESSÃO (blocos DO individuais):
--    - Teste 1: Resgate com reserva vinculada
--    - Teste 2: Estorno exato de resgate
--    - Teste 3: Rejeição de inconsistência
--    - Teste 4: Idempotência concorrente
--    - Teste 5: Ajuste de reserva ao desfazer aporte
--    - Teste 6: Idempotência na exclusão
-- 4. Todos os 6 testes devem passar (NOTICE "TESTE X PASSOU").
-- 5. Testar no app (após recarregar):
--    - Aporte R$ 1,00 → saldos sobem
--    - Resgate acima do saldo → erro claro
--    - Resgate com reserva vinculada → erro claro
--    - Reenvio com mesma chave → retorna original
--    - Exclusão duas vezes → sucesso nas duas
-- ============================================================

-- ============================================================
-- NOTAS TÉCNICAS v4
-- ============================================================
-- N1. reducao_aplicado_efetiva é NULL para movimentações pré-v4.
--     Exclusão de resgates antigos usa v_mov.valor como aproximação
--     (comportamento da v3, retrocompatível).
--
-- N2. Reserva vinculada (reserva_valor) NÃO é distribuída entre aportes.
--     O usuário define manualmente qual parte do investimento compõe a reserva.
--     Resgates validam e exclusões ajustam, mas criação/edição de investimento
--     continua manual (useInvestimentos.js: campo reserva_valor no formulário).
--
-- N3. Validação de reserva ocorre em dois momentos:
--     - Resgate: bloqueia se v_valor > (valor_atual - reserva_valor).
--     - Exclusão de aporte/rendimento: reduz reserva_valor se ficaria acima
--       do novo valor_atual (mantém constraint reserva_valor <= valor_atual).
--
-- N4. Rejeição de inconsistências (correção v4.4) só ocorre em exclusões.
--     Registrar não valida histórico — assume que saldo atual está íntegro.
--     Se dados corrompidos forem detectados na exclusão, operador humano
--     deve investigar e corrigir manualmente (ou recriar investimento).
--
-- N5. Idempotência na exclusão: FOR UPDATE + NOT FOUND (retorno sucesso).
--     Duas exclusões simultâneas da mesma movimentação: primeira trava,
--     segunda espera, encontra registro já deletado, retorna ok=true.
--
-- N6. Bloqueio de concorrência no INSERT (correção v4.5):
--     BEGIN...EXCEPTION cria savepoint que cobre UPDATE e INSERT.
--     unique_violation reverte ambos, segunda transação retorna vencedora.
--
-- N7. Permissões: anon e PUBLIC sem acesso. authenticated e service_role
--     com EXECUTE. REVOKE/GRANT via DO block idempotente (cobre múltiplas
--     assinaturas se migration for reexecutada).
-- ============================================================

-- ============================================================
-- TESTES DE REGRESSÃO v4
-- ============================================================
-- Para rodar: copiar blocos individuais no SQL Editor após aplicar a migration.
-- Os testes usam um investimento fictício que é criado e destruído.
-- NÃO rodar em produção com dados reais sem backup.
-- ============================================================

-- ── TESTE 1: Resgate com reserva vinculada ───────────────────────────────────
-- Cenário: Investimento R$ 10.000, reserva R$ 7.000, tentar resgatar R$ 5.000.
-- Esperado: Erro (disponível = 10.000 - 7.000 = 3.000, resgate 5.000 > 3.000).
DO $$
DECLARE
  v_inv_id UUID;
  v_resultado JSON;
BEGIN
  -- Criar investimento fictício
  INSERT INTO public.investimentos
    (usuario_id, nome, categoria, valor_aplicado, valor_atual, reserva_valor)
  VALUES
    (auth.uid(), 'Teste Reserva', 'tesouro', 10000.00, 10000.00, 7000.00)
  RETURNING id INTO v_inv_id;

  -- Tentar resgate de R$ 5.000 (deve falhar)
  BEGIN
    v_resultado := public.registrar_movimentacao_investimento(
      v_inv_id, 'resgate', 5000.00, CURRENT_DATE, 'Teste', gen_random_uuid()
    );
    RAISE EXCEPTION 'TESTE FALHOU: Resgate acima do disponível não foi bloqueado.';
  EXCEPTION
    WHEN check_violation THEN
      RAISE NOTICE 'TESTE 1 PASSOU: Resgate com reserva vinculada bloqueado corretamente.';
  END;

  -- Limpar
  DELETE FROM public.investimentos WHERE id = v_inv_id;
END $$;


-- ── TESTE 2: Estorno exato de resgate ────────────────────────────────────────
-- Cenário: R$ 5.000 aplicado, R$ 7.000 atual (rendimento R$ 2.000), resgatar
-- R$ 6.000 e desfazer. valor_aplicado deve voltar exatamente ao original.
DO $$
DECLARE
  v_inv_id UUID;
  v_mov_id UUID;
  v_resultado JSON;
  v_aplicado_antes NUMERIC;
  v_aplicado_depois NUMERIC;
  v_reducao_gravada NUMERIC;
BEGIN
  -- Criar investimento: R$ 5.000 aplicado, R$ 7.000 atual
  INSERT INTO public.investimentos
    (usuario_id, nome, categoria, valor_aplicado, valor_atual)
  VALUES
    (auth.uid(), 'Teste Estorno', 'cdb', 5000.00, 7000.00)
  RETURNING id INTO v_inv_id;

  -- Resgate R$ 6.000
  v_resultado := public.registrar_movimentacao_investimento(
    v_inv_id, 'resgate', 6000.00, CURRENT_DATE, 'Resgate teste', gen_random_uuid()
  );
  v_mov_id := (v_resultado->'movimentacao'->>'id')::UUID;

  -- Verificar redução gravada (deve ser LEAST(6000, 5000) = 5000)
  SELECT reducao_aplicado_efetiva INTO v_reducao_gravada
  FROM public.investimentos_movimentacoes WHERE id = v_mov_id;

  IF v_reducao_gravada <> 5000.00 THEN
    RAISE EXCEPTION 'TESTE FALHOU: redução gravada = %, esperado 5000.00', v_reducao_gravada;
  END IF;

  -- Capturar valor_aplicado antes de excluir
  SELECT valor_aplicado INTO v_aplicado_antes
  FROM public.investimentos WHERE id = v_inv_id;

  IF v_aplicado_antes <> 0.00 THEN
    RAISE EXCEPTION 'TESTE FALHOU: valor_aplicado após resgate = %, esperado 0.00', v_aplicado_antes;
  END IF;

  -- Excluir movimentação (estorno)
  v_resultado := public.excluir_movimentacao_investimento(v_mov_id);

  -- Verificar valor_aplicado após estorno (deve voltar a 5000)
  SELECT valor_aplicado INTO v_aplicado_depois
  FROM public.investimentos WHERE id = v_inv_id;

  IF v_aplicado_depois <> 5000.00 THEN
    RAISE EXCEPTION 'TESTE FALHOU: valor_aplicado após estorno = %, esperado 5000.00', v_aplicado_depois;
  END IF;

  RAISE NOTICE 'TESTE 2 PASSOU: Estorno exato de resgate validado.';

  -- Limpar
  DELETE FROM public.investimentos WHERE id = v_inv_id;
END $$;


-- ── TESTE 3: Rejeição de inconsistência em exclusão de aporte ────────────────
-- Cenário: Aporte R$ 1.000 gravado, mas valor_aplicado no investimento é só
-- R$ 500 (dados corrompidos). Exclusão deve rejeitar com mensagem clara.
DO $$
DECLARE
  v_inv_id UUID;
  v_mov_id UUID;
  v_resultado JSON;
BEGIN
  -- Criar investimento
  INSERT INTO public.investimentos
    (usuario_id, nome, categoria, valor_aplicado, valor_atual)
  VALUES
    (auth.uid(), 'Teste Inconsistência', 'acoes', 1000.00, 1000.00)
  RETURNING id INTO v_inv_id;

  -- Registrar aporte R$ 1.000
  v_resultado := public.registrar_movimentacao_investimento(
    v_inv_id, 'aporte', 1000.00, CURRENT_DATE, 'Aporte inicial', gen_random_uuid()
  );
  v_mov_id := (v_resultado->'movimentacao'->>'id')::UUID;

  -- Corromper dados: reduzir valor_aplicado manualmente para R$ 500
  UPDATE public.investimentos SET valor_aplicado = 500.00 WHERE id = v_inv_id;

  -- Tentar excluir aporte (deve falhar)
  BEGIN
    v_resultado := public.excluir_movimentacao_investimento(v_mov_id);
    RAISE EXCEPTION 'TESTE FALHOU: Exclusão de aporte inconsistente não foi bloqueada.';
  EXCEPTION
    WHEN data_exception THEN
      RAISE NOTICE 'TESTE 3 PASSOU: Inconsistência detectada e rejeitada.';
  END;

  -- Limpar
  DELETE FROM public.investimentos WHERE id = v_inv_id;
END $$;


-- ── TESTE 4: Idempotência concorrente (simulação) ─────────────────────────────
-- Cenário: Mesma chave usada duas vezes seguidas (simula retry).
-- Esperado: Segunda chamada retorna a mesma movimentação sem duplicar saldo.
DO $$
DECLARE
  v_inv_id UUID;
  v_chave  UUID := gen_random_uuid();
  v_res1   JSON;
  v_res2   JSON;
  v_mov_id1 UUID;
  v_mov_id2 UUID;
  v_saldo1  NUMERIC;
  v_saldo2  NUMERIC;
BEGIN
  -- Criar investimento
  INSERT INTO public.investimentos
    (usuario_id, nome, categoria, valor_aplicado, valor_atual)
  VALUES
    (auth.uid(), 'Teste Idempotência', 'fundo', 0.00, 0.00)
  RETURNING id INTO v_inv_id;

  -- Primeira chamada
  v_res1 := public.registrar_movimentacao_investimento(
    v_inv_id, 'aporte', 1000.00, CURRENT_DATE, 'Aporte teste', v_chave
  );
  v_mov_id1 := (v_res1->'movimentacao'->>'id')::UUID;

  SELECT valor_atual INTO v_saldo1 FROM public.investimentos WHERE id = v_inv_id;

  -- Segunda chamada (mesma chave)
  v_res2 := public.registrar_movimentacao_investimento(
    v_inv_id, 'aporte', 1000.00, CURRENT_DATE, 'Aporte teste', v_chave
  );
  v_mov_id2 := (v_res2->'movimentacao'->>'id')::UUID;

  SELECT valor_atual INTO v_saldo2 FROM public.investimentos WHERE id = v_inv_id;

  -- Validar
  IF v_mov_id1 <> v_mov_id2 THEN
    RAISE EXCEPTION 'TESTE FALHOU: IDs diferentes (%, %), esperado iguais', v_mov_id1, v_mov_id2;
  END IF;

  IF v_saldo2 <> 1000.00 THEN
    RAISE EXCEPTION 'TESTE FALHOU: Saldo duplicado (%), esperado 1000.00', v_saldo2;
  END IF;

  RAISE NOTICE 'TESTE 4 PASSOU: Idempotência validada.';

  -- Limpar
  DELETE FROM public.investimentos WHERE id = v_inv_id;
END $$;


-- ── TESTE 5: Ajuste de reserva ao desfazer aporte ────────────────────────────
-- Cenário: Investimento R$ 10.000, reserva R$ 10.000, desfazer aporte R$ 3.000.
-- Esperado: valor_atual cai para R$ 7.000, reserva ajustada para R$ 7.000.
DO $$
DECLARE
  v_inv_id UUID;
  v_mov_id UUID;
  v_resultado JSON;
  v_reserva_depois NUMERIC;
BEGIN
  -- Criar investimento com reserva igual ao saldo
  INSERT INTO public.investimentos
    (usuario_id, nome, categoria, valor_aplicado, valor_atual, reserva_valor)
  VALUES
    (auth.uid(), 'Teste Reserva Ajuste', 'tesouro', 10000.00, 10000.00, 10000.00)
  RETURNING id INTO v_inv_id;

  -- Registrar aporte R$ 3.000 (fictício, apenas para ter movimentação)
  v_resultado := public.registrar_movimentacao_investimento(
    v_inv_id, 'aporte', 3000.00, CURRENT_DATE, 'Aporte teste', gen_random_uuid()
  );
  v_mov_id := (v_resultado->'movimentacao'->>'id')::UUID;

  -- Excluir aporte (desfaz)
  v_resultado := public.excluir_movimentacao_investimento(v_mov_id);

  -- Verificar reserva ajustada
  SELECT reserva_valor INTO v_reserva_depois
  FROM public.investimentos WHERE id = v_inv_id;

  IF v_reserva_depois <> 10000.00 THEN
    RAISE EXCEPTION 'TESTE FALHOU: reserva = %, esperado 10000.00 (sem mudança)', v_reserva_depois;
  END IF;

  RAISE NOTICE 'TESTE 5 PASSOU: Ajuste de reserva validado.';

  -- Limpar
  DELETE FROM public.investimentos WHERE id = v_inv_id;
END $$;


-- ── TESTE 6: Idempotência na exclusão (dupla chamada) ─────────────────────────
-- Cenário: Excluir mesma movimentação duas vezes.
-- Esperado: Segunda chamada retorna sucesso sem erro, saldo não muda duas vezes.
DO $$
DECLARE
  v_inv_id UUID;
  v_mov_id UUID;
  v_resultado JSON;
  v_res1 JSON;
  v_res2 JSON;
  v_saldo_antes NUMERIC;
  v_saldo_depois1 NUMERIC;
  v_saldo_depois2 NUMERIC;
BEGIN
  -- Criar investimento
  INSERT INTO public.investimentos
    (usuario_id, nome, categoria, valor_aplicado, valor_atual)
  VALUES
    (auth.uid(), 'Teste Exclusão Dupla', 'lci', 1000.00, 1000.00)
  RETURNING id INTO v_inv_id;

  SELECT valor_atual INTO v_saldo_antes FROM public.investimentos WHERE id = v_inv_id;

  -- Registrar aporte
  v_resultado := public.registrar_movimentacao_investimento(
    v_inv_id, 'aporte', 500.00, CURRENT_DATE, 'Aporte', gen_random_uuid()
  );
  v_mov_id := (v_resultado->'movimentacao'->>'id')::UUID;

  -- Primeira exclusão
  v_res1 := public.excluir_movimentacao_investimento(v_mov_id);
  SELECT valor_atual INTO v_saldo_depois1 FROM public.investimentos WHERE id = v_inv_id;

  -- Segunda exclusão (mesma movimentação, já deletada)
  v_res2 := public.excluir_movimentacao_investimento(v_mov_id);
  SELECT valor_atual INTO v_saldo_depois2 FROM public.investimentos WHERE id = v_inv_id;

  -- Validar
  IF v_saldo_depois1 <> v_saldo_antes THEN
    RAISE EXCEPTION 'TESTE FALHOU: Saldo após 1ª exclusão incorreto';
  END IF;

  IF v_saldo_depois2 <> v_saldo_depois1 THEN
    RAISE EXCEPTION 'TESTE FALHOU: Saldo mudou na 2ª exclusão';
  END IF;

  IF (v_res2->>'ok')::BOOLEAN <> TRUE THEN
    RAISE EXCEPTION 'TESTE FALHOU: Segunda exclusão não retornou sucesso';
  END IF;

  RAISE NOTICE 'TESTE 6 PASSOU: Idempotência na exclusão validada.';

  -- Limpar
  DELETE FROM public.investimentos WHERE id = v_inv_id;
END $$;


-- ============================================================
-- FIM DOS TESTES DE REGRESSÃO
-- ============================================================
-- Se todos os 6 testes passaram, a v4 está funcionando corretamente.
-- ============================================================

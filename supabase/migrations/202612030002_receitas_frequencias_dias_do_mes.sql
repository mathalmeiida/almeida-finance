-- ============================================================
-- Reparo 360°: frequências de receita oferecidas pelo app e recusadas pelo banco
--
-- 2026-10_receitas_recorrencia.sql limita receitas.frequencia a:
--   nao_repete, semanal, quinzenal, mensal, por_meses, personalizado
-- O app (Receitas.jsx e useReceitas.js) também oferece:
--   a_cada_10_dias, a_cada_20_dias, dias_especificos
-- e grava dias_do_mes (dias do mês da receita), coluna que nenhuma migration
-- cria. Resultado: salvar uma receita com essas opções falhava no banco.
-- Sondagem do DEV (gxfcfpdwyjqcrfssxgbi): "column receitas.dias_do_mes does
-- not exist".
--
-- Correção (não destrutiva, idempotente):
--   1) coluna dias_do_mes INTEGER[] (NULL para todas as receitas existentes);
--   2) troca a CHECK de frequencia pela lista completa usada pelo app
--      (a lista nova contém todos os valores antigos: nenhum dado fica inválido);
--   3) dias_do_mes só com dias de 1 a 31.
-- Aplicar primeiro em DEV.
-- ============================================================

ALTER TABLE public.receitas
  ADD COLUMN IF NOT EXISTS dias_do_mes INTEGER[];

-- Remove qualquer CHECK antiga que restrinja frequencia (o nome gerado
-- automaticamente pode variar entre bancos).
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.receitas'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%frequencia%'
  LOOP
    EXECUTE format('ALTER TABLE public.receitas DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.receitas
  ADD CONSTRAINT receitas_frequencia_check CHECK (
    frequencia IS NULL OR frequencia IN (
      'nao_repete', 'semanal', 'quinzenal', 'mensal', 'por_meses', 'personalizado',
      'a_cada_10_dias', 'a_cada_20_dias', 'dias_especificos'
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.receitas'::regclass AND conname = 'receitas_dias_do_mes_check'
  ) THEN
    ALTER TABLE public.receitas
      ADD CONSTRAINT receitas_dias_do_mes_check CHECK (
        dias_do_mes IS NULL OR (
          cardinality(dias_do_mes) BETWEEN 1 AND 31
          AND 1 <= ALL (dias_do_mes)
          AND 31 >= ALL (dias_do_mes)
        )
      );
  END IF;
END $$;

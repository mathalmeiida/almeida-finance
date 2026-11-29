-- Almeida Empresas: estorno de pagamentos e bloqueio de exclusão com pagamentos ativos.
-- Incremental sobre 202612010001 (não altera a V2). Aplicar SOMENTE no DEV.
BEGIN;
ALTER TABLE public.af_empresa_movimentos
  ADD COLUMN IF NOT EXISTS estornado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS estornado_em timestamptz,
  ADD COLUMN IF NOT EXISTS estornado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS motivo_estorno text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'af_emp_mov_estorno_ck') THEN
    ALTER TABLE public.af_empresa_movimentos ADD CONSTRAINT af_emp_mov_estorno_ck CHECK (NOT estornado OR (estornado_em IS NOT NULL AND length(trim(coalesce(motivo_estorno, ''))) >= 3));
  END IF;
END $$;
ALTER TABLE public.af_empresa_auditoria DROP CONSTRAINT IF EXISTS af_empresa_auditoria_acao_check;
ALTER TABLE public.af_empresa_auditoria ADD CONSTRAINT af_empresa_auditoria_acao_check CHECK (acao IN ('criou', 'editou', 'excluiu', 'pagamento', 'estorno'));

-- Estorno: só titular ou admin; trava conta e pagamento na mesma ordem do pagamento.
CREATE OR REPLACE FUNCTION public.af_empresa_estornar_movimento(p_id uuid, p_motivo text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  m record;
  l record;
  v_motivo text := trim(coalesce(p_motivo, ''));
BEGIN
  IF length(v_motivo) < 3 OR length(v_motivo) > 200 THEN
    RAISE EXCEPTION 'Informe o motivo do estorno (3 a 200 caracteres)' USING ERRCODE = '22023';
  END IF;
  SELECT id, lancamento_id INTO m FROM public.af_empresa_movimentos WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pagamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  SELECT id, empresa_id, excluido_em INTO l FROM public.af_empresa_lancamentos WHERE id = m.lancamento_id FOR UPDATE;
  IF coalesce(public.af_empresa_papel_interno(l.empresa_id), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Somente titular ou administrador estorna pagamentos' USING ERRCODE = '42501';
  END IF;
  IF l.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Lançamento excluído' USING ERRCODE = '22023';
  END IF;
  SELECT id, valor_centavos, estornado INTO m FROM public.af_empresa_movimentos WHERE id = p_id FOR UPDATE;
  IF m.estornado THEN
    RAISE EXCEPTION 'Este pagamento já foi estornado' USING ERRCODE = '22023';
  END IF;
  UPDATE public.af_empresa_movimentos SET estornado = true, estornado_em = now(), estornado_por = auth.uid(), motivo_estorno = v_motivo WHERE id = p_id;
  UPDATE public.af_empresa_lancamentos SET valor_realizado_centavos = valor_realizado_centavos - m.valor_centavos WHERE id = l.id;
  INSERT INTO public.af_empresa_auditoria (empresa_id, lancamento_id, acao, usuario_id, depois)
  VALUES (l.empresa_id, l.id, 'estorno', auth.uid(), jsonb_build_object('valor_centavos', m.valor_centavos, 'motivo', v_motivo, 'movimento_id', p_id));
END $$;

-- Exclusão bloqueada enquanto houver pagamento não estornado.
CREATE OR REPLACE FUNCTION public.af_empresa_excluir_lancamento(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  l record;
BEGIN
  SELECT id, empresa_id INTO l FROM public.af_empresa_lancamentos WHERE id = p_id AND excluido_em IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lançamento não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(public.af_empresa_papel_interno(l.empresa_id), '') NOT IN ('titular', 'admin') THEN
    RAISE EXCEPTION 'Somente titular ou administrador exclui lançamentos' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.af_empresa_movimentos WHERE lancamento_id = p_id AND NOT estornado) THEN
    RAISE EXCEPTION 'Estorne os pagamentos desta conta antes de excluí-la' USING ERRCODE = '22023';
  END IF;
  UPDATE public.af_empresa_lancamentos SET excluido_em = now(), excluido_por = auth.uid() WHERE id = p_id;
END $$;

REVOKE ALL ON FUNCTION public.af_empresa_estornar_movimento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.af_empresa_estornar_movimento(uuid, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;

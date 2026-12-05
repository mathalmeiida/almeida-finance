-- Almeida Família — acertos entre integrantes (Etapa 7), com pagamento parcial.
-- O saldo entre duas pessoas é o líquido das partes pendentes das despesas divididas
-- (nos dois sentidos) menos os pagamentos parciais já registrados entre elas.
--  * af_familia_pagar_acerto: quem deve paga parte ou tudo. Ao completar o valor, todas
--    as partes pendentes entre as duas pessoas são marcadas como pagas.
--  * af_familia_quitar_acerto: quita o restante de uma vez.
-- Somente as duas pessoas envolvidas registram. Grupo bloqueado durante a operação
-- (FOR UPDATE), então duas chamadas simultâneas não pagam o mesmo valor duas vezes.
-- Nada aqui toca dados pessoais. Aplicar depois de 202611280003. Idempotente. Somente DEV.
BEGIN;

CREATE TABLE IF NOT EXISTS public.af_familia_acertos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.family_groups(id) ON DELETE CASCADE,
  de_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  para_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  valor_centavos bigint NOT NULL CHECK (valor_centavos >= 0),
  partes integer NOT NULL DEFAULT 0 CHECK (partes >= 0),
  -- parcial: pagamento de parte do saldo, ainda em aberto; quitacao: fechou o saldo do par.
  tipo text NOT NULL DEFAULT 'quitacao' CHECK (tipo IN ('parcial', 'quitacao')),
  consolidado boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT af_fam_acertos_parcial_ck CHECK (tipo = 'quitacao' OR valor_centavos > 0)
);
ALTER TABLE public.af_familia_acertos ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'quitacao';
ALTER TABLE public.af_familia_acertos ADD COLUMN IF NOT EXISTS consolidado boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS af_fam_acertos_grupo_idx ON public.af_familia_acertos (group_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS af_fam_acertos_abertos_idx ON public.af_familia_acertos (group_id, de_id, para_id) WHERE NOT consolidado;
ALTER TABLE public.af_familia_acertos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.af_familia_acertos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.af_familia_acertos TO authenticated;
GRANT ALL ON public.af_familia_acertos TO service_role;
DROP POLICY IF EXISTS af_fam_acertos_leitura ON public.af_familia_acertos;
CREATE POLICY af_fam_acertos_leitura ON public.af_familia_acertos FOR SELECT TO authenticated
  USING (public.af_familia_papel(group_id) IS NOT NULL);

-- Núcleo: registra um pagamento de p_valor (NULL = tudo) entre o usuário e p_outro.
CREATE OR REPLACE FUNCTION public.af_familia_acerto_registrar(p_group uuid, p_outro uuid, p_valor bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_devo bigint; v_devem bigint; v_n int; v_par_meu bigint; v_par_outro bigint;
        v_saldo bigint; v_de uuid; v_para uuid; v_resto bigint; v_id uuid;
BEGIN
  IF v_uid IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Grupo indisponível' USING ERRCODE = '42501'; END IF;
  IF p_outro IS NULL OR p_outro = v_uid THEN RAISE EXCEPTION 'Escolha outro integrante' USING ERRCODE = '22023'; END IF;
  IF p_valor IS NOT NULL AND p_valor <= 0 THEN RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.family_groups WHERE id = p_group AND ativo FOR UPDATE;

  SELECT coalesce(sum(p.valor_devido) FILTER (WHERE p.participant_id = v_uid AND s.paid_by = p_outro), 0),
         coalesce(sum(p.valor_devido) FILTER (WHERE p.participant_id = p_outro AND s.paid_by = v_uid), 0),
         count(*)
    INTO v_devo, v_devem, v_n
    FROM public.family_split_participants p JOIN public.family_expense_splits s ON s.id = p.split_id
   WHERE s.group_id = p_group AND NOT p.pago
     AND ((p.participant_id = v_uid AND s.paid_by = p_outro) OR (p.participant_id = p_outro AND s.paid_by = v_uid));
  SELECT coalesce(sum(valor_centavos) FILTER (WHERE de_id = v_uid), 0), coalesce(sum(valor_centavos) FILTER (WHERE de_id = p_outro), 0)
    INTO v_par_meu, v_par_outro
    FROM public.af_familia_acertos
   WHERE group_id = p_group AND NOT consolidado AND ((de_id = v_uid AND para_id = p_outro) OR (de_id = p_outro AND para_id = v_uid));
  IF v_n = 0 AND v_par_meu = 0 AND v_par_outro = 0 THEN RAISE EXCEPTION 'Não há valores pendentes entre vocês' USING ERRCODE = 'P0002'; END IF;

  -- Saldo positivo: eu devo ao outro.
  v_saldo := (v_devo - v_par_meu) - (v_devem - v_par_outro);
  IF v_saldo >= 0 THEN v_de := v_uid; v_para := p_outro; ELSE v_de := p_outro; v_para := v_uid; END IF;
  v_resto := abs(v_saldo);

  IF p_valor IS NOT NULL AND p_valor < v_resto THEN
    INSERT INTO public.af_familia_acertos (group_id, de_id, para_id, valor_centavos, partes, tipo, consolidado, criado_por)
    VALUES (p_group, v_de, v_para, p_valor, 0, 'parcial', false, v_uid) RETURNING id INTO v_id;
    RETURN jsonb_build_object('id', v_id, 'quitado', false, 'valor_centavos', p_valor, 'restante_centavos', v_resto - p_valor, 'de', v_de, 'para', v_para);
  END IF;
  IF p_valor IS NOT NULL AND p_valor > v_resto THEN RAISE EXCEPTION 'Valor maior que o saldo em aberto' USING ERRCODE = '22023'; END IF;

  UPDATE public.family_split_participants p SET pago = true, pago_em = now()
    FROM public.family_expense_splits s
   WHERE s.id = p.split_id AND s.group_id = p_group AND NOT p.pago
     AND ((p.participant_id = v_uid AND s.paid_by = p_outro) OR (p.participant_id = p_outro AND s.paid_by = v_uid));
  UPDATE public.af_familia_acertos SET consolidado = true
   WHERE group_id = p_group AND NOT consolidado AND ((de_id = v_uid AND para_id = p_outro) OR (de_id = p_outro AND para_id = v_uid));
  INSERT INTO public.af_familia_acertos (group_id, de_id, para_id, valor_centavos, partes, tipo, consolidado, criado_por)
  VALUES (p_group, v_de, v_para, v_resto, v_n, 'quitacao', true, v_uid) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'quitado', true, 'partes', v_n, 'valor_centavos', v_resto, 'restante_centavos', 0, 'de', v_de, 'para', v_para, 'eu_pago', v_de = v_uid);
END $$;
REVOKE ALL ON FUNCTION public.af_familia_acerto_registrar(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_quitar_acerto(p_group uuid, p_outro uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT public.af_familia_acerto_registrar(p_group, p_outro, NULL) $$;
REVOKE ALL ON FUNCTION public.af_familia_quitar_acerto(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_quitar_acerto(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.af_familia_pagar_acerto(p_group uuid, p_outro uuid, p_valor_centavos bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_valor_centavos IS NULL THEN RAISE EXCEPTION 'Informe o valor' USING ERRCODE = '22023'; END IF;
  RETURN public.af_familia_acerto_registrar(p_group, p_outro, p_valor_centavos);
END $$;
REVOKE ALL ON FUNCTION public.af_familia_pagar_acerto(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_pagar_acerto(uuid, uuid, bigint) TO authenticated;

-- Desfaz um pagamento parcial ainda em aberto (somente quem registrou).
CREATE OR REPLACE FUNCTION public.af_familia_acerto_desfazer(p_group uuid, p_acerto uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.af_familia_papel(p_group) IS NULL THEN RAISE EXCEPTION 'Grupo indisponível' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.family_groups WHERE id = p_group AND ativo FOR UPDATE;
  DELETE FROM public.af_familia_acertos WHERE id = p_acerto AND group_id = p_group AND tipo = 'parcial' AND NOT consolidado AND criado_por = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento parcial não encontrado ou já consolidado' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.af_familia_acerto_desfazer(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.af_familia_acerto_desfazer(uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

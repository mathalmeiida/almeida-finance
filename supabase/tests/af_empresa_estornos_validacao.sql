-- Almeida Empresas V2: validação REAL de estornos. SOMENTE DEV (gxfcfpdwyjqcrfssxgbi).
-- Rodar no SQL Editor. O erro final é proposital: mostra o relatório e desfaz tudo (ROLLBACK).
BEGIN;

-- 0. Usuários existentes (ajuste os filtros se necessário)
SELECT set_config('af.titular', coalesce((SELECT id::text FROM auth.users WHERE starts_with(lower(email), 'almeidafinance') ORDER BY created_at LIMIT 1), ''), true),
       set_config('af.membro',  coalesce((SELECT id::text FROM auth.users WHERE starts_with(lower(email), 'alice') ORDER BY created_at LIMIT 1), ''), true),
       set_config('af.outro',   coalesce((SELECT u.id::text FROM auth.users u LEFT JOIN public.perfis p ON p.id = u.id
                                          WHERE starts_with(lower(coalesce(p.nome, '')), 'teste isolamento') OR position('isolamento' in lower(u.email)) > 0 ORDER BY u.created_at LIMIT 1), ''), true);

CREATE TEMP TABLE af_res (n serial PRIMARY KEY, teste text, ok boolean, detalhe text) ON COMMIT DROP;
GRANT SELECT, INSERT ON af_res TO authenticated;
GRANT USAGE ON SEQUENCE af_res_n_seq TO authenticated;
CREATE FUNCTION pg_temp.ok(p_teste text, p_ok boolean, p_det text DEFAULT '') RETURNS void LANGUAGE sql AS
$$ INSERT INTO af_res (teste, ok, detalhe) VALUES (p_teste, p_ok, p_det) $$;
CREATE FUNCTION pg_temp.tem(p_txt text, p_trecho text) RETURNS boolean LANGUAGE sql AS $$ SELECT position(lower(p_trecho) in lower(coalesce(p_txt, ''))) > 0 $$;
-- Retrato financeiro: líquido realizado | em aberto | realizado no mês | por categoria
CREATE FUNCTION pg_temp.snap(p_emp uuid) RETURNS text LANGUAGE sql AS $$
  WITH ev AS (
    SELECT l.categoria, CASE WHEN l.tipo = 'receita' THEN l.valor_centavos ELSE -l.valor_centavos END AS v, l.data
      FROM public.af_empresa_lancamentos l WHERE l.empresa_id = p_emp AND l.situacao = 'realizado'
    UNION ALL
    SELECT l.categoria, CASE WHEN l.tipo = 'receita' THEN m.valor_centavos ELSE -m.valor_centavos END, m.data
      FROM public.af_empresa_movimentos m JOIN public.af_empresa_lancamentos l ON l.id = m.lancamento_id
     WHERE m.empresa_id = p_emp AND NOT m.estornado)
  SELECT concat_ws('|', coalesce((SELECT sum(v) FROM ev), 0),
    coalesce((SELECT sum(valor_centavos - valor_realizado_centavos) FROM public.af_empresa_lancamentos WHERE empresa_id = p_emp AND situacao = 'previsto'), 0),
    coalesce((SELECT sum(v) FROM ev WHERE date_trunc('month', data) = date_trunc('month', current_date)), 0),
    coalesce((SELECT string_agg(categoria || ':' || t, ',' ORDER BY categoria) FROM (SELECT categoria, sum(v) t FROM ev GROUP BY categoria) c), ''))
$$;

-- 1. Empresas de teste (titular_id nulo evita conflito com empresas reais)
DO $$
DECLARE a uuid; b uuid;
BEGIN
  IF current_setting('af.titular') = '' OR current_setting('af.membro') = '' OR current_setting('af.outro') = '' THEN
    RAISE EXCEPTION 'Usuário de teste não encontrado. Ajuste os filtros da etapa 0.';
  END IF;
  INSERT INTO public.af_empresas (nome, ativo) VALUES ('[TESTE-AF] Empresa A', true) RETURNING id INTO a;
  INSERT INTO public.af_empresas (nome, ativo) VALUES ('[TESTE-AF] Empresa B', true) RETURNING id INTO b;
  INSERT INTO public.af_empresa_membros (empresa_id, usuario_id, papel) VALUES
    (a, current_setting('af.titular')::uuid, 'titular'), (a, current_setting('af.membro')::uuid, 'admin'), (b, current_setting('af.outro')::uuid, 'titular');
  PERFORM set_config('af.emp_a', a::text, true);
END $$;

-- 2. Titular: lançamentos, pagamento parcial e bloqueios
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('af.titular'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE e uuid := current_setting('af.emp_a')::uuid; v_pag uuid; v_rcb uuid; v_mov uuid; v_ab int;
BEGIN
  INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao)
  VALUES (e, 'receita', '[TESTE-AF] Receita', 100000, current_date, 'vendas', 'realizado');
  INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento)
  VALUES (e, 'despesa', '[TESTE-AF] Conta a pagar', 50000, current_date, 'fornecedores', 'previsto', current_date + 10) RETURNING id INTO v_pag;
  INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento)
  VALUES (e, 'receita', '[TESTE-AF] Conta a receber', 80000, current_date, 'servicos', 'previsto', current_date + 10) RETURNING id INTO v_rcb;
  PERFORM set_config('af.pag', v_pag::text, true);
  PERFORM set_config('af.rcb', v_rcb::text, true);
  PERFORM set_config('af.snap0', pg_temp.snap(e), true);
  INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES (v_pag, 20000, current_date) RETURNING id INTO v_mov;
  PERFORM set_config('af.mov_pag', v_mov::text, true);
  SELECT valor_centavos - valor_realizado_centavos INTO v_ab FROM public.af_empresa_lancamentos WHERE id = v_pag;
  PERFORM pg_temp.ok('Em aberto R$ 300 após pagamento parcial de R$ 200', v_ab = 30000, v_ab::text);
  BEGIN
    INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES (v_pag, 30001, current_date);
    PERFORM pg_temp.ok('Bloqueia pagamento acima do saldo em aberto', false, 'aceitou');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Bloqueia pagamento acima do saldo em aberto', pg_temp.tem(SQLERRM, 'maior que o saldo'), SQLERRM);
  END;
  BEGIN
    PERFORM public.af_empresa_excluir_lancamento(v_pag);
    PERFORM pg_temp.ok('Bloqueia exclusão com pagamento ativo', false, 'excluiu');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Bloqueia exclusão com pagamento ativo', pg_temp.tem(SQLERRM, 'estorne'), SQLERRM);
  END;
  BEGIN
    PERFORM public.af_empresa_estornar_movimento(v_mov, 'ab');
    PERFORM pg_temp.ok('Exige motivo com 3 caracteres ou mais', false, 'aceitou');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Exige motivo com 3 caracteres ou mais', pg_temp.tem(SQLERRM, 'motivo'), SQLERRM);
  END;
END $$;

-- 3. Gestor e colaborador não estornam (papel do segundo membro alternado)
RESET ROLE;
UPDATE public.af_empresa_membros SET papel = 'gestor' WHERE empresa_id = current_setting('af.emp_a')::uuid AND usuario_id = current_setting('af.membro')::uuid;
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('af.membro'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.af_empresa_estornar_movimento(current_setting('af.mov_pag')::uuid, '[TESTE-AF] gestor');
    PERFORM pg_temp.ok('Gestor não estorna', false, 'estornou');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Gestor não estorna', SQLSTATE = '42501', SQLERRM);
  END;
END $$;
RESET ROLE;
UPDATE public.af_empresa_membros SET papel = 'colaborador' WHERE empresa_id = current_setting('af.emp_a')::uuid AND usuario_id = current_setting('af.membro')::uuid;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.af_empresa_estornar_movimento(current_setting('af.mov_pag')::uuid, '[TESTE-AF] colaborador');
    PERFORM pg_temp.ok('Colaborador não estorna', false, 'estornou');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Colaborador não estorna', SQLSTATE = '42501', SQLERRM);
  END;
END $$;

-- 4. Titular de outra empresa: não vê nem estorna
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('af.outro'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v FROM public.af_empresa_movimentos WHERE empresa_id = current_setting('af.emp_a')::uuid;
  PERFORM pg_temp.ok('Outra empresa não vê os pagamentos', v = 0, v::text);
  BEGIN
    PERFORM public.af_empresa_estornar_movimento(current_setting('af.mov_pag')::uuid, '[TESTE-AF] outra empresa');
    PERFORM pg_temp.ok('Outra empresa não estorna', false, 'estornou');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Outra empresa não estorna', SQLSTATE = '42501', SQLERRM);
  END;
END $$;

-- 5. Administrador estorna; estorno duplicado é bloqueado
RESET ROLE;
UPDATE public.af_empresa_membros SET papel = 'admin' WHERE empresa_id = current_setting('af.emp_a')::uuid AND usuario_id = current_setting('af.membro')::uuid;
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('af.membro'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE v_ab int;
BEGIN
  PERFORM public.af_empresa_estornar_movimento(current_setting('af.mov_pag')::uuid, '[TESTE-AF] lançado em duplicidade');
  SELECT valor_centavos - valor_realizado_centavos INTO v_ab FROM public.af_empresa_lancamentos WHERE id = current_setting('af.pag')::uuid;
  PERFORM pg_temp.ok('Admin estorna: em aberto volta a R$ 500', v_ab = 50000, v_ab::text);
  BEGIN
    PERFORM public.af_empresa_estornar_movimento(current_setting('af.mov_pag')::uuid, '[TESTE-AF] de novo');
    PERFORM pg_temp.ok('Bloqueia estorno duplicado', false, 'estornou duas vezes');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok('Bloqueia estorno duplicado', pg_temp.tem(SQLERRM, 'já foi estornado'), SQLERRM);
  END;
END $$;

-- 6. Titular: recebimento e estorno, consistência, exclusão, mês anterior e histórico
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('af.titular'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE e uuid := current_setting('af.emp_a')::uuid; v_mov uuid; v_ant uuid; v_mant uuid; v int; v_txt text;
  v_mes_ant date := (date_trunc('month', current_date) - interval '1 month')::date;
BEGIN
  INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES (current_setting('af.rcb')::uuid, 30000, current_date) RETURNING id INTO v_mov;
  SELECT valor_centavos - valor_realizado_centavos INTO v FROM public.af_empresa_lancamentos WHERE id = current_setting('af.rcb')::uuid;
  PERFORM pg_temp.ok('Recebimento parcial: em aberto R$ 500', v = 50000, v::text);
  PERFORM public.af_empresa_estornar_movimento(v_mov, '[TESTE-AF] recebimento devolvido');
  SELECT valor_realizado_centavos INTO v FROM public.af_empresa_lancamentos WHERE id = current_setting('af.rcb')::uuid;
  PERFORM pg_temp.ok('Titular estorna recebimento: realizado volta a zero', v = 0, v::text);
  v_txt := pg_temp.snap(e);
  PERFORM pg_temp.ok('Saldo, aberto, mês e categorias iguais antes do pagamento e após o estorno', v_txt = current_setting('af.snap0'), current_setting('af.snap0') || ' => ' || v_txt);
  PERFORM public.af_empresa_excluir_lancamento(current_setting('af.pag')::uuid);
  SELECT count(*) INTO v FROM public.af_empresa_lancamentos WHERE id = current_setting('af.pag')::uuid;
  PERFORM pg_temp.ok('Exclusão liberada após estornar todos os pagamentos', v = 0, v::text);
  INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento)
  VALUES (e, 'receita', '[TESTE-AF] Mês anterior', 10000, v_mes_ant, 'vendas', 'previsto', v_mes_ant) RETURNING id INTO v_ant;
  INSERT INTO public.af_empresa_movimentos (lancamento_id, valor_centavos, data) VALUES (v_ant, 10000, v_mes_ant) RETURNING id INTO v_mant;
  PERFORM public.af_empresa_estornar_movimento(v_mant, '[TESTE-AF] estorno de mês anterior');
  SELECT count(*) INTO v FROM public.af_empresa_movimentos WHERE id = v_mant AND estornado AND data = v_mes_ant AND estornado_por = auth.uid() AND estornado_em IS NOT NULL;
  PERFORM pg_temp.ok('Estorno de mês anterior: data original preservada, responsável e data do estorno', v = 1, v::text);
  SELECT coalesce(sum(valor_centavos), 0) INTO v FROM public.af_empresa_movimentos WHERE lancamento_id = v_ant AND NOT estornado;
  PERFORM pg_temp.ok('Estorno de mês anterior sai do realizado daquele mês', v = 0, v::text);
  SELECT count(*) FILTER (WHERE acao = 'pagamento') || '/' || count(*) FILTER (WHERE acao = 'estorno') || '/' || count(*) FILTER (WHERE acao = 'excluiu')
         || '/' || count(*) FILTER (WHERE acao = 'estorno' AND usuario_nome IS NOT NULL)
    INTO v_txt FROM public.af_empresa_historico(e, 500);
  PERFORM pg_temp.ok('Histórico: 3 pagamentos, 3 estornos, 1 exclusão, com responsável', v_txt = '3/3/1/3', v_txt);
END $$;

-- 7. Consistência no banco: realizado = soma dos pagamentos não estornados
RESET ROLE;
DO $$
DECLARE v int;
BEGIN
  SELECT count(*) INTO v FROM public.af_empresa_lancamentos l
   WHERE l.empresa_id = current_setting('af.emp_a')::uuid AND l.situacao = 'previsto'
     AND l.valor_realizado_centavos <> coalesce((SELECT sum(m.valor_centavos) FROM public.af_empresa_movimentos m WHERE m.lancamento_id = l.id AND NOT m.estornado), 0);
  PERFORM pg_temp.ok('Valor realizado consistente em todas as contas', v = 0, v || ' divergência(s)');
END $$;

-- 8. Relatório e desfazer tudo (o erro é proposital e garante o ROLLBACK)
DO $$
DECLARE r text; f int;
BEGIN
  SELECT string_agg(n || '. ' || CASE WHEN ok THEN 'OK    ' ELSE 'FALHA ' END || teste || CASE WHEN ok THEN '' ELSE ' — ' || coalesce(detalhe, '') END, chr(10) ORDER BY n),
         count(*) FILTER (WHERE NOT ok)
    INTO r, f FROM af_res;
  RAISE EXCEPTION USING MESSAGE = 'RELATÓRIO (' || f || ' falha(s); rollback intencional, nada foi gravado):' || chr(10) || r;
END $$;
ROLLBACK;

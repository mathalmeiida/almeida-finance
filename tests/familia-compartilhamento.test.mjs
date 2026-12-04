// Compartilhamento Pessoal → Família: cálculos, regras de caixa, parcelas de cartão e permissões das migrations.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lancamentosDeCaixa, mapaCompartilhados, pagoPor, chaveOrigem, parcelasParaCompartilhar, normalizarCompartilhados, foraCaixaPorMes, rotuloSituacaoCompartilhada } from '../src/lib/familiaCompartilhamento.js'
import { resumoEmpresa, fluxoCaixa, statusLancamento } from '../src/lib/empresaFinanceiro.js'
import { custoDeVida, horizonteCompartilhado } from '../src/lib/financasCompartilhadas.js'

let falhas = 0
const t = (nome, fn) => { try { fn(); console.log('PASS —', nome) } catch (e) { falhas++; console.log('FALHA —', nome, '→', e.message) } }

const hoje = '2026-12-03'
const l = (id, tipo, valor, extra = {}) => ({ id, tipo, descricao: id, valor_centavos: valor, data: '2026-12-02', categoria: 'mercado', situacao: 'realizado', valor_realizado_centavos: 0, ...extra })
const proprios = [l('sal', 'receita', 500000, { categoria: 'salario' }), l('mer', 'despesa', 30000)]
const compart = l('pess', 'despesa', 12000, { origem_tipo: 'despesa', origem_id: 'x1', criado_por: 'u1' })
const todos = [...proprios, compart]
const base = lancamentos => ({ lancamentos, movimentos: [], saldoInicial: 100000, saldoInicialData: '2026-12-01', hoje })

t('caixa ignora itens de origem pessoal', () => assert.deepEqual(lancamentosDeCaixa(todos).map(x => x.id), ['sal', 'mer']))
t('saldo da família não muda ao compartilhar um gasto pessoal', () => {
  assert.equal(resumoEmpresa(base(lancamentosDeCaixa(todos))).saldo, resumoEmpresa(base(proprios)).saldo)
})
t('totais do mês incluem o item compartilhado', () => {
  assert.equal(resumoEmpresa(base(todos)).despesasMes - resumoEmpresa(base(proprios)).despesasMes, 12000)
})
t('custo de vida inclui o item compartilhado', () => {
  const nov = x => ({ ...x, data: '2026-11-10' })
  const sem = custoDeVida(base([nov(proprios[1])])), com = custoDeVida(base([nov(proprios[1]), nov(compart)]))
  assert.ok(com.mediaMensal >= sem.mediaMensal + 12000 - 1)
})
t('projeção de caixa não muda com item compartilhado', () => {
  const a = fluxoCaixa({ ...base(lancamentosDeCaixa(todos)), meses: 3 }), b = fluxoCaixa({ ...base(proprios), meses: 3 })
  assert.deepEqual(a.map(x => x.saldoProjetado), b.map(x => x.saldoProjetado))
})
t('mapa de compartilhados só contém itens do próprio usuário (sem duplicidade)', () => {
  const m = mapaCompartilhados([compart, { ...compart, id: 'o', origem_id: 'x2', criado_por: 'u2' }, { ...compart, id: 'p2', parcela: 2 }], 'u1')
  assert.equal(m.size, 1); assert.ok(m.has(chaveOrigem('despesa', 'x1')))
})
t('rótulo de quem pagou', () => {
  assert.equal(pagoPor(compart, [{ user_id: 'u1', user: { nome_completo: 'Ana Souza' } }]), 'Ana')
  assert.equal(pagoPor(proprios[0], []), null)
})

// Cartão: 3x de R$ 100,00 em 10/12 com fechamento dia 5 e vencimento dia 15 → faturas de jan, fev e mar.
const compra = { id: 'c1', valor_total: 300, data_compra: '2026-12-10', numero_parcelas: 3 }
t('parcelas de cartão: uma por parcela, soma exata, vencimentos mensais da fatura', () => {
  const p = parcelasParaCompartilhar(compra, { dia_fechamento: 5, dia_vencimento: 15 })
  assert.equal(p.length, 3)
  assert.equal(p.reduce((s, x) => s + x.valor_centavos, 0), 30000)
  assert.deepEqual(p.map(x => x.vencimento.slice(0, 7)), ['2027-01', '2027-02', '2027-03'])
  assert.ok(p.every((x, i) => x.parcela === i + 1 && x.vencimento.length === 10))
  assert.deepEqual(p.map(x => x.competencia), ['2027-01', '2027-02', '2027-03'])
})
t('parcelas de cartão: vencimento antes do fechamento cai no mês seguinte à competência', () => {
  const p = parcelasParaCompartilhar({ ...compra, numero_parcelas: 1, valor_total: 100.01 }, { dia_fechamento: 25, dia_vencimento: 5 })
  assert.equal(p.length, 1); assert.equal(p[0].valor_centavos, 10001); assert.equal(p[0].vencimento.slice(0, 7), '2027-01')
})
t('centavos de parcelas não se perdem', () => {
  const p = parcelasParaCompartilhar({ ...compra, valor_total: 100, numero_parcelas: 3 }, { dia_fechamento: 5, dia_vencimento: 15 })
  assert.equal(p.reduce((s, x) => s + x.valor_centavos, 0), 10000)
})

const parcelas = [1, 2, 3].map(i => ({ ...l(`cp${i}`, 'despesa', 10000, { categoria: 'cartao', origem_tipo: 'compra_cartao', origem_id: 'c1', criado_por: 'u1', parcela: i, parcelas: 3 }), data: `2027-0${i}-15`, vencimento: `2027-0${i}-15`, situacao: 'previsto' }))
t('normalização: futuro fica previsto na data da parcela; passado, realizado', () => {
  const n = normalizarCompartilhados([...parcelas, compart], hoje)
  assert.equal(n.length, 4)
  assert.ok(n.filter(x => x.categoria === 'cartao').every(x => x.situacao === 'previsto' && x.vencimento === x.data))
  assert.equal(n.find(x => x.id === 'pess').situacao, 'realizado')
})
const vencida = { ...parcelas[0], id: 'v1', data: '2026-11-15', vencimento: '2026-11-15' }
const paga = { ...parcelas[1], id: 'p1', data: '2026-11-15', vencimento: '2026-11-15', situacao: 'realizado' }
t('parcela de cartão que chegou ao vencimento sem pagamento confirmado segue prevista e vencida', () => {
  const [n] = normalizarCompartilhados([vencida], hoje)
  assert.equal(n.situacao, 'previsto'); assert.equal(n.vencimento, '2026-11-15'); assert.equal(statusLancamento(n, hoje), 'atrasado')
})
t('vencimento no próprio dia também não quita (pendente)', () => {
  const [n] = normalizarCompartilhados([{ ...vencida, data: hoje, vencimento: hoje }], hoje)
  assert.equal(n.situacao, 'previsto'); assert.equal(statusLancamento(n, hoje), 'pendente')
})
t('parcela só vira realizada com confirmação de pagamento da fatura', () => {
  const [n] = normalizarCompartilhados([paga], hoje)
  assert.equal(n.situacao, 'realizado'); assert.equal(n.vencimento, null); assert.equal(statusLancamento(n, hoje), 'pago')
})
t('parcela vencida e não paga continua nos compromissos do mês atual; a paga sai', () => {
  const m = foraCaixaPorMes(normalizarCompartilhados([vencida, paga], hoje), hoje, 3).filter(x => x.qtd)
  assert.deepEqual(m.map(x => [x.mes, x.qtd, x.despesas]), [['2026-12', 1, 10000]])
})
t('rótulo: pagou, a pagar ou vencida', () => {
  assert.equal(rotuloSituacaoCompartilhada({ situacao: 'realizado', data: '2026-11-15' }, hoje, 'Ana'), 'Ana pagou')
  assert.equal(rotuloSituacaoCompartilhada({ situacao: 'previsto', data: '2026-11-15' }, hoje, 'Ana'), 'Ana • vencida')
  assert.equal(rotuloSituacaoCompartilhada({ situacao: 'previsto', data: '2027-01-15' }, hoje, 'Ana'), 'Ana • a pagar')
})
t('calendário: item compartilhado aparece no dia, com quem pagou, sem mexer em saldo nem totais', () => {
  const fora = normalizarCompartilhados(parcelas, hoje).map(x => ({ data: x.data, tipo: x.tipo, valor_centavos: x.valor_centavos, descricao: `Ana pagou • ${x.descricao}` }))
  const sem = horizonteCompartilhado({ ...base(proprios), meses: 8 }), com = horizonteCompartilhado({ ...base(proprios), meses: 8, foraCaixa: fora })
  const dia = com.find(m => m.ano === 2027 && m.mes === 1).dias[14]
  assert.equal(dia.eventos.length, 1); assert.match(dia.eventos[0].descricao, /Ana pagou/); assert.equal(dia.eventos[0].foraCaixa, true)
  assert.deepEqual(com.map(m => [m.saldoFinal, m.entradas, m.saidas]), sem.map(m => [m.saldoFinal, m.entradas, m.saidas]))
  assert.equal(dia.saidas, sem.find(m => m.ano === 2027 && m.mes === 1).dias[14].saidas)
})
t('projeção: compromissos futuros fora do caixa por mês', () => {
  const m = foraCaixaPorMes(normalizarCompartilhados(parcelas, hoje), hoje, 6).filter(x => x.qtd)
  assert.deepEqual(m.map(x => [x.mes, x.despesas]), [['2027-01', 10000], ['2027-02', 10000], ['2027-03', 10000]])
})
t('parcelas compartilhadas não entram no caixa nem em faturas em aberto da família', () => {
  assert.equal(lancamentosDeCaixa([...proprios, ...parcelas]).length, 2)
})

const sql1 = readFileSync('supabase/migrations/202612040001_af_familia_compartilhamento.sql', 'utf8')
const sql = readFileSync('supabase/migrations/202612040002_af_familia_compartilhamento_consistencia.sql', 'utf8')
const sql3 = readFileSync('supabase/migrations/202612040003_af_familia_parcelas_pagamento.sql', 'utf8')
t('migration 1: exige integrante ativo e filtra o item pelo dono', () => {
  assert.match(sql1, /af_familia_papel\(p_group\) IS NULL/); assert.equal((sql1.match(/usuario_id = v_uid/g) || []).length, 3)
})
t('migration 2: compartilhar exige integrante do grupo e item do próprio usuário', () => {
  assert.match(sql, /af_familia_papel\(p_group\) IS NULL/); assert.equal((sql.match(/usuario_id = v_uid/g) || []).length, 3)
})
t('migration 2: parcelas validadas (quantidade, soma, valor e data) e sem duplicidade por parcela', () => {
  assert.match(sql, /jsonb_array_length\(p_parcelas\) <> v_np/); assert.match(sql, /v_soma <> v_centavos/); assert.match(sql, /v_val <= 0 OR v_venc/)
  assert.match(sql, /\(group_id, origem_tipo, origem_id, \(coalesce\(parcela, 0\)\)\)/)
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.af_familia_compartilhar\(uuid, text, uuid, boolean\)/)
})
t('migration 2: cópia protegida contra edição e exclusão diretas', () => {
  assert.match(sql, /BEFORE UPDATE OR DELETE ON public\.af_familia_lancamentos/); assert.match(sql, /pg_trigger_depth\(\) <= 1/)
})
t('migration 2: alterar ou excluir item pessoal atualiza ou remove a cópia (despesa, receita, cartão)', () => {
  for (const tb of ['despesas', 'receitas', 'compras_cartao']) {
    assert.match(sql, new RegExp(`AFTER UPDATE OF [^;]* ON public\\.${tb}`)); assert.match(sql, new RegExp(`AFTER DELETE ON public\\.${tb}`))
  }
  assert.match(sql, /EXCEPTION WHEN OTHERS THEN[\s\S]*RAISE WARNING/)
})
t('migration 2: integrante que sai leva o que compartilhou', () => assert.match(sql, /AFTER UPDATE OF ativo OR DELETE ON public\.family_members/))
t('migration 2: funções sem acesso público e com search_path fixo; sem tocar dados pessoais', () => {
  for (const fn of ['af_familia_compartilhar', 'af_familia_descompartilhar', 'af_familia_origem_sync', 'af_familia_membro_saiu']) assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon, authenticated`))
  assert.doesNotMatch(sql, /TO anon/)
  assert.doesNotMatch(sql, /(UPDATE|DELETE FROM|INSERT INTO) public\.(despesas|receitas|compras_cartao|perfis)\b/)
})

t('migration 3: só fatura pessoal paga confirma a parcela; vencimento não muda a situação', () => {
  assert.match(sql3, /f\.pago IS TRUE/); assert.match(sql3, /AFTER INSERT OR UPDATE OF pago OR DELETE ON public\.faturas_cartao/)
  assert.match(sql3, /CASE WHEN v_paga THEN 'realizado' ELSE 'previsto' END/); assert.doesNotMatch(sql3.split("IF p_tipo = 'compra_cartao' THEN")[1].split(/ELSE\s+INSERT INTO/)[0], /current_date/)
  assert.match(sql3, /v_comp !~ /); assert.match(sql3, /EXCEPTION WHEN OTHERS THEN[\s\S]*RAISE WARNING/)
})
t('migration 3: funções sem acesso público; não altera tabelas pessoais', () => {
  for (const fn of ['af_familia_compartilhar', 'af_familia_fatura_sync']) assert.match(sql3, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon, authenticated`))
  assert.doesNotMatch(sql3, /TO anon/); assert.doesNotMatch(sql3, /(UPDATE|DELETE FROM|INSERT INTO) public\.(despesas|receitas|compras_cartao|faturas_cartao|perfis)\b/)
})

console.log(falhas ? `${falhas} FALHA(S)` : 'OK')
process.exit(falhas ? 1 : 0)

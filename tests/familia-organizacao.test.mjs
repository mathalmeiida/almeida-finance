// Almeida Família — divisão proporcional, acertos, mesadas, fechamento do mês e avisos.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dividirProporcional, acertosPorPar, meusAcertos, periodoMesada, mesadaPaga, fechamentoMes, avisosFamilia, modeloDe, contribuicaoSugerida } from '../src/lib/familiaOrganizacao.js'

let falhas = 0
const t = (nome, fn) => { try { fn(); console.log('PASS —', nome) } catch (e) { falhas++; console.log('FALHA —', nome, '→', e.message) } }
const soma = partes => partes.reduce((s, p) => s + p.valor_devido, 0)

console.log('# divisão de despesas')
t('proporcional à renda 3.000 x 2.000 de R$ 100,00 → 60 / 40', () => assert.deepEqual(dividirProporcional(10000, [{ user_id: 'a', renda_centavos: 300000 }, { user_id: 'b', renda_centavos: 200000 }]).map(p => p.valor_devido), [6000, 4000]))
t('proporcional com dízima: R$ 100,00 em três rendas iguais soma exato', () => {
  const p = dividirProporcional(10000, [{ user_id: 'a', renda_centavos: 1 }, { user_id: 'b', renda_centavos: 1 }, { user_id: 'c', renda_centavos: 1 }])
  assert.equal(soma(p), 10000); assert.deepEqual(p.map(x => x.valor_devido), [3334, 3333, 3333])
})
t('proporcional: maiores restos recebem o centavo (R$ 0,10 em 1/2/4)', () => {
  const p = dividirProporcional(10, [{ user_id: 'a', renda_centavos: 1 }, { user_id: 'b', renda_centavos: 2 }, { user_id: 'c', renda_centavos: 4 }])
  assert.equal(soma(p), 10); assert.deepEqual(p.map(x => x.valor_devido), [1, 3, 6])
})
t('proporcional no valor máximo de uma divisão soma exato', () => {
  const p = dividirProporcional(2147483647, [{ user_id: 'a', renda_centavos: 333333 }, { user_id: 'b', renda_centavos: 666667 }, { user_id: 'c', renda_centavos: 1 }])
  assert.equal(soma(p), 2147483647); assert.ok(p.every(x => Number.isInteger(x.valor_devido) && x.valor_devido >= 0))
})
t('proporcional com renda enorme e renda mínima: R$ 0,01 vai para quem ganha mais', () => assert.deepEqual(dividirProporcional(1, [{ user_id: 'a', renda_centavos: 1 }, { user_id: 'b', renda_centavos: 100000000000 }]).map(p => p.valor_devido), [0, 1]))
t('1.000 divisões aleatórias: soma sempre exata', () => {
  let s = 42; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  for (let i = 0; i < 1000; i++) {
    const total = 1 + Math.floor(rnd() * 5000000), n = 2 + Math.floor(rnd() * 5)
    const p = dividirProporcional(total, Array.from({ length: n }, (_, k) => ({ user_id: 'u' + k, renda_centavos: 1 + Math.floor(rnd() * 2000000) })))
    assert.equal(soma(p), total)
  }
})
t('contribuição sugerida: iguais sem autorização de todos', () => {
  const r = contribuicaoSugerida(100000, [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }], [{ user_id: 'a', renda_centavos: 1, autorizada: true }])
  assert.equal(r.modo, 'igual'); assert.deepEqual(r.partes.map(p => p.valor_devido), [33334, 33333, 33333])
})
t('contribuição sugerida: pela renda quando todos autorizaram', () => {
  const r = contribuicaoSugerida(500000, [{ user_id: 'a' }, { user_id: 'b' }], [{ user_id: 'a', renda_centavos: 600000, autorizada: true }, { user_id: 'b', renda_centavos: 400000, autorizada: true }])
  assert.equal(r.modo, 'renda'); assert.deepEqual(r.partes.map(p => p.valor_devido), [300000, 200000])
})
t('contribuição sugerida: renda não autorizada não é usada', () => assert.equal(contribuicaoSugerida(1000, [{ user_id: 'a' }, { user_id: 'b' }], [{ user_id: 'a', renda_centavos: 1, autorizada: true }, { user_id: 'b', renda_centavos: 9, autorizada: false }]).modo, 'igual'))
t('proporcional sem renda autorizada é recusado', () => assert.throws(() => dividirProporcional(1000, [{ user_id: 'a', renda_centavos: 0 }])))
t('proporcional com integrante repetido é recusado', () => assert.throws(() => dividirProporcional(1000, [{ user_id: 'a', renda_centavos: 1 }, { user_id: 'a', renda_centavos: 2 }])))

console.log('\n# acertos (mesma conta do banco: líquido por par de pessoas)')
const div = [
  { id: 1, paid_by: 'A', valor_total: 10000, criado_em: '2026-12-02T10:00:00Z', family_split_participants: [{ participant_id: 'A', valor_devido: 5000, pago: true }, { participant_id: 'B', valor_devido: 5000, pago: false }] },
  { id: 2, paid_by: 'B', valor_total: 3001, criado_em: '2026-12-05T10:00:00Z', family_split_participants: [{ participant_id: 'A', valor_devido: 1501, pago: false }, { participant_id: 'B', valor_devido: 1500, pago: true }] },
  { id: 3, paid_by: 'C', valor_total: 900, criado_em: '2026-11-20T10:00:00Z', family_split_participants: [{ participant_id: 'A', valor_devido: 300, pago: false }, { participant_id: 'B', valor_devido: 300, pago: true }, { participant_id: 'C', valor_devido: 300, pago: true }] },
]
const ac = acertosPorPar(div)
t('A↔B: B deve R$ 34,99 para A (igual ao teste da migration)', () => assert.deepEqual(ac.find(a => [a.de, a.para].sort().join() === 'A,B'), { de: 'B', para: 'A', valor: 3499, partes: 2, pagoParcial: 0 }))
t('A deve R$ 3,00 para C', () => assert.deepEqual(ac.find(a => a.para === 'C'), { de: 'A', para: 'C', valor: 300, partes: 1, pagoParcial: 0 }))
t('pagamento parcial de R$ 10,00 abate o saldo (restam R$ 24,99)', () => {
  const r = acertosPorPar(div, [{ tipo: 'parcial', consolidado: false, de_id: 'B', para_id: 'A', valor_centavos: 1000 }])
  assert.deepEqual(r.find(a => [a.de, a.para].sort().join() === 'A,B'), { de: 'B', para: 'A', valor: 2499, partes: 2, pagoParcial: 1000 })
})
t('parciais consolidados e quitações não contam de novo', () => {
  const r = acertosPorPar(div, [{ tipo: 'parcial', consolidado: true, de_id: 'B', para_id: 'A', valor_centavos: 1000 }, { tipo: 'quitacao', consolidado: true, de_id: 'B', para_id: 'A', valor_centavos: 9999 }])
  assert.equal(r.find(a => a.de === 'B').valor, 3499)
})
t('parcial maior que a dívida inverte o sentido (credor passa a dever o troco)', () => {
  const r = acertosPorPar([{ paid_by: 'A', family_split_participants: [{ participant_id: 'B', valor_devido: 500, pago: false }] }], [{ tipo: 'parcial', consolidado: false, de_id: 'B', para_id: 'A', valor_centavos: 700 }])
  assert.deepEqual([r[0].de, r[0].para, r[0].valor], ['A', 'B', 200])
})
t('partes já pagas não entram', () => assert.equal(ac.reduce((s, a) => s + a.partes, 0), 3))
t('soma dos líquidos fecha em zero (ninguém ganha ou perde centavo)', () => {
  const liq = {}; for (const a of ac) { liq[a.de] = (liq[a.de] || 0) - a.valor; liq[a.para] = (liq[a.para] || 0) + a.valor }
  assert.deepEqual(liq, { A: 3499 - 300, B: -3499, C: 300 })
  assert.equal(Object.values(liq).reduce((s, v) => s + v, 0), 0)
})
t('meus acertos filtra só os do usuário', () => assert.equal(meusAcertos(ac, 'C').length, 1))
t('dívidas iguais nos dois sentidos dão líquido zero, mas seguem quitáveis', () => {
  const r = acertosPorPar([{ paid_by: 'A', family_split_participants: [{ participant_id: 'B', valor_devido: 500, pago: false }] }, { paid_by: 'B', family_split_participants: [{ participant_id: 'A', valor_devido: 500, pago: false }] }])
  assert.equal(r[0].valor, 0); assert.equal(r[0].partes, 2)
})

console.log('\n# mesadas (mesma regra de af_familia_mesada_periodo)')
t('semanal ISO na virada do ano: 2026-12-31 → 2026-W53', () => assert.equal(periodoMesada('semanal', '2026-12-31'), '2026-W53'))
t('semanal ISO: 2027-01-04 → 2027-W01', () => assert.equal(periodoMesada('semanal', '2027-01-04'), '2027-W01'))
t('quinzenal: dia 15 é 1ª quinzena, 16 é 2ª', () => { assert.equal(periodoMesada('quinzenal', '2026-12-15'), '2026-12-1'); assert.equal(periodoMesada('quinzenal', '2026-12-16'), '2026-12-2') })
t('mensal', () => assert.equal(periodoMesada('mensal', '2026-12-01'), '2026-12'))
t('mesada paga no período atual é reconhecida; mês seguinte volta a pendente', () => {
  const m = { id: 'm1', frequencia: 'mensal' }, pg = [{ mesada_id: 'm1', periodo: '2026-12' }]
  assert.equal(mesadaPaga(m, pg, '2026-12-20'), true); assert.equal(mesadaPaga(m, pg, '2027-01-02'), false)
})

console.log('\n# fechamento do mês')
const l = (id, tipo, valor, data, extra = {}) => ({ id, tipo, descricao: id, valor_centavos: valor, data, categoria: 'mercado', situacao: 'realizado', valor_realizado_centavos: 0, ...extra })
const caixa = [l('sal', 'receita', 500000, '2026-12-05', { categoria: 'salario' }), l('mer', 'despesa', 80000, '2026-12-06'), l('luz', 'despesa', 20000, '2026-12-10', { categoria: 'contas_casa' }),
  l('prev', 'despesa', 99999, '2026-12-01', { situacao: 'previsto', vencimento: '2026-12-28' }), l('nov', 'despesa', 50000, '2026-11-15')]
const compart = [l('pess', 'despesa', 12000, '2026-12-08', { origem_tipo: 'despesa', origem_id: 'x', criado_por: 'B' }), l('parc', 'despesa', 5000, '2027-01-10', { origem_tipo: 'compra_cartao', criado_por: 'B', situacao: 'previsto' })]
const f = fechamentoMes({ caixa, compartilhados: compart, divisoes: div, mes: '2026-12', membros: [{ user_id: 'A', user: { nome_completo: 'Ana' } }, { user_id: 'B', user: { nome_completo: 'Bruno' } }, { user_id: 'C' }] })
t('caixa: receitas 5.000,00 e despesas 1.000,00 (conta a pagar não conta)', () => { assert.equal(f.receitasCaixa, 500000); assert.equal(f.despesasCaixa, 100000); assert.equal(f.resultadoCaixa, 400000) })
t('comparativo com o mês anterior', () => { assert.equal(f.despesasAnterior, 50000); assert.equal(f.variacaoDespesas, 50000) })
t('pago por integrantes fica fora do caixa e só do mês', () => assert.equal(f.pagoPorIntegrante, 12000))
t('divisões do mês: total 130,01 e pendente 65,01', () => { assert.equal(f.totalDividido, 13001); assert.equal(f.pendenteDivisoes, 6501) })
t('maiores categorias', () => assert.deepEqual(f.topCategorias.map(c => c.categoria), ['mercado', 'contas_casa']))
t('por integrante: Bruno pagou 120,00 + 30,01 e tem parte de 65,00', () => assert.deepEqual(f.porIntegrante.find(p => p.user_id === 'B'), { user_id: 'B', nome: 'Bruno', pagou: 15001, parte: 6500 }))
t('mês sem nada fica vazio', () => assert.equal(fechamentoMes({ caixa, mes: '2025-01' }).vazio, true))

console.log('\n# avisos da família')
const av = avisosFamilia({ hoje: '2026-12-20', uid: 'A', caixa: [l('v', 'despesa', 100, '2026-12-01', { situacao: 'previsto', vencimento: '2026-12-10' }), l('h', 'despesa', 100, '2026-12-01', { situacao: 'previsto', vencimento: '2026-12-20' })],
  compartilhados: [l('p', 'despesa', 100, '2026-12-15', { situacao: 'previsto' })], acertos: ac, compras: [{ comprado: false }, { comprado: true }],
  mesadas: [{ id: 'm1', ativa: true, frequencia: 'mensal' }], pagamentosMesada: [], metas: [{ id: 'g', nome: 'Viagem', data_alvo: '2027-01-05', progresso: 40, concluida: false }],
  limite: { projecaoNegativa: true }, nomes: { B: 'Bruno', C: 'Caio' } })
t('alertas mais graves primeiro', () => assert.deepEqual(av.slice(0, 2).map(a => a.nivel), ['alto', 'alto']))
t('conta vencida, conta de hoje e saldo insuficiente', () => assert.ok(['vencidas', 'hoje', 'negativo'].every(id => av.some(a => a.id === id))))
t('acertos em linguagem simples', () => { assert.ok(av.some(a => a.texto.startsWith('Bruno deve'))); assert.ok(av.some(a => a.texto.startsWith('Você deve') && a.texto.includes('Caio'))) })
t('lista de compras, mesada e meta próxima', () => assert.ok(['compras', 'mesadas', 'meta-g'].every(id => av.some(a => a.id === id))))
t('sem pendências, sem avisos', () => assert.deepEqual(avisosFamilia({ hoje: '2026-12-20', uid: 'A' }), []))
t('desempenho: fechamento com 20.000 lançamentos e 2.000 divisões em menos de 300 ms', () => {
  const grande = Array.from({ length: 20000 }, (_, i) => l('g' + i, i % 4 ? 'despesa' : 'receita', 100 + (i % 997), `2026-12-${String(1 + (i % 28)).padStart(2, '0')}`, { categoria: ['mercado', 'lazer', 'saude'][i % 3] }))
  const muitas = Array.from({ length: 2000 }, (_, i) => ({ paid_by: i % 2 ? 'A' : 'B', valor_total: 200, criado_em: '2026-12-10T00:00:00Z', family_split_participants: [{ participant_id: 'A', valor_devido: 100, pago: false }, { participant_id: 'B', valor_devido: 100, pago: false }] }))
  const t0 = performance.now()
  const r = fechamentoMes({ caixa: grande, divisoes: muitas, mes: '2026-12', membros: [{ user_id: 'A' }, { user_id: 'B' }] })
  acertosPorPar(muitas)
  const ms = performance.now() - t0
  assert.equal(r.receitasCaixa + r.despesasCaixa, grande.reduce((s, x) => s + x.valor_centavos, 0))
  assert.ok(ms < 300, `${Math.round(ms)} ms`)
})
t('modelo desconhecido cai em contas separadas', () => assert.equal(modeloDe('x').id, 'separadas'))

console.log('\n# push da família (estático)')
const fn = readFileSync(new URL('../supabase/functions/push-familia/index.ts', import.meta.url), 'utf8')
const ag = readFileSync(new URL('../supabase/migrations/202612060004_af_familia_push_agendamento_DEV.sql', import.meta.url), 'utf8')
const nt = readFileSync(new URL('../supabase/migrations/202612060003_af_familia_notificacoes_DEV.sql', import.meta.url), 'utf8')
t('Edge Function exige o segredo do cron com comparação em tempo constante', () => assert.ok(/timingSafeEqual/.test(fn) && /AF_PUSH_CRON_SECRET/.test(fn) && /status: 401/.test(fn)))
t('Edge Function só envia para serviços de push conhecidos', () => assert.ok(/fcm\.googleapis\.com/.test(fn) && /endpointSeguro\(r\.subscription\)/.test(fn)))
t('Edge Function conclui cada aviso (sem reenvio em loop)', () => assert.ok(/af_familia_notif_concluir/.test(fn)))
t('agendamento lê URL e segredo do Vault e valida a URL', () => assert.ok(/vault\.decrypted_secrets/.test(ag) && /push-familia\$/.test(ag) && !/eyJ|sb_secret|service_role_key/i.test(ag)))
t('nenhum arquivo da família aponta para produção', () => assert.ok(![fn, ag, nt].some(s => /ievccupeijzuzhomphwn/.test(s))))
t('fila e reserva sem acesso pelo app (só service_role)', () => assert.ok(/REVOKE ALL ON public\.af_familia_notif_fila FROM PUBLIC, anon, authenticated/.test(nt) && /GRANT EXECUTE ON FUNCTION public\.af_familia_notif_reservar\(integer\) TO service_role/.test(nt)))

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — família: organização aprovada')
if (falhas) process.exitCode = 1

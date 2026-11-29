// Regras do financeiro empresarial (lib pura): status, fluxo, duplicidade, CSV.
import { realizado, emAberto, statusLancamento, eventosRealizados, resumoEmpresa, fluxoCaixa, porCategoria, resumoMensal, mesAnterior, variacao, filtrarLancamentos, gerarCSV, validarLancamento, categoriasDisponiveis, rotuloCategoria, podeExcluirLancamento } from '../src/lib/empresaFinanceiro.js'
let falhas = 0
function assert(nome, cond) { if (!cond) falhas++; console.log((cond ? 'PASS' : 'FALHA') + ' — ' + nome) }
const H = '2026-11-15'
const L = [
  { id: 'r1', tipo: 'receita', situacao: 'realizado', valor_centavos: 100000, data: '2026-11-02', categoria: 'vendas', descricao: 'Venda balcão' },
  { id: 'd1', tipo: 'despesa', situacao: 'realizado', valor_centavos: 30000, data: '2026-11-05', categoria: 'aluguel', descricao: 'Aluguel sala' },
  { id: 'c1', tipo: 'receita', situacao: 'previsto', valor_centavos: 50000, valor_realizado_centavos: 20000, data: '2026-11-01', vencimento: '2026-11-10', categoria: 'servicos', descricao: 'Consultoria' },
  { id: 'c2', tipo: 'despesa', situacao: 'previsto', valor_centavos: 40000, valor_realizado_centavos: 0, data: '2026-11-01', vencimento: '2026-12-20', categoria: 'impostos', descricao: '=Imposto' },
  { id: 'c3', tipo: 'despesa', situacao: 'previsto', valor_centavos: 10000, valor_realizado_centavos: 10000, data: '2026-10-01', vencimento: '2026-10-20', categoria: 'folha', descricao: 'Folha' },
]
const M = [{ id: 'm1', lancamento_id: 'c1', valor_centavos: 20000, data: '2026-11-12' }, { id: 'm2', lancamento_id: 'c3', valor_centavos: 10000, data: '2026-10-20' }, { id: 'mx', lancamento_id: 'apagado', valor_centavos: 999, data: '2026-11-03' }]
const por = id => L.find(l => l.id === id)

console.log('# Status e valores')
assert('pago parcialmente e em aberto', realizado(por('c1')) === 20000 && emAberto(por('c1')) === 30000 && emAberto(por('r1')) === 0)
assert('status', statusLancamento(por('c1'), H) === 'atrasado' && statusLancamento(por('c2'), H) === 'pendente' && statusLancamento(por('c3'), H) === 'pago' && statusLancamento(por('r1'), H) === 'recebido')
assert('sem duplicidade: realizado na data, conta pelos pagamentos, órfão ignorado', eventosRealizados(L, M).length === 4)

console.log('\n# Painel')
const r = resumoEmpresa({ lancamentos: L, movimentos: M, hoje: H })
assert('saldo disponível', r.saldo === 80000)
assert('saldo inicial com data de referência', resumoEmpresa({ lancamentos: L, movimentos: M, saldoInicial: 5000, saldoInicialData: '2026-11-01', hoje: H }).saldo === 95000)
assert('faturamento, despesas e resultado do mês', r.faturamento === 120000 && r.despesasMes === 30000 && r.resultado === 90000)
assert('contas a receber e a pagar', r.aReceber === 30000 && r.aPagar === 40000 && r.atrasados === 1)
assert('próximos vencimentos em ordem', r.proximos.map(l => l.id).join() === 'c1,c2')

console.log('\n# Fluxo de caixa')
const f = fluxoCaixa({ lancamentos: L, movimentos: M, hoje: H })
assert('12 meses a partir do atual', f.length === 12 && f[0].mes === '2026-11' && f[11].mes === '2027-10')
assert('atrasado entra no mês atual', f[0].entradasPrevistas === 30000 && f[0].saldoProjetado === 110000)
assert('previsto no mês do vencimento', f[1].saidasPrevistas === 40000 && f[1].saldoProjetado === 70000)
assert('realizado do mês', f[0].entradasRealizadas === 120000 && f[0].saidasRealizadas === 30000)

console.log('\n# Relatórios')
assert('por categoria', porCategoria({ lancamentos: L, movimentos: M, inicio: '2026-11-01', fim: '2026-11-31' })[0].categoria === 'vendas')
const out = resumoMensal({ lancamentos: L, movimentos: M, mes: '2026-10' })
assert('resumo mensal', out.receitas === 0 && out.despesas === 10000 && out.resultado === -10000)
assert('comparação entre períodos', mesAnterior('2026-01') === '2025-12' && variacao(150, 100) === 50 && variacao(1, 0) === null)

console.log('\n# Filtros e pesquisa')
assert('pesquisa sem acento', filtrarLancamentos(L, { busca: 'balcao', hoje: H }).length === 1)
assert('tipo', filtrarLancamentos(L, { tipo: 'despesa', hoje: H }).length === 3)
assert('status', filtrarLancamentos(L, { status: 'atrasado', hoje: H }).length === 1)
assert('período pelo vencimento', filtrarLancamentos(L, { inicio: '2026-12-01', hoje: H }).map(l => l.id).join() === 'c2')
assert('categoria', filtrarLancamentos(L, { categoria: 'aluguel', hoje: H }).length === 1)

console.log('\n# CSV')
const csv = gerarCSV(L, H)
assert('UTF-8 com BOM e cabeçalho', csv.charCodeAt(0) === 65279 && csv.includes('Situação'))
assert('neutraliza fórmula', csv.includes(String.fromCharCode(34, 39) + '=Imposto'))
assert('valor em reais', csv.includes('1000,00'))

console.log('\n# Validação e categorias')
const ok = { tipo: 'receita', descricao: 'Venda', valor: '10.50', data: H, situacao: 'realizado', categoria: 'vendas' }
assert('lançamento válido', validarLancamento(ok) === null)
assert('conta sem vencimento', /vencimento/.test(validarLancamento({ ...ok, situacao: 'previsto' })))
assert('valor zero', /valor/.test(validarLancamento({ ...ok, valor: '0' })))
const cr = categoriasDisponiveis('receita', [{ id: 'x', nome: 'Assinaturas', tipo: 'ambos' }]).map(c => c.id)
assert('categorias por tipo e personalizadas', cr.includes('vendas') && cr.includes('Assinaturas') && !cr.includes('aluguel'))
assert('rótulos', rotuloCategoria('folha') === 'Folha de pagamento' && rotuloCategoria('Assinaturas') === 'Assinaturas')

console.log('\n# Estornos e exclusão')
const ME = [{ id: 'm1', lancamento_id: 'c1', valor_centavos: 20000, data: '2026-11-12', estornado: true }, { id: 'm2', lancamento_id: 'c3', valor_centavos: 10000, data: '2026-10-20' }]
const LE = L.map(l => (l.id === 'c1' ? { ...l, valor_realizado_centavos: 0 } : l))
const c1e = LE.find(l => l.id === 'c1'), fe = fluxoCaixa({ lancamentos: LE, movimentos: ME, hoje: H })
assert('estorno sai dos eventos realizados', eventosRealizados(LE, ME).length === 3)
assert('estorno reduz o saldo e reabre a conta', resumoEmpresa({ lancamentos: LE, movimentos: ME, hoje: H }).saldo === 60000 && emAberto(c1e) === 50000)
assert('conta estornada volta a atrasada', statusLancamento(c1e, H) === 'atrasado')
assert('fluxo considera o estorno', fe[0].entradasRealizadas === 100000 && fe[0].entradasPrevistas === 50000)
assert('relatório considera o estorno', resumoMensal({ lancamentos: LE, movimentos: ME, mes: '2026-11' }).receitas === 100000)
assert('exclusão bloqueada com pagamento ativo', !podeExcluirLancamento(por('c1'), M) && !podeExcluirLancamento(por('c3'), M))
assert('exclusão liberada após estornar tudo', podeExcluirLancamento(c1e, ME))
assert('lançamento realizado sem pagamentos pode ser excluído', podeExcluirLancamento(por('r1'), M))

console.log(falhas === 0 ? '\nOK — todos os testes passaram' : '\n' + falhas + ' FALHA(S)')
process.exit(falhas === 0 ? 0 : 1)

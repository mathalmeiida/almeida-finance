// Almeida Empresas — regras de gestão: preços, margens, ponto de equilíbrio,
// contatos, orçamentos, cobranças, fechamento, saúde, pacote do contador e
// mensagem do push empresarial. Uso: node tests/empresa-gestao.test.mjs
import { precoDeVenda, margens, pontoEquilibrio, estruturaDeCustos, cpfValido, cnpjValido, formatarDocumento, validarContato, historicoContato, doContato, totalOrcamento, validarOrcamento, statusVisivel, resumoOrcamentos, textoOrcamento, carteiraReceber, faixaAtraso, mensagemCobranca, linkWhatsAppMensagem, resumoFechamento, mesesFechaveis, saudeEmpresa, pacoteContador, csvDaPlanilha } from '../src/lib/empresaGestao.js'
import { montarNotificacaoEmpresa } from '../supabase/functions/push-empresas/mensagem.js'

let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`) }
const H = '2026-12-15'
let s = 0
const R = (v, data, categoria = 'vendas', x = {}) => ({ id: 'r' + ++s, tipo: 'receita', situacao: 'realizado', descricao: 'Venda', valor_centavos: v, data, categoria, vencimento: null, valor_realizado_centavos: 0, ...x })
const D = (v, data, categoria = 'fornecedores', x = {}) => ({ ...R(v, data, categoria, x), tipo: 'despesa' })
const P = (tipo, v, vencimento, x = {}) => ({ id: 'p' + ++s, tipo, situacao: 'previsto', descricao: x.descricao || 'Conta', valor_centavos: v, data: '2026-11-01', vencimento, categoria: tipo === 'receita' ? 'vendas' : 'fornecedores', valor_realizado_centavos: 0, ...x })

console.log('# Preços e margens')
{
  const p = precoDeVenda({ custoCentavos: 5000, variaveisPct: 10, fixasPct: 15, lucroPct: 25 })
  ok('markup divisor: 50 ÷ (1 − 50%) = 100', p.precoCentavos === 10000 && p.markup === 2, JSON.stringify(p))
  ok('margem de contribuição 40% (100 − 50 − 10)', p.contribuicaoCentavos === 4000 && p.contribuicaoPct === 40)
  ok('margem de lucro 25%', p.lucroCentavos === 2500 && p.lucroPct === 25)
  ok('arredonda o preço para cima (nunca abaixo do lucro desejado)', precoDeVenda({ custoCentavos: 1000, variaveisPct: 33 }).precoCentavos === 1493)
  ok('soma de 100% ou mais recusada', !!precoDeVenda({ custoCentavos: 100, variaveisPct: 50, lucroPct: 50 }).erro)
  ok('percentual negativo recusado', !!precoDeVenda({ custoCentavos: 100, lucroPct: -5 }).erro)
  ok('custo zero recusado', !!precoDeVenda({ custoCentavos: 0 }).erro)
  const m = margens({ precoCentavos: 8000, custoCentavos: 6000, variaveisPct: 20, fixasPct: 10 })
  ok('preço baixo mostra prejuízo', m.prejuizo && m.lucroCentavos === -400 && m.contribuicaoCentavos === 400, JSON.stringify(m))
}

console.log('\n# Ponto de equilíbrio')
{
  ok('fixos 30 mil e margem 40% → 75 mil', pontoEquilibrio({ custosFixosCentavos: 3000000, margemContribuicaoPct: 40 }).faturamentoCentavos === 7500000)
  ok('margem zero não tem ponto de equilíbrio', !!pontoEquilibrio({ custosFixosCentavos: 100, margemContribuicaoPct: 0 }).erro)
  ok('arredonda para cima', pontoEquilibrio({ custosFixosCentavos: 100, margemContribuicaoPct: 30 }).faturamentoCentavos === 334)
  const lanc = [R(1000000, '2026-11-05'), R(1000000, '2026-10-05'), D(400000, '2026-11-06', 'fornecedores'), D(400000, '2026-10-06', 'fornecedores'), D(300000, '2026-11-07', 'aluguel'), D(300000, '2026-10-07', 'aluguel'), D(999999, '2026-11-08', 'investimentos'), R(5555, '2026-12-01')]
  const e = estruturaDeCustos({ lancamentos: lanc, hoje: H })
  ok('estrutura real: média de 2 meses, sem investimentos e sem o mês atual', e.meses === 2 && e.receitaMedia === 1000000 && e.variaveisMedia === 400000 && e.fixosMedia === 300000, JSON.stringify(e))
  ok('margem de contribuição 60% e PE 5 mil', e.margemContribuicaoPct === 60 && e.pontoEquilibrioCentavos === 500000 && e.folgaCentavos === 500000)
  ok('sem histórico: sem ponto de equilíbrio', estruturaDeCustos({ lancamentos: [], hoje: H }).pontoEquilibrioCentavos === null)
}

console.log('\n# Clientes e fornecedores')
{
  ok('CPF válido', cpfValido('529.982.247-25') && !cpfValido('111.111.111-11') && !cpfValido('529.982.247-24'))
  ok('CNPJ válido', cnpjValido('11.222.333/0001-81') && !cnpjValido('11.222.333/0001-80') && !cnpjValido('00000000000000'))
  ok('formatação de documento', formatarDocumento('11222333000181') === '11.222.333/0001-81' && formatarDocumento('52998224725') === '529.982.247-25')
  ok('validação do cadastro', validarContato({ nome: 'X', documento: '123' }) && validarContato({ nome: '' }) && validarContato({ nome: 'X', email: 'a@' }) && validarContato({ nome: 'X', telefone: '123' }) && validarContato({ nome: 'Padaria', documento: '11.222.333/0001-81', email: 'a@b.com', telefone: '(11) 99999-0000' }) === null)
  const c = { id: 'c1', nome: 'Padaria São João' }
  ok('vínculo por id ou, em registros antigos, pelo nome', doContato({ contato_id: 'c1' }, c) && doContato({ contraparte: 'padaria sao joao' }, c) && !doContato({ contato_id: 'c2', contraparte: 'Padaria São João' }, c))
  const l1 = P('receita', 100000, '2026-12-01', { contato_id: 'c1' }), l2 = P('receita', 50000, '2026-12-20', { contraparte: 'Padaria São João' }), l3 = P('despesa', 30000, '2026-12-01', { contato_id: 'c1', valor_realizado_centavos: 30000 })
  const h = historicoContato({ contato: c, lancamentos: [l1, l2, l3, P('receita', 1, H, { contato_id: 'outro' })], movimentos: [{ lancamento_id: l1.id, valor_centavos: 40000, data: '2026-12-11' }, { lancamento_id: l1.id, valor_centavos: 99999, data: '2026-12-02', estornado: true }, { lancamento_id: l3.id, valor_centavos: 30000, data: '2026-12-01' }], hoje: H })
  ok('histórico soma recebido, a receber, pago e atrasado', h.lancamentos.length === 3 && h.aReceber === 150000 && h.atrasado === 100000 && h.pago === 30000, JSON.stringify(h))
  ok('atraso médio ignora estorno (10 e 0 dias → 5)', h.atrasoMedioDias === 5 && h.pagamentos === 2)
}

console.log('\n# Orçamentos')
{
  const itens = [{ descricao: 'Bolo', quantidade: 2, valor_unit_centavos: 15050 }, { descricao: 'Salgado', quantidade: 1.5, valor_unit_centavos: 1000 }]
  ok('total igual ao do servidor', totalOrcamento(itens, 100).total === 31500)
  ok('arredondamento por item (0,333 × 100 = 33)', totalOrcamento([{ quantidade: 0.333, valor_unit_centavos: 100 }]).total === 33)
  ok('validação', validarOrcamento({ cliente_nome: 'X', titulo: 'Y', itens }) === null && !!validarOrcamento({ cliente_nome: 'X', titulo: 'Y', itens: [] }) && !!validarOrcamento({ cliente_nome: 'X', titulo: 'Y', itens, desconto_centavos: 99999999 }) && !!validarOrcamento({ cliente_nome: 'X', titulo: 'Y', itens: [{ descricao: 'a', quantidade: '1.2345', valor_unit_centavos: 1 }] }))
  ok('orçamento vencido', statusVisivel({ status: 'enviado', validade: '2026-12-01' }, H) === 'vencido' && statusVisivel({ status: 'aprovado', validade: '2026-12-01' }, H) === 'aprovado')
  const r = resumoOrcamentos([{ status: 'rascunho', total_centavos: 100 }, { status: 'aprovado', total_centavos: 500 }, { status: 'convertido', total_centavos: 900 }, { status: 'recusado', total_centavos: 1 }, { status: 'enviado', validade: '2026-01-01', total_centavos: 7 }], H)
  ok('resumo e taxa de aprovação (2 de 3)', r.abertos === 1 && r.abertosCentavos === 100 && r.aprovadosCentavos === 500 && r.taxaConversao === 67, JSON.stringify(r))
  const t = textoOrcamento({ numero: 7, titulo: 'Festa', itens, desconto_centavos: 100, total_centavos: 31500, validade: '2026-12-31' }, 'Doceria')
  ok('texto para enviar ao cliente', t.includes('Orçamento nº 7') && t.includes('1,5 × R$') && /Total: R\$\s315,00/.test(t) && t.includes('31/12/2026'))
}

console.log('\n# Cobranças')
{
  ok('faixas de atraso', [0, 1, 30, 31, 61, 91].map(faixaAtraso).join() === 'a_vencer,ate30,ate30,ate60,ate90,mais90')
  const contatos = [{ id: 'c1', nome: 'Ana Lima', telefone: '11999990000' }]
  const lanc = [P('receita', 10000, '2026-12-10', { contato_id: 'c1' }), P('receita', 20000, '2026-10-01', { contato_id: 'c1' }), P('receita', 5000, '2026-12-30', { contraparte: 'Bruno' }), P('receita', 7000, '2026-12-01', { valor_realizado_centavos: 7000 }), P('despesa', 999, '2026-12-01')]
  const k = carteiraReceber({ lancamentos: lanc, contatos, cobrancas: [{ lancamento_id: lanc[0].id, criado_em: '2026-12-12T10:00:00Z', promessa_data: '2026-12-14' }], hoje: H })
  ok('faixas somadas', k.faixas.ate30 === 10000 && k.faixas.ate90 === 20000 && k.faixas.a_vencer === 5000 && k.total === 35000 && k.atrasado === 30000, JSON.stringify(k.faixas))
  ok('inadimplência 85,7%', k.inadimplenciaPct === 85.7)
  ok('clientes ordenados por atraso, com telefone do cadastro', k.clientes[0].nome === 'Ana Lima' && k.clientes[0].telefone === '11999990000' && k.clientes[0].maiorAtraso === 75 && k.clientes[1].nome === 'Bruno')
  ok('promessa de pagamento vencida', k.clientes[0].contas.find(c => c.id === lanc[0].id).promessaVencida === true)
  const msg = mensagemCobranca({ empresaNome: 'Doceria', clienteNome: 'Ana Lima', contas: k.clientes[0].contas })
  ok('mensagem cordial com total', msg.startsWith('Olá, Ana!') && /Total: R\$\s300,00/.test(msg) && msg.includes('Se já pagou'))
  ok('link de WhatsApp com DDI', linkWhatsAppMensagem('(11) 99999-0000', 'oi') === 'https://wa.me/5511999990000?text=oi')
  ok('DDD 55 não é confundido com o DDI', linkWhatsAppMensagem('55 99999-0000', 'x') === 'https://wa.me/5555999990000?text=x')
  ok('telefone inválido sem link', linkWhatsAppMensagem('123', 'x') === null)
}

console.log('\n# Fechamento mensal')
{
  const lanc = [R(100000, '2026-11-05'), D(30000, '2026-11-10', 'aluguel'), D(5000, '2026-11-12', 'outros'), P('despesa', 8000, '2026-11-20'), R(1, '2026-12-01')]
  const f = resumoFechamento({ lancamentos: lanc, saldoInicial: 50000, saldoInicialData: '2026-10-01', mes: '2026-11', documentos: [] })
  ok('saldo de abertura e fechamento', f.saldoAbertura === 50000 && f.saldoFechamento === 115000, `${f.saldoAbertura} ${f.saldoFechamento}`)
  ok('entradas e saídas do mês', f.entradas === 100000 && f.saidas === 35000)
  ok('pendências: conta aberta, "Outros" e sem documentos', f.pendencias.map(p => p.id).join() === 'abertas,categoria,documentos', f.pendencias.map(p => p.id).join())
  ok('meses fecháveis começam no mês anterior', mesesFechaveis('2027-01-10', 2).join() === '2026-12,2026-11')
}

console.log('\n# Saúde financeira')
{
  const boa = saudeEmpresa({ lancamentos: [...['2026-09', '2026-10', '2026-11'].flatMap(m => [R(1000000, m + '-05'), D(600000, m + '-06', 'aluguel')]), ...['2026-06', '2026-07', '2026-08'].map(m => R(900000, m + '-05')), P('despesa', 100000, '2026-12-20')], saldoInicial: 2000000, saldoInicialData: '2026-09-01', hoje: H })
  ok('empresa saudável', boa.faixa.id === 'saudavel' && boa.nota >= 75, `${boa.nota} ${JSON.stringify(boa.indicadores.map(i => [i.id, i.pontos]))}`)
  ok('6 indicadores com texto explicativo', boa.indicadores.length === 6 && boa.indicadores.every(i => i.texto && i.max > 0 && i.pontos <= i.max))
  const ruim = saudeEmpresa({ lancamentos: [R(100000, '2026-11-05'), D(300000, '2026-11-06', 'aluguel'), P('despesa', 500000, '2026-12-01'), P('receita', 80000, '2026-10-01')], hoje: H })
  ok('empresa em situação crítica', ruim.faixa.id === 'critica' && ruim.prioridades.length === 2, `${ruim.nota}`)
  ok('nota entre 0 e 100', [boa, ruim].every(x => x.nota >= 0 && x.nota <= 100))
}

console.log('\n# Pacote do contador')
{
  const l1 = R(100000, '2026-11-05', 'vendas', { contraparte: '=CMD()' }), l2 = P('despesa', 50000, '2026-11-20', { descricao: 'Aluguel', valor_realizado_centavos: 20000 })
  const pac = pacoteContador({ empresaNome: 'Doceria', inicio: '2026-11-01', fim: '2026-11-30', lancamentos: [l1, l2, R(1, '2026-12-01')], movimentos: [{ lancamento_id: l2.id, valor_centavos: 20000, data: '2026-11-21' }, { lancamento_id: l2.id, valor_centavos: 5000, data: '2026-11-22', estornado: true, estornado_em: '2026-11-23T10:00:00Z', motivo_estorno: 'duplicado' }], contatos: [{ nome: 'Ana', tipo: 'cliente', documento: '52998224725' }], documentos: [{ competencia: '2026-11-01', categoria: 'nota_fiscal', nome: 'NF', caminho: 'e/2026-11/nf.pdf', criado_em: '2026-11-30' }], hoje: H })
  ok('6 planilhas', Object.keys(pac).join() === 'Resumo,Movimentações,Estornos,Contas em aberto,Clientes e fornecedores,Documentos')
  ok('resumo do mês com DRE', pac['Resumo'].some(r => r[0] === '11/2026' && r[1] === '1000,00' && r[6] === '800,00'), JSON.stringify(pac['Resumo']))
  ok('movimentações do período sem estorno e sem dezembro', pac['Movimentações'].length === 3 && pac['Movimentações'][2][6] === 'Pagamento de conta')
  ok('estorno listado à parte', pac['Estornos'].length === 2 && pac['Estornos'][1][4] === 'duplicado')
  ok('contas em aberto e cadastro', pac['Contas em aberto'][1][6] === '300,00' && pac['Clientes e fornecedores'][1][2] === '529.982.247-25')
  ok('neutraliza fórmula', pac['Movimentações'][1][4] === "'=CMD()")
  ok('CSV com BOM e separador ;', csvDaPlanilha([['a', 'b"c']]) === '\uFEFF"a";"b""c"')
}

console.log('\n# Mensagem do push empresarial')
{
  const n = montarNotificacaoEmpresa({ empresaNome: 'Doceria', primeiroNome: 'Ana', empresaId: 'e1', resumo: { pagar_qtd: 2, pagar_centavos: 15000, receber_qtd: 1, receber_centavos: 50000, atrasadas_pagar_qtd: 1, atrasadas_pagar_centavos: 9900, antecedencia_dias: 1 } })
  ok('título de atraso e texto com valores', n.title === 'Doceria: contas atrasadas' && n.body.startsWith('Ana, 1 conta atrasada') && /pagar R\$\s150,00 até amanhã/.test(n.body) && /receber R\$\s500,00/.test(n.body), n.body)
  ok('abre as contas atrasadas', n.url.includes('status=atrasado'))
  ok('hoje e sem nome', /^Pagar R\$\s1,00 hoje\.$/.test(montarNotificacaoEmpresa({ empresaNome: 'X', resumo: { pagar_qtd: 1, pagar_centavos: 100, antecedencia_dias: 0 } }).body))
  ok('nada a avisar não gera notificação', montarNotificacaoEmpresa({ empresaNome: 'X', resumo: {} }) === null)
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — gestão do Almeida Empresas')
process.exit(falhas ? 1 : 0)

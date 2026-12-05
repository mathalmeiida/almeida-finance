// Almeida Empresas — regras da Home empresarial (cards inteligentes, DRE,
// "Pode gastar hoje", primeiros passos, séries, pesquisa e CSV).
// Uso: node tests/empresa-inteligencia.test.mjs
import { dreEmpresa, limiteEmpresaHoje, faturamentoComparado, primeiroDiaNegativo, alertasEmpresa, configuracaoEmpresa, gerarSerie, filtrarEmpresa, gerarCSVEmpresa, receitaProLabore, somarDias, abertosEntre } from '../src/lib/empresaInteligencia.js'
import { horizonteCompartilhado, limiteHojeCompartilhado } from '../src/lib/financasCompartilhadas.js'

let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`) }
const H = '2026-12-15'
let seq = 0
const R = (valor, data, categoria = 'vendas', extra = {}) => ({ id: 'r' + ++seq, tipo: 'receita', situacao: 'realizado', descricao: 'Venda', valor_centavos: valor, data, categoria, vencimento: null, valor_realizado_centavos: 0, ...extra })
const D = (valor, data, categoria = 'fornecedores', extra = {}) => ({ ...R(valor, data, categoria, extra), tipo: 'despesa', descricao: extra.descricao || 'Despesa' })
const P = (tipo, valor, vencimento, extra = {}) => ({ id: 'p' + ++seq, tipo, situacao: 'previsto', descricao: extra.descricao || (tipo === 'receita' ? 'Receber' : 'Pagar'), valor_centavos: valor, data: '2026-12-01', vencimento, categoria: tipo === 'receita' ? 'vendas' : 'fornecedores', valor_realizado_centavos: 0, ...extra })
const ids = l => l.map(a => a.id)

console.log('# DRE')
{
  const lanc = [R(100000, '2026-12-02'), R(30000, '2026-12-03', 'investimentos'), D(10000, '2026-12-04', 'impostos'), D(20000, '2026-12-05', 'fornecedores'), D(15000, '2026-12-06', 'marketing'), D(25000, '2026-12-07', 'pro_labore'), D(50000, '2026-12-08', 'investimentos'), R(99999, '2026-11-30')]
  const d = dreEmpresa({ lancamentos: lanc, mes: '2026-12' })
  ok('resgate de investimento NÃO é faturamento', d.receitaBruta === 100000 && d.resgates === 30000, JSON.stringify(d))
  ok('receita líquida e lucro bruto', d.receitaLiquida === 90000 && d.lucroBruto === 70000)
  ok('despesas operacionais sem impostos, custos, pró-labore e investimentos', d.despesasOperacionais === 15000)
  ok('resultado e margem', d.resultado === 30000 && d.margemLiquida === 30)
  ok('aplicação fica fora do resultado', d.investimentos === 50000)
  ok('sem receita: margem indefinida', dreEmpresa({ lancamentos: [D(100, '2026-12-01')], mes: '2026-12' }).margemLiquida === null)
}

console.log('\n# Pode gastar hoje')
{
  const lanc = [R(300000, '2026-12-01'), P('despesa', 50000, '2026-12-18'), P('despesa', 70000, '2027-01-10'), P('receita', 200000, '2026-12-20')]
  const lim = limiteEmpresaHoje({ lancamentos: lanc, hoje: H, reservaPct: 20 })
  ok('mesma conta da Home pessoal/Família', JSON.stringify(lim) === JSON.stringify(limiteHojeCompartilhado({ lancamentos: lanc, hoje: H, reservaPct: 20 })))
  ok('desconta só as contas antes da próxima entrada', lim.compromissos === 50000, lim.compromissos)
  ok('reserva de 20% sobre o saldo seguro', lim.reserva === 50000)
  ok('divide pelos dias até a entrada (15 a 19)', lim.dias === 5 && lim.limite === 40000, `${lim.dias} ${lim.limite}`)
  ok('reserva padrão de 20%', limiteEmpresaHoje({ lancamentos: lanc, hoje: H }).reserva === 50000)
  ok('reserva 0% libera tudo', limiteEmpresaHoje({ lancamentos: lanc, hoje: H, reservaPct: 0 }).limite === 50000)
}

console.log('\n# Faturamento comparado')
{
  const lanc = [R(50000, '2026-12-10'), R(100000, '2026-11-10'), R(70000, '2026-11-20'), R(1000, '2026-12-11', 'investimentos')]
  const f = faturamentoComparado({ lancamentos: lanc, hoje: H })
  ok('mesmo período do mês anterior (1 a 15)', f.atual === 50000 && f.anterior === 100000 && f.variacao === -50, JSON.stringify(f))
  ok('31 de março compara até 28/29 de fevereiro', faturamentoComparado({ lancamentos: [R(100, '2027-02-28'), R(100, '2027-03-31')], hoje: '2027-03-31' }).variacao === 0)
  ok('sem base no mês anterior', faturamentoComparado({ lancamentos: [R(100, '2026-12-01')], hoje: H }).variacao === null)
}

console.log('\n# Caixa negativo')
{
  const lanc = [R(10000, '2026-12-01'), P('despesa', 30000, '2026-12-20')]
  const neg = primeiroDiaNegativo(horizonteCompartilhado({ lancamentos: lanc, hoje: H, meses: 3 }), H)
  ok('acha o primeiro dia negativo', neg?.data === '2026-12-20' && neg.saldoCentavos === -20000, JSON.stringify(neg))
  ok('sem dia negativo', primeiroDiaNegativo(horizonteCompartilhado({ lancamentos: [R(10000, '2026-12-01')], hoje: H, meses: 3 }), H) === null)
}

console.log('\n# Cards inteligentes')
{
  const lanc = [
    R(500000, '2026-12-01'),
    P('despesa', 20000, '2026-12-10', { descricao: 'Luz' }),
    P('receita', 80000, '2026-12-05', { contraparte: 'Cliente Alfa' }),
    P('despesa', 10000, H, { descricao: 'Internet' }),
    P('despesa', 15000, '2026-12-19'),
    P('receita', 40000, '2026-12-21'),
  ]
  const a = alertasEmpresa({ lancamentos: lanc, hoje: H })
  ok('conta a pagar atrasada é crítica e vem primeiro', a[0].id === 'pagar-atrasadas' && a[0].nivel === 'critico', ids(a).join())
  ok('recebimento atrasado cita o cliente', a.find(x => x.id === 'receber-atrasadas')?.texto.includes('Cliente Alfa'))
  ok('conta que vence hoje', a.find(x => x.id === 'vence-hoje')?.texto.includes('Internet'))
  const semana = a.find(x => x.id === 'semana')
  ok('próximos 7 dias somam pagar e receber', semana && /150,00/.test(semana.texto) && /400,00/.test(semana.texto), semana?.texto)
  ok('sem "Contas em dia" quando há atraso', !a.some(x => x.id === 'em-dia'))
  ok('ordem por urgência', a.every((x, i) => i === 0 || ['critico', 'atencao', 'info', 'positivo'].indexOf(a[i - 1].nivel) <= ['critico', 'atencao', 'info', 'positivo'].indexOf(x.nivel)))

  const neg = alertasEmpresa({ lancamentos: [R(10000, '2026-12-01'), P('despesa', 30000, '2026-12-20')], hoje: H })
  ok('avisa o dia em que o caixa fica negativo', neg.some(x => x.id === 'caixa-negativo' && x.titulo.includes('20/12') && /200,00/.test(x.texto)), ids(neg).join())
  ok('com caixa negativo, não mostra o resumo da semana', !neg.some(x => x.id === 'semana'))

  const emDia = alertasEmpresa({ lancamentos: [R(100000, '2026-12-01'), P('receita', 5000, '2026-12-28')], hoje: H })
  ok('tudo em dia mostra card positivo com a próxima entrada', emDia.some(x => x.id === 'em-dia' && x.texto.includes('28/12')), ids(emDia).join())
  ok('empresa sem lançamentos não mostra avisos', alertasEmpresa({ lancamentos: [], hoje: H }).length === 0)

  const historico = [D(100000, '2026-09-10'), D(100000, '2026-10-10'), D(100000, '2026-11-10'), R(50000, '2026-09-01')]
  const pouco = alertasEmpresa({ lancamentos: historico, saldoInicial: 50000, saldoInicialData: '2026-12-01', hoje: H })
  ok('fôlego: caixa cobre menos de 1 mês (15 dias)', pouco.some(x => x.id === 'folego' && x.nivel === 'atencao' && x.titulo.includes('15 dias')), JSON.stringify(pouco.map(x => x.titulo)))
  ok('fôlego baixo tira o "Contas em dia"', !pouco.some(x => x.id === 'em-dia'))
  const muito = alertasEmpresa({ lancamentos: historico, saldoInicial: 400000, saldoInicialData: '2026-12-01', hoje: H })
  ok('fôlego: 4 meses é positivo', muito.some(x => x.id === 'folego' && x.nivel === 'positivo' && x.titulo.includes('4 meses')), JSON.stringify(muito.map(x => x.titulo)))

  const queda = alertasEmpresa({ lancamentos: [R(100000, '2026-11-05'), R(40000, '2026-12-05')], hoje: H })
  ok('queda de vendas acima de 20%', queda.some(x => x.id === 'faturamento' && x.nivel === 'atencao' && x.titulo.includes('60%')), JSON.stringify(queda.map(x => x.titulo)))
  const alta = alertasEmpresa({ lancamentos: [R(100000, '2026-11-05'), R(150000, '2026-12-05')], hoje: H })
  ok('alta de vendas acima de 20%', alta.some(x => x.id === 'faturamento' && x.nivel === 'positivo'))
  ok('comparação só a partir do dia 5', !alertasEmpresa({ lancamentos: [R(100000, '2026-11-02'), R(1, '2026-12-02')], hoje: '2026-12-03' }).some(x => x.id === 'faturamento'))

  const prejuizo = alertasEmpresa({ lancamentos: [R(10000, '2026-12-02'), D(30000, '2026-12-03', 'aluguel')], saldoInicial: 100000, saldoInicialData: '2026-12-01', hoje: H })
  ok('mês no prejuízo', prejuizo.some(x => x.id === 'resultado' && /200,00/.test(x.texto)))
  const conc = alertasEmpresa({ lancamentos: [R(500000, '2026-12-01'), D(80000, '2026-12-02', 'aluguel'), D(20000, '2026-12-03', 'marketing')], hoje: H })
  ok('maior gasto do mês (80%)', conc.some(x => x.id === 'concentracao' && x.titulo.startsWith('Aluguel: 80%')), JSON.stringify(conc.map(x => x.titulo)))
  const meta = alertasEmpresa({ lancamentos: [R(30000, '2026-12-02')], metas: [{ id: 'm1', nome: 'Dezembro forte', tipo: 'faturamento', valor_alvo_centavos: 100000 }], hoje: H })
  ok('meta de faturamento mostra quanto falta', meta.some(x => x.id === 'meta-m1' && /700,00/.test(x.titulo) && x.texto.startsWith('30%')))
  ok('meta batida', alertasEmpresa({ lancamentos: [R(200000, '2026-12-02')], metas: [{ id: 'm1', nome: 'X', tipo: 'faturamento', valor_alvo_centavos: 100000 }], hoje: H }).some(x => x.id === 'meta-m1' && x.nivel === 'positivo'))
  ok('todo card tem título e texto', [...a, ...neg, ...emDia, ...pouco, ...queda].every(x => x.titulo && x.texto))
}

console.log('\n# Primeiros passos')
{
  const vazio = configuracaoEmpresa({ config: {}, lancamentos: [] })
  ok('empresa nova: 0 de 4', vazio.concluidas === 0 && vazio.total === 4 && !vazio.completo)
  const cheio = configuracaoEmpresa({ config: { data: '2026-12-01' }, lancamentos: [R(1, H), P('despesa', 1, H)] })
  ok('completo com saldo, receita, despesa e conta', cheio.completo, JSON.stringify(cheio.etapas))
}

console.log('\n# Séries')
{
  const s = gerarSerie({ tipo: 'despesa', descricao: 'Aluguel', valorCentavos: 300000, primeiroVencimento: '2027-01-31', vezes: 3, categoria: 'aluguel', contraparte: 'Imobiliária', serieId: 'S', dataEmissao: H })
  ok('repetir: mesmo valor todo mês', s.length === 3 && s.every(x => x.valor_centavos === 300000))
  ok('vencimento ajustado em fevereiro', s.map(x => x.vencimento).join() === '2027-01-31,2027-02-28,2027-03-31', s.map(x => x.vencimento).join())
  ok('descrição numerada, série e contraparte', s[1].descricao === 'Aluguel (2/3)' && s.every(x => x.serie_id === 'S' && x.parcelas === 3 && x.contraparte === 'Imobiliária' && x.situacao === 'previsto'))
  ok('parcela 1..n', s.map(x => x.parcela).join() === '1,2,3')
  const p = gerarSerie({ tipo: 'despesa', descricao: 'Máquina', valorCentavos: 100000, primeiroVencimento: '2026-12-20', vezes: 3, modo: 'parcelar', categoria: 'operacionais', serieId: 'S2' })
  ok('parcelar: soma exata sem perder centavos', p.reduce((t, x) => t + x.valor_centavos, 0) === 100000 && p[0].valor_centavos === 33334 && p[1].valor_centavos === 33333)
  ok('parcelar virando o ano', p.map(x => x.vencimento).join() === '2026-12-20,2027-01-20,2027-02-20')
  let erro = ''
  try { gerarSerie({ tipo: 'despesa', descricao: 'x', valorCentavos: 100, primeiroVencimento: H, vezes: 61, serieId: 'S' }) } catch (e) { erro = e.message }
  ok('mais de 60 vezes recusado', /2 a 60/.test(erro))
  erro = ''
  try { gerarSerie({ tipo: 'despesa', descricao: 'x', valorCentavos: 2, primeiroVencimento: H, vezes: 3, modo: 'parcelar', serieId: 'S' }) } catch (e) { erro = e.message }
  ok('parcela menor que 1 centavo recusada', /0,01/.test(erro))
}

console.log('\n# Pesquisa, CSV e integração com o Pessoal')
{
  const lista = [P('receita', 1000, H, { descricao: 'Projeto site', contraparte: 'Padaria São João' }), P('despesa', 500, H, { descricao: 'Tinta' })]
  ok('pesquisa pelo cliente, sem acento', filtrarEmpresa(lista, { busca: 'sao joao', hoje: H }).length === 1)
  ok('demais filtros continuam valendo', filtrarEmpresa(lista, { tipo: 'despesa', hoje: H }).length === 1)
  const csv = gerarCSVEmpresa([{ ...lista[0], parcela: 2, parcelas: 5, contraparte: '=HYPERLINK("x")' }], H)
  ok('CSV com cliente e parcela', csv.includes('"Cliente/Fornecedor"') && csv.includes('"2/5"'))
  ok('CSV neutraliza fórmula no cliente', csv.includes(`"'=HYPERLINK(""x"")"`))
  const rec = receitaProLabore({ empresaNome: 'Loja', valorCentavos: 350050, data: H })
  ok('pró-labore vira receita pessoal em reais', rec.valor === 3500.5 && rec.descricao === 'Pró-labore • Loja' && rec.frequencia === 'nao_repete' && rec.recorrente === false)
  ok('somar dias vira o mês', somarDias('2026-12-30', 3) === '2027-01-02')
  ok('abertos entre datas ignora pagos', abertosEntre([P('despesa', 100, H, { valor_realizado_centavos: 100 }), P('despesa', 100, H)], H, H).length === 1)
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — inteligência do Almeida Empresas')
process.exit(falhas ? 1 : 0)

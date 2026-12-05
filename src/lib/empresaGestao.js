// Almeida Empresas — regras puras de gestão (sem React nem Supabase).
// Preços e margens, ponto de equilíbrio, clientes/fornecedores, orçamentos,
// cobranças, fechamento mensal, saúde financeira e pacote do contador.
// Valores em centavos (inteiros); percentuais em número (ex.: 12,5 = 12.5).
import { eventosRealizados, emAberto, realizado, statusLancamento, rotuloCategoria, hojeLocal, resumoEmpresa, ROTULO_STATUS } from './empresaFinanceiro.js'
import { dreEmpresa, somarDias } from './empresaInteligencia.js'
import { custoDeVida } from './financasCompartilhadas.js'

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0)
const cent = v => Math.round(num(v))
const mesDe = iso => String(iso || '').slice(0, 7)
const diasEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000)
const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const reais = c => (cent(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const pct1 = v => Math.round(num(v) * 10) / 10

// ---------------------------------------------------------------------------
// Preço de venda (markup divisor): preço = custo ÷ (1 − (variáveis + fixas + lucro)%).
export function precoDeVenda({ custoCentavos, variaveisPct = 0, fixasPct = 0, lucroPct = 0 } = {}) {
  const custo = cent(custoCentavos)
  const soma = num(variaveisPct) + num(fixasPct) + num(lucroPct)
  if (custo <= 0) return { erro: 'Informe o custo do produto ou serviço.' }
  if ([variaveisPct, fixasPct, lucroPct].some(p => num(p) < 0)) return { erro: 'Os percentuais não podem ser negativos.' }
  if (soma >= 100) return { erro: 'A soma dos percentuais precisa ficar abaixo de 100%.' }
  const preco = Math.ceil(custo / (1 - soma / 100))
  return { precoCentavos: preco, markup: Math.round((preco / custo) * 100) / 100, ...margens({ precoCentavos: preco, custoCentavos: custo, variaveisPct, fixasPct }) }
}

// Margem de contribuição = preço − custo − despesas variáveis.
// Margem de lucro = margem de contribuição − despesas fixas rateadas.
export function margens({ precoCentavos, custoCentavos, variaveisPct = 0, fixasPct = 0 } = {}) {
  const preco = cent(precoCentavos), custo = cent(custoCentavos)
  if (preco <= 0) return { erro: 'Informe o preço de venda.' }
  const variaveis = Math.round(preco * num(variaveisPct) / 100)
  const fixas = Math.round(preco * num(fixasPct) / 100)
  const contribuicao = preco - custo - variaveis
  const lucro = contribuicao - fixas
  return { precoCentavos: preco, variaveisCentavos: variaveis, fixasCentavos: fixas, contribuicaoCentavos: contribuicao, contribuicaoPct: pct1(contribuicao / preco * 100), lucroCentavos: lucro, lucroPct: pct1(lucro / preco * 100), prejuizo: lucro < 0 }
}

// Faturamento mínimo para cobrir os custos fixos.
export function pontoEquilibrio({ custosFixosCentavos, margemContribuicaoPct } = {}) {
  const fixos = cent(custosFixosCentavos), mc = num(margemContribuicaoPct)
  if (fixos <= 0) return { erro: 'Informe os custos fixos do mês.' }
  if (mc <= 0) return { erro: 'Com margem de contribuição zero ou negativa, não há ponto de equilíbrio: cada venda aumenta o prejuízo.' }
  if (mc > 100) return { erro: 'A margem de contribuição não pode passar de 100%.' }
  return { faturamentoCentavos: Math.ceil(fixos / (mc / 100)) }
}

// Categorias que variam com as vendas; as demais despesas (exceto investimentos) são fixas.
export const CATEGORIAS_VARIAVEIS = ['fornecedores', 'impostos']
// Média dos últimos meses fechados, a partir dos lançamentos reais.
export function estruturaDeCustos({ lancamentos = [], movimentos = [], hoje = hojeLocal(), meses = 3 } = {}) {
  const [a, m] = hoje.split('-').map(Number)
  const chaves = Array.from({ length: meses }, (_, i) => { const d = new Date(a, m - 2 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const ev = eventosRealizados(lancamentos, movimentos).filter(e => chaves.includes(mesDe(e.data)) && e.categoria !== 'investimentos')
  const comDados = new Set(ev.map(e => mesDe(e.data))).size
  if (!comDados) return { meses: 0, receitaMedia: 0, variaveisMedia: 0, fixosMedia: 0, margemContribuicaoPct: null, pontoEquilibrioCentavos: null }
  const media = f => Math.round(ev.filter(f).reduce((s, e) => s + e.valor, 0) / comDados)
  const receitaMedia = media(e => e.tipo === 'receita')
  const variaveisMedia = media(e => e.tipo === 'despesa' && CATEGORIAS_VARIAVEIS.includes(e.categoria))
  const fixosMedia = media(e => e.tipo === 'despesa' && !CATEGORIAS_VARIAVEIS.includes(e.categoria))
  const mcPct = receitaMedia > 0 ? pct1((receitaMedia - variaveisMedia) / receitaMedia * 100) : null
  const pe = mcPct != null && mcPct > 0 && fixosMedia > 0 ? Math.ceil(fixosMedia / (mcPct / 100)) : null
  return { meses: comDados, receitaMedia, variaveisMedia, fixosMedia, margemContribuicaoPct: mcPct, pontoEquilibrioCentavos: pe, folgaCentavos: pe == null ? null : receitaMedia - pe }
}

// ---------------------------------------------------------------------------
// Clientes e fornecedores.
export const TIPOS_CONTATO = { cliente: 'Cliente', fornecedor: 'Fornecedor', ambos: 'Cliente e fornecedor' }
export const soDigitos = v => String(v || '').replace(/\D/g, '')
export function cpfValido(v) {
  const d = soDigitos(v)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}
export function cnpjValido(v) {
  const d = soDigitos(v)
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const calc = n => { const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = pesos.reduce((t, p, i) => t + Number(d[i]) * p, 0); const r = s % 11; return r < 2 ? 0 : 11 - r }
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13])
}
export function formatarDocumento(v) {
  const d = soDigitos(v)
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return d
}
export function validarContato({ nome, documento, email, telefone } = {}) {
  const n = String(nome || '').trim()
  if (!n || n.length > 80) return 'Informe o nome (até 80 caracteres).'
  const d = soDigitos(documento)
  if (d && !(d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false)) return 'CPF ou CNPJ inválido.'
  const e = String(email || '').trim()
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'E-mail inválido.'
  const t = soDigitos(telefone)
  if (t && (t.length < 10 || t.length > 13)) return 'Telefone inválido: informe DDD e número.'
  return null
}
// Lançamento pertence ao contato pelo vínculo ou, em registros antigos, pelo nome.
export const doContato = (l, c) => (l.contato_id ? l.contato_id === c.id : !!l.contraparte && normalizar(l.contraparte) === normalizar(c.nome))

export function historicoContato({ contato, lancamentos = [], movimentos = [], hoje = hojeLocal() } = {}) {
  const lista = lancamentos.filter(l => doContato(l, contato))
  const ids = new Set(lista.map(l => l.id))
  const pagamentos = movimentos.filter(m => ids.has(m.lancamento_id) && !m.estornado)
  const soma = (tipo, f) => lista.filter(l => l.tipo === tipo).reduce((s, l) => s + f(l), 0)
  const atrasos = []
  for (const m of pagamentos) {
    const l = lista.find(x => x.id === m.lancamento_id)
    if (l?.vencimento) atrasos.push(diasEntre(l.vencimento, m.data))
  }
  const abertos = lista.filter(l => emAberto(l) > 0)
  return {
    lancamentos: [...lista].sort((x, y) => String(y.vencimento || y.data).localeCompare(String(x.vencimento || x.data))),
    recebido: soma('receita', realizado), aReceber: soma('receita', emAberto),
    pago: soma('despesa', realizado), aPagar: soma('despesa', emAberto),
    atrasado: abertos.filter(l => statusLancamento(l, hoje) === 'atrasado').reduce((s, l) => s + emAberto(l), 0),
    atrasoMedioDias: atrasos.length ? Math.round(atrasos.reduce((s, d) => s + d, 0) / atrasos.length) : null,
    pagamentos: pagamentos.length,
    ultimoMovimento: [...pagamentos.map(m => m.data), ...lista.filter(l => l.situacao !== 'previsto').map(l => l.data)].sort().pop() || null,
  }
}

// ---------------------------------------------------------------------------
// Orçamentos (mesmo arredondamento do servidor: round(quantidade × valor)).
export const STATUS_ORCAMENTO = { rascunho: 'Rascunho', enviado: 'Enviado', aprovado: 'Aprovado', recusado: 'Recusado', convertido: 'Virou venda', vencido: 'Vencido' }
export function totalOrcamento(itens = [], descontoCentavos = 0) {
  const bruto = itens.reduce((s, i) => s + Math.round(num(i.quantidade) * cent(i.valor_unit_centavos)), 0)
  return { bruto, desconto: cent(descontoCentavos), total: bruto - cent(descontoCentavos) }
}
export function validarOrcamento({ cliente_nome, titulo, itens = [], desconto_centavos = 0 } = {}) {
  if (!String(cliente_nome || '').trim()) return 'Informe o cliente.'
  if (!String(titulo || '').trim()) return 'Informe o título do orçamento.'
  if (!itens.length || itens.length > 50) return 'Adicione de 1 a 50 itens.'
  for (const i of itens) {
    if (!String(i.descricao || '').trim()) return 'Descreva todos os itens.'
    if (!(num(i.quantidade) > 0) || !/^\d+(\.\d{1,3})?$/.test(String(i.quantidade))) return 'Quantidade inválida (até 3 casas decimais).'
    if (!Number.isSafeInteger(i.valor_unit_centavos) || i.valor_unit_centavos < 0) return 'Valor unitário inválido.'
  }
  const t = totalOrcamento(itens, desconto_centavos)
  if (t.desconto < 0 || t.desconto > t.bruto) return 'O desconto não pode ser maior que o total.'
  if (t.total > 2147483647) return 'Total acima do limite.'
  return null
}
export const statusVisivel = (o, hoje = hojeLocal()) => (['rascunho', 'enviado'].includes(o.status) && o.validade && o.validade < hoje ? 'vencido' : o.status)
export function resumoOrcamentos(lista = [], hoje = hojeLocal()) {
  const r = { abertos: 0, abertosCentavos: 0, aprovados: 0, aprovadosCentavos: 0, convertidos: 0, recusados: 0, taxaConversao: null }
  for (const o of lista) {
    const s = statusVisivel(o, hoje)
    if (s === 'rascunho' || s === 'enviado') { r.abertos++; r.abertosCentavos += cent(o.total_centavos) }
    if (s === 'aprovado') { r.aprovados++; r.aprovadosCentavos += cent(o.total_centavos) }
    if (s === 'convertido') r.convertidos++
    if (s === 'recusado') r.recusados++
  }
  const decididos = r.convertidos + r.recusados + r.aprovados
  r.taxaConversao = decididos ? Math.round((r.convertidos + r.aprovados) / decididos * 100) : null
  return r
}
export function textoOrcamento(o, empresaNome) {
  const linhas = [`*${empresaNome}* — Orçamento nº ${o.numero}`, o.titulo, '']
  for (const i of o.itens || []) linhas.push(`• ${i.descricao}: ${String(i.quantidade).replace('.', ',')} × ${reais(i.valor_unit_centavos)} = ${reais(Math.round(num(i.quantidade) * cent(i.valor_unit_centavos)))}`)
  if (cent(o.desconto_centavos)) linhas.push(`Desconto: −${reais(o.desconto_centavos)}`)
  linhas.push(`*Total: ${reais(o.total_centavos)}*`)
  if (o.validade) linhas.push(`Válido até ${o.validade.split('-').reverse().join('/')}`)
  if (o.observacao) linhas.push('', o.observacao)
  return linhas.join('\n')
}

// ---------------------------------------------------------------------------
// Cobranças: contas a receber por faixa de atraso e por cliente.
export const FAIXAS = [['a_vencer', 'A vencer'], ['ate30', '1 a 30 dias'], ['ate60', '31 a 60 dias'], ['ate90', '61 a 90 dias'], ['mais90', 'Mais de 90 dias']]
export function faixaAtraso(dias) { return dias <= 0 ? 'a_vencer' : dias <= 30 ? 'ate30' : dias <= 60 ? 'ate60' : dias <= 90 ? 'ate90' : 'mais90' }
export function carteiraReceber({ lancamentos = [], contatos = [], cobrancas = [], hoje = hojeLocal() } = {}) {
  const faixas = Object.fromEntries(FAIXAS.map(([k]) => [k, 0]))
  const porCliente = new Map()
  const ultimaCobranca = new Map()
  for (const c of cobrancas) { const at = ultimaCobranca.get(c.lancamento_id); if (!at || c.criado_em > at.criado_em) ultimaCobranca.set(c.lancamento_id, c) }
  const contas = lancamentos.filter(l => l.tipo === 'receita' && emAberto(l) > 0 && l.vencimento).map(l => {
    const dias = diasEntre(l.vencimento, hoje)
    const contato = contatos.find(c => doContato(l, c)) || null
    const ultima = ultimaCobranca.get(l.id) || null
    return { ...l, diasAtraso: Math.max(0, dias), faixa: faixaAtraso(dias), aberto: emAberto(l), contato, ultimaCobranca: ultima, promessaVencida: !!ultima?.promessa_data && ultima.promessa_data < hoje }
  })
  for (const c of contas) {
    faixas[c.faixa] += c.aberto
    const chave = c.contato?.id || normalizar(c.contraparte) || '_sem'
    const g = porCliente.get(chave) || { chave, nome: c.contato?.nome || c.contraparte || 'Sem cliente informado', telefone: c.contato?.telefone || null, email: c.contato?.email || null, aberto: 0, atrasado: 0, maiorAtraso: 0, contas: [] }
    g.aberto += c.aberto
    if (c.faixa !== 'a_vencer') g.atrasado += c.aberto
    g.maiorAtraso = Math.max(g.maiorAtraso, c.diasAtraso)
    g.contas.push(c)
    porCliente.set(chave, g)
  }
  const clientes = [...porCliente.values()].sort((a, b) => b.atrasado - a.atrasado || b.aberto - a.aberto)
  const total = contas.reduce((s, c) => s + c.aberto, 0)
  const atrasado = total - faixas.a_vencer
  return { faixas, clientes, total, atrasado, inadimplenciaPct: total ? pct1(atrasado / total * 100) : 0 }
}
export function mensagemCobranca({ empresaNome, clienteNome, contas = [] }) {
  const total = contas.reduce((s, c) => s + (c.aberto ?? emAberto(c)), 0)
  const itens = contas.slice(0, 5).map(c => `• ${c.descricao} — ${reais(c.aberto ?? emAberto(c))} (venc. ${String(c.vencimento).split('-').reverse().join('/')})`)
  return [`Olá${clienteNome ? ', ' + clienteNome.split(' ')[0] : ''}! Aqui é da ${empresaNome}.`, `Consta em aberto ${contas.length === 1 ? 'o valor abaixo' : 'os valores abaixo'}:`, ...itens, `Total: ${reais(total)}.`, 'Se já pagou, pode desconsiderar. Qualquer dúvida, estou à disposição.'].join('\n')
}
export function linkWhatsAppMensagem(telefone, texto) {
  let d = soDigitos(telefone)
  if (d.length === 10 || d.length === 11) d = '55' + d
  if (!/^55\d{10,11}$/.test(d)) return null
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`
}

// ---------------------------------------------------------------------------
// Fechamento mensal: números do mês e pendências antes de fechar.
export function resumoFechamento({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, mes, documentos = [] } = {}) {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
  const antes = somarDias(`${mes}-01`, -1)
  const saldoAbertura = resumoEmpresa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje: antes }).saldo
  const saldoFechamento = resumoEmpresa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje: ultimo }).saldo
  const dre = dreEmpresa({ lancamentos, movimentos, mes })
  const vencidosNoMes = lancamentos.filter(l => emAberto(l) > 0 && l.vencimento && mesDe(l.vencimento) === mes)
  const semCategoria = lancamentos.filter(l => (l.categoria || 'outros') === 'outros' && mesDe(l.situacao === 'previsto' ? l.vencimento : l.data) === mes)
  const docsMes = documentos.filter(d => mesDe(d.competencia) === mes).length
  const pendencias = []
  if (vencidosNoMes.length) pendencias.push({ id: 'abertas', texto: `${vencidosNoMes.length} conta(s) com vencimento no mês ainda em aberto (${reais(vencidosNoMes.reduce((s, l) => s + emAberto(l), 0))}).` })
  if (semCategoria.length) pendencias.push({ id: 'categoria', texto: `${semCategoria.length} lançamento(s) na categoria "Outros". Classificar ajuda o contador.` })
  if (!docsMes) pendencias.push({ id: 'documentos', texto: 'Nenhum documento anexado com competência neste mês.' })
  return {
    mes, saldoAbertura, saldoFechamento, entradas: dre.receitaBruta + dre.resgates,
    saidas: dre.impostos + dre.custos + dre.despesasOperacionais + dre.proLabore + dre.investimentos,
    dre, pendencias, documentos: docsMes, contasEmAberto: vencidosNoMes.length,
  }
}
// Último dia do mês ISO (AAAA-MM) e meses que já terminaram.
export const mesesFechaveis = (hoje = hojeLocal(), quantos = 12) => Array.from({ length: quantos }, (_, i) => { const [a, m] = hoje.split('-').map(Number); const d = new Date(a, m - 2 - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })

// ---------------------------------------------------------------------------
// Saúde financeira da empresa: nota de 0 a 100 com indicadores explicados.
export function saudeEmpresa({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, hoje = hojeLocal() } = {}) {
  const base = { lancamentos, movimentos, saldoInicial, saldoInicialData, hoje }
  const { saldo } = resumoEmpresa(base)
  const em30 = somarDias(hoje, 30)
  const abertos = lancamentos.filter(l => emAberto(l) > 0 && l.vencimento)
  const pagar30 = abertos.filter(l => l.tipo === 'despesa' && l.vencimento <= em30).reduce((s, l) => s + emAberto(l), 0)
  const receber30 = abertos.filter(l => l.tipo === 'receita' && l.vencimento >= hoje && l.vencimento <= em30).reduce((s, l) => s + emAberto(l), 0)
  const atrasadoPagar = abertos.filter(l => l.tipo === 'despesa' && l.vencimento < hoje).reduce((s, l) => s + emAberto(l), 0)
  const carteira = carteiraReceber({ lancamentos, hoje })
  const custo = custoDeVida({ lancamentos, movimentos, hoje, meses: 3 })
  const [a, m] = hoje.split('-').map(Number)
  const mesN = n => { const d = new Date(a, m - 1 - n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
  const tres = [1, 2, 3].map(n => dreEmpresa({ lancamentos, movimentos, mes: mesN(n) }))
  const receita3 = tres.reduce((s, d) => s + d.receitaBruta, 0)
  const resultado3 = tres.reduce((s, d) => s + d.resultado, 0)
  const receitaAnt3 = [4, 5, 6].map(n => dreEmpresa({ lancamentos, movimentos, mes: mesN(n) }).receitaBruta).reduce((s, v) => s + v, 0)

  const ind = []
  const add = (id, nome, valor, texto, pontos, max) => ind.push({ id, nome, valor, texto, pontos: Math.max(0, Math.min(max, Math.round(pontos))), max, nivel: pontos >= max * 0.75 ? 'bom' : pontos >= max * 0.4 ? 'atencao' : 'ruim' })
  const liquidez = pagar30 > 0 ? (Math.max(0, saldo) + receber30) / pagar30 : null
  add('liquidez', 'Contas dos próximos 30 dias', liquidez == null ? 'Sem contas' : `${(Math.floor(liquidez * 10) / 10).toLocaleString('pt-BR')}×`,
    liquidez == null ? 'Não há contas a pagar nos próximos 30 dias.' : liquidez >= 1 ? `Caixa e recebimentos cobrem ${(Math.floor(liquidez * 10) / 10).toLocaleString('pt-BR')} vezes o que vence em 30 dias.` : `Faltam ${reais(pagar30 - Math.max(0, saldo) - receber30)} para cobrir o que vence em 30 dias.`,
    liquidez == null ? 25 : Math.min(25, liquidez * 18), 25)
  const folego = custo.mediaMensal > 0 ? Math.max(0, saldo) / custo.mediaMensal : null
  add('folego', 'Fôlego do caixa', folego == null ? '—' : `${(Math.floor(folego * 10) / 10).toLocaleString('pt-BR')} ${folego >= 2 ? 'meses' : 'mês'}`,
    folego == null ? 'Ainda sem 1 mês completo de despesas para medir.' : `O caixa cobre ${(Math.floor(folego * 10) / 10).toLocaleString('pt-BR')} mês(es) de despesas. O ideal é 3 ou mais.`,
    folego == null ? 12 : Math.min(25, folego / 3 * 25), 25)
  const margem = receita3 > 0 ? resultado3 / receita3 * 100 : null
  add('margem', 'Margem dos últimos 3 meses', margem == null ? '—' : `${pct1(margem).toLocaleString('pt-BR')}%`,
    margem == null ? 'Sem faturamento nos últimos 3 meses fechados.' : margem >= 0 ? `De cada R$ 100 vendidos, sobraram ${reais(Math.round(margem * 100))}.` : `A empresa gastou mais do que vendeu: prejuízo de ${reais(-resultado3)}.`,
    margem == null ? 8 : margem <= 0 ? 0 : Math.min(20, margem / 15 * 20), 20)
  add('inadimplencia', 'Recebimentos atrasados', carteira.total ? `${carteira.inadimplenciaPct.toLocaleString('pt-BR')}%` : '0%',
    carteira.atrasado ? `${reais(carteira.atrasado)} de ${reais(carteira.total)} a receber estão atrasados.` : 'Nenhum cliente em atraso.',
    15 - Math.min(15, carteira.inadimplenciaPct / 30 * 15), 15)
  add('atrasos', 'Contas a pagar atrasadas', atrasadoPagar ? reais(atrasadoPagar) : 'Nenhuma',
    atrasadoPagar ? 'Contas atrasadas geram juros e multa. Priorize-as.' : 'Todas as contas a pagar estão em dia.',
    atrasadoPagar ? Math.max(0, 10 - (pagar30 ? atrasadoPagar / pagar30 * 10 : 10)) : 10, 10)
  const tendencia = receitaAnt3 > 0 ? (receita3 - receitaAnt3) / receitaAnt3 * 100 : null
  add('tendencia', 'Vendas: trimestre x anterior', tendencia == null ? '—' : `${tendencia > 0 ? '+' : ''}${pct1(tendencia).toLocaleString('pt-BR')}%`,
    tendencia == null ? 'Sem histórico suficiente para comparar.' : tendencia >= 0 ? 'As vendas cresceram ou ficaram estáveis.' : 'As vendas caíram em relação ao trimestre anterior.',
    tendencia == null ? 3 : tendencia >= 0 ? 5 : Math.max(0, 5 + tendencia / 10), 5)

  const nota = ind.reduce((s, i) => s + i.pontos, 0)
  const faixa = nota >= 75 ? { id: 'saudavel', rotulo: 'Saudável' } : nota >= 50 ? { id: 'atencao', rotulo: 'Pede atenção' } : { id: 'critica', rotulo: 'Situação crítica' }
  const piores = [...ind].sort((x, y) => x.pontos / x.max - y.pontos / y.max).slice(0, 2).filter(i => i.nivel !== 'bom')
  return { nota, faixa, indicadores: ind, prioridades: piores, semDados: !lancamentos.length }
}

// ---------------------------------------------------------------------------
// Pacote para o contador: planilhas (linhas) de um período.
const brl = c => (cent(c) / 100).toFixed(2).replace('.', ',')
const dt = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '')
const seguro = v => (/^[=+\-@\t\r]/.test(String(v ?? '')) ? "'" + v : v ?? '')
export function pacoteContador({ empresaNome, inicio, fim, lancamentos = [], movimentos = [], contatos = [], documentos = [], saldoInicial = 0, saldoInicialData = null, hoje = hojeLocal() } = {}) {
  const noPeriodo = d => d && d >= inicio && d <= fim
  const porId = new Map(lancamentos.map(l => [l.id, l]))
  const meses = []
  for (let [a, m] = inicio.split('-').map(Number); `${a}-${String(m).padStart(2, '0')}` <= fim.slice(0, 7); m === 12 ? (a++, m = 1) : m++) meses.push(`${a}-${String(m).padStart(2, '0')}`)
  const resumo = [['Empresa', empresaNome], ['Período', `${dt(inicio)} a ${dt(fim)}`], ['Gerado em', dt(hoje)], ['Regime', 'Caixa (valores pagos e recebidos)'], [],
    ['Mês', 'Receita bruta', 'Impostos', 'Custos', 'Despesas operacionais', 'Pró-labore', 'Resultado', 'Aplicações', 'Resgates']]
  for (const mes of meses) { const d = dreEmpresa({ lancamentos, movimentos, mes }); resumo.push([mes.split('-').reverse().join('/'), brl(d.receitaBruta), brl(d.impostos), brl(d.custos), brl(d.despesasOperacionais), brl(d.proLabore), brl(d.resultado), brl(d.investimentos), brl(d.resgates)]) }
  resumo.push([], ['Saldo em caixa no fim do período', brl(resumoEmpresa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje: fim < hoje ? fim : hoje }).saldo)])
  const movimentacoes = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Cliente/Fornecedor', 'Valor', 'Origem']]
  for (const l of lancamentos) if (l.situacao !== 'previsto' && noPeriodo(l.data)) movimentacoes.push([dt(l.data), l.tipo === 'receita' ? 'Entrada' : 'Saída', seguro(rotuloCategoria(l.categoria)), seguro(l.descricao), seguro(l.contraparte), brl(l.valor_centavos), 'Lançamento'])
  for (const m of movimentos) { const l = porId.get(m.lancamento_id); if (l && !m.estornado && noPeriodo(m.data)) movimentacoes.push([dt(m.data), l.tipo === 'receita' ? 'Entrada' : 'Saída', seguro(rotuloCategoria(l.categoria)), seguro(l.descricao), seguro(l.contraparte), brl(m.valor_centavos), l.tipo === 'receita' ? 'Recebimento de conta' : 'Pagamento de conta']) }
  movimentacoes.splice(1, movimentacoes.length - 1, ...movimentacoes.slice(1).sort((x, y) => x[0].split('/').reverse().join('').localeCompare(y[0].split('/').reverse().join(''))))
  const estornos = [['Data do pagamento', 'Descrição', 'Valor', 'Estornado em', 'Motivo']]
  for (const m of movimentos) { const l = porId.get(m.lancamento_id); if (l && m.estornado && (noPeriodo(m.data) || noPeriodo(String(m.estornado_em || '').slice(0, 10)))) estornos.push([dt(m.data), seguro(l.descricao), brl(m.valor_centavos), dt(m.estornado_em), seguro(m.motivo_estorno)]) }
  const abertos = [['Vencimento', 'Tipo', 'Descrição', 'Cliente/Fornecedor', 'Valor', 'Pago/recebido', 'Em aberto', 'Status']]
  for (const l of lancamentos.filter(x => emAberto(x) > 0).sort((x, y) => String(x.vencimento).localeCompare(String(y.vencimento)))) abertos.push([dt(l.vencimento), l.tipo === 'receita' ? 'A receber' : 'A pagar', seguro(l.descricao), seguro(l.contraparte), brl(l.valor_centavos), brl(realizado(l)), brl(emAberto(l)), ROTULO_STATUS[statusLancamento(l, hoje)]])
  const cadastro = [['Nome', 'Tipo', 'CPF/CNPJ', 'E-mail', 'Telefone']]
  for (const c of contatos) cadastro.push([seguro(c.nome), TIPOS_CONTATO[c.tipo] || c.tipo, formatarDocumento(c.documento), seguro(c.email), c.telefone || ''])
  const docs = [['Competência', 'Categoria', 'Nome', 'Arquivo', 'Enviado em']]
  for (const d of documentos.filter(x => !x.competencia || noPeriodo(x.competencia) || mesDe(x.competencia) >= inicio.slice(0, 7) && mesDe(x.competencia) <= fim.slice(0, 7))) docs.push([d.competencia ? d.competencia.slice(0, 7).split('-').reverse().join('/') : '', d.categoria, seguro(d.nome), seguro(String(d.caminho).split('/').pop()), dt(d.criado_em)])
  return { 'Resumo': resumo, 'Movimentações': movimentacoes, 'Estornos': estornos, 'Contas em aberto': abertos, 'Clientes e fornecedores': cadastro, 'Documentos': docs }
}
export function csvDaPlanilha(linhas = []) {
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  return '\uFEFF' + linhas.map(l => l.map(esc).join(';')).join('\r\n')
}

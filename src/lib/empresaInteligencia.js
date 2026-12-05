// Almeida Empresas — regras puras da Home empresarial (sem React nem Supabase).
// Valores em centavos, datas ISO AAAA-MM-DD. Usa o mesmo motor de caixa de
// empresaFinanceiro.js e as mesmas regras de dias e reserva da Home pessoal
// (via financasCompartilhadas.js), sem alterar nenhuma delas.
import { resumoEmpresa, emAberto, eventosRealizados, hojeLocal, rotuloCategoria, statusLancamento, realizado, ROTULO_STATUS, filtrarLancamentos } from './empresaFinanceiro.js'
import { horizonteCompartilhado, limiteHojeCompartilhado, custoDeVida } from './financasCompartilhadas.js'

export const RESERVA_PADRAO = 20
const num = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0)
const mesDe = iso => String(iso || '').slice(0, 7)
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function somarDias(dataIso, n) { const [a, m, d] = dataIso.split('-').map(Number); return iso(new Date(a, m - 1, d + n, 12)) }
export const dataCurta = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—')
const reais = c => (num(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

// ---------------------------------------------------------------------------
// Demonstrativo de resultados (regime de caixa).
// Resgate de investimento é dinheiro da própria empresa voltando: não é
// faturamento. Aplicação também fica fora do resultado.
export const GRUPOS = { impostos: ['impostos'], custos: ['fornecedores', 'operacionais'], proLabore: ['pro_labore'], investimentos: ['investimentos'] }
export function dreEmpresa({ lancamentos = [], movimentos = [], mes } = {}) {
  const ev = eventosRealizados(lancamentos, movimentos).filter(e => mesDe(e.data) === mes)
  const soma = f => ev.reduce((s, e) => s + (f(e) ? e.valor : 0), 0)
  const em = g => e => GRUPOS[g].includes(e.categoria)
  const receitaBruta = soma(e => e.tipo === 'receita' && !em('investimentos')(e))
  const resgates = soma(e => e.tipo === 'receita' && em('investimentos')(e))
  const impostos = soma(e => e.tipo === 'despesa' && em('impostos')(e))
  const custos = soma(e => e.tipo === 'despesa' && em('custos')(e))
  const proLabore = soma(e => e.tipo === 'despesa' && em('proLabore')(e))
  const investimentos = soma(e => e.tipo === 'despesa' && em('investimentos')(e))
  const despesasOperacionais = soma(e => e.tipo === 'despesa') - impostos - custos - proLabore - investimentos
  const receitaLiquida = receitaBruta - impostos
  const lucroBruto = receitaLiquida - custos
  const resultado = lucroBruto - despesasOperacionais - proLabore
  const margemLiquida = receitaBruta > 0 ? Math.round((resultado / receitaBruta) * 1000) / 10 : null
  return { mes, receitaBruta, resgates, impostos, receitaLiquida, custos, lucroBruto, despesasOperacionais, proLabore, investimentos, resultado, margemLiquida }
}

// "Pode gastar hoje": mesma conta da Home pessoal e do Almeida Família.
// (saldo − contas a pagar até a próxima entrada − reserva) ÷ dias até lá.
export function limiteEmpresaHoje({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, reservaPct = RESERVA_PADRAO, hoje = hojeLocal() } = {}) {
  return limiteHojeCompartilhado({ lancamentos, movimentos, saldoInicial, saldoInicialData, reservaPct, hoje })
}

// Faturamento do mês até hoje x mesmo intervalo do mês anterior.
export function faturamentoComparado({ lancamentos = [], movimentos = [], hoje = hojeLocal() } = {}) {
  const [a, m, d] = hoje.split('-').map(Number)
  const ini = `${hoje.slice(0, 7)}-01`
  const ant = new Date(a, m - 2, 1, 12)
  const ultimoAnt = new Date(a, m - 1, 0).getDate()
  const iniAnt = iso(ant), fimAnt = iso(new Date(a, m - 2, Math.min(d, ultimoAnt), 12))
  const ev = eventosRealizados(lancamentos, movimentos).filter(e => e.tipo === 'receita' && e.categoria !== 'investimentos')
  const atual = ev.filter(e => e.data >= ini && e.data <= hoje).reduce((s, e) => s + e.valor, 0)
  const anterior = ev.filter(e => e.data >= iniAnt && e.data <= fimAnt).reduce((s, e) => s + e.valor, 0)
  return { atual, anterior, variacao: anterior > 0 ? Math.round(((atual - anterior) / anterior) * 1000) / 10 : null }
}

// Primeiro dia (de hoje em diante) em que o saldo projetado fica negativo.
export function primeiroDiaNegativo(horizonte = [], hoje = hojeLocal()) {
  for (const mes of horizonte) for (const d of mes.dias) {
    const k = `${mes.ano}-${String(mes.mes).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}`
    if (k >= hoje && d.saldo < 0) return { data: k, saldoCentavos: Math.round(d.saldo * 100) }
  }
  return null
}

// Contas em aberto que vencem entre duas datas (atrasadas ficam de fora).
export function abertosEntre(lancamentos = [], inicio, fim, tipo) {
  return lancamentos.filter(l => emAberto(l) > 0 && l.vencimento && l.vencimento >= inicio && l.vencimento <= fim && (!tipo || l.tipo === tipo))
}
const total = lista => lista.reduce((s, l) => s + emAberto(l), 0)

// ---------------------------------------------------------------------------
// Cards inteligentes: avisos curtos, em linguagem simples, com uma ação.
// nivel: critico | atencao | info | positivo. Ordenados por urgência.
export const ORDEM_NIVEL = { critico: 0, atencao: 1, info: 2, positivo: 3 }
export function alertasEmpresa({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, reservaPct = RESERVA_PADRAO, metas = [], hoje = hojeLocal() } = {}) {
  const base = { lancamentos, movimentos, saldoInicial, saldoInicialData, hoje }
  const lista = []
  const abertos = lancamentos.filter(l => emAberto(l) > 0)
  const atrasadasPagar = abertos.filter(l => l.tipo === 'despesa' && statusLancamento(l, hoje) === 'atrasado')
  const atrasadasReceber = abertos.filter(l => l.tipo === 'receita' && statusLancamento(l, hoje) === 'atrasado')
  const { saldo } = resumoEmpresa(base)

  if (atrasadasPagar.length) lista.push({ id: 'pagar-atrasadas', nivel: 'critico', titulo: `${plural(atrasadasPagar.length, 'conta a pagar atrasada', 'contas a pagar atrasadas')}`, texto: `Somam ${reais(total(atrasadasPagar))}. Pague ou renegocie para evitar juros e multa.`, acao: { rotulo: 'Ver contas', status: 'atrasado', tipo: 'despesa' } })
  if (atrasadasReceber.length) {
    const quem = [...new Set(atrasadasReceber.map(l => l.contraparte).filter(Boolean))]
    lista.push({ id: 'receber-atrasadas', nivel: 'atencao', titulo: `${plural(atrasadasReceber.length, 'recebimento atrasado', 'recebimentos atrasados')}`, texto: `${reais(total(atrasadasReceber))} para receber${quem.length ? ` de ${quem.slice(0, 2).join(' e ')}${quem.length > 2 ? ' e outros' : ''}` : ''}. Vale cobrar hoje.`, acao: { rotulo: 'Ver quem deve', status: 'atrasado', tipo: 'receita' } })
  }
  const neg = primeiroDiaNegativo(horizonteCompartilhado({ ...base, meses: 3 }), hoje)
  if (neg) lista.push({ id: 'caixa-negativo', nivel: 'critico', titulo: neg.data === hoje ? 'O caixa não cobre as contas de hoje' : `O caixa fica negativo em ${dataCurta(neg.data)}`, texto: `Faltam ${reais(-neg.saldoCentavos)} nesse dia. Antecipe recebimentos, negocie prazos ou adie pagamentos.`, acao: { rotulo: 'Ver calendário', secao: 'calendario' } })

  const hojePagar = abertosEntre(lancamentos, hoje, hoje, 'despesa')
  if (hojePagar.length) lista.push({ id: 'vence-hoje', nivel: 'atencao', titulo: `${plural(hojePagar.length, 'conta vence', 'contas vencem')} hoje`, texto: `${reais(total(hojePagar))}: ${hojePagar.slice(0, 2).map(l => l.descricao).join(', ')}${hojePagar.length > 2 ? '…' : ''}.`, acao: { rotulo: 'Pagar agora', status: 'pendente', tipo: 'despesa' } })

  const fimSemana = somarDias(hoje, 7)
  const pagarSemana = abertosEntre(lancamentos, somarDias(hoje, 1), fimSemana, 'despesa')
  const receberSemana = abertosEntre(lancamentos, hoje, fimSemana, 'receita')
  if (!neg && (pagarSemana.length || receberSemana.length)) lista.push({ id: 'semana', nivel: 'info', titulo: 'Próximos 7 dias', texto: `Pagar ${reais(total(pagarSemana))} (${plural(pagarSemana.length, 'conta', 'contas')}) e receber ${reais(total(receberSemana))} (${plural(receberSemana.length, 'conta', 'contas')}).`, acao: { rotulo: 'Ver contas', status: 'pendente' } })

  // Fôlego do caixa: quantos meses de despesas o saldo cobre (média dos 3 meses fechados).
  const custo = custoDeVida({ lancamentos, movimentos, hoje, meses: 3 })
  if (custo.mediaMensal > 0 && saldo >= 0) {
    const meses = saldo / custo.mediaMensal
    const txt = meses < 1 ? `${Math.max(0, Math.round(meses * 30))} dias` : `${(Math.floor(meses * 10) / 10).toLocaleString('pt-BR')} ${meses < 2 ? 'mês' : 'meses'}`
    if (meses < 1) lista.push({ id: 'folego', nivel: 'atencao', titulo: `O caixa cobre só ${txt} de despesas`, texto: `A empresa gasta em média ${reais(custo.mediaMensal)} por mês. O ideal é ter pelo menos 3 meses guardados.`, acao: { rotulo: 'Ver fluxo de caixa', secao: 'fluxo' } })
    else lista.push({ id: 'folego', nivel: meses >= 3 ? 'positivo' : 'info', titulo: `O caixa cobre ${txt} de despesas`, texto: `Média de ${reais(custo.mediaMensal)} por mês nos últimos meses.${meses >= 3 ? ' Boa reserva.' : ' O ideal é chegar a 3 meses.'}`, acao: { rotulo: 'Ver fluxo de caixa', secao: 'fluxo' } })
  }

  const fat = faturamentoComparado(base)
  const diaDoMes = Number(hoje.slice(8, 10))
  if (fat.variacao != null && diaDoMes >= 5) {
    if (fat.variacao <= -20) lista.push({ id: 'faturamento', nivel: 'atencao', titulo: `Vendas ${Math.abs(fat.variacao).toLocaleString('pt-BR')}% menores que no mês passado`, texto: `${reais(fat.atual)} até hoje, contra ${reais(fat.anterior)} no mesmo período do mês anterior.`, acao: { rotulo: 'Ver resultados', secao: 'dre' } })
    else if (fat.variacao >= 20) lista.push({ id: 'faturamento', nivel: 'positivo', titulo: `Vendas ${fat.variacao.toLocaleString('pt-BR')}% maiores que no mês passado`, texto: `${reais(fat.atual)} até hoje, contra ${reais(fat.anterior)} no mesmo período do mês anterior.`, acao: { rotulo: 'Ver resultados', secao: 'dre' } })
  }

  const dre = dreEmpresa({ lancamentos, movimentos, mes: mesDe(hoje) })
  if (dre.resultado < 0 && (dre.receitaBruta > 0 || dre.custos + dre.despesasOperacionais > 0)) lista.push({ id: 'resultado', nivel: 'atencao', titulo: 'O mês está no prejuízo', texto: `As saídas superam as entradas em ${reais(-dre.resultado)} até agora.`, acao: { rotulo: 'Ver resultados', secao: 'dre' } })

  // Maior gasto do mês (só quando há mais de uma categoria).
  const porCat = new Map()
  for (const e of eventosRealizados(lancamentos, movimentos)) if (e.tipo === 'despesa' && mesDe(e.data) === mesDe(hoje) && e.categoria !== 'investimentos') porCat.set(e.categoria, (porCat.get(e.categoria) || 0) + e.valor)
  const somaCat = [...porCat.values()].reduce((s, v) => s + v, 0)
  const [topCat, topVal] = [...porCat.entries()].sort((x, y) => y[1] - x[1])[0] || []
  if (porCat.size >= 2 && topVal / somaCat >= 0.5) lista.push({ id: 'concentracao', nivel: 'info', titulo: `${rotuloCategoria(topCat)}: ${Math.round(topVal / somaCat * 100)}% das saídas do mês`, texto: `${reais(topVal)} de ${reais(somaCat)}. Vale revisar se dá para negociar.`, acao: { rotulo: 'Ver resultados', secao: 'dre' } })

  for (const m of metas.filter(x => x.tipo === 'faturamento' && x.valor_alvo_centavos > 0).slice(0, 1)) {
    const falta = m.valor_alvo_centavos - dre.receitaBruta
    lista.push(falta <= 0
      ? { id: 'meta-' + m.id, nivel: 'positivo', titulo: `Meta "${m.nome}" batida`, texto: `Faturamento de ${reais(dre.receitaBruta)} neste mês.`, acao: { rotulo: 'Ver metas', secao: 'metas' } }
      : { id: 'meta-' + m.id, nivel: 'info', titulo: `Faltam ${reais(falta)} para a meta "${m.nome}"`, texto: `${Math.min(99, Math.floor(dre.receitaBruta / m.valor_alvo_centavos * 100))}% do faturamento do mês já entrou.`, acao: { rotulo: 'Ver metas', secao: 'metas' } })
  }

  if (!lista.some(a => a.nivel === 'critico' || a.nivel === 'atencao') && lancamentos.length) {
    const lim = limiteEmpresaHoje({ ...base, reservaPct })
    lista.push({ id: 'em-dia', nivel: 'positivo', titulo: 'Contas em dia', texto: lim.dataProximaReceita ? `Nada atrasado. A próxima entrada prevista é em ${dataCurta(lim.dataProximaReceita)}.` : 'Nada atrasado e o caixa cobre as contas cadastradas.', acao: null })
  }
  return lista.sort((x, y) => ORDEM_NIVEL[x.nivel] - ORDEM_NIVEL[y.nivel])
}

// ---------------------------------------------------------------------------
// Primeiros passos da empresa (some quando tudo estiver feito).
export function configuracaoEmpresa({ config = {}, lancamentos = [] } = {}) {
  const etapas = [
    { id: 'saldo', titulo: 'Informar quanto a empresa tem em caixa hoje', feito: !!config.data, admin: true },
    { id: 'receita', titulo: 'Registrar uma venda ou recebimento', feito: lancamentos.some(l => l.tipo === 'receita') },
    { id: 'despesa', titulo: 'Registrar uma despesa', feito: lancamentos.some(l => l.tipo === 'despesa') },
    { id: 'conta', titulo: 'Cadastrar uma conta a pagar ou receber', feito: lancamentos.some(l => l.situacao === 'previsto') },
  ]
  const concluidas = etapas.filter(e => e.feito).length
  return { etapas, concluidas, total: etapas.length, completo: concluidas === etapas.length }
}

// ---------------------------------------------------------------------------
// Séries: conta recorrente (mesmo valor todo mês) ou parcelamento (valor
// dividido, centavos sem perda). Vencimento no mesmo dia de cada mês, ajustado
// para o último dia em meses curtos.
export function gerarSerie({ tipo, descricao, valorCentavos, primeiroVencimento, vezes, modo = 'repetir', categoria, contraparte = null, serieId, dataEmissao } = {}) {
  const n = Math.floor(Number(vezes))
  if (!(n >= 2 && n <= 60)) throw new Error('Escolha de 2 a 60 vezes.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(primeiroVencimento || ''))) throw new Error('Informe o primeiro vencimento.')
  const valor = num(valorCentavos)
  const base = modo === 'parcelar' ? Math.floor(valor / n) : valor
  const resto = modo === 'parcelar' ? valor - base * n : 0
  if (base < 1) throw new Error('O valor de cada parcela precisa ser de pelo menos R$ 0,01.')
  const [a, m, d] = primeiroVencimento.split('-').map(Number)
  const nome = String(descricao || '').trim().slice(0, 150)
  return Array.from({ length: n }, (_, i) => {
    const ultimo = new Date(a, m - 1 + i + 1, 0).getDate()
    const venc = iso(new Date(a, m - 1 + i, Math.min(d, ultimo), 12))
    return { tipo, situacao: 'previsto', descricao: `${nome} (${i + 1}/${n})`, valor_centavos: base + (i === 0 ? resto : 0), data: dataEmissao || primeiroVencimento, vencimento: venc, categoria, contraparte: contraparte || null, serie_id: serieId, parcela: i + 1, parcelas: n }
  })
}

// Pesquisa também pelo cliente ou fornecedor.
const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export function filtrarEmpresa(lista = [], filtro = {}) {
  const termo = normalizar(filtro.busca).trim()
  const semBusca = filtrarLancamentos(lista, { ...filtro, busca: '' })
  return termo ? semBusca.filter(l => normalizar(`${l.descricao} ${rotuloCategoria(l.categoria)} ${l.contraparte || ''}`).includes(termo)) : semBusca
}

// CSV com cliente/fornecedor e parcela.
const reaisCsv = c => (num(c) / 100).toFixed(2).replace('.', ',')
const seguro = v => (/^[=+\-@\t\r]/.test(String(v)) ? "'" + v : v)
export function gerarCSVEmpresa(lista = [], hoje = hojeLocal()) {
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const linhas = [['Data', 'Vencimento', 'Tipo', 'Situação', 'Categoria', 'Descrição', 'Cliente/Fornecedor', 'Parcela', 'Valor', 'Realizado', 'Em aberto', 'Status']]
  for (const l of lista) linhas.push([l.data, l.vencimento || '', l.tipo === 'receita' ? 'Receita' : 'Despesa', l.situacao === 'previsto' ? (l.tipo === 'receita' ? 'Conta a receber' : 'Conta a pagar') : 'Realizado', seguro(rotuloCategoria(l.categoria)), seguro(l.descricao), seguro(l.contraparte || ''), l.parcelas ? `${l.parcela}/${l.parcelas}` : '', reaisCsv(l.valor_centavos), reaisCsv(realizado(l)), reaisCsv(emAberto(l)), ROTULO_STATUS[statusLancamento(l, hoje)]])
  return '\uFEFF' + linhas.map(c => c.map(esc).join(';')).join('\r\n')
}

// Texto da receita que vai para o Almeida Pessoal quando o pró-labore é pago.
export function receitaProLabore({ empresaNome, valorCentavos, data }) {
  return { descricao: `Pró-labore • ${String(empresaNome || 'Empresa').slice(0, 60)}`, valor: num(valorCentavos) / 100, data, categoria: 'Salário', recorrente: false, frequencia: 'nao_repete' }
}

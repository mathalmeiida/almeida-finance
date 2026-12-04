// Almeida Empresas — regras puras do financeiro empresarial (sem React nem Supabase).
// Valores em centavos (inteiros). Datas ISO AAAA-MM-DD.
export const CATEGORIAS_EMPRESA = [
  { id: 'vendas', nome: 'Vendas', tipo: 'receita' },
  { id: 'servicos', nome: 'Prestação de serviços', tipo: 'receita' },
  { id: 'fornecedores', nome: 'Fornecedores', tipo: 'despesa' },
  { id: 'folha', nome: 'Folha de pagamento', tipo: 'despesa' },
  { id: 'impostos', nome: 'Impostos', tipo: 'despesa' },
  { id: 'marketing', nome: 'Marketing', tipo: 'despesa' },
  { id: 'aluguel', nome: 'Aluguel', tipo: 'despesa' },
  { id: 'operacionais', nome: 'Custos operacionais', tipo: 'despesa' },
  { id: 'pro_labore', nome: 'Pró-labore', tipo: 'despesa' },
  { id: 'cartao', nome: 'Fatura de cartão empresarial', tipo: 'despesa' },
  { id: 'investimentos', nome: 'Investimentos', tipo: 'ambos' },
  { id: 'outros', nome: 'Outros', tipo: 'ambos' },
]
// Categorias do Almeida Família (mesmo motor de lançamentos).
export const CATEGORIAS_FAMILIA = [
  { id: 'salario', nome: 'Salário', tipo: 'receita' },
  { id: 'renda_extra', nome: 'Renda extra', tipo: 'receita' },
  { id: 'contribuicao', nome: 'Contribuição de integrante', tipo: 'receita' },
  { id: 'moradia', nome: 'Moradia', tipo: 'despesa' },
  { id: 'mercado', nome: 'Mercado', tipo: 'despesa' },
  { id: 'contas_casa', nome: 'Contas da casa', tipo: 'despesa' },
  { id: 'transporte', nome: 'Transporte', tipo: 'despesa' },
  { id: 'saude', nome: 'Saúde', tipo: 'despesa' },
  { id: 'educacao', nome: 'Educação', tipo: 'despesa' },
  { id: 'lazer', nome: 'Lazer', tipo: 'despesa' },
  { id: 'cartao', nome: 'Fatura de cartão', tipo: 'despesa' },
  { id: 'parcelamento', nome: 'Parcelamento', tipo: 'despesa' },
  { id: 'investimentos', nome: 'Investimentos', tipo: 'ambos' },
  { id: 'outros', nome: 'Outros', tipo: 'ambos' },
]
const PADRAO = new Map([...CATEGORIAS_EMPRESA, ...CATEGORIAS_FAMILIA].map(c => [c.id, c.nome]))
export function rotuloCategoria(id) { return PADRAO.get(id) || String(id || 'Outros') }
export function categoriasDisponiveis(tipo, personalizadas = []) {
  const serve = c => !tipo || c.tipo === 'ambos' || c.tipo === tipo
  return [...CATEGORIAS_EMPRESA.filter(serve), ...personalizadas.filter(serve).map(c => ({ id: c.nome, nome: c.nome, tipo: c.tipo, uid: c.id }))]
}

export const hojeLocal = () => new Date().toLocaleDateString('sv-SE')
const mesDe = iso => String(iso || '').slice(0, 7)
const num = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0)
const dataRef = l => (l.situacao === 'previsto' && l.vencimento ? l.vencimento : l.data)

export function realizado(l) { return l?.situacao === 'previsto' ? Math.min(num(l.valor_realizado_centavos), num(l.valor_centavos)) : num(l?.valor_centavos) }
export function emAberto(l) { return l?.situacao === 'previsto' ? Math.max(0, num(l.valor_centavos) - realizado(l)) : 0 }
export function statusLancamento(l, hoje = hojeLocal()) {
  if (l.situacao !== 'previsto' || emAberto(l) === 0) return l.tipo === 'receita' ? 'recebido' : 'pago'
  return l.vencimento && l.vencimento < hoje ? 'atrasado' : 'pendente'
}
export const ROTULO_STATUS = { pendente: 'Pendente', atrasado: 'Atrasado', pago: 'Pago', recebido: 'Recebido' }

// Lançamentos realizados contam na própria data; contas a pagar e receber contam
// pelos pagamentos parciais, na data de cada pagamento. Nenhum valor entra duas vezes.
export function eventosRealizados(lancamentos = [], movimentos = []) {
  const porId = new Map(lancamentos.map(l => [l.id, l]))
  const ev = lancamentos.filter(l => l.situacao !== 'previsto').map(l => ({ tipo: l.tipo, categoria: l.categoria || 'outros', valor: num(l.valor_centavos), data: l.data }))
  for (const m of movimentos) {
    const l = porId.get(m.lancamento_id)
    if (l && l.situacao === 'previsto' && !m.estornado) ev.push({ tipo: l.tipo, categoria: l.categoria || 'outros', valor: num(m.valor_centavos), data: m.data })
  }
  return ev
}
const somar = (ev, f) => ev.reduce((a, e) => a + (f(e) ? e.valor : 0), 0)

export function resumoEmpresa({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, hoje = hojeLocal() } = {}) {
  const ev = eventosRealizados(lancamentos, movimentos)
  const conta = e => e.data <= hoje && (!saldoInicialData || e.data >= saldoInicialData)
  const saldo = num(saldoInicial) + somar(ev, e => conta(e) && e.tipo === 'receita') - somar(ev, e => conta(e) && e.tipo === 'despesa')
  const mes = mesDe(hoje)
  const faturamento = somar(ev, e => mesDe(e.data) === mes && e.tipo === 'receita')
  const despesasMes = somar(ev, e => mesDe(e.data) === mes && e.tipo === 'despesa')
  const abertos = lancamentos.filter(l => emAberto(l) > 0)
  const aReceber = abertos.filter(l => l.tipo === 'receita').reduce((a, l) => a + emAberto(l), 0)
  const aPagar = abertos.filter(l => l.tipo === 'despesa').reduce((a, l) => a + emAberto(l), 0)
  const atrasados = abertos.filter(l => statusLancamento(l, hoje) === 'atrasado').length
  const proximos = [...abertos].sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).slice(0, 5)
  return { saldo, faturamento, despesasMes, resultado: faturamento - despesasMes, aReceber, aPagar, atrasados, proximos }
}

// Mês atual e seguintes. Contas atrasadas entram no mês atual.
export function fluxoCaixa({ lancamentos = [], movimentos = [], saldoInicial = 0, saldoInicialData = null, hoje = hojeLocal(), meses = 12 } = {}) {
  let saldo = resumoEmpresa({ lancamentos, movimentos, saldoInicial, saldoInicialData, hoje }).saldo
  const ev = eventosRealizados(lancamentos, movimentos)
  const [ano, mes] = hoje.split('-').map(Number)
  const lista = []
  for (let i = 0; i < meses; i++) {
    const d = new Date(ano, mes - 1 + i, 1)
    const chave = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
    const noMes = e => mesDe(e.data) === chave
    const abertos = lancamentos.filter(l => emAberto(l) > 0 && (i === 0 ? mesDe(l.vencimento) <= chave : mesDe(l.vencimento) === chave))
    const entradasPrevistas = abertos.filter(l => l.tipo === 'receita').reduce((s, l) => s + emAberto(l), 0)
    const saidasPrevistas = abertos.filter(l => l.tipo === 'despesa').reduce((s, l) => s + emAberto(l), 0)
    const futuro = (e, t) => noMes(e) && e.data > hoje && e.tipo === t
    saldo += entradasPrevistas - saidasPrevistas + somar(ev, e => futuro(e, 'receita')) - somar(ev, e => futuro(e, 'despesa'))
    lista.push({ mes: chave, entradasRealizadas: somar(ev, e => noMes(e) && e.tipo === 'receita'), saidasRealizadas: somar(ev, e => noMes(e) && e.tipo === 'despesa'), entradasPrevistas, saidasPrevistas, saldoProjetado: saldo })
  }
  return lista
}

export function porCategoria({ lancamentos = [], movimentos = [], inicio, fim } = {}) {
  const mapa = new Map()
  for (const e of eventosRealizados(lancamentos, movimentos)) {
    if ((inicio && e.data < inicio) || (fim && e.data > fim)) continue
    const k = e.tipo + '|' + e.categoria
    const atual = mapa.get(k) || { tipo: e.tipo, categoria: e.categoria, nome: rotuloCategoria(e.categoria), total: 0 }
    atual.total += e.valor
    mapa.set(k, atual)
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total)
}
export function resumoMensal({ lancamentos = [], movimentos = [], mes }) {
  const ev = eventosRealizados(lancamentos, movimentos).filter(e => mesDe(e.data) === mes)
  const receitas = somar(ev, e => e.tipo === 'receita'), despesas = somar(ev, e => e.tipo === 'despesa')
  return { mes, receitas, despesas, resultado: receitas - despesas }
}
export function mesAnterior(mes) { const [a, m] = mes.split('-').map(Number); const d = new Date(a, m - 2, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') }
export function variacao(atual, anterior) { return anterior === 0 ? null : Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10 }

const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export function filtrarLancamentos(lista = [], { tipo = '', categoria = '', inicio = '', fim = '', busca = '', status = '', hoje = hojeLocal() } = {}) {
  const termo = normalizar(busca).trim()
  return lista.filter(l => (!tipo || l.tipo === tipo) && (!categoria || l.categoria === categoria)
    && (!inicio || dataRef(l) >= inicio) && (!fim || dataRef(l) <= fim)
    && (!status || statusLancamento(l, hoje) === status)
    && (!termo || normalizar(l.descricao + ' ' + rotuloCategoria(l.categoria)).includes(termo)))
}

const reais = c => (num(c) / 100).toFixed(2).replace('.', ',')
// Evita fórmulas ao abrir o CSV em planilhas.
const seguro = v => (/^[=+\-@]/.test(String(v)) ? "'" + v : v)
export function gerarCSV(lista = [], hoje = hojeLocal()) {
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const linhas = [['Data', 'Vencimento', 'Tipo', 'Situação', 'Categoria', 'Descrição', 'Valor', 'Realizado', 'Em aberto', 'Status']]
  for (const l of lista) linhas.push([l.data, l.vencimento || '', l.tipo === 'receita' ? 'Receita' : 'Despesa', l.situacao === 'previsto' ? (l.tipo === 'receita' ? 'Conta a receber' : 'Conta a pagar') : 'Realizado', seguro(rotuloCategoria(l.categoria)), seguro(l.descricao), reais(l.valor_centavos), reais(realizado(l)), reais(emAberto(l)), ROTULO_STATUS[statusLancamento(l, hoje)]])
  return '\uFEFF' + linhas.map(c => c.map(esc).join(';')).join('\r\n')
}

export const centavosDe = v => Math.round(Number(v) * 100)
const ISO = /^\d{4}-\d{2}-\d{2}$/
export function validarLancamento({ tipo, descricao, valor, data, situacao, vencimento, categoria } = {}) {
  if (!['receita', 'despesa'].includes(tipo)) return 'Tipo inválido.'
  const d = String(descricao || '').trim()
  if (!d || d.length > 160) return 'Informe uma descrição de até 160 caracteres.'
  const c = centavosDe(valor)
  if (!Number.isSafeInteger(c) || c < 1 || c > 2147483647) return 'Informe um valor válido.'
  if (!ISO.test(String(data || ''))) return 'Informe a data.'
  if (situacao === 'previsto' && !ISO.test(String(vencimento || ''))) return 'Informe o vencimento.'
  if (!String(categoria || '').trim()) return 'Escolha a categoria.'
  return null
}

// Pagamento estornado não conta; conta com pagamento ativo não pode ser excluída.
export function pagamentosAtivos(l, movimentos = []) { return movimentos.filter(m => m.lancamento_id === l.id && !m.estornado) }
export function podeExcluirLancamento(l, movimentos = []) { return pagamentosAtivos(l, movimentos).length === 0 && !(l.situacao === 'previsto' && num(l.valor_realizado_centavos) > 0) }

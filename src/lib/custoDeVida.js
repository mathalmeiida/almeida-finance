// Custo de Vida: cálculo puro, sem React nem banco de dados.
// Recebe as listas já carregadas pelos hooks e devolve o custo de um mês.
// Datas no formato ISO local 'YYYY-MM-DD'. Meses de 1 a 12.
// Todos os valores são somados em centavos inteiros para evitar erro de
// arredondamento.

import { frequenciaDaDespesa, valorDespesaRecorrenteNoMes } from './recorrenciaDespesa.js'
import { frequenciaDaReceita, valorReceitaRecorrenteNoMes } from './recorrenciaReceita.js'
import { valorParcelaNoMes } from './parcelamentoMes.js'
import {
  linhasFaturaCompleta,
  totalFaturaComOverride,
  faturaInformadaNoMes,
  valorFaturaPendente
} from './faturaCartao.js'

export const CATEGORIAS_CUSTO = [
  { id: 'moradia', nome: 'Moradia', icone: '🏠' },
  { id: 'condominio', nome: 'Condomínio e IPTU', icone: '🏢' },
  { id: 'utilidades', nome: 'Água, energia e gás', icone: '💡' },
  { id: 'alimentacao', nome: 'Alimentação', icone: '🍽️' },
  { id: 'transporte', nome: 'Transporte', icone: '🚗' },
  { id: 'saude', nome: 'Saúde', icone: '🏥' },
  { id: 'internet', nome: 'Internet e telefone', icone: '📱' },
  { id: 'assinaturas', nome: 'Assinaturas e streaming', icone: '📺' },
  { id: 'educacao', nome: 'Educação', icone: '📚' },
  { id: 'seguros', nome: 'Seguros', icone: '🛡️' },
  { id: 'dividas', nome: 'Dívidas e empréstimos', icone: '💳' },
  { id: 'lazer', nome: 'Lazer e entretenimento', icone: '🎮' },
  { id: 'outros', nome: 'Outros', icone: '📦' }
]

// Categorias que compõem o custo essencial. As demais (assinaturas, lazer,
// outros) são tratadas como não essenciais.
export const IDS_ESSENCIAIS = new Set([
  'moradia', 'condominio', 'utilidades', 'alimentacao', 'transporte',
  'saude', 'internet', 'educacao', 'seguros', 'dividas'
])

function normalizar(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function lista(valor) {
  return Array.isArray(valor) ? valor : []
}

export function centavos(valor) {
  const numero = Number(valor)
  return Number.isFinite(numero) ? Math.round(numero * 100) : 0
}

function categoriaNome(item) {
  return (
    item?.categorias?.nome ||
    item?.categoria?.nome ||
    (typeof item?.categoria === 'string' ? item.categoria : '') ||
    'Sem categoria'
  )
}

function possui(texto, palavras) {
  const limpo = normalizar(texto).replace(/[^a-z0-9]+/g, ' ')
  return palavras.some(palavra =>
    (` ${limpo} `).includes(` ${normalizar(palavra)} `)
  )
}

export function mapearCategoria(nomeCategoria, descricao = '') {
  const texto = normalizar(descricao)
  const categoria = normalizar(nomeCategoria)

  // A descrição específica tem prioridade.
  // Evita classificar celular como aluguel.
  if (possui(texto, ['internet', 'celular', 'telefonia', 'telefone', 'banda larga'])) return 'internet'
  if (possui(texto, [
    'netflix', 'spotify', 'disney', 'hbo', 'youcine', 'streaming',
    'amazon prime', 'youtube premium', 'apple music', 'icloud', 'tv', 'assinatura'
  ])) return 'assinaturas'
  if (possui(texto, [
    'gasolina', 'combustivel', 'etanol', 'diesel', 'uber', 'taxi',
    'estacionamento', 'onibus', 'metro'
  ])) return 'transporte'
  if (possui(texto, ['emprestimo', 'divida', 'consorcio'])) return 'dividas'
  if (possui(texto, ['seguro', 'seguros'])) return 'seguros'
  if (possui(texto, ['aluguel', 'prestacao do imovel', 'financiamento imobiliario'])) return 'moradia'
  if (possui(texto, ['condominio', 'iptu'])) return 'condominio'
  if (possui(texto, ['agua', 'energia', 'luz', 'gas', 'eletricidade'])) return 'utilidades'
  if (possui(texto, ['mercado', 'supermercado', 'alimentacao', 'restaurante', 'lanche', 'padaria'])) return 'alimentacao'
  if (possui(texto, ['farmacia', 'medico', 'remedio', 'plano de saude', 'consulta', 'exame', 'dentista'])) return 'saude'

  // Classificação pela categoria cadastrada.
  if (/internet|telefon|celular/.test(categoria)) return 'internet'
  if (/assinatura|streaming/.test(categoria)) return 'assinaturas'
  if (/emprestimo|divida|consorcio|financiamento/.test(categoria)) return 'dividas'
  if (/seguro/.test(categoria)) return 'seguros'
  if (/condominio|iptu/.test(categoria)) return 'condominio'
  if (/agua|energia|eletricidade|gas|luz/.test(categoria)) return 'utilidades'
  if (/moradia|aluguel|habitacao/.test(categoria)) return 'moradia'
  if (/alimenta|mercado|comida|restaurante/.test(categoria)) return 'alimentacao'
  if (/transporte|combustivel|gasolina/.test(categoria)) return 'transporte'
  if (/saude|medico|farmacia|odontolog/.test(categoria)) return 'saude'
  if (/educacao|escola|faculdade|curso/.test(categoria)) return 'educacao'
  if (/lazer|entretenimento|cinema|jogos/.test(categoria)) return 'lazer'
  return 'outros'
}

function dataValida(valor) {
  if (typeof valor !== 'string') return null
  const partes = /^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(valor)
  if (!partes) return null
  const [, ano, mes, dia] = partes
  const data = new Date(Date.UTC(+ano, +mes - 1, +dia))
  if (
    data.getUTCFullYear() !== +ano ||
    data.getUTCMonth() !== +mes - 1 ||
    data.getUTCDate() !== +dia
  ) return null
  return { ano: +ano, mes: +mes, dia: +dia, iso: `${ano}-${mes}-${dia}` }
}

export function chaveMes(ano, mes) {
  return ano * 12 + mes - 1
}

export function mesDaChave(chave) {
  return { ano: Math.floor(chave / 12), mes: (chave % 12) + 1 }
}

function dataDoMes(ano, mes, dia) {
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  return [
    ano,
    String(mes).padStart(2, '0'),
    String(Math.max(1, Math.min(dia, ultimoDia))).padStart(2, '0')
  ].join('-')
}

function registroValido(item) {
  if (!item) return false
  if (
    item.deleted_at || item.excluido_em || item.excluido === true ||
    item.is_deleted === true || item.cancelado === true || item.cancelada === true
  ) return false
  return ![
    'cancelado', 'cancelada', 'excluido', 'excluida', 'deleted', 'canceled', 'cancelled'
  ].includes(normalizar(item.status))
}

// Lançamentos que NÃO são custo de vida: pagamento de fatura (as compras já
// entram pela fatura), transferências entre contas e aportes em investimentos.
export function naoEhCustoDeVida(item) {
  const descricao = normalizar(item.descricao)
  const tipo = normalizar(item.tipo)
  const origem = normalizar(item.origem)
  const categoria = normalizar(categoriaNome(item))
  return (
    tipo === 'pagamento_fatura' ||
    origem === 'pagamento_fatura' ||
    ['transferencia', 'investimento', 'aporte'].includes(tipo) ||
    ['transferencia', 'investimento', 'aporte'].includes(origem) ||
    /pagamento\s+(de\s+|da\s+)?fatura/.test(descricao) ||
    /transferencia\s+(entre\s+contas|propria)|aporte\s+(em|no|na)\s+investiment/.test(descricao) ||
    /^(transferencias?|investimentos?|aportes?)$/.test(categoria)
  )
}

// Remove repetições do mesmo registro (mesmo id), que podem surgir quando
// listas de origens diferentes são combinadas.
function semRepetidos(itens) {
  const vistos = new Set()
  return itens.filter(item => {
    if (item?.id == null) return true
    const chave = String(item.id)
    if (vistos.has(chave)) return false
    vistos.add(chave)
    return true
  })
}

/**
 * Prepara as listas uma vez (filtros e deduplicação) para calcular vários meses.
 *
 * dados: { despesas, receitas, cartoes, compras, faturas, parcelamentos,
 *          idsDespesaPagamentoFatura }
 * opcoes: { hoje: 'YYYY-MM-DD' } — data de referência para pago/pendente.
 */
export function prepararCustoDeVida(dados = {}, opcoes = {}) {
  const hoje = opcoes.hoje
  if (!dataValida(hoje)) throw new Error('Informe a data de hoje no formato YYYY-MM-DD.')

  const idsPagamento = dados.idsDespesaPagamentoFatura instanceof Set
    ? dados.idsDespesaPagamentoFatura
    : new Set(lista(dados.idsDespesaPagamentoFatura).map(String))

  const despesas = semRepetidos(lista(dados.despesas))
    .filter(registroValido)
    .filter(d => !naoEhCustoDeVida(d))
    .filter(d => !idsPagamento.has(String(d.id)))

  const receitas = semRepetidos(lista(dados.receitas)).filter(registroValido)
  const cartoes = semRepetidos(lista(dados.cartoes)).filter(registroValido)
  const compras = semRepetidos(lista(dados.compras)).filter(registroValido)
  const faturas = semRepetidos(lista(dados.faturas)).filter(registroValido)
  const parcelamentos = semRepetidos(lista(dados.parcelamentos)).filter(registroValido)

  const atual = dataValida(hoje)

  return {
    hoje,
    chaveAtual: chaveMes(atual.ano, atual.mes),
    calcularMes: (ano, mes) => calcularMes(
      { despesas, receitas, cartoes, compras, faturas, parcelamentos, hoje },
      ano, mes, chaveMes(atual.ano, atual.mes)
    )
  }
}

function calcularMes(d, anoCalculo, mesCalculo, chaveAtual) {
  const { despesas, receitas, cartoes, compras, faturas, parcelamentos, hoje } = d
  const futuro = chaveMes(anoCalculo, mesCalculo) > chaveAtual

  const categoriasMap = new Map()
  CATEGORIAS_CUSTO.forEach(cat => {
    categoriasMap.set(cat.id, { ...cat, totalCentavos: 0, itens: [] })
  })

  let pagoCentavos = 0
  let essencialCentavos = 0

  // pagoCent: parte já paga (em centavos). Quando omitido, o item é
  // considerado pago se foi quitado (pago_em) ou se a data já passou/é hoje.
  function adicionarItem(categoriaId, item, pagoCent = null) {
    const valorCentavos = centavos(item.valor)
    if (valorCentavos <= 0) return

    const id = categoriasMap.has(categoriaId) ? categoriaId : 'outros'
    const categoria = categoriasMap.get(id)

    const pagoItem = Math.max(0, Math.min(
      valorCentavos,
      pagoCent != null
        ? pagoCent
        : (item.quitado || (item.data && item.data <= hoje)) ? valorCentavos : 0
    ))

    categoria.totalCentavos += valorCentavos
    categoria.itens.push({
      ...item,
      valor: valorCentavos / 100,
      pago: pagoItem >= valorCentavos,
      projetado: futuro
    })

    pagoCentavos += pagoItem
    if (IDS_ESSENCIAIS.has(id)) essencialCentavos += valorCentavos
  }

  // 1. Despesas (pontuais no próprio mês; recorrentes projetadas).
  despesas.forEach(despesa => {
    if (frequenciaDaDespesa(despesa) !== 'nao_repete') {
      const base = dataValida(despesa.data)
      const valorRec = base ? valorDespesaRecorrenteNoMes(despesa, anoCalculo, mesCalculo) : 0
      if (valorRec > 0) {
        const nomeRec = categoriaNome(despesa)
        const dataRec = dataDoMes(anoCalculo, mesCalculo, base.dia)
        // A ocorrência paga antecipadamente conta como paga só no mês do pago_em.
        const pagoNoMes = despesa.pago_em &&
          String(despesa.pago_em).slice(0, 7) === dataRec.slice(0, 7)
        adicionarItem(mapearCategoria(nomeRec, despesa.descricao), {
          id: `${despesa.id}-${anoCalculo}-${mesCalculo}`,
          descricao: despesa.descricao,
          valor: valorRec,
          data: dataRec,
          tipo: 'despesa',
          recorrente: true,
          quitado: !!pagoNoMes,
          categoriaOriginal: nomeRec
        })
      }
      return
    }

    const data = dataValida(despesa.data) || dataValida(despesa.data_vencimento)
    if (!data || data.ano !== anoCalculo || data.mes !== mesCalculo) return

    const nome = categoriaNome(despesa)
    adicionarItem(mapearCategoria(nome, despesa.descricao), {
      id: despesa.id,
      descricao: despesa.descricao,
      valor: despesa.valor,
      data: data.iso,
      tipo: 'despesa',
      quitado: !!despesa.pago_em,
      categoriaOriginal: nome
    })
  })

  // 2. Parcelamentos sem cartão (financiamentos, empréstimos, consórcios e
  // compras parceladas avulsas). Os vinculados a cartão entram na fatura.
  parcelamentos
    .filter(p => !p.cartao_id)
    .forEach(p => {
      const valor = valorParcelaNoMes(p, anoCalculo, mesCalculo)
      if (!(valor > 0)) return
      const base = dataValida(p.primeira_parcela)
      const nome = categoriaNome(p)
      let categoriaId = mapearCategoria(nome, p.descricao)
      const contrato = ['financiamento', 'emprestimo', 'consorcio'].includes(normalizar(p.tipo))
      if (contrato && categoriaId === 'outros') categoriaId = 'dividas'
      adicionarItem(categoriaId, {
        id: `parc-${p.id}-${anoCalculo}-${mesCalculo}`,
        descricao: p.descricao,
        valor,
        data: dataDoMes(anoCalculo, mesCalculo, base?.dia || 1),
        tipo: 'parcelamento',
        categoriaOriginal: nome
      })
    })

  // 3. Faturas de cartão: compras e parcelas da competência. O total
  // informado substitui o detalhamento; pagamentos só mudam pago/pendente.
  cartoes.forEach(cartao => {
    const comprasCartao = compras.filter(c => String(c.cartao_id) === String(cartao.id))
    const parcelasCartao = parcelamentos.filter(p => String(p.cartao_id) === String(cartao.id))

    const linhas = lista(linhasFaturaCompleta(
      comprasCartao, parcelasCartao, cartao.dia_fechamento, anoCalculo, mesCalculo
    )).filter(linha => centavos(linha.valor) > 0)

    const totalDetalhado = linhas.reduce((soma, linha) => soma + centavos(linha.valor), 0)
    const totalFatura = Math.max(0, centavos(totalFaturaComOverride(
      comprasCartao, parcelasCartao, faturas, cartao.id, cartao.dia_fechamento, anoCalculo, mesCalculo
    )))

    let restante = totalFatura
    let pagoRestante = Math.max(0, totalFatura - centavos(valorFaturaPendente(
      totalFatura / 100,
      faturaInformadaNoMes(faturas, cartao.id, anoCalculo, mesCalculo)
    )))

    linhas.forEach((linha, indice) => {
      if (restante <= 0) return
      const original = centavos(linha.valor)
      let valor = original
      // Total informado menor que o detalhado: distribui proporcionalmente,
      // sem ultrapassar o valor oficial da fatura.
      if (totalDetalhado > totalFatura && totalDetalhado > 0) {
        valor = indice === linhas.length - 1
          ? restante
          : Math.round(original * totalFatura / totalDetalhado)
      }
      valor = Math.max(0, Math.min(restante, valor))
      restante -= valor

      const pagoLinha = Math.min(valor, pagoRestante)
      pagoRestante -= pagoLinha

      const nome = categoriaNome(linha)
      adicionarItem(mapearCategoria(nome, linha.descricao), {
        id: `cartao-${cartao.id}-${linha.id}-${indice}`,
        descricao: linha.descricao,
        valor: valor / 100,
        data: dataValida(linha.data)?.iso || dataDoMes(anoCalculo, mesCalculo, 1),
        tipo: 'cartao',
        cartao: cartao.nome,
        parcela: linha.parcela,
        totalParcelas: linha.totalParcelas,
        categoriaOriginal: nome
      }, pagoLinha)
    })

    // Parte da fatura informada que ainda não tem compras detalhadas.
    if (restante > 0) {
      adicionarItem('outros', {
        id: `fatura-${cartao.id}-${anoCalculo}-${mesCalculo}`,
        descricao: `Fatura ${cartao.nome} — não detalhada`,
        valor: restante / 100,
        data: dataDoMes(anoCalculo, mesCalculo, Number(cartao.dia_vencimento) || 1),
        tipo: 'cartao',
        cartao: cartao.nome,
        categoriaOriginal: 'Fatura não detalhada'
      }, Math.min(restante, pagoRestante))
    }
  })

  // 4. Renda do mês (receitas pontuais + recorrentes projetadas).
  let rendaCentavos = 0
  receitas.forEach(r => {
    if (frequenciaDaReceita(r) === 'nao_repete') {
      const data = dataValida(r.data)
      if (data && data.ano === anoCalculo && data.mes === mesCalculo) {
        rendaCentavos += centavos(r.valor)
      }
      return
    }
    rendaCentavos += centavos(valorReceitaRecorrenteNoMes(r, anoCalculo, mesCalculo))
  })

  // 5. Totais.
  const totalCentavos = Array.from(categoriasMap.values())
    .reduce((soma, categoria) => soma + categoria.totalCentavos, 0)
  const pagoTotal = Math.min(pagoCentavos, totalCentavos)

  const categorias = Array.from(categoriasMap.values())
    .map(cat => ({
      id: cat.id,
      nome: cat.nome,
      icone: cat.icone,
      itens: cat.itens,
      total: cat.totalCentavos / 100,
      percentual: totalCentavos > 0 ? Math.round(cat.totalCentavos / totalCentavos * 100) : 0
    }))
    .sort((a, b) => b.total - a.total)

  return {
    ano: anoCalculo,
    mes: mesCalculo,
    total: totalCentavos / 100,
    essenciais: essencialCentavos / 100,
    naoEssenciais: (totalCentavos - essencialCentavos) / 100,
    pago: pagoTotal / 100,
    pendente: (totalCentavos - pagoTotal) / 100,
    renda: rendaCentavos / 100,
    saldoAposCusto: (rendaCentavos - totalCentavos) / 100,
    // Duas casas, em aritmética inteira: 3.900 de 8.000 = 48,75 (não 48,8).
    percentualRenda: rendaCentavos > 0
      ? Math.round(totalCentavos * 10000 / rendaCentavos) / 100
      : null,
    totalRegistrado: totalCentavos / 100,
    categorias,
    projetado: futuro,
    temDados: categorias.some(cat => cat.itens.length > 0)
  }
}

// Média dos meses anteriores com dados. Nunca usa meses futuros como histórico.
export function mediaPeriodo(calcularMes, anoRef, mesRef, chaveAtual, mesesAtras = 3) {
  const referencia = Math.min(chaveMes(anoRef, mesRef), chaveAtual)
  const custos = []
  for (let i = 1; i <= mesesAtras; i++) {
    const { ano, mes } = mesDaChave(referencia - i)
    const custo = calcularMes(ano, mes)
    if (custo.temDados) custos.push(centavos(custo.total))
  }
  if (!custos.length) return null
  return {
    media: Math.round(custos.reduce((s, v) => s + v, 0) / custos.length) / 100,
    mesesComDados: custos.length,
    mesesAnalisados: mesesAtras
  }
}

// Histórico dos últimos N meses até o mês selecionado (ou o atual, se o
// selecionado for futuro).
export function historico(calcularMes, anoRef, mesRef, chaveAtual, numeroMeses = 12) {
  const referencia = Math.min(chaveMes(anoRef, mesRef), chaveAtual)
  const resultado = []
  for (let i = numeroMeses - 1; i >= 0; i--) {
    const { ano, mes } = mesDaChave(referencia - i)
    const custo = calcularMes(ano, mes)
    resultado.push({
      ano,
      mes,
      label: new Date(ano, mes - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }),
      total: custo.total,
      temDados: custo.temDados
    })
  }
  return resultado
}

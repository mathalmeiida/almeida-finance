// Reconciliação de posições de investimento lidas de PDF (carteira, posição
// consolidada). Regras:
//  • posição atualiza o valor atual de um investimento existente, mediante
//    confirmação; nunca cria aplicação, movimentação ou receita;
//  • não altera o saldo disponível;
//  • respeita a reserva vinculada (reserva_valor <= valor_atual);
//  • cadastro novo só com valor aplicado informado (no documento ou pelo
//    usuário): nada é inventado.
import { normalizar, similaridade } from './importacaoRegras.js'

const r2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100

export function sugerirInvestimento(posicao, investimentos = []) {
  if (!investimentos.length) return null
  const ticker = posicao.ticker ? normalizar(posicao.ticker) : null
  if (ticker) {
    const porTicker = investimentos.filter(i => normalizar(i.nome || '').split(/\s+/).includes(ticker))
    if (porTicker.length === 1) return { id: porTicker[0].id, confianca: 'alta' }
  }
  let melhor = null
  let empate = false
  for (const inv of investimentos) {
    if (posicao.categoria && inv.categoria && posicao.categoria !== inv.categoria && posicao.categoria !== 'outro') continue
    const s = similaridade(posicao.nome || '', inv.nome || '')
    if (!melhor || s > melhor.s) { melhor = { id: inv.id, s }; empate = false }
    else if (s === melhor.s) empate = true
  }
  if (!melhor || melhor.s < 0.5) return null
  // Dois investimentos igualmente parecidos: sugere, mas exige revisão.
  return { id: melhor.id, confianca: melhor.s >= 0.8 && !empate ? 'alta' : 'baixa' }
}

// Linhas iniciais da conferência: nada vem marcado se a confiança é baixa.
export function planejarConciliacao(posicoes = [], investimentos = []) {
  const usados = new Set()
  return posicoes.map((p, indice) => {
    const sug = sugerirInvestimento(p, investimentos.filter(i => !usados.has(i.id)))
    if (sug) usados.add(sug.id)
    // Reimportação do mesmo documento: valor já igual ao cadastrado → nada a gravar.
    const atual = sug ? investimentos.find(i => i.id === sug.id) : null
    if (atual && r2(atual.valor_atual) === r2(p.valorAtual)) {
      return { chave: `${indice}-${p.linha}`, posicao: p, acao: 'atualizar', investimentoId: sug.id, nome: p.nome,
        valorAtual: p.valorAtual, valorAplicado: p.valorAplicado, incluir: false, revisar: false, semMudanca: true }
    }
    return {
      chave: `${indice}-${p.linha}`,
      posicao: p,
      acao: sug ? 'atualizar' : 'ignorar',
      investimentoId: sug?.id || '',
      nome: p.nome,
      valorAtual: p.valorAtual,
      valorAplicado: p.valorAplicado,
      incluir: Boolean(sug) && sug.confianca === 'alta' && p.confianca !== 'baixa',
      revisar: !sug || sug.confianca === 'baixa' || p.confianca === 'baixa',
    }
  })
}

export function validarLinha(linha, investimentos = []) {
  if (!linha.incluir || linha.acao === 'ignorar') return null
  const atual = Number(linha.valorAtual)
  if (!(atual >= 0) || !Number.isFinite(atual)) return 'Valor atual inválido'
  if (linha.acao === 'atualizar') {
    const inv = investimentos.find(i => i.id === linha.investimentoId)
    if (!inv) return 'Escolha o investimento'
    if (r2(atual) < r2(inv.reserva_valor || 0)) return 'Valor menor que a reserva vinculada a este investimento'
    return null
  }
  if (linha.acao === 'novo') {
    if (!String(linha.nome || '').trim()) return 'Informe o nome'
    const aplicado = Number(linha.valorAplicado)
    if (!Number.isFinite(aplicado) || aplicado < 0 || linha.valorAplicado === null || linha.valorAplicado === '') return 'Informe o valor aplicado'
    return null
  }
  return 'Ação inválida'
}

// Investimentos escolhidos duas vezes na mesma importação geram conflito.
export function investimentosRepetidos(linhas) {
  const vistos = new Map()
  for (const l of linhas) {
    if (!l.incluir || l.acao !== 'atualizar' || !l.investimentoId) continue
    vistos.set(l.investimentoId, (vistos.get(l.investimentoId) || 0) + 1)
  }
  return [...vistos].filter(([, n]) => n > 1).map(([id]) => id)
}

// Dados exatos a gravar (sem movimentações).
export function montarAlteracoes(linhas, { instituicao = null } = {}) {
  const atualizar = []
  const criar = []
  for (const l of linhas) {
    if (!l.incluir || l.acao === 'ignorar') continue
    const p = l.posicao
    if (l.acao === 'atualizar') {
      atualizar.push({ id: l.investimentoId, dados: { valor_atual: r2(l.valorAtual) } })
    } else if (l.acao === 'novo') {
      const dados = {
        nome: String(l.nome).trim().slice(0, 120),
        categoria: p.categoria || 'outro',
        valor_aplicado: r2(l.valorAplicado),
        valor_atual: r2(l.valorAtual),
      }
      if (instituicao) dados.instituicao = instituicao
      if (p.quantidade != null) dados.quantidade = p.quantidade
      if (p.taxa) dados.taxa_contratada = p.taxa
      if (p.indexador) dados.indexador = p.indexador
      if (p.vencimento) dados.vencimento = p.vencimento
      criar.push(dados)
    }
  }
  return { atualizar, criar }
}

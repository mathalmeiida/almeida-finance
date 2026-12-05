// Etapas do card "Configure sua empresa" (Almeida Empresas). O progresso vem
// dos dados reais da empresa; equipe não é etapa (ter equipe é opcional).
export const ETAPAS_EMPRESA = [
  { id: 'dados', titulo: 'Informar dados da empresa' },
  { id: 'saldo', titulo: 'Informar saldo inicial do caixa', essencial: true },
  { id: 'receitas', titulo: 'Cadastrar receitas', naoPossui: true, novo: 'receita' },
  { id: 'despesas', titulo: 'Cadastrar despesas', naoPossui: true, novo: 'despesa' },
  { id: 'cartoes', titulo: 'Cadastrar cartões empresariais', naoPossui: true, novo: 'cartao' },
  { id: 'pro_labore', titulo: 'Configurar pró-labore', naoPossui: true, novo: 'pro-labore' },
  { id: 'reserva', titulo: 'Configurar reserva de caixa', naoPossui: true },
  { id: 'notificacoes', titulo: 'Ativar notificações' },
]

export function etapasConcluidas({ config = {}, lancamentos = [], metas = [], pushAtivo = false }) {
  const tem = f => lancamentos.some(f)
  return {
    dados: config.dadosInformados === true,
    // Saldo zero é válido: conta o fato de ter sido informado, não o valor.
    saldo: config.saldoInformado === true,
    receitas: tem(l => l.tipo === 'receita'),
    despesas: tem(l => l.tipo === 'despesa' && !['cartao', 'pro_labore'].includes(l.categoria)),
    cartoes: tem(l => l.categoria === 'cartao'),
    pro_labore: tem(l => l.categoria === 'pro_labore'),
    reserva: metas.some(m => m.tipo === 'reserva'),
    notificacoes: pushAtivo === true,
  }
}

// "Não possuo" conclui a etapa. Notificações só contam onde o push existe.
export function progressoEmpresa({ concluidas, naoPossui = [], pushSuportado = true }) {
  const aplicaveis = ETAPAS_EMPRESA.filter(e => e.id !== 'notificacoes' || pushSuportado)
  const feitas = aplicaveis.filter(e => concluidas[e.id] || (e.naoPossui && naoPossui.includes(e.id)))
  return { total: aplicaveis.length, feitas: feitas.length, percentual: aplicaveis.length ? Math.round(feitas.length / aplicaveis.length * 100) : 100 }
}

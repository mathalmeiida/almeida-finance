// Exportação de dados: funções puras.
// Antes a busca usava colunas e tabelas inexistentes (receitas.data_recebimento, despesas.data_vencimento,
// tabela "contas", embed categorias em receitas) e sempre falhava. O CSV também não escapava quebras de
// linha nem protegia contra "injeção de fórmula" (descrição começando com = + - @ vira fórmula no Excel).

// Neutraliza fórmulas: valores de texto iniciados por = + - @ TAB ou CR ganham um apóstrofo na frente.
// Números e datas ISO são tratados antes, então valores negativos numéricos não são alterados.
export function protegerCelula(valor) {
  if (typeof valor !== 'string') return valor
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
}

function celula(valor) {
  if (valor === null || valor === undefined) return ''
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor)
  if (typeof valor === 'object') {
    // Relacionamentos embutidos (categorias, cartoes): usa o nome; senão JSON.
    const texto = valor.nome || JSON.stringify(valor)
    return celula(String(texto))
  }
  const seguro = protegerCelula(String(valor))
  return /[",\n\r;]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro
}

// CSV com BOM (acentos corretos no Excel) e linhas separadas por CRLF.
export function paraCSV(registros) {
  if (!Array.isArray(registros) || registros.length === 0) return ''
  const colunas = [...new Set(registros.flatMap(r => Object.keys(r)))]
  const linhas = registros.map(r => colunas.map(c => celula(r[c])).join(','))
  return '\uFEFF' + [colunas.map(c => celula(c)).join(','), ...linhas].join('\r\n')
}

// Filtro de período para o filtro em tela: recorrentes sempre entram, pois a data guardada é só a do início.
export function filtroPeriodoOr(coluna, inicio, fim) {
  return `and(${coluna}.gte.${inicio},${coluna}.lte.${fim}),recorrente.eq.true`
}

// Tabelas (e como consultá-las) que o app realmente possui.
export const CONSULTAS_EXPORTACAO = {
  receitas:        { tabela: 'receitas',        select: '*',                                   colunaData: 'data',         recorrentes: true },
  despesas:        { tabela: 'despesas',        select: '*, categorias(nome)',                 colunaData: 'data',         recorrentes: true },
  compras_cartao:  { tabela: 'compras_cartao',  select: '*, categorias(nome), cartoes(nome)',  colunaData: 'data_compra',  recorrentes: false },
  cartoes:         { tabela: 'cartoes',         select: '*',                                   ordem: 'nome' },
  parcelamentos:   { tabela: 'parcelamentos',   select: '*, categorias(nome)',                 ordem: 'primeira_parcela' },
  metas:           { tabela: 'metas',           select: '*',                                   ordem: 'criado_em' },
  investimentos:   { tabela: 'investimentos',   select: '*',                                   ordem: 'data_aplicacao' },
  beneficios:      { tabela: 'beneficios',      select: '*',                                   ordem: 'tipo' },
}

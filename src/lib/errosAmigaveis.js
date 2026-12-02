/**
 * Traduz erros técnicos para mensagens amigáveis em português
 */

export function traduzirErro(error) {
  if (!error) return 'Algo deu errado'

  const mensagem = error.message || String(error)
  const msgMin = mensagem.toLowerCase() // comparações sem diferenciar maiúsculas
  const codigo = error.code || error.status
  // Status HTTP numérico real. Códigos SQLSTATE (ex.: '23503') também são
  // numéricos, mas NÃO são status HTTP: comparar '23503' >= 500 classificava
  // violações de chave estrangeira/regra como "problema no servidor".
  const statusHttp = Number(error.status) || (/^\d{3}$/.test(String(error.code)) ? Number(error.code) : 0)

  // Erro criado pelo próprio app (new Error('...')) em português: sem código de banco/HTTP, já é
  // claro. Sem esta regra, "E-mail inválido" virava o genérico "Valor inválido".
  if (
    !error.code && !error.status &&
    mensagem.length < 160 &&
    /[áéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇ]|\b(não|você|informe|digite|selecione|preencha|escolha|tente)\b/i.test(mensagem)
  ) {
    return mensagem
  }

  // Mensagens escritas por nós nas funções/triggers do banco (RAISE EXCEPTION)
  // já são claras em português: mostra como estão. Mensagens nativas do
  // Postgres ("violates ... constraint") continuam sendo traduzidas abaixo.
  if (
    ['P0001', 'P0002', '23514', '42501'].includes(String(error.code)) &&
    mensagem.length < 160 &&
    !/violates|relation|constraint|row-level|policy|permission denied/i.test(mensagem)
  ) {
    return mensagem
  }

  // Erros de conexão
  if (
    msgMin.includes('fetch') ||
    msgMin.includes('network') ||
    msgMin.includes('failed to fetch') ||
    codigo === 'NETWORK_ERROR'
  ) {
    return 'Você está sem conexão. Verifique sua internet'
  }

  // Erros de autenticação
  if (
    codigo === 'PGRST301' ||
    codigo === '401' ||
    msgMin.includes('jwt') ||
    msgMin.includes('expired') ||
    msgMin.includes('invalid_token')
  ) {
    return 'Sua sessão expirou. Entre novamente'
  }

  // Erros de permissão (RLS)
  if (
    codigo === 'PGRST301' ||
    codigo === '42501' ||
    codigo === '403' ||
    msgMin.includes('permission') ||
    msgMin.includes('policy')
  ) {
    return 'Você não tem permissão para fazer isso'
  }

  // Sem dados / não encontrado
  if (
    codigo === 'PGRST116' ||
    codigo === '404' ||
    msgMin.includes('not found') ||
    msgMin.includes('no rows')
  ) {
    return 'Não encontramos informações para este período'
  }

  // Validação de campos
  if (
    msgMin.includes('required') ||
    msgMin.includes('obrigatório') ||
    msgMin.includes('null value')
  ) {
    return 'Preencha os campos obrigatórios'
  }

  // Duplicidade
  if (
    msgMin.includes('duplicate') ||
    msgMin.includes('unique') ||
    msgMin.includes('already exists')
  ) {
    return 'Este item já existe'
  }

  // Item ligado a outros registros (chave estrangeira)
  if (codigo === '23503' || msgMin.includes('foreign key')) {
    return 'Este item está ligado a outros registros ou não existe mais. Atualize a tela e tente de novo'
  }

  // Valor inválido
  if (
    msgMin.includes('invalid') ||
    msgMin.includes('inválido') ||
    msgMin.includes('check constraint')
  ) {
    return 'Valor inválido. Verifique os dados'
  }

  // Timeout
  if (
    msgMin.includes('timeout') ||
    msgMin.includes('timed out')
  ) {
    return 'A operação demorou muito. Tente novamente'
  }

  // Erro do servidor
  if (
    statusHttp >= 500 ||
    msgMin.includes('internal server error') ||
    msgMin.includes('server')
  ) {
    return 'Problema no servidor. Tente novamente'
  }

  // Fallback genérico
  if (mensagem.length < 100) {
    // Se a mensagem é curta e clara, pode exibir
    return mensagem
  }

  return 'Não conseguimos salvar. Tente novamente'
}

/**
 * Hook para tratamento de erros amigáveis
 * 
 * Uso:
 * const { tratarErro } = useErroAmigavel()
 * 
 * try {
 *   await salvar()
 * } catch (err) {
 *   const mensagemAmigavel = tratarErro(err)
 *   notificar.erro(mensagemAmigavel)
 * }
 */
export function useErroAmigavel() {
  const tratarErro = (error, contexto = '') => {
    // Log técnico (console)
    console.error(`[Erro${contexto ? ` em ${contexto}` : ''}]:`, error)

    // Mensagem amigável
    return traduzirErro(error)
  }

  return { tratarErro }
}

/**
 * Tipos de erro para categorização
 */
export const TiposErro = {
  CONEXAO: 'conexao',
  AUTENTICACAO: 'autenticacao',
  PERMISSAO: 'permissao',
  NAO_ENCONTRADO: 'nao_encontrado',
  VALIDACAO: 'validacao',
  DUPLICIDADE: 'duplicidade',
  TIMEOUT: 'timeout',
  SERVIDOR: 'servidor',
  DESCONHECIDO: 'desconhecido'
}

/**
 * Identifica o tipo do erro (para tratamento específico)
 */
export function identificarTipoErro(error) {
  const mensagem = error?.message || String(error)
  const msgMin = mensagem.toLowerCase()
  const codigo = error?.code || error?.status

  if (msgMin.includes('fetch') || msgMin.includes('network')) {
    return TiposErro.CONEXAO
  }

  if (codigo === 'PGRST301' || codigo === '401' || msgMin.includes('jwt')) {
    return TiposErro.AUTENTICACAO
  }

  if (codigo === '42501' || codigo === '403' || msgMin.includes('permission')) {
    return TiposErro.PERMISSAO
  }

  if (codigo === 'PGRST116' || codigo === '404') {
    return TiposErro.NAO_ENCONTRADO
  }

  if (msgMin.includes('required') || msgMin.includes('null value')) {
    return TiposErro.VALIDACAO
  }

  if (msgMin.includes('duplicate') || msgMin.includes('unique')) {
    return TiposErro.DUPLICIDADE
  }

  if (msgMin.includes('timeout')) {
    return TiposErro.TIMEOUT
  }

  if (codigo >= 500) {
    return TiposErro.SERVIDOR
  }

  return TiposErro.DESCONHECIDO
}

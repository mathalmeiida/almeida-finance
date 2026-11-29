// Cache de dados em memória (sem persistência) com dedupe de requisições em voo e TTL.
// Chave = ambiente + usuário efetivo + recurso + params, para nunca misturar dados
// entre usuários ou ambientes (produção/dev).

export const TTL_PADRAO_MS = 15_000
const SEP = '::'

// chave -> { valor, expiraEm, promessa, geracao }
const armazenamento = new Map()
let geracaoGlobal = 0 // incrementa em limparTudo para descartar buscas em voo antigas

function ordenar(valor) {
  if (Array.isArray(valor)) return valor.map(ordenar)
  if (valor && typeof valor === 'object') {
    const saida = {}
    for (const k of Object.keys(valor).sort()) saida[k] = ordenar(valor[k])
    return saida
  }
  return valor
}

function prefixo(ambiente, idEfetivo, recurso) {
  let p = `${ambiente}${SEP}${idEfetivo}${SEP}`
  if (recurso !== undefined && recurso !== null) p += `${recurso}${SEP}`
  return p
}

export function chaveCache(ambiente, idEfetivo, recurso, params) {
  return `${prefixo(ambiente, idEfetivo, recurso)}${JSON.stringify(ordenar(params ?? {}))}`
}

export function obterOuBuscar(ambiente, idEfetivo, recurso, params, buscarFn, ttlMs = TTL_PADRAO_MS) {
  const chave = chaveCache(ambiente, idEfetivo, recurso, params)
  const entrada = armazenamento.get(chave)

  if (entrada?.promessa) return entrada.promessa
  if (entrada && entrada.expiraEm > Date.now()) return Promise.resolve(entrada.valor)

  const geracao = geracaoGlobal
  const registro = { valor: undefined, expiraEm: 0, promessa: null }

  let promessa
  try {
    promessa = Promise.resolve(buscarFn())
  } catch (e) {
    promessa = Promise.reject(e)
  }

  registro.promessa = promessa.then(
    (valor) => {
      // Só grava se o registro não foi invalidado/limpo durante a busca.
      if (armazenamento.get(chave) === registro && geracao === geracaoGlobal) {
        registro.valor = valor
        registro.expiraEm = Date.now() + ttlMs
        registro.promessa = null
      }
      return valor
    },
    (erro) => {
      if (armazenamento.get(chave) === registro) armazenamento.delete(chave)
      throw erro
    }
  )
  armazenamento.set(chave, registro)
  return registro.promessa
}

function removerPorPrefixo(p) {
  for (const chave of Array.from(armazenamento.keys())) {
    if (chave.startsWith(p)) armazenamento.delete(chave)
  }
}

// Invalida um recurso (todas as variações de params) de um usuário/ambiente.
export function invalidarRecurso(ambiente, idEfetivo, recurso) {
  removerPorPrefixo(prefixo(ambiente, idEfetivo, recurso))
}

// Invalida vários recursos de uma vez (ex.: operação financeira que afeta
// despesas, cartões e receitas).
export function invalidarRecursos(ambiente, idEfetivo, recursos = []) {
  for (const r of recursos) invalidarRecurso(ambiente, idEfetivo, r)
}

// Invalida tudo de um usuário em um ambiente (troca de empresa/consultoria).
export function invalidarUsuario(ambiente, idEfetivo) {
  removerPorPrefixo(prefixo(ambiente, idEfetivo))
}

// Invalida todas as entradas de um ambiente.
export function invalidarAmbiente(ambiente) {
  removerPorPrefixo(`${ambiente}${SEP}`)
}

// Limpeza total: logout, troca de usuário, de empresa ou de ambiente.
export function limparTudo() {
  geracaoGlobal++
  armazenamento.clear()
}

export function tamanhoCache() {
  return armazenamento.size
}

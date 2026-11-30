// Módulo puro do Onboarding simplificado: Rascunho (autosave), validação,
// idempotência da Gravação_Final e regras de data. Sem React e sem Supabase.
// O acesso ao localStorage é injetável e tolera storage ausente ou com falha.

export const VERSAO_RASCUNHO = 1
export const TOTAL_ETAPAS = 4
export const AVISO_RENDA_SEM_VALOR = 'Renda sem valor não será salva'
export const AVISO_CARTAO_SEM_NOME = 'Cartão sem nome não será salvo'
export const AVISO_CARTAO_SEM_DIAS = 'Cartão sem dia de fechamento e vencimento não será salvo'

const LISTAS = ['rendas', 'despesas', 'cartoes', 'faturas']

export function chaveRascunho(userId) {
  return `af_onboarding_rascunho_${userId}`
}

export function rascunhoVazio() {
  return {
    versao: VERSAO_RASCUNHO,
    etapa: 1,
    objetivos: [],
    saldo: '',
    naoTenhoRenda: false,
    rendas: [],
    naoTenhoDespesa: false,
    despesas: [],
    naoTenhoCartao: false,
    cartoes: [],
    naoTenhoFatura: false,
    faturas: [],
    registrosCriados: {},
  }
}

const ehObjeto = v => v !== null && typeof v === 'object' && !Array.isArray(v)

// Retorna o rascunho normalizado, ou null se corrompido/versão desconhecida.
export function validarRascunho(bruto) {
  let r = bruto
  if (typeof r === 'string') {
    try { r = JSON.parse(r) } catch { return null }
  }
  if (!ehObjeto(r) || r.versao !== VERSAO_RASCUNHO) return null
  if (!Number.isInteger(r.etapa) || r.etapa < 1 || r.etapa > TOTAL_ETAPAS) return null
  if (!Array.isArray(r.objetivos) || !r.objetivos.every(o => typeof o === 'string')) return null
  if (r.saldo != null && typeof r.saldo !== 'string' && typeof r.saldo !== 'number') return null
  for (const k of LISTAS) {
    if (!Array.isArray(r[k])) return null
    if (!r[k].every(i => ehObjeto(i) && typeof i.uid === 'string' && i.uid)) return null
  }
  if (!ehObjeto(r.registrosCriados)) return null
  for (const reg of Object.values(r.registrosCriados)) {
    if (!ehObjeto(reg) || typeof reg.tabela !== 'string' || reg.id == null) return null
  }
  const base = rascunhoVazio()
  return {
    ...base,
    ...r,
    saldo: r.saldo == null ? '' : r.saldo,
    naoTenhoRenda: r.naoTenhoRenda === true,
    naoTenhoDespesa: r.naoTenhoDespesa === true,
    naoTenhoCartao: r.naoTenhoCartao === true,
    naoTenhoFatura: r.naoTenhoFatura === true,
  }
}

let contadorUid = 0
export function novoUid() {
  contadorUid += 1
  const rand = Math.random().toString(36).slice(2, 8)
  return `u${Date.now().toString(36)}${contadorUid.toString(36)}${rand}`
}

// Adiciona ou atualiza um item por uid, sem duplicar. Não muta a lista original.
export function definirItem(lista, uid, campos) {
  const base = Array.isArray(lista) ? lista : []
  if (base.some(i => i.uid === uid)) {
    return base.map(i => (i.uid === uid ? { ...i, ...campos, uid } : i))
  }
  return [...base, { ...campos, uid }]
}

export function removerItem(lista, uid) {
  return (Array.isArray(lista) ? lista : []).filter(i => i.uid !== uid)
}

// Campo_Vazio: null, undefined, '' (ou só espaços) e NaN. "0,00"/0 é valor informado.
export function ehCampoVazio(valor) {
  if (valor === null || valor === undefined) return true
  if (typeof valor === 'number') return Number.isNaN(valor)
  if (typeof valor === 'string') return valor.trim() === ''
  return false
}

// Dia de recebimento/vencimento: '' ou inteiro 1-31 (como string).
export function normalizarDia(texto) {
  if (ehCampoVazio(texto)) return ''
  const s = String(texto).trim()
  if (!/^\d{1,2}$/.test(s)) return ''
  const n = Number(s)
  return n >= 1 && n <= 31 ? String(n) : ''
}

// Converte valor digitado em número; Campo_Vazio ou inválido => null (nunca 0).
export function lerValor(valor) {
  if (ehCampoVazio(valor)) return null
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  let s = String(valor).trim().replace(/[R$\s]/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function parseISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return null
  return { a: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

const pad = n => String(n).padStart(2, '0')
const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate()
const fmt = (a, m, d) => `${a}-${pad(m)}-${pad(d)}`

// Data-alvo estritamente posterior a hojeISO. Sem dia: dia seguinte, mensal.
// Dia maior que o mês: usa o último dia do mês.
export function proximaDataAlvo(dia, hojeISO) {
  const h = parseISO(hojeISO)
  if (!h) return null
  const dt = new Date(Date.UTC(h.a, h.m - 1, h.d))
  const d = normalizarDia(dia)
  if (!d) {
    dt.setUTCDate(dt.getUTCDate() + 1)
    return { data: fmt(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()), frequencia: 'mensal' }
  }
  const alvo = Number(d)
  let a = h.a
  let m = h.m
  for (let i = 0; i < 3; i++) {
    const dd = Math.min(alvo, ultimoDia(a, m))
    const iso = fmt(a, m, dd)
    if (iso > fmt(h.a, h.m, h.d)) return { data: iso, frequencia: 'mensal' }
    m += 1
    if (m > 12) { m = 1; a += 1 }
  }
  return null
}

export function prepararRenda(renda, hojeISO) {
  const valor = lerValor(renda?.valor)
  if (valor === null) return { gravar: false, aviso: AVISO_RENDA_SEM_VALOR }
  const alvo = proximaDataAlvo(renda?.dia, hojeISO)
  const descricao = ehCampoVazio(renda?.descricao) ? 'Renda' : String(renda.descricao).trim()
  return {
    gravar: true,
    payload: { descricao, valor, data: alvo?.data ?? null, frequencia: alvo?.frequencia ?? 'mensal' },
  }
}

export function prepararCartao(cartao) {
  if (ehCampoVazio(cartao?.nome)) return { gravar: false, aviso: AVISO_CARTAO_SEM_NOME }
  const fechamento = normalizarDia(cartao?.diaFechamento)
  const vencimento = normalizarDia(cartao?.diaVencimento)
  if (!fechamento || !vencimento) return { gravar: false, aviso: AVISO_CARTAO_SEM_DIAS }
  return {
    gravar: true,
    payload: {
      nome: String(cartao.nome).trim(),
      dia_fechamento: Number(fechamento),
      dia_vencimento: Number(vencimento),
      // Coluna real: limite_total (a tela de Cartões grava 0 quando não informado).
      limite_total: lerValor(cartao?.limite) ?? 0,
    },
  }
}

// Assinatura do conteúdo de um item (ignora uid), para detectar edição.
export function assinaturaItem(item) {
  if (!ehObjeto(item)) return ''
  const { uid, ...resto } = item
  const chaves = Object.keys(resto).sort()
  return JSON.stringify(chaves.map(k => [k, resto[k]]))
}

// Decide a ação de gravação de um item do Rascunho.
// item com `removido: true` representa um item retirado do Rascunho.
export function acaoGravacao(item, registrosCriados) {
  const registros = ehObjeto(registrosCriados) ? registrosCriados : {}
  const reg = item ? registros[item.uid] : undefined
  if (!reg) return item?.removido ? { tipo: 'pular', idBanco: null } : { tipo: 'criar' }
  if (item.removido) return { tipo: 'remover', idBanco: reg.id }
  if (reg.assinatura !== undefined && reg.assinatura !== assinaturaItem(item)) {
    return { tipo: 'atualizar', idBanco: reg.id }
  }
  return { tipo: 'pular', idBanco: reg.id }
}

// Registra um item criado (antes de processar o próximo). Não muta o mapa.
export function registrarCriado(registrosCriados, item, tabela, idBanco) {
  return {
    ...(ehObjeto(registrosCriados) ? registrosCriados : {}),
    [item.uid]: { tabela, id: idBanco, assinatura: assinaturaItem(item) },
  }
}

export function removerRegistro(registrosCriados, uid) {
  const { [uid]: _removido, ...resto } = ehObjeto(registrosCriados) ? registrosCriados : {}
  return resto
}

// Uids registrados de uma tabela que não existem mais na lista do Rascunho.
export function itensParaRemover(lista, registrosCriados, tabela) {
  const presentes = new Set((Array.isArray(lista) ? lista : []).map(i => i.uid))
  return Object.entries(ehObjeto(registrosCriados) ? registrosCriados : {})
    .filter(([uid, reg]) => reg.tabela === tabela && !presentes.has(uid))
    .map(([uid, reg]) => ({ uid, removido: true, idBanco: reg.id }))
}

// Resumo final: só inclui o que foi efetivamente gravado.
// resultado = { saldo, rendas: [...], despesas: [...], cartoes: [...], faturas: [...] }
export function itensGravados(resultado) {
  const r = resultado || {}
  const itens = []
  if (!ehCampoVazio(r.saldo)) itens.push({ tipo: 'saldo', quantidade: 1, valor: lerValor(r.saldo) })
  const rotulos = { rendas: 'renda', despesas: 'despesa', cartoes: 'cartao', faturas: 'fatura' }
  for (const k of LISTAS) {
    const lista = Array.isArray(r[k]) ? r[k] : []
    if (lista.length > 0) itens.push({ tipo: rotulos[k], quantidade: lista.length })
  }
  return itens
}

// Limite_Hoje só é exibido com saldo informado (0,00 conta) e ao menos uma renda gravada.
export function limiteHojeDisponivel({ saldoInformado, rendasGravadas } = {}) {
  const qtd = Array.isArray(rendasGravadas) ? rendasGravadas.length : Number(rendasGravadas) || 0
  return !ehCampoVazio(saldoInformado) && lerValor(saldoInformado) !== null && qtd > 0
}

function storagePadrao() {
  try { return globalThis.localStorage ?? null } catch { return null }
}

export function lerRascunho(userId, storage = storagePadrao()) {
  if (!userId || !storage) return null
  try {
    const bruto = storage.getItem(chaveRascunho(userId))
    return bruto ? validarRascunho(bruto) : null
  } catch {
    return null
  }
}

// Retorna true se gravou; false em falha (o fluxo continua em memória).
export function gravarRascunho(userId, rascunho, storage = storagePadrao()) {
  if (!userId || !storage) return false
  try {
    storage.setItem(chaveRascunho(userId), JSON.stringify(rascunho))
    return true
  } catch {
    return false
  }
}

export function apagarRascunho(userId, storage = storagePadrao()) {
  if (!userId || !storage) return false
  try {
    storage.removeItem(chaveRascunho(userId))
    return true
  } catch {
    return false
  }
}

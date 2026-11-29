// Cadastro e login por passkey (WebAuthn). Sem React nem Supabase: recebe
// supabase.auth por parâmetro para ser testado sem navegador.
// Face ID, Touch ID, Android e Windows Hello usam o mesmo padrão WebAuthn.
import { DOMINIO_PROD, ambienteSupabase } from './dominio.js'
export { DOMINIO_PROD, ambienteSupabase }

export function suportaPasskey(win = typeof window !== 'undefined' ? window : undefined) {
  return !!(win && win.isSecureContext !== false && typeof win.PublicKeyCredential === 'function' && win.navigator?.credentials?.get && win.navigator?.credentials?.create)
}

// Autenticador do próprio aparelho (Face ID, Touch ID, Windows Hello, Android).
export async function plataformaDisponivel(win = typeof window !== 'undefined' ? window : undefined) {
  try { return !!(await win?.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()) } catch { return false }
}

export function plataformaDispositivo(nav = typeof navigator !== 'undefined' ? navigator : undefined) {
  const ua = String(nav?.userAgent || '')
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && Number(nav?.maxTouchPoints) > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  if (/Windows/.test(ua)) return 'windows'
  if (/Macintosh/.test(ua)) return 'mac'
  return 'outro'
}

const ORIENTACAO = {
  ios: 'No iPhone, ative o app Senhas em Ajustes > Geral > Preenchimento Automático e Senhas (no iOS 17: Ajustes > Senhas > Opções de Senha) e mantenha o Face ID e o código configurados.',
  android: 'No Android, ative o Gerenciador de senhas do Google em Configurações > Google > Preenchimento automático e mantenha um bloqueio de tela configurado.',
  windows: 'No Windows, configure o Windows Hello em Configurações > Contas > Opções de entrada.',
  mac: 'No Mac, ative as Senhas do iCloud em Ajustes do Sistema > [seu nome] > iCloud e configure o Touch ID.',
  outro: 'Configure um bloqueio de tela e um gerenciador de chaves de acesso neste aparelho.',
}
export function orientacaoProvedor(plataforma = plataformaDispositivo()) {
  return ORIENTACAO[plataforma] || ORIENTACAO.outro
}

function erroNomeado(nome, mensagem) {
  const erro = new Error(mensagem)
  erro.name = nome
  return erro
}

export function traduzirErroPasskey(err, { contexto = 'login', plataforma } = {}) {
  const nome = String(err?.name || '')
  const codigo = String(err?.code || err?.error_code || '')
  const msg = String(err?.message || '').toLowerCase()
  const registro = contexto === 'registro'
  if (nome === 'EmAndamento' || codigo === 'ERROR_CEREMONY_ABORTED' || nome === 'AbortError') return null
  if (nome === 'SecurityError' || /RP_ID|INVALID_DOMAIN/.test(codigo) || /rp ?id|invalid for this domain|invalid domain|relying party/.test(msg)) return 'A biometria deste servidor está configurada para outro domínio. Use o endereço oficial do app ou entre com e-mail e senha.'
  if (nome === 'SemProvedor') return 'Este aparelho não tem Face ID, Touch ID, Windows Hello ou bloqueio de tela disponível para chaves de acesso. ' + orientacaoProvedor(plataforma)
  if (nome === 'NaoConfirmado') return 'O aparelho criou a chave, mas o servidor não confirmou o cadastro. Tente novamente.'
  if (nome === 'InvalidStateError' || codigo === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'Este aparelho já tem uma chave de acesso cadastrada para esta conta.'
  if (nome === 'NaoSuportado' || msg.includes('does not support webauthn')) return 'Este dispositivo ou navegador não oferece biometria. Entre com e-mail e senha.'
  if (nome === 'NotSupportedError') return 'Este aparelho não oferece um autenticador compatível. ' + orientacaoProvedor(plataforma)
  if (nome === 'NotAllowedError' || msg.includes('not allowed') || msg.includes('cancel')) {
    return registro
      ? 'O cadastro foi cancelado ou este aparelho não tem um gerenciador de chaves de acesso ativo. ' + orientacaoProvedor(plataforma)
      : 'Biometria cancelada ou não reconhecida. Se ainda não cadastrou a biometria neste aparelho, entre com e-mail e senha e ative em Meu perfil > Segurança.'
  }
  if (codigo.includes('challenge_expired') || msg.includes('challenge')) return 'A verificação expirou. Toque no botão de biometria novamente.'
  if (msg.includes('passkey') && (msg.includes('not found') || msg.includes('no credential'))) return 'Nenhuma biometria cadastrada para esta conta neste aparelho. Entre com e-mail e senha e ative em Meu perfil > Segurança.'
  if (msg.includes('disabled') || msg.includes('not enabled') || codigo.includes('passkey_disabled')) return 'Login por biometria ainda não está habilitado. Entre com e-mail e senha.'
  if (msg.includes('failed to fetch') || msg.includes('network')) return 'Sem conexão com a internet. Verifique e tente novamente.'
  return registro ? 'Não foi possível ativar a biometria. Tente novamente.' : 'Não foi possível entrar com biometria. Entre com e-mail e senha.'
}

// Evita abrir a biometria quando o domínio da página não pode usar o RP ID do servidor.
export function avisoAmbientePasskey({ url, hostname }) {
  const h = String(hostname || '').toLowerCase()
  const amb = ambienteSupabase(url)
  if (h.startsWith('[') || /^[0-9.]+$/.test(h)) return 'A biometria não funciona em endereço IP. Abra o app por http://localhost:5173.'
  if (amb === 'producao' && h !== DOMINIO_PROD) return 'A biometria deste ambiente funciona somente em https://' + DOMINIO_PROD + '. Entre com e-mail e senha.'
  if (amb === 'dev' && h !== 'localhost') return 'A biometria do ambiente de testes funciona somente em http://localhost:5173.'
  return null
}

// ── Registro priorizando o autenticador do próprio aparelho ──
// supabase.auth.registerPasskey() repassa as opções do servidor sem preferência
// de autenticador; sem ela o iOS oferece Outros Dispositivos (QR Code). Aqui a
// mesma cerimônia usa as funções de baixo nível da lib (startRegistration e
// verifyRegistration). RP ID e desafio continuam vindo do servidor, que valida tudo.
const b64urlParaBytes = valor => {
  const base = String(valor || '').replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(base + '==='.slice((base.length + 3) % 4))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}
const bytesParaB64url = buffer => {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function prepararOpcoesRegistro(opcoes, { plataforma = true } = {}) {
  if (!opcoes || typeof opcoes !== 'object' || !opcoes.challenge || !opcoes.user) throw erroNomeado('OpcoesInvalidas', 'registration options missing')
  const selecao = { ...(opcoes.authenticatorSelection || {}), residentKey: 'required', requireResidentKey: true, userVerification: 'required' }
  if (plataforma) selecao.authenticatorAttachment = 'platform'
  const resultado = { ...opcoes, authenticatorSelection: selecao }
  if (plataforma) resultado.hints = ['client-device']
  return resultado
}

export function deserializarOpcoesRegistro(json, PKC) {
  if (PKC && typeof PKC.parseCreationOptionsFromJSON === 'function') return PKC.parseCreationOptionsFromJSON(json)
  const { challenge, user, excludeCredentials, ...resto } = json
  const resultado = { ...resto, challenge: b64urlParaBytes(challenge).buffer, user: { ...user, id: b64urlParaBytes(user.id).buffer } }
  if (Array.isArray(excludeCredentials)) resultado.excludeCredentials = excludeCredentials.map(c => ({ ...c, id: b64urlParaBytes(c.id).buffer }))
  return resultado
}

// Mesmo formato de serializeCredentialCreationResponse da lib instalada.
export function serializarRegistro(credencial) {
  if (typeof credencial?.toJSON === 'function') return credencial.toJSON()
  return {
    id: credencial.id,
    rawId: credencial.id,
    response: {
      attestationObject: bytesParaB64url(credencial.response.attestationObject),
      clientDataJSON: bytesParaB64url(credencial.response.clientDataJSON),
    },
    type: 'public-key',
    clientExtensionResults: typeof credencial.getClientExtensionResults === 'function' ? credencial.getClientExtensionResults() : {},
    authenticatorAttachment: credencial.authenticatorAttachment ?? undefined,
  }
}

// GET /passkeys pode devolver lista direta ou objeto com a lista.
export function listaPasskeys(data) {
  if (Array.isArray(data)) return data
  return data?.passkeys || data?.all_passkey_identities || []
}

// Uma cerimônia por vez: toques repetidos não abrem várias janelas de biometria.
let cerimoniaEmCurso = null
export function semConcorrencia(executar) {
  if (cerimoniaEmCurso) return Promise.reject(erroNomeado('EmAndamento', 'ceremony in progress'))
  cerimoniaEmCurso = (async () => executar())().finally(() => { cerimoniaEmCurso = null })
  return cerimoniaEmCurso
}

export async function registrarPasskeyPlataforma(auth, { win = typeof window !== 'undefined' ? window : undefined, idsAntes = [], plataforma } = {}) {
  return semConcorrencia(async () => {
    if (!suportaPasskey(win)) throw erroNomeado('NaoSuportado', 'Browser does not support WebAuthn')
    const api = auth?.passkey
    if (!api?.startRegistration || !api?.verifyRegistration || !api?.list) throw erroNomeado('ApiIndisponivel', 'passkey api unavailable')
    const local = plataforma ?? await plataformaDisponivel(win)
    if (!local) throw erroNomeado('SemProvedor', 'no platform authenticator')
    const { data: inicio, error: erroInicio } = await api.startRegistration()
    if (erroInicio) throw erroInicio
    const publicKey = deserializarOpcoesRegistro(prepararOpcoesRegistro(inicio?.options, { plataforma: true }), win.PublicKeyCredential)
    const credencial = await win.navigator.credentials.create({ publicKey })
    if (!credencial) throw erroNomeado('NaoConfirmado', 'empty credential')
    const { error: erroVerificacao } = await api.verifyRegistration({ challengeId: inicio.challenge_id, credential: serializarRegistro(credencial) })
    if (erroVerificacao) throw erroVerificacao
    // Só informa sucesso depois que o servidor lista a nova chave.
    const { data, error: erroLista } = await api.list()
    if (erroLista) throw erroLista
    const lista = listaPasskeys(data)
    const antes = new Set((idsAntes || []).map(String))
    const nova = lista.some(p => p?.id != null && !antes.has(String(p.id))) || lista.length > antes.size
    if (!nova) throw erroNomeado('NaoConfirmado', 'passkey not listed')
    return lista
  })
}

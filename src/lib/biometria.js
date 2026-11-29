import { DOMINIO_PROD, ambienteSupabase } from './dominio.js'
export { DOMINIO_PROD, ambienteSupabase }
// Regras puras do login por passkey (WebAuthn). Sem React nem Supabase.
// Face ID, Touch ID, Android e Windows Hello usam o mesmo padrão WebAuthn.

export function suportaPasskey(win = typeof window !== 'undefined' ? window : undefined) {
  return !!(win && win.isSecureContext !== false && typeof win.PublicKeyCredential === 'function' && win.navigator?.credentials?.get)
}

export function traduzirErroPasskey(err) {
  const nome = String(err?.name || '')
  const codigo = String(err?.code || err?.error_code || '')
  const msg = String(err?.message || '').toLowerCase()
  if (codigo === 'ERROR_CEREMONY_ABORTED' || nome === 'AbortError') return null
  if (nome === 'SecurityError' || /RP_ID|INVALID_DOMAIN/.test(codigo) || /rp ?id|invalid for this domain|invalid domain|relying party/.test(msg)) return 'A biometria deste servidor está configurada para outro domínio. Use o endereço oficial do app ou entre com e-mail e senha.'
  if (msg.includes('does not support webauthn')) return 'Este dispositivo ou navegador não oferece biometria. Entre com e-mail e senha.'
  if (nome === 'NotAllowedError' || msg.includes('not allowed') || msg.includes('cancel')) return 'Biometria cancelada ou não reconhecida. Tente novamente ou entre com e-mail e senha.'
  if (codigo.includes('challenge_expired') || msg.includes('challenge')) return 'A verificação expirou. Toque em Entrar com biometria novamente.'
  if (msg.includes('passkey') && (msg.includes('not found') || msg.includes('no credential'))) return 'Nenhuma biometria cadastrada para esta conta neste dispositivo. Entre com senha e ative em Meu perfil > Segurança.'
  if (msg.includes('disabled') || msg.includes('not enabled') || codigo.includes('passkey_disabled')) return 'Login por biometria ainda não está habilitado. Entre com e-mail e senha.'
  if (msg.includes('failed to fetch') || msg.includes('network')) return 'Sem conexão com a internet. Verifique e tente novamente.'
  return 'Não foi possível entrar com biometria. Entre com e-mail e senha.'
}

// Domínio oficial e ambientes: ./dominio.js (configuração única).

// Evita abrir a biometria quando o domínio da página não pode usar o RP ID do servidor.
export function avisoAmbientePasskey({ url, hostname }) {
  const h = String(hostname || '').toLowerCase()
  const amb = ambienteSupabase(url)
  if (h.startsWith('[') || /^[0-9.]+$/.test(h)) return 'A biometria não funciona em endereço IP. Abra o app por http://localhost:5173.'
  if (amb === 'producao' && h !== DOMINIO_PROD) return 'A biometria deste ambiente funciona somente em https://' + DOMINIO_PROD + '. Entre com e-mail e senha.'
  if (amb === 'dev' && h !== 'localhost') return 'A biometria do ambiente de testes funciona somente em http://localhost:5173.'
  return null
}

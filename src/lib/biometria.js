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
  if (msg.includes('does not support webauthn')) return 'Este dispositivo ou navegador não oferece biometria. Entre com e-mail e senha.'
  if (nome === 'NotAllowedError' || msg.includes('not allowed') || msg.includes('cancel')) return 'Biometria cancelada ou não reconhecida. Tente novamente ou entre com e-mail e senha.'
  if (codigo.includes('challenge_expired') || msg.includes('challenge')) return 'A verificação expirou. Toque em Entrar com biometria novamente.'
  if (msg.includes('passkey') && (msg.includes('not found') || msg.includes('no credential'))) return 'Nenhuma biometria cadastrada para esta conta neste dispositivo. Entre com senha e ative em Meu perfil > Segurança.'
  if (msg.includes('disabled') || msg.includes('not enabled') || codigo.includes('passkey_disabled')) return 'Login por biometria ainda não está habilitado. Entre com e-mail e senha.'
  if (msg.includes('failed to fetch') || msg.includes('network')) return 'Sem conexão com a internet. Verifique e tente novamente.'
  return 'Não foi possível entrar com biometria. Entre com e-mail e senha.'
}

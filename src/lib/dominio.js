// Configuração única dos domínios e ambientes do Almeida Finance.
// O RP ID das passkeys é definido no servidor (Supabase) de cada ambiente.
export const DOMINIO_PROD = 'almeida-finance.vercel.app'
export const URL_PROD = 'https://' + DOMINIO_PROD
export const URL_DEV = 'http://localhost:5173'
export const REF_SUPABASE_PROD = 'ievccupeijzuzhomphwn'
export const REF_SUPABASE_DEV = 'gxfcfpdwyjqcrfssxgbi'

export function ambienteSupabase(url) {
  const u = String(url || '')
  if (u.includes(REF_SUPABASE_PROD)) return 'producao'
  if (u.includes(REF_SUPABASE_DEV)) return 'dev'
  return 'desconhecido'
}

// Base dos links de e-mail (cadastro, recuperação de senha) e de convites.
// Produção sempre usa o domínio oficial, nunca um preview da Vercel.
// Desenvolvimento usa a origem local da página.
export function urlBaseApp({
  supabaseUrl = import.meta.env?.VITE_SUPABASE_URL,
  origem = typeof window !== 'undefined' ? window.location.origin : '',
} = {}) {
  return ambienteSupabase(supabaseUrl) === 'producao' ? URL_PROD : (origem || URL_DEV)
}

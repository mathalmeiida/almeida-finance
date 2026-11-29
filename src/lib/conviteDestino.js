const KEY = 'af_convite_pendente_v1'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function destinoConvite(path, search) {
  const p = new URLSearchParams(search)
  const id = p.get('convite')
  if (!id || !uuid.test(id)) return null
  if (path === '/familia') return '/familia?convite='+id
  if (path === '/acessos' && p.get('aba') === 'empresas') return '/acessos?aba=empresas&convite='+id
  return null
}
export function guardarConvite(path, search) {
  const destino = destinoConvite(path, search)
  if (destino) try { localStorage.setItem(KEY, JSON.stringify({destino, ate: Date.now()+7*86400000})) } catch {}
  return destino
}
export function lerConvite() {
  try { const v=JSON.parse(localStorage.getItem(KEY)||'null'); if(v && v.ate>Date.now()) {const u=new URL(v.destino,window.location.origin); return destinoConvite(u.pathname,u.search)} } catch {}
  return null
}
export function limparConvite() {try {localStorage.removeItem(KEY)} catch {}}

// Testes de exemplo: headers de cache (vercel.json) e service worker sem handler de fetch.
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let falhas = 0
let passou = 0

function teste(nome, fn) {
  try {
    fn()
    passou++
    console.log(`PASS  ${nome}`)
  } catch (e) {
    falhas++
    console.log(`FAIL  ${nome}\n      ${e.message}`)
  }
}
function afirmar(cond, msg) { if (!cond) throw new Error(msg) }

let cfg = null
teste('vercel.json é JSON válido', () => {
  cfg = JSON.parse(readFileSync(resolve(raiz, 'vercel.json'), 'utf8'))
})

const cache = (source) => {
  const h = (cfg?.headers || []).find((x) => x.source === source)
  return h?.headers?.find((x) => x.key.toLowerCase() === 'cache-control')?.value || ''
}

teste('rewrite SPA para /index.html preservado', () => {
  afirmar((cfg?.rewrites || []).some((r) => r.destination === '/index.html'), 'rewrite ausente')
})

teste('manifest referenciado no index.html é revalidado', () => {
  const html = readFileSync(resolve(raiz, 'index.html'), 'utf8')
  const m = html.match(/<link[^>]*rel=["']manifest["'][^>]*href=["']([^"']+)["']/i)
  afirmar(m, 'link manifest não encontrado')
  // O "source" dos headers da Vercel casa só com o pathname: a query de
  // versão (?v=4) não faz parte da comparação.
  const caminho = new URL(m[1], 'https://exemplo.invalid').pathname
  const v = cache(caminho)
  afirmar(/no-cache|must-revalidate|max-age=0/.test(v), `sem revalidação para ${caminho}: "${v}"`)
})

teste('/sw.js é revalidado', () => {
  afirmar(/must-revalidate|no-cache/.test(cache('/sw.js')), 'sem revalidação')
})

teste('/index.html é revalidado', () => {
  afirmar(/must-revalidate|no-cache/.test(cache('/index.html')), 'sem revalidação')
})

teste('/assets/(.*) é imutável com max-age de 1 ano', () => {
  const v = cache('/assets/(.*)')
  afirmar(v.includes('immutable') && v.includes('max-age=31536000'), `valor: "${v}"`)
})

teste('public/sw.js não possui handler de fetch', () => {
  const sw = readFileSync(resolve(raiz, 'public/sw.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  afirmar(!/addEventListener\s*\(\s*['"`]fetch['"`]/.test(sw), 'handler addEventListener fetch encontrado')
  afirmar(!/\bonfetch\b/.test(sw), 'onfetch encontrado')
})

console.log(`\n${passou} passaram, ${falhas} falharam`)
if (falhas > 0) process.exit(1)
console.log('OK — todos os testes passaram')

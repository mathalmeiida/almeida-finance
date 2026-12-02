// Confere se todo link interno (to=, navigate(), href=, location.assign) aponta
// para uma rota declarada em src/App.jsx. Uso: node tests/ferramentas/verificar-rotas.mjs
// Sai com código 1 se encontrar link quebrado.
import { readFileSync, readdirSync } from 'fs'
import { join, sep } from 'path'
import { fileURLToPath } from 'url'

const raiz = fileURLToPath(new URL('../../', import.meta.url)).replace(/[\\/]$/, '') + sep
const app = readFileSync(join(raiz, 'src/App.jsx'), 'utf8')
const rotas = new Set([...app.matchAll(/path="([^"]+)"/g)].map(m => m[1]))
const dinamicas = [...rotas].filter(r => r.includes(':')).map(r => new RegExp('^' + r.replace(/:[^/]+/g, '[^/]+') + '$'))

const arquivos = d => readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? arquivos(join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [join(d, e.name)] : [])

// Prefixos que são arquivos estáticos, não rotas do app.
const ESTATICOS = ['/branding', '/ocr', '/assets', '/icons', '/manifest', '/sw.js', '/favicon']
const quebrados = new Map()
for (const f of arquivos(join(raiz, 'src'))) {
  const s = readFileSync(f, 'utf8')
  const re = /(?:\bto=\{?|navigate\(|location\.assign\(|href=\{?)\s*['"`](\/[A-Za-z0-9\-/_]*)/g
  for (const m of s.matchAll(re)) {
    const r = (m[1].replace(/\/$/, '') || '/')
    if (ESTATICOS.some(p => r.startsWith(p))) continue
    if (rotas.has(r) || dinamicas.some(d => d.test(r))) continue
    if (!quebrados.has(r)) quebrados.set(r, new Set())
    quebrados.get(r).add(f.slice(raiz.length))
  }
}
if (!quebrados.size) {
  console.log(`OK — ${rotas.size} rotas declaradas; nenhum link interno quebrado`)
} else {
  for (const [r, fs] of quebrados) console.log(`FALHA — link para ${r} sem rota: ${[...fs].join(', ')}`)
  process.exitCode = 1
}

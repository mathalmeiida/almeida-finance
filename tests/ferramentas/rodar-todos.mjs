// Executa cada arquivo de teste unitário separadamente (sem parar no primeiro
// erro) e resume o resultado. Lê a lista do script test:unit do package.json,
// para não haver duas listas diferentes. Compatível com Windows (spawnSync,
// sem depender de && nem de %ERRORLEVEL% do cmd).
// Uso: node tests/ferramentas/rodar-todos.mjs
import { readFileSync } from 'fs'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'

const raiz = fileURLToPath(new URL('../../', import.meta.url))
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
const arquivos = [...pkg.scripts['test:unit'].matchAll(/node\s+(\S+\.mjs)/g)].map(m => m[1])

const resultados = []
for (const arq of arquivos) {
  const r = spawnSync(process.execPath, [arq], { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const saida = `${r.stdout || ''}${r.stderr || ''}`
  // Dois formatos convivem: "PASS/FALHA — ..." e "✓/✗ ..." (testes do PR #5).
  const pass = (saida.match(/^\s*(PASS\b|✓)/gm) || []).length
  const falhas = saida.split('\n').filter(l => /^\s*(FALHA\b|✗)/.test(l))
  resultados.push({ arq, codigo: r.status, pass, falhas, erro: r.status !== 0 && !falhas.length ? saida.slice(-600) : '' })
}

let ruins = 0
for (const r of resultados) {
  const ok = r.codigo === 0 && !r.falhas.length
  if (!ok) ruins++
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${r.arq} — ${r.pass} PASS, código ${r.codigo}`)
  for (const f of r.falhas) console.log(`        ${f.trim()}`)
  if (r.erro) console.log(`        ${r.erro.replace(/\n/g, '\n        ')}`)
}
const total = resultados.reduce((s, r) => s + r.pass, 0)
console.log(`\n${arquivos.length} arquivos, ${total} verificações PASS, ${ruins} arquivo(s) com falha`)
process.exitCode = ruins ? 1 : 0

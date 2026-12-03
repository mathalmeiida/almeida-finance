// Verificador estático do código-fonte (sem build): sintaxe, imports/exports relativos e
// identificadores não definidos (inclui uso antes da declaração). Criado na auditoria 2026-12
// porque o ambiente da auditoria não tinha npm; roda em segundos e pega erros que só apareceriam
// em tempo de execução (ex.: ReferenceError em um callback raramente acionado).
//
// Requer o pacote "typescript" (apenas como ferramenta): npm i -D typescript
// Uso: node tests/ferramentas/verificar-codigo.mjs
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, resolve, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let ts
try { ts = require('typescript') } catch {
  console.log('Pacote "typescript" não encontrado. Instale com: npm i -D typescript')
  process.exit(2)
}

// fileURLToPath: no Windows, URL.pathname vira "/C:/..." com espaços como %20.
const raiz = resolve(fileURLToPath(new URL('../../', import.meta.url)))
const src = join(raiz, 'src')
// Ignora __tests__ e *.test.js: dependem de vitest (globais como expect), que não é instalado.
const listar = (d, o = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { f !== '__tests__' && listar(p, o) } else if (/\.jsx?$/.test(f) && !/\.test\.jsx?$/.test(f)) o.push(p) } return o }
const arquivos = listar(src)
const problemas = []
const rel = (f) => f.replace(raiz + sep, '').replace(raiz + '/', '').replace(/\\/g, '/')

// 1) sintaxe
for (const f of arquivos) {
  const r = ts.transpileModule(readFileSync(f, 'utf8'), { fileName: f, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.Preserve, allowJs: true } })
  for (const d of r.diagnostics) problemas.push(`SINTAXE ${rel(f)}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`)
}

// 2) imports/exports relativos
const resolver = (de, spec) => { const b = resolve(dirname(de), spec); return [b, b + '.js', b + '.jsx', b + '.mjs', b + '/index.js', b + '/index.jsx'].find(c => existsSync(c) && statSync(c).isFile()) }
const cache = {}
const exportsDe = (f) => {
  if (cache[f]) return cache[f]
  const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX)
  const ex = new Set(); let estrela = false
  sf.forEachChild(n => {
    const exp = n.modifiers?.some(x => x.kind === ts.SyntaxKind.ExportKeyword)
    const def = n.modifiers?.some(x => x.kind === ts.SyntaxKind.DefaultKeyword)
    if (exp) { if (def) ex.add('default'); if (n.name) ex.add(n.name.text); n.declarationList?.declarations.forEach(x => x.name.text && ex.add(x.name.text)) }
    if (ts.isExportDeclaration(n)) { if (!n.exportClause) estrela = true; else n.exportClause.elements?.forEach(e => ex.add(e.name.text)) }
    if (ts.isExportAssignment(n)) ex.add('default')
  })
  return (cache[f] = { ex, estrela })
}
for (const f of arquivos) {
  const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX)
  sf.forEachChild(n => {
    if (!ts.isImportDeclaration(n) || !n.moduleSpecifier.text.startsWith('.')) return
    const spec = n.moduleSpecifier.text
    if (/\.(css|png|jpe?g|svg|webp)$/.test(spec)) { if (!existsSync(resolve(dirname(f), spec))) problemas.push(`ASSET AUSENTE ${rel(f)}: ${spec}`); return }
    const alvo = resolver(f, spec)
    if (!alvo) { problemas.push(`IMPORT QUEBRADO ${rel(f)}: ${spec}`); return }
    const { ex, estrela } = exportsDe(alvo); const c = n.importClause
    if (!c || estrela) return
    if (c.name && !ex.has('default')) problemas.push(`SEM DEFAULT ${rel(f)}: ${spec}`)
    if (c.namedBindings && ts.isNamedImports(c.namedBindings)) c.namedBindings.elements.forEach(e => { const nome = (e.propertyName || e.name).text; if (!ex.has(nome)) problemas.push(`EXPORT AUSENTE ${rel(f)}: ${spec} -> ${nome}`) })
  })
}

// 3) identificadores não definidos / uso antes da declaração
const programa = ts.createProgram(arquivos, {
  allowJs: true, checkJs: true, noEmit: true, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, skipLibCheck: true, types: [],
  lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
})
const CODIGOS = [2304, 2552, 2448, 2449, 2451, 2454, 2300, 2393, 2528]
const GLOBAIS_DO_VITE = /__APP_VERSION__|__APP_BUILD__/ // definidos em vite.config.js (define)
for (const sf of programa.getSourceFiles()) {
  // O TypeScript normaliza caminhos com "/"; no Windows src usa "\".
  if (!sf.fileName.replace(/\\/g, '/').startsWith(src.replace(/\\/g, '/'))) continue
  for (const d of programa.getSemanticDiagnostics(sf)) {
    if (!CODIGOS.includes(d.code)) continue
    const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ')
    if (GLOBAIS_DO_VITE.test(msg)) continue
    problemas.push(`${rel(sf.fileName)}:${sf.getLineAndCharacterOfPosition(d.start).line + 1}: ${msg}`)
  }
}

const unicos = [...new Set(problemas)]
if (unicos.length) { console.log(`✗ ${unicos.length} problema(s):\n  ` + unicos.join('\n  ')); process.exit(1) }
console.log(`✓ ${arquivos.length} arquivos: sintaxe, imports/exports e identificadores sem problemas`)

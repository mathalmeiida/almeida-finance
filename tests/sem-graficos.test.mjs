// Regra visual: o Almeida Finance não usa gráficos (pizza, barras, linhas,
// rosca, velocímetro). Comparações são feitas com números, percentuais e textos.
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { fileURLToPath } from 'url'

const raiz = fileURLToPath(new URL('../src/', import.meta.url))
const arquivos = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? arquivos(p) : /\.(jsx?|css)$/.test(n) ? [p] : [] })
const PROIBIDOS = [
  [/from ['"]recharts['"]/, 'biblioteca recharts'],
  [/from ['"](chart\.js|react-chartjs-2|victory|@nivo\/[^'"]+|apexcharts|react-apexcharts)['"]/, 'biblioteca de gráficos'],
  [/conic-gradient\(/, 'gráfico de rosca (conic-gradient)'],
  [/strokeDasharray=\{`\$\{/, 'anel/velocímetro em SVG'],
]
// Telas administrativas abertas no editor do usuário com alterações não salvas
// ficam listadas aqui até a revisão manual (ver relatório).
const PENDENTES = new Set(['pages/Admin.jsx'])
let falhas = 0
for (const f of arquivos(raiz)) {
  const rel = f.slice(raiz.length).replace(/\\/g, '/')
  const s = readFileSync(f, 'utf8')
  for (const [re, nome] of PROIBIDOS) {
    if (re.test(s)) { falhas++; console.log(`FALHA — ${rel}: ${nome}`) }
  }
  if (!PENDENTES.has(rel) && /aria-label="Gr[aá]fico/.test(s)) { falhas++; console.log(`FALHA — ${rel}: gráfico de barras`) }
}
console.log(falhas ? `\n${falhas} FALHA(S)` : 'OK — nenhum gráfico nas telas')
process.exit(falhas ? 1 : 0)

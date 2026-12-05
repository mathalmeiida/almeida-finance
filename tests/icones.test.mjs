// Ícones do app: arte oficial sangrada até a borda, opaca, sem cantos brancos,
// sem moldura e sem arredondamento no arquivo (o SO aplica a máscara).
import sharp from 'sharp'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

let falhas = 0
const assert = (n, c, d = '') => { if (!c) falhas++; console.log(`${c ? 'PASS' : 'FALHA'} — ${n} ${d}`) }
const B = fileURLToPath(new URL('../public/branding/', import.meta.url))
const BORDO = [0x55, 0x01, 0x19]
const dist = (d, i) => Math.max(Math.abs(d[i] - BORDO[0]), Math.abs(d[i + 1] - BORDO[1]), Math.abs(d[i + 2] - BORDO[2]))

const icones = [['almeida-finance-logo.png', 512], ['icon-512.png', 512], ['icon-192.png', 192], ['icon-maskable.png', 512], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]
for (const [arq, n] of icones) {
  const { data, info } = await sharp(B + arq).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert(`${arq} tem ${n}×${n}`, info.width === n && info.height === n)
  let transparente = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) transparente++
  assert(`${arq}: totalmente opaco`, transparente === 0)
  // Toda a borda externa (inclusive os cantos) é bordô: sem resíduo branco, moldura ou arredondamento.
  let pior = 0
  for (let k = 0; k < n; k++) for (const [x, y] of [[k, 0], [k, n - 1], [0, k], [n - 1, k]]) pior = Math.max(pior, dist(data, (y * n + x) * 4))
  assert(`${arq}: borda e cantos no bordô oficial`, pior <= 30, `(Δmáx=${pior})`)
  // A carteira branca continua presente no centro.
  let brancos = 0
  for (let y = n >> 2; y < (3 * n) >> 2; y++) for (let x = n >> 2; x < (3 * n) >> 2; x++) { const i = (y * n + x) * 4; if (data[i] > 230 && data[i + 1] > 230 && data[i + 2] > 230) brancos++ }
  if (n >= 180) assert(`${arq}: carteira branca preservada`, brancos > n * n * 0.02, `(${brancos} px)`)
}
const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'))
assert('manifest: ícones 192, 512 e maskable versionados', ['192x192', '512x512'].every(s => manifest.icons.some(i => i.sizes === s && /\?v=\d+/.test(i.src))) && manifest.icons.some(i => i.purpose === 'maskable' && /\?v=\d+/.test(i.src)))
assert('manifest: cores no bordô oficial', manifest.theme_color === '#550119' && manifest.background_color === '#550119')
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
assert('index.html: favicon e apple-touch versionados', /apple-touch-icon\.png\?v=\d+/.test(html) && /favicon-32\.png\?v=\d+/.test(html))
assert('index.html: sem referência à logo antiga', !html.includes('af-icone'))

console.log(falhas === 0 ? '\nOK — todos os testes passaram' : `\n${falhas} FALHA(S)`)
if (falhas) process.exitCode = 1

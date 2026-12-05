/**
 * gerar-icones-pwa.mjs
 * Gera a identidade visual do Almeida Finance a partir da imagem oficial
 * (carteira branca + espiga dourada sobre bordô): src/assets/almeida-finance-original.png
 *
 * Único tratamento aplicado: os cantos brancos externos (fora do quadrado
 * arredondado) são preenchidos com o mesmo bordô do fundo. Nada é redesenhado,
 * esticado ou recortado; não há moldura, sombra nem arredondamento no arquivo.
 * O sistema operacional aplica a máscara (squircle/círculo) por conta própria.
 *
 * Saída (todas quadradas, opacas, sangradas até a borda):
 *   public/branding/almeida-finance-logo.png  512  — logo usada dentro do app
 *   public/branding/icon-512.png              512  — PWA (any)
 *   public/branding/icon-192.png              192  — PWA (any)
 *   public/branding/icon-maskable.png         512  — PWA (maskable); a arte já
 *                                                    cabe na safe zone de 80%
 *   public/branding/apple-touch-icon.png      180  — iOS
 *   public/branding/favicon-32.png             32  — navegador
 *
 * Uso: node scripts/gerar-icones-pwa.mjs [caminho-da-imagem-original]
 */
import sharp from 'sharp'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FONTE = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'src', 'assets', 'almeida-finance-original.png')
const OUT = path.join(ROOT, 'public', 'branding')

const LIMIAR = 30   // distância (máx. por canal) a partir da qual o pixel não é bordô
const DILATAR = 2   // px extras para absorver o antisserrilhado da borda branca

async function prepararMestre() {
  const { data, info } = await sharp(FONTE).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  if (w !== h) throw new Error(`A imagem original precisa ser quadrada (recebido ${w}×${h}); não será esticada.`)

  // Bordô oficial: mediana de uma faixa de fundo puro à esquerda da carteira.
  const amostras = [[], [], []]
  for (let y = Math.round(h * 0.3); y < Math.round(h * 0.7); y += 2)
    for (let x = Math.round(w * 0.02); x < Math.round(w * 0.18); x += 2)
      for (let k = 0; k < 3; k++) amostras[k].push(data[(y * w + x) * 3 + k])
  const bordo = amostras.map(a => a.sort((p, q) => p - q)[a.length >> 1])

  const dist = i => Math.max(Math.abs(data[i] - bordo[0]), Math.abs(data[i + 1] - bordo[1]), Math.abs(data[i + 2] - bordo[2]))

  // Flood fill a partir das bordas: só alcança o que é claro E conectado à borda
  // externa (os cantos brancos). A carteira e a espiga ficam isoladas pelo bordô.
  const mascara = new Uint8Array(w * h)
  const fila = new Int32Array(w * h)
  let ini = 0, fim = 0
  const semear = p => { if (!mascara[p] && dist(p * 3) > LIMIAR) { mascara[p] = 1; fila[fim++] = p } }
  for (let x = 0; x < w; x++) { semear(x); semear((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { semear(y * w); semear(y * w + w - 1) }
  while (ini < fim) {
    const p = fila[ini++], x = p % w, y = (p / w) | 0
    if (x > 0) semear(p - 1); if (x < w - 1) semear(p + 1)
    if (y > 0) semear(p - w); if (y < h - 1) semear(p + w)
  }

  // Trava de segurança: o preenchimento não pode chegar perto da arte central.
  const margem = Math.round(w * 0.22)
  for (let y = margem; y < h - margem; y++)
    for (let x = margem; x < w - margem; x++)
      if (mascara[y * w + x]) throw new Error('Preenchimento alcançou a área da logo; abortado para não alterá-la.')

  // Dilatação curta para eliminar o halo claro do antisserrilhado.
  let atual = mascara
  for (let r = 0; r < DILATAR; r++) {
    const prox = atual.slice()
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (atual[p]) continue
      if ((x > 0 && atual[p - 1]) || (x < w - 1 && atual[p + 1]) || (y > 0 && atual[p - w]) || (y < h - 1 && atual[p + w])) prox[p] = 1
    }
    atual = prox
  }

  let trocados = 0
  for (let p = 0; p < w * h; p++) if (atual[p]) { data.set(bordo, p * 3); trocados++ }

  // Conferência: nenhuma borda externa pode conter pixel fora do bordô.
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (dist((y * w + x) * 3) > LIMIAR) throw new Error(`Resíduo claro na borda (${x},${y})`)
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (dist((y * w + x) * 3) > LIMIAR) throw new Error(`Resíduo claro na borda (${x},${y})`)

  const hex = '#' + bordo.map(v => v.toString(16).padStart(2, '0')).join('')
  console.log(`Original ${w}×${h} · bordô ${hex} · ${trocados} px de canto preenchidos (${(100 * trocados / (w * h)).toFixed(2)}%)`)
  return { mestre: sharp(data, { raw: { width: w, height: h, channels: 3 } }), hex }
}

async function main() {
  const { mestre, hex } = await prepararMestre()
  const buf = await mestre.png().toBuffer()
  const saidas = [
    ['almeida-finance-logo.png', 512],
    ['icon-512.png', 512],
    ['icon-192.png', 192],
    ['icon-maskable.png', 512],
    ['apple-touch-icon.png', 180],
    ['favicon-32.png', 32],
  ]
  for (const [nome, n] of saidas) {
    await sharp(buf).resize(n, n, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(path.join(OUT, nome))
    console.log(`✓ ${nome} (${n}×${n})`)
  }
  console.log(`\nIdentidade gerada. Cor de fundo oficial: ${hex}`)
}

main().catch(err => { console.error('Erro:', err.message); process.exit(1) })

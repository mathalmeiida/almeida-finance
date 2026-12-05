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

// Caixa da arte (carteira + espiga): pixels que não são bordô.
async function caixaDaArte(buf) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h, channels: c } = info
  const b = [data[0], data[1], data[2]]
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  const pontos = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * c
    if (Math.max(Math.abs(data[i] - b[0]), Math.abs(data[i + 1] - b[1]), Math.abs(data[i + 2] - b[2])) > LIMIAR) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      pontos.push(x, y)
    }
  }
  return { x0, y0, x1, y1, pontos }
}

// Ícone n×n com a arte ocupando `fracao` do lado (maior dimensão), centrada,
// sobre o bordô oficial. Nada é redesenhado: só recorte, escala e preenchimento.
async function iconeComArte(buf, caixa, hex, n, fracao) {
  const bw = caixa.x1 - caixa.x0 + 1, bh = caixa.y1 - caixa.y0 + 1
  const escala = (n * fracao) / Math.max(bw, bh)
  const aw = Math.max(1, Math.round(bw * escala)), ah = Math.max(1, Math.round(bh * escala))
  const arte = await sharp(buf).extract({ left: caixa.x0, top: caixa.y0, width: bw, height: bh }).resize(aw, ah, { kernel: 'lanczos3' }).png().toBuffer()
  return sharp({ create: { width: n, height: n, channels: 3, background: hex } })
    .composite([{ input: arte, left: Math.round((n - aw) / 2), top: Math.round((n - ah) / 2) }])
    .png({ compressionLevel: 9 })
}

// Maior fração em que toda a arte cabe no círculo seguro do maskable (raio 40%).
function fracaoMaskable(caixa) {
  const bw = caixa.x1 - caixa.x0 + 1, bh = caixa.y1 - caixa.y0 + 1, lado = Math.max(bw, bh)
  const cx = (caixa.x0 + caixa.x1) / 2, cy = (caixa.y0 + caixa.y1) / 2
  let rMax = 0
  for (let i = 0; i < caixa.pontos.length; i += 2) rMax = Math.max(rMax, Math.hypot(caixa.pontos[i] - cx, caixa.pontos[i + 1] - cy))
  // raio da arte no ícone = rMax * (n*f/lado) ≤ 0,40 n, com 2% de folga
  return Math.min(0.8, (0.38 * lado) / rMax)
}

const FRACAO_PADRAO = 0.8 // arte ocupa ~80% da área útil nos ícones padrão

async function main() {
  const { mestre, hex } = await prepararMestre()
  const buf = await mestre.png().toBuffer()
  // A logo usada dentro do app continua idêntica ao original.
  await sharp(buf).resize(512, 512, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(path.join(OUT, 'almeida-finance-logo.png'))
  console.log('✓ almeida-finance-logo.png (512×512, original)')
  const caixa = await caixaDaArte(buf)
  const fMask = fracaoMaskable(caixa)
  const saidas = [
    ['icon-512.png', 512, FRACAO_PADRAO],
    ['icon-192.png', 192, FRACAO_PADRAO],
    ['icon-maskable.png', 512, fMask],
    ['apple-touch-icon.png', 180, FRACAO_PADRAO],
    ['favicon-32.png', 32, FRACAO_PADRAO],
  ]
  for (const [nome, n, f] of saidas) {
    await (await iconeComArte(buf, caixa, hex, n, f)).toFile(path.join(OUT, nome))
    console.log(`✓ ${nome} (${n}×${n}, arte em ${(f * 100).toFixed(0)}% do lado)`)
  }
  console.log(`\nIdentidade gerada. Cor de fundo oficial: ${hex}`)
}

main().catch(err => { console.error('Erro:', err.message); process.exit(1) })

import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'

// Versão real do app (package.json) e, quando o build roda na Vercel, o commit
// publicado (variável pública de sistema da Vercel — não é segredo).
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))
const commit = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7)

// OCR local (tesseract.js): copia worker, núcleo WASM e idioma português de
// node_modules para public/ocr (ignorado no git), servidos da própria origem.
// Só são baixados pelo navegador quando o usuário importa um PDF digitalizado.
function copiarArquivosOcr() {
  return {
    name: 'af-copiar-ocr',
    buildStart() {
      const destino = new URL('./public/ocr/', import.meta.url)
      const lang = new URL('./public/ocr/lang/', import.meta.url)
      mkdirSync(lang, { recursive: true })
      const copiar = (de, para) => { const o = new URL(de, import.meta.url); if (existsSync(o)) copyFileSync(o, para) }
      copiar('./node_modules/tesseract.js/dist/worker.min.js', new URL('worker.min.js', destino))
      for (const n of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
        copiar(`./node_modules/tesseract.js-core/${n}`, new URL(n, destino))
      }
      copiar('./node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz', new URL('por.traineddata.gz', lang))
    },
  }
}

// preconnect ao Supabase do proprio ambiente (VITE_SUPABASE_URL): DEV aponta para DEV.
// Sem a variavel (ou com URL invalida), nenhuma tag e emitida.
function preconnectSupabase() {
  let origem = ''
  return {
    name: 'af-preconnect-supabase',
    configResolved(cfg) {
      const env = loadEnv(cfg.mode, cfg.envDir || process.cwd(), 'VITE_')
      try { origem = new URL(env.VITE_SUPABASE_URL || '').origin } catch { origem = '' }
    },
    transformIndexHtml() {
      if (!origem) return []
      return [{ tag: 'link', attrs: { rel: 'preconnect', href: origem, crossorigin: '' }, injectTo: 'head-prepend' }]
    },
  }
}
export default defineConfig({
  plugins: [react(), copiarArquivosOcr(), preconnectSupabase()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(commit),
  },
  build: {
    rollupOptions: {
      output: {
        // Vendors pesados em chunks próprios e cacheáveis. pdfjs-dist, xlsx e
        // tesseract.js ficam de fora de propósito: continuam carregados sob
        // demanda via import() dinâmico. Não há chunk "vendor" genérico, para
        // não arrastar bibliotecas lazy para o carregamento inicial.
        manualChunks(id) {
          const p = id.replace(/\\/g, '/')
          if (!p.includes('/node_modules/')) return undefined
          if (/\/node_modules\/(react-router-dom|react-router|@remix-run\/router)\//.test(p)) return 'vendor-router'
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(p)) return 'vendor-react'
          if (p.includes('/node_modules/@supabase/')) return 'vendor-supabase'
          if (/\/node_modules\/(recharts|recharts-scale|victory-vendor|d3-[^/]+|internmap)\//.test(p)) return 'vendor-charts'
          if (p.includes('/node_modules/lucide-react/')) return 'vendor-icons'
          return undefined
        },
      },
    },
  },
})

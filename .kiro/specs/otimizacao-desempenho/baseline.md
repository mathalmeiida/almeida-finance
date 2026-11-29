# Linha de base de build (antes da otimização)

Comando: `npm run build` (vite v5.4.21, 2375 módulos, build em 9,47 s). Tamanhos em kB (bruto / gzip), conforme saída do Vite.

## Todos os arquivos gerados

| Arquivo | Bruto | Gzip |
|---|---|---|
| dist/index.html | 2,86 | 1,08 |
| assets/index-ZDIAgU2n.js (entrada) | 2.027,42 | 535,04 |
| assets/pdf-T9__9xN8.js (pdfjs-dist, dinâmico) | 501,84 | 150,33 |
| assets/xlsx-CVny20fG.js (xlsx, dinâmico) | 499,54 | 163,12 |
| assets/pdf.worker.min-DjJoeDqY.mjs (worker) | 1.103,95 | n/d |
| assets/index-9xHk-lOv.css | 116,52 | 20,90 |
| assets/index-C2BXNto2.js | 14,86 | 6,45 |
| assets/pdf.worker.min-B3QhnGq-.js | 0,07 | 0,09 |

Aviso do Vite: chunks acima de 500 kB (entrada, pdf, xlsx).

## JavaScript necessário no carregamento inicial

`dist/index.html` contém apenas `<script type="module" src="/assets/index-ZDIAgU2n.js">` e o CSS `index-9xHk-lOv.css`. Não há `modulepreload`.

- JS inicial: **2.027,42 kB bruto / 535,04 kB gzip** (um único chunk).
- CSS inicial: 116,52 kB bruto / 20,90 kB gzip.
- Meta do requisito: reduzir o JS inicial gzip em ≥ 40% (alvo ≤ ~321 kB gzip).

## Módulos mais pesados

Não há code splitting por rota: todas as páginas, `recharts`, `lucide-react`, `@supabase/supabase-js`, `react`, `react-dom` e `react-router-dom` estão no chunk de entrada. Apenas `pdfjs-dist` (pdf-*.js + worker), `xlsx` e o `tesseract.js` (arquivos em `dist/ocr`) já são carregados sob demanda. O Vite não imprime tamanho por módulo; a divisão por módulo individual de `node_modules` não foi medida nesta tarefa.

# Resultado da otimização de desempenho

Comando: `npm run build` (vite v5.4.21, 2375 módulos, concluído em 10,04 s, sem erros). Tamanhos em kB (bruto / gzip).

## Antes x depois (carregamento inicial)

`dist/index.html` carrega o script de entrada `index-ChR2Xlra.js` e faz `modulepreload` de 4 vendors.

| Arquivo inicial | Bruto | Gzip |
|---|---|---|
| index-ChR2Xlra.js (entrada) | 350,60 | 98,79 |
| vendor-react | 142,35 | 45,62 |
| vendor-router | 22,92 | 8,46 |
| vendor-supabase | 228,74 | 59,50 |
| vendor-icons | 50,30 | 9,09 |
| **Total JS inicial** | **794,91** | **221,46** |

| Métrica | Antes | Depois | Redução |
|---|---|---|---|
| JS inicial bruto | 2.027,42 | 794,91 | 60,8 % |
| JS inicial gzip | 535,04 | 221,46 | **58,6 %** |
| CSS inicial bruto | 116,52 | 101,14 | 13,2 % |
| CSS inicial gzip | 20,90 | 18,17 | 13,1 % |

Meta de ≥ 40 % no gzip (alvo ≤ ~321 kB): **atingida** (58,6 %).

## Chunks fora do carregamento inicial (sob demanda)

- vendor-charts (recharts): 424,28 / 113,92 gzip. Só é baixado pelas páginas que usam gráficos.
- xlsx: 499,54 / 163,12 gzip (dinâmico).
- pdf (pdfjs-dist): 501,84 / 150,33 gzip (dinâmico); worker `pdf.worker.min-*.mjs` 1.103,95 (dinâmico).
- tesseract.js continua em `dist/ocr`, carregado sob demanda.
- Páginas em chunks próprios, por exemplo: ImportacaoInteligente 100,98 / 32,93; PossoCComprar 77,94 / 16,47; Despesas 77,63 / 19,18; Admin 57,84 / 14,26; Cartoes 56,66 / 14,03; Acessos 45,58 / 12,53; Configuracoes 43,23 / 10,67.
- Divisão de CSS por rota: GrupoFamiliar 2,50, Admin 3,28, PlanosAcessos 10,32.

## Verificação de `dist/index.html`

- Contém `<link rel="preconnect" href="https://ievccupeijzuzhomphwn.supabase.co" crossorigin>` (linha 4).
- Os únicos `modulepreload` são vendor-react, vendor-router, vendor-supabase e vendor-icons. Não há preload de pdf, xlsx, tesseract nem vendor-charts.
- Aviso do Vite sobre chunks > 500 kB permanece apenas para `pdf` (501,84), que é dinâmico e não está no carregamento inicial.

## Otimizações aplicadas

1. Cache de dados em memória (`src/lib/queryCache.js`) com dedupe de requisições, TTL e invalidação por recurso; limpeza no logout.
2. Hooks de receitas, despesas, cartões, investimentos e benefícios usam o cache. A consulta de recorrentes de `useReceitas` deixou de ser duplicada.
3. `manualChunks` no `vite.config.js` (vendors e grupos de domínio) e rotas convertidas para lazy com `lazyComRecuperacao` (um reload controlado em falha de chunk).
4. `Suspense` dentro do `Layout` com `RotaFallback` discreto. Sidebar e navegação ficam visíveis durante o carregamento.
5. Pré-carregamento de rota ao passar o mouse ou tocar nos itens de menu.
6. Memoização de `navGrupos`, `NavegacaoInferior` e dos `value` dos provedores de contexto.
7. `preconnect` ao Supabase, atributos de dimensão nas imagens e headers de cache no `vercel.json`.

## Testes

- `npm run test:unit`: 15 arquivos, todos passaram (executado na Tarefa 9).
- Playwright simulados (`empresa-estornos-simulado`, `empresa-financeiro-simulado`): 7 passaram (Tarefa 9).
- Build final: sem erros.

## Pendências

- Testes opcionais não escritos: 2.2 (propriedades do cache), 3.3, 5.4 (propriedade de reload único), 6.3, 7.3 (medição de re-renders) e 8.4 (`vercel.json` e `sw.js`).
- Redução de colunas dos `select('*')` não foi aplicada; os hooks mantêm `select('*')`.
- Sem medição em dispositivo real (LCP, tempo de carregamento em rede lenta); os números acima vêm só do tamanho do build.
- Não foi verificado se o `vercel.json` define cabeçalho específico para `manifest.webmanifest`.
- `dist/index.html` foi conferido por leitura local; não houve deploy nem teste em produção.

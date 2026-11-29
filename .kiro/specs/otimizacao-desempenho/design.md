# Documento de Design

## Overview

Esta feature otimiza o desempenho do Almeida Finance sem alterar comportamento visível, cálculos, layout aprovado ou regras de segurança. O trabalho tem três frentes que se combinam:

1. **Carregamento sob demanda**: dividir o bundle do Vite por rota e por grupo de domínio (Pessoal, Família, Empresas, Consultoria, Administração), isolar bibliotecas pesadas de vendor (`react`, `react-dom`, `react-router-dom`, `@supabase/supabase-js`, `recharts`, `lucide-react`) em chunks próprios, e preservar os `import()` dinâmicos existentes de `pdfjs-dist`, `xlsx` e `tesseract.js`.
2. **Cache de dados do Supabase**: uma camada fina de cache em memória, chaveada por ambiente + usuário + recurso + parâmetros, que deduplica requisições concorrentes, serve dados dentro de uma janela curta de validade (TTL) e é invalidada por recurso após escritas e totalmente limpa no logout.
3. **Fluidez de UI**: `Suspense` com fallback interno dentro do `Layout` (nav sempre visível), memoização pontual comprovada por medição, e ajustes de assets/PWA (preconnect, atributos de imagem, headers de cache) sem alterar aparência.

Linguagem de implementação: JavaScript/JSX (React 18 + Vite 5), consistente com o código-fonte existente.

## Architecture

```
src/
  lib/
    queryCache.js          (NOVO) — cache em memória + dedupe + TTL + invalidação
    routeChunks.js         (NOVO) — mapeamento de grupo→import() para preload sob demanda
  components/
    Layout.jsx             (AJUSTE) — Suspense interno, preload on hover/touch, memo
    NavegacaoInferior.jsx  (AJUSTE) — React.memo
    RotaFallback.jsx       (NOVO) — esqueleto discreto usado como fallback de Suspense
  App.jsx                  (AJUSTE) — React.lazy nas rotas elegíveis, agrupadas por domínio
  hooks/
    useReceitas.js, useDespesas.js, useCartoes.js,
    useInvestimentos.js, useBeneficios.js        (AJUSTE) — usam queryCache + select de colunas
vite.config.js                                   (AJUSTE) — manualChunks
vercel.json                                       (AJUSTE) — headers de cache
index.html                                        (AJUSTE) — preconnect
tests/
  cache-dados.test.mjs                            (NOVO)
.kiro/specs/otimizacao-desempenho/
  baseline.md                                      (NOVO, gerado na Tarefa 1)
  resultado.md                                      (NOVO, gerado na validação final)
```

Nenhum componente protegido é alterado em comportamento: `Dashboard.jsx`, `CalendarioFinanceiroHome.jsx`, `Calendario.jsx`, `biometria.js`, `EmpresaFinanceiro.jsx`, `empresaFinanceiro.js`, `supabase.js` (cliente), migrations e funções RPC permanecem como estão (a página `Acessos`, que usa `EmpresaFinanceiro`, passa a ser carregada via `React.lazy`, mas o componente em si não muda).

## Components and Interfaces

### 1. `queryCache.js` — Cache de dados em memória

```javascript
// src/lib/queryCache.js
const TTL_PADRAO_MS = 15_000
const armazenamento = new Map() // chave -> { valor, expiraEm, promessa }

function chaveCache(ambiente, idEfetivo, recurso, params) {
  return `${ambiente}::${idEfetivo}::${recurso}::${JSON.stringify(params ?? {})}`
}

async function obterOuBuscar(ambiente, idEfetivo, recurso, params, buscarFn, ttlMs = TTL_PADRAO_MS) {
  const chave = chaveCache(ambiente, idEfetivo, recurso, params)
  const entrada = armazenamento.get(chave)
  const agora = Date.now()

  if (entrada?.promessa) return entrada.promessa // dedupe: requisição em andamento
  if (entrada && entrada.expiraEm > agora) return entrada.valor // dentro do TTL

  const promessa = buscarFn()
    .then(valor => { armazenamento.set(chave, { valor, expiraEm: Date.now() + ttlMs }); return valor })
    .catch(erro => { armazenamento.delete(chave); throw erro })

  armazenamento.set(chave, { ...entrada, promessa })
  return promessa
}

function invalidarRecurso(ambiente, idEfetivo, recurso) {
  const prefixo = `${ambiente}::${idEfetivo}::${recurso}::`
  for (const chave of armazenamento.keys()) if (chave.startsWith(prefixo)) armazenamento.delete(chave)
}

function limparTudo() { armazenamento.clear() }

export { obterOuBuscar, invalidarRecurso, limparTudo, chaveCache }
```

- `ambiente` vem de `ambienteSupabase(import.meta.env.VITE_SUPABASE_URL)` (`src/lib/dominio.js`), já existente — reaproveitado, não duplicado.
- `idEfetivo` vem de `useAuth()`, já reflete o modo consultoria.
- Os hooks chamam `obterOuBuscar` dentro do `useEffect`/`buscar()` existente, substituindo a chamada direta ao Supabase apenas no caminho de leitura; as escritas (`criar`, `atualizar`, `remover`, `anteciparPagamento` etc.) continuam chamando o Supabase diretamente e, ao final, chamam `invalidarRecurso(ambiente, idEfetivo, 'receitas')` (ou recurso equivalente) e atualizam o estado local, como já fazem hoje — a invalidação apenas evita que uma releitura futura traga dado velho.
- `sair()` em `AuthContext.jsx` chama `limparTudo()` antes/depois de `supabase.auth.signOut()`.
- Nenhuma gravação em `localStorage`/`IndexedDB`/Cache Storage: o `Map` vive apenas em memória do módulo, recriado a cada reload de página.

### 2. Divisão de rotas com `React.lazy`

Em `src/App.jsx`, cada `import Pagina from './pages/Pagina'` estático é convertido para `React.lazy(() => import('./pages/Pagina'))`, exceto:
- `Login`, `Cadastro`, `RecuperarSenha`, `RedefinirSenha`, `ConfirmarEmail`, `ApresentacaoNova` (fluxo público, pequeno, sem motivo para lazy).
- `Dashboard` (Home, carregada imediatamente após autenticação).
- `OnboardingNovo6Etapas` (pode aparecer logo após o login).

Os demais — `Receitas`, `Despesas`, `Cartoes`, `Beneficios`, `Investimentos`, `AssinaturasPage`, `Projecao`, `Metas`, `CustoDeVida`, `SaudeFinanceira`, `AlertasFinanceiros`, `ReservaEmergenciaPage`, `FechamentoMensal`, `PlanejadorDividas`, `Calendario`, `PaginaCenarios`, `MinhaEvolucao`, `PossoComprar`, `Mais` e subpáginas, `AlmeidaFamilia`, `GrupoFamiliar`, `Planos`, `Acessos`, `Ambientes`, `Consultoria`, `Configuracoes`, `ImportacaoInteligente`, `CentralImportacao`, `ExportarDados`, `Admin`, `AdminPlanos`, `AdminWhatsApp`, `ReverApresentacao` — tornam-se `React.lazy`.

Para que o Vite agrupe por domínio (Requisito 2.2), os `import()` gerados pelo `React.lazy` recebem comentários mágicos de nome de chunk:

```javascript
const Receitas = React.lazy(() => import(/* webpackChunkName: "grp-pessoal" */ './pages/Receitas'))
```

> Nota: o comentário `webpackChunkName` não tem efeito no Rollup/Vite. O agrupamento real por domínio é obtido via `manualChunks` em `vite.config.js` (seção 3), que decide o chunk de saída pelo caminho do módulo de origem (`src/pages/Receitas.jsx` → grupo `pessoal`), não pelo comentário. Os comentários são removidos do código final para não confundir; esta nota documenta a decisão.

Cada rota lazy é envolvida por um único `<Suspense>` colocado **dentro do `Layout`**, não em volta dele — ver seção "Suspense interno ao Layout" abaixo — de forma que a troca de rota não desmonte a sidebar/nav.

### 3. `vite.config.js` — `manualChunks`

```javascript
build: {
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (id.includes('node_modules')) {
          if (id.includes('react-router-dom')) return 'vendor-router'
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('scheduler')) return 'vendor-react'
          if (id.includes('@supabase/supabase-js')) return 'vendor-supabase'
          if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts'
          if (id.includes('lucide-react')) return 'vendor-icons'
          if (id.includes('pdfjs-dist')) return 'vendor-pdf'
          if (id.includes('xlsx')) return 'vendor-xlsx'
          if (id.includes('tesseract')) return 'vendor-ocr'
          return 'vendor'
        }
        if (id.includes('/src/pages/admin/') || id.includes('/src/pages/Admin.jsx')) return 'grp-admin'
        if (id.includes('/src/pages/AlmeidaFamilia') || id.includes('/src/pages/GrupoFamiliar')) return 'grp-familia'
        if (id.includes('/src/pages/Acessos') || id.includes('EmpresaFinanceiro') || id.includes('empresaFinanceiro')) return 'grp-empresas'
        if (id.includes('/src/pages/Consultoria')) return 'grp-consultoria'
      },
    },
  },
},
```

`recharts`, `pdfjs-dist`, `xlsx` e `tesseract.js` ficam em chunks de vendor próprios que só são requisitados quando o chunk de página que os importa (ex.: `CustoDeVida` → `vendor-charts`; `importacaoArquivos`/`importacaoOCR` → `vendor-pdf`/`vendor-xlsx`/`vendor-ocr`) é carregado — eles nunca entram no chunk de entrada porque nenhum módulo do caminho de entrada (`main.jsx` → `App.jsx` → `Dashboard.jsx` e providers) os importa estaticamente.

O plugin `copiarArquivosOcr` existente não é alterado.

### 4. Suspense interno ao `Layout` (sem tela branca)

Hoje, em `App.jsx`, o `<Layout>` envolve `<Routes>` com as páginas internas. Para manter a sidebar/nav visível durante o carregamento de um chunk, o `<Suspense>` entra **dentro** de `Layout`, ao redor de `children`:

```jsx
// Layout.jsx
import { Suspense } from 'react'
import RotaFallback from './RotaFallback'
// ...
<main className="flex-1 min-w-0 w-full max-w-none px-4 pt-1 pb-mobilenav md:px-6 md:pt-5 md:pb-8 xl:px-8">
  <Suspense fallback={<RotaFallback />}>
    {children}
  </Suspense>
</main>
```

Como `children` é o `<Routes>` de páginas internas (declarado em `App.jsx`), a troca de rota faz apenas o `<main>` mostrar o esqueleto, preservando sidebar, header mobile e `NavegacaoInferior`, que estão fora do `<Suspense>`.

`RotaFallback.jsx`:

```jsx
// src/components/RotaFallback.jsx
export default function RotaFallback() {
  return (
    <div className="min-h-[60vh] animate-pulse space-y-4" role="status" aria-label="Carregando conteúdo">
      <div className="h-8 w-1/3 bg-gray-100 rounded-lg" />
      <div className="card h-40 bg-gray-50" />
      <div className="card h-24 bg-gray-50" />
    </div>
  )
}
```

Usa classes já existentes (`card`, paleta neutra) para discrição visual; `min-h-[60vh]` evita o salto de altura ao trocar entre o esqueleto e o conteúdo real.

### 5. Recuperação de falha de chunk (deploy novo)

`import()` dinâmico falha com `TypeError: Failed to fetch dynamically imported module` quando o nome do chunk mudou após um novo deploy. Um wrapper envolve `React.lazy`:

```javascript
// src/lib/lazyComRecuperacao.js
import React from 'react'

const CHAVE_RELOAD = 'af_reload_chunk_falho'

export function lazyComRecuperacao(carregar) {
  return React.lazy(() =>
    carregar().catch(erro => {
      const jaTentou = sessionStorage.getItem(CHAVE_RELOAD) === '1'
      if (!jaTentou) {
        sessionStorage.setItem(CHAVE_RELOAD, '1')
        window.location.reload()
        return new Promise(() => {}) // nunca resolve; o reload interrompe antes
      }
      throw erro // já tentou uma vez: propaga para o ErrorBoundary
    })
  )
}
```

`sessionStorage` (não é dado do usuário, apenas uma flag técnica de sessão de aba) é limpo com `sessionStorage.removeItem(CHAVE_RELOAD)` logo após o primeiro render bem-sucedido do `App` (em um `useEffect` de `App.jsx`), garantindo no máximo um reload por sessão de aba e nenhum laço.

### 6. Preload ao passar o mouse / tocar

`Layout.jsx` mantém um mapa `{ rota: () => import('../pages/...') }` para as rotas lazy usadas nos itens de menu (`navGrupos`) e na `NavegacaoInferior`. No `onMouseEnter`/`onTouchStart` do `NavLink`, chama a função de import correspondente (sem `await`, apenas para "esquentar" o cache de módulos do navegador); erros são ignorados silenciosamente (o `Suspense`/retry cobre a navegação real).

### 7. Memoização dirigida por medição

- `navGrupos` (em `Layout.jsx`) passa a ser construído dentro de `useMemo` com dependências `[modoConsultoria, ehAdmin, perfil?.subscription_plan]` (já são os únicos valores usados no `filter`).
- `NavegacaoInferior` é envolvida em `React.memo` (não recebe props que mudam por render pai, só `navRef`, estável).
- `AuthContext`, `OcultarValoresContext`, `NotificacaoContext`, `DesfazerContext`: o `value` passado ao `Provider` passa a ser construído com `useMemo`, listando exatamente os estados/funções já expostos hoje — sem mudar a forma do objeto, só evitando recriá-lo em todo render do provider quando nenhuma dependência mudou.
- Qualquer outro `useMemo`/`useCallback`/`React.memo` só é adicionado se o React Profiler (ou uma contagem manual de renders via `console.count` temporário) comprovar re-render evitável; o resultado da medição é anexado a `resultado.md`.

### 8. Hooks de dados — seleção de colunas e reuso de consulta

Cada hook (`useReceitas`, `useDespesas`, `useCartoes`, `useInvestimentos`, `useBeneficios`) passa a:
1. Declarar a lista de colunas usada pela(s) tela(s) que o consomem (levantada por leitura do JSX que usa o campo) e usar `.select('coluna1, coluna2, ...')` no lugar de `.select('*')`.
2. Envolver a leitura com `obterOuBuscar(ambiente, idEfetivo, 'receitas', { mes, ano }, () => query, TTL)`.
3. Em `useReceitas`, a chamada "recorrentes" (`recorrente = true`, sem filtro de mês) usa sua própria chave de cache (`'receitas-recorrentes'`), reaproveitada tanto pela função `carregar()` do `useEffect` quanto por `buscarRecorrentes()` — eliminando a segunda requisição idêntica quando ambas são chamadas em sequência dentro da janela do TTL.
4. Ao final de `criar`, `atualizar`, `remover` e operações equivalentes, chamar `invalidarRecurso(ambiente, idEfetivo, 'receitas')` (e `'receitas-recorrentes'` quando aplicável) antes ou depois de atualizar o estado local — a atualização do estado local do próprio hook continua imediata (otimista), a invalidação só afeta leituras futuras de outras instâncias do hook.

### 9. PWA e assets

- `index.html` recebe `<link rel="preconnect" href="<origem do VITE_SUPABASE_URL>" crossorigin>` — o valor é fixo por ambiente de build (`.env.production` vs `.env.development.local`), inserido via o mesmo mecanismo de `define`/`import.meta.env` já usado pelo `vite.config.js` (ou, de forma mais simples, lido em build-time dentro de um pequeno script no próprio `vite.config.js` que faz replace no HTML — usando o plugin `transformIndexHtml`).
- Tags `<img>` em componentes de marca/avatares que hoje não declaram `width`/`height` recebem esses atributos nos valores já renderizados em CSS, mais `decoding="async"`; nenhuma imagem é reempacotada ou movida.
- `vercel.json` recebe `headers` explícitos:

```json
{
  "rewrites": [ /* mantém o existente */ ],
  "headers": [
    { "source": "/sw.js", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
    { "source": "/index.html", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
    { "source": "/assets/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] }
  ]
}
```

- `public/sw.js` não ganha handler de `fetch`; apenas os handlers `push`, `notificationclick`, `install`, `activate` já existentes permanecem.

## Data Models

Não há alteração de esquema de banco de dados nem de migrations. A única estrutura de dados nova é interna ao cliente:

```
EntradaCache = {
  valor:    any            // resultado da última busca bem-sucedida
  expiraEm: number (epoch) // Date.now() + TTL
  promessa: Promise | undefined // presente enquanto uma busca está em voo
}

Chave = string  // `${ambiente}::${idEfetivo}::${recurso}::${JSON.stringify(params)}`
```

`ambiente` ∈ { `'producao'`, `'dev'`, outro valor de retorno de `ambienteSupabase` }. `idEfetivo` é o UUID do usuário cujo dado está sendo lido (próprio usuário ou alvo de consultoria). `recurso` é um nome fixo por hook (`'receitas'`, `'despesas'`, `'cartoes'`, `'investimentos'`, `'beneficios'`, `'receitas-recorrentes'`). `params` é um objeto simples serializável (ex.: `{ mes, ano }`).

## Error Handling

- Erros de rede do Supabase dentro de `obterOuBuscar`: a promessa rejeitada é removida do `Map` (não fica presa em cache de erro) e o erro propaga para o `catch` já existente em cada hook, que seta `erro`/`setErro` como hoje.
- Falha de import dinâmico de chunk: capturada por `lazyComRecuperacao`, resolvida com um reload único; se persistir, o `ErrorBoundary` existente (`src/components/ErrorBoundary.jsx`) exibe a UI de erro com ação de tentar novamente, sem mudança nesse componente.
- Falha ao gerar `baseline.md`/`resultado.md` (ex.: build falhou): a tarefa correspondente deve ser interrompida e o erro do build corrigido antes de prosseguir — não se escreve um relatório de uma build quebrada.

## Testing Strategy

### Testes unitários (`tests/cache-dados.test.mjs`, novo, incluído em `test:unit`)
- Chave determinística: mesma combinação de (ambiente, idEfetivo, recurso, params) sempre produz a mesma chave; combinações diferentes produzem chaves diferentes.
- Dedupe: múltiplas chamadas concorrentes com a mesma chave, enquanto a primeira busca está pendente, resultam em uma única invocação do `buscarFn`.
- TTL: dentro da janela, nenhuma nova chamada; fora da janela, nova chamada é disparada (usar relógio controlado, ex.: mock de `Date.now`).
- Invalidação seletiva: invalidar `(ambiente, idEfetivo, recurso)` remove só as entradas desse recurso+usuário+ambiente, preservando as demais (outro recurso, outro usuário, outro ambiente).
- Limpeza total: `limparTudo()` esvazia o cache independente de quantas entradas existiam.
- Isolamento por ambiente/usuário: decorre da própria composição da chave — cobrir com um teste que varia `ambiente` e `idEfetivo` e confirma que a leitura de um não é afetada pela escrita/invalidação do outro.

### Testes unitários existentes
- `npm run test:unit` continua cobrindo cálculos financeiros, benefícios, importação, onboarding etc.; nenhum desses arquivos de teste é alterado nesta feature, exceto onde um hook mudar sua forma de leitura (receitas/despesas/cartões/investimentos/benefícios) — os testes relacionados a esses hooks, se existirem, são executados para confirmar que o resultado observável (dados retornados) não muda.

### Testes de exemplo (não PBT) para comportamento estrutural
- `App.jsx`: as rotas elegíveis usam `React.lazy`; Login/Cadastro/RecuperarSenha/RedefinirSenha/ConfirmarEmail/Dashboard/OnboardingNovo6Etapas continuam estáticas.
- `Layout.jsx`: durante uma promessa de import pendente, sidebar/header/nav permanecem no DOM e o fallback aparece só na área de conteúdo.
- `vercel.json`: parse do JSON confirma os três headers (`/sw.js`, `/index.html`, `/assets/(.*)`).
- `public/sw.js`: não há `addEventListener('fetch', ...)`.

### Testes e2e (Playwright)
- `Suíte_E2E_Simulada` (`tests/e2e/empresa-estornos-simulado.spec.js`, `tests/e2e/empresa-financeiro-simulado.spec.js`) deve passar sem alteração de asserções, confirmando que o carregamento lazy da página `Acessos`/`EmpresaFinanceiro` não quebra o fluxo.

### Validação de build
- `npm run build` sem erros.
- Comparação `baseline.md` vs `resultado.md`: tamanho do chunk de entrada (gzip) reduzido ≥ 40%; chunks de vendor pesados (`vendor-charts`, `vendor-pdf`, `vendor-xlsx`, `vendor-ocr`) ausentes do grafo de entrada.

## Correctness Properties

*Uma propriedade é uma característica ou comportamento que deve se manter verdadeiro em todas as execuções válidas do sistema — uma afirmação formal sobre o que o sistema deve fazer. As propriedades funcionam como ponte entre a especificação legível por humanos e garantias de corretude verificáveis por máquina.*

### Property 1: Chave de cache é determinística e discriminante

Para quaisquer ambiente, idEfetivo, recurso e params, chamar `chaveCache` duas vezes com os mesmos quatro argumentos produz sempre a mesma string, e chamar com qualquer argumento diferente produz uma string diferente.

**Validates: Requirements 4.1**

### Property 2: Deduplicação de requisições concorrentes

Para qualquer chave de cache e qualquer número N ≥ 2 de chamadas a `obterOuBuscar` feitas antes da primeira resolver, a função de busca (`buscarFn`) é invocada exatamente uma vez, e todas as N chamadas resolvem para o mesmo valor.

**Validates: Requirements 4.2**

### Property 3: Respeito à janela de validade (TTL)

Para qualquer chave de cache e qualquer TTL configurado, uma chamada a `obterOuBuscar` feita antes do TTL expirar não invoca `buscarFn` novamente e retorna o valor armazenado; uma chamada feita depois do TTL expirar invoca `buscarFn` novamente.

**Validates: Requirements 4.3**

### Property 4: Invalidação seletiva por recurso e usuário

Para qualquer conjunto de entradas de cache cobrindo múltiplos ambientes, usuários e recursos, invalidar um (ambiente, idEfetivo, recurso) específico remove todas as entradas desse recurso para esse ambiente e usuário, e não remove nenhuma entrada de outro ambiente, outro usuário ou outro recurso.

**Validates: Requirements 4.4, 4.6**

### Property 5: Limpeza total no logout

Para qualquer estado do cache com qualquer número de entradas de quaisquer ambientes e usuários, chamar `limparTudo()` resulta em um cache vazio, e qualquer leitura subsequente para qualquer chave que existia antes invoca `buscarFn` novamente.

**Validates: Requirements 4.5**

### Property 6: Nenhuma persistência fora de memória

Para qualquer sequência de operações de leitura, escrita e invalidação do cache, nenhuma chamada a `localStorage`, `sessionStorage`, IndexedDB ou Cache Storage é realizada pelo módulo `queryCache.js`.

**Validates: Requirements 4.7**

### Property 7: No máximo um reload por falha de chunk

Para qualquer sequência de falhas consecutivas de `import()` dinâmico de um chunk de rota, o wrapper `lazyComRecuperacao` dispara no máximo um `window.location.reload()` por sessão de aba (controlado pela flag em `sessionStorage`), nunca entrando em novo reload antes que a flag seja limpa por um carregamento bem-sucedido subsequente.

**Validates: Requirements 6.3**

## Reflexão sobre Propriedades

Candidatas descartadas por redundância:
- "Troca de usuário/ambiente impede servir entradas antigas" (4.6) é uma consequência direta da Property 1 (chave inclui ambiente+idEfetivo) combinada com a Property 4 (invalidação seletiva) — não precisa de propriedade própria; foi referenciada junto à Property 4.
- "Dados do cache aparecem imediatamente ao revisitar tela dentro da janela" (4.11) é o mesmo enunciado da Property 3 do ponto de vista do chamador — não duplicada.
- "Dashboard/Projeção/Fechamento compartilham uma única requisição por recurso" (4.10) é uma instância de uso da Property 2 (dedupe) e Property 3 (TTL) — coberta por testes de integração leves, não por propriedade adicional.

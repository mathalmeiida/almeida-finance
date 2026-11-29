# Implementation Plan: Otimização de Desempenho

## Overview

Converter o design em passos incrementais: primeiro registrar a linha de base (build atual), depois aplicar a divisão de código por rota/domínio, o cache de dados do Supabase, os ajustes de fluidez/PWA, e por fim validar tudo (testes unitários, e2e simulados, build) e comparar com a linha de base. Cada tarefa parte do código já existente e termina com algo executável — nada fica solto sem integração.

## Tasks

- [x] 1. Registrar linha de base de build
  - Executar `npm run build` e salvar a saída completa.
  - Criar `.kiro/specs/otimizacao-desempenho/baseline.md` listando cada arquivo gerado em `dist/assets` com tamanho bruto e gzip, destacando os 10 maiores chunks e os módulos de `node_modules` mais pesados (`recharts`, `pdfjs-dist`, `xlsx`, `tesseract.js`, `lucide-react`, `@supabase/supabase-js`).
  - _Requirements: 1.1, 1.2_

- [x] 2. Criar o cache de dados em memória
  - [x] 2.1 Implementar `src/lib/queryCache.js`
    - Implementar `chaveCache`, `obterOuBuscar` (com dedupe de promessa em andamento e respeito ao TTL), `invalidarRecurso` e `limparTudo`, conforme o design.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [x]* 2.2 Escrever testes de propriedade para o cache de dados
    - **Property 1: Chave de cache é determinística e discriminante** — **Validates: Requirements 4.1**
    - **Property 2: Deduplicação de requisições concorrentes** — **Validates: Requirements 4.2**
    - **Property 3: Respeito à janela de validade (TTL)** — **Validates: Requirements 4.3**
    - **Property 4: Invalidação seletiva por recurso e usuário** — **Validates: Requirements 4.4, 4.6**
    - **Property 5: Limpeza total no logout** — **Validates: Requirements 4.5**
    - **Property 6: Nenhuma persistência fora de memória** — **Validates: Requirements 4.7**
    - Criar `tests/cache-dados.test.mjs` com no mínimo 100 iterações por propriedade e adicioná-lo à cadeia do script `test:unit` em `package.json`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 8.4_

- [x] 3. Integrar o cache nos hooks de leitura de dados financeiros
  - [x] 3.1 Atualizar `useReceitas.js`, `useDespesas.js`, `useCartoes.js`, `useInvestimentos.js` e `useBeneficios.js`
    - Trocar `select('*')` pelas colunas realmente usadas nas telas correspondentes.
    - Encaminhar as leituras por `obterOuBuscar(ambiente, idEfetivo, recurso, params, buscarFn)`, usando `ambienteSupabase(import.meta.env.VITE_SUPABASE_URL)` como `ambiente`.
    - Em `useReceitas.js`, unificar a chave de cache da consulta de recorrentes entre `carregar()` (dentro do `useEffect`) e `buscarRecorrentes()`, eliminando a segunda requisição idêntica.
    - Chamar `invalidarRecurso` ao final de cada `criar`/`atualizar`/`remover`/operação equivalente de cada hook, mantendo a atualização otimista do estado local já existente.
    - _Requirements: 4.8, 4.9, 4.10, 4.11, 7.5, 7.6_

  - [x] 3.2 Integrar a limpeza do cache no logout
    - Em `src/contexts/AuthContext.jsx`, chamar `limparTudo()` do `queryCache.js` dentro de `sair()`.
    - _Requirements: 4.5_

  - [x]* 3.3 Escrever testes unitários para o comportamento observável dos hooks ajustados
    - Confirmar que `useReceitas` não duplica a requisição de recorrentes dentro da janela do TTL.
    - Confirmar que os cálculos existentes (saldo, totais, recorrência) continuam produzindo os mesmos resultados com os dados vindos do cache.
    - _Requirements: 4.9, 7.5_

- [x] 4. Checkpoint — Garantir que os testes unitários passam
  - Executar `npm run test:unit` e garantir que tudo passa, perguntando ao usuário se houver dúvidas.

- [x] 5. Dividir o bundle por rota e por domínio
  - [x] 5.1 Configurar `manualChunks` em `vite.config.js`
    - Separar `vendor-react`, `vendor-router`, `vendor-supabase`, `vendor-charts`, `vendor-icons`, `vendor-pdf`, `vendor-xlsx`, `vendor-ocr` e os grupos de domínio `grp-admin`, `grp-familia`, `grp-empresas`, `grp-consultoria`, conforme o design.
    - _Requirements: 2.2, 2.3, 2.4_

  - [x] 5.2 Converter as rotas elegíveis de `src/App.jsx` para `React.lazy`
    - Manter estáticas apenas `Login`, `Cadastro`, `RecuperarSenha`, `RedefinirSenha`, `ConfirmarEmail`, `ApresentacaoNova`, `Dashboard` e `OnboardingNovo6Etapas`.
    - Converter todas as demais páginas (Receitas, Despesas, Cartões, Benefícios, Investimentos, Assinaturas, Projeção, Metas, Custo de Vida, Saúde Financeira, Alertas, Reserva Emergência, Fechamento Mensal, Planejador de Dívidas, Calendário, Cenários, Minha Evolução, Posso Comprar, Mais e subpáginas, Almeida Família, Grupo Familiar, Planos, Acessos, Ambientes, Consultoria, Configurações, Importação Inteligente, Central de Importação, Exportar Dados, Admin, AdminPlanos, AdminWhatsApp, Rever Apresentação) para `React.lazy`.
    - _Requirements: 2.1_

  - [x] 5.3 Criar o wrapper de recuperação de falha de chunk
    - Implementar `src/lib/lazyComRecuperacao.js` conforme o design (reload único controlado por `sessionStorage`, sem laço).
    - Usá-lo em todas as rotas convertidas na Tarefa 5.2 no lugar de `React.lazy` puro.
    - Limpar a flag de reload em um `useEffect` de `src/App.jsx` após o primeiro render bem-sucedido.
    - _Requirements: 2.6, 6.3_

  - [ ]* 5.4 Escrever teste de propriedade e testes de exemplo para a recuperação de chunk e a estrutura de rotas
    - **Property 7: No máximo um reload por falha de chunk** — **Validates: Requirements 6.3**
    - Teste de exemplo confirmando que as rotas protegidas (Login, Cadastro, etc., Dashboard, OnboardingNovo6Etapas) permanecem com import estático e as demais usam `lazyComRecuperacao`/`React.lazy`.
    - _Requirements: 2.1, 2.6, 6.3_

- [x] 6. Mover o Suspense para dentro do Layout e criar o fallback discreto
  - [x] 6.1 Criar `src/components/RotaFallback.jsx`
    - Implementar o esqueleto discreto conforme o design, usando os tokens visuais existentes (`card`, paleta `marca`, `animate-pulse`).
    - _Requirements: 3.2, 3.3_

  - [x] 6.2 Envolver `children` com `<Suspense fallback={<RotaFallback />}>` dentro de `src/components/Layout.jsx`
    - Garantir que o `<Suspense>` fique dentro do `<main>`, não em volta da sidebar, do header mobile ou da `NavegacaoInferior`.
    - _Requirements: 3.1, 3.4, 3.5_

  - [ ]* 6.3 Escrever teste de exemplo para o Suspense interno do Layout
    - Simular uma promessa de import pendente e confirmar que sidebar, header mobile e `NavegacaoInferior` permanecem no DOM enquanto `RotaFallback` é exibido na área de conteúdo.
    - _Requirements: 3.1, 3.4_

- [x] 7. Adicionar pré-carregamento de rota e memoização dirigida por medição
  - [x] 7.1 Adicionar pré-carregamento ao passar o mouse/tocar nos itens de navegação
    - Em `src/components/Layout.jsx`, mapear cada rota lazy usada em `navGrupos` para sua função de `import()` e disparar essa função no `onMouseEnter`/`onTouchStart` do `NavItem`.
    - _Requirements: 2.7_

  - [x] 7.2 Memoizar `navGrupos` filtrado, `NavegacaoInferior` e o `value` dos provedores de contexto
    - Envolver o cálculo de itens de menu filtrados em `useMemo` em `Layout.jsx`.
    - Envolver `NavegacaoInferior` com `React.memo`.
    - Memoizar o `value` de `AuthProvider`, `OcultarValoresProvider`, `NotificacaoProvider` e `DesfazerProvider` com `useMemo`, mantendo exatamente os mesmos campos expostos hoje.
    - _Requirements: 5.1, 5.2_

  - [ ]* 7.3 Medir re-renderizações antes/depois e registrar no resultado
    - Usar o React Profiler (ou `console.count` temporário) para confirmar redução de re-renders nos componentes memoizados; anexar os números a `.kiro/specs/otimizacao-desempenho/resultado.md` (criado na Tarefa 9).
    - _Requirements: 5.3_

- [x] 8. Ajustar assets, `index.html`, `vercel.json` e `sw.js`
  - [x] 8.1 Adicionar `preconnect` ao domínio do Supabase em `index.html`
    - _Requirements: 5.5_

  - [x] 8.2 Adicionar `width`, `height` e `decoding="async"` às imagens de marca/avatares já existentes
    - Ajustar apenas os atributos, sem trocar arquivos de imagem nem alterar a aparência.
    - _Requirements: 5.4_

  - [x] 8.3 Atualizar `vercel.json` com os headers de cache (`/sw.js`, `/index.html`, `/assets/(.*)`)
    - _Requirements: 6.2_

  - [x]* 8.4 Escrever testes de exemplo para `vercel.json` e `public/sw.js`
    - Confirmar, via parse do JSON, a presença dos três headers esperados.
    - Confirmar que `public/sw.js` não registra um handler de `fetch`.
    - _Requirements: 6.2, 6.4_

- [x] 9. Checkpoint — Garantir que todos os testes automatizados passam
  - Executar `npm run test:unit` e os specs `tests/e2e/empresa-estornos-simulado.spec.js` e `tests/e2e/empresa-financeiro-simulado.spec.js` via Playwright, garantindo que tudo passa; perguntar ao usuário se houver dúvidas.

- [x] 10. Build final, comparação com a linha de base e correção de regressões
  - Executar `npm run build` e confirmar que conclui sem erros.
  - Criar `.kiro/specs/otimizacao-desempenho/resultado.md` comparando, por chunk, os tamanhos brutos e gzip da Tarefa 1 com os do build final, confirmando redução de pelo menos 40% no bundle de entrada e a ausência de `recharts`/`pdfjs-dist`/`xlsx`/`tesseract.js` no grafo de entrada.
  - Se qualquer teste, build ou critério de não regressão (Requisito 7) falhar, corrigir a causa e repetir a validação desta tarefa antes de concluir.
  - _Requirements: 1.4, 2.8, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 8.1, 8.2, 8.3, 8.5_

## Notes

- Tarefas marcadas com `*` são opcionais e podem ser puladas para uma versão mínima mais rápida, mas os testes de propriedade do cache (Tarefa 2.2) e de recuperação de chunk (Tarefa 5.4) são recomendados por cobrirem lógica nova e crítica para o isolamento de dados entre usuários/ambientes.
- Nenhuma tarefa altera `src/pages/Dashboard.jsx`, `src/components/CalendarioFinanceiroHome.jsx`, `src/pages/Calendario.jsx` (comportamento), `src/lib/biometria.js`, `src/components/EmpresaFinanceiro.jsx`, `src/lib/empresaFinanceiro.js`, migrations ou o cliente `src/lib/supabase.js`.
- Nenhuma tarefa executa `git push`, deploy ou comandos contra o Supabase de produção.
- Os checkpoints (Tarefas 4 e 9) garantem validação incremental antes de avançar para a parte de bundling/PWA e antes do fechamento final.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["3.1", "3.2"] },
    { "id": 4, "tasks": ["3.3"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1", "6.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["5.3"] },
    { "id": 9, "tasks": ["5.4", "6.2"] },
    { "id": 10, "tasks": ["6.3", "7.1", "7.2"] },
    { "id": 11, "tasks": ["7.3", "8.1", "8.2", "8.3"] },
    { "id": 12, "tasks": ["8.4"] },
    { "id": 13, "tasks": ["9"] },
    { "id": 14, "tasks": ["10"] }
  ]
}
```

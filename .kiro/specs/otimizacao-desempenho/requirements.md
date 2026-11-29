# Requirements Document

## Introduction

Esta especificação define a otimização de desempenho do Almeida Finance (React 18 + Vite 5, Supabase, deploy na Vercel, PWA). Hoje o `src/App.jsx` importa de forma estática todas as páginas (Dashboard, Despesas, Cartões, Admin, Família, Acessos/Empresas, Consultoria etc.), o `vite.config.js` não define divisão de código, e vários hooks (`useReceitas`, `useDespesas`, `useCartoes`, `useInvestimentos`, `useProjecao`) são instanciados em paralelo pela mesma tela (por exemplo, a Dashboard chama `useProjecao`, `useReceitas()`, `useDespesas()` e `useInvestimentos()`), repetindo consultas e usando `select('*')`. O objetivo é reduzir o tamanho do bundle inicial, as requisições ao Supabase e as re-renderizações no celular, sem alterar comportamento, layout aprovado, cálculos financeiros, permissões ou isolamento de dados.

## Glossary

- **App**: aplicação web/PWA Almeida Finance.
- **Bundle_Inicial**: conjunto de arquivos JavaScript e CSS baixados e executados antes da primeira tela útil (Login ou Home).
- **Chunk**: arquivo JavaScript gerado pelo Vite, carregado sob demanda ou no início.
- **Rota_Lazy**: rota cujo componente é carregado por `React.lazy` e `Suspense`.
- **Layout**: componente `src/components/Layout.jsx`, que contém a sidebar desktop, o header mobile e a `NavegacaoInferior`.
- **Fallback_Interno**: indicador de carregamento (esqueleto discreto) exibido dentro da área de conteúdo do Layout, sem desmontar a navegação.
- **Cache_Dados**: cache em memória de resultados de consultas ao Supabase, criado nesta especificação.
- **Chave_Cache**: chave composta por identificador do ambiente (derivado de `VITE_SUPABASE_URL` via `ambienteSupabase`), `idEfetivo` do usuário, nome do recurso e parâmetros da consulta.
- **Ambiente**: projeto Supabase em uso (DEV ou PRODUÇÃO).
- **Operação_Financeira**: criação, edição, remoção, pagamento, estorno, antecipação, importação ou qualquer escrita em receitas, despesas, cartões, compras de cartão, faturas, investimentos, benefícios, metas e parcelamentos.
- **Linha_Base**: medições de tamanho de build e tempo de carregamento registradas antes de qualquer alteração de código desta especificação.
- **Suíte_Unitária**: comando `npm run test:unit`.
- **Suíte_E2E_Simulada**: specs Playwright `tests/e2e/empresa-estornos-simulado.spec.js` e `tests/e2e/empresa-financeiro-simulado.spec.js`.
- **Área_Segura**: regiões protegidas do iPhone (`env(safe-area-inset-*)`) usadas pelo Layout e pela `NavegacaoInferior`.
- **Service_Worker**: `public/sw.js`, registrado em `src/main.jsx`.
- **Importação_Pesada**: bibliotecas `pdfjs-dist`, `xlsx` e `tesseract.js`, hoje carregadas por `import()` dinâmico em `src/lib/importacaoArquivos.js` e `src/lib/importacaoOCR.js`.

## Requirements

### Requirement 1: Linha de base de medição

**User Story:** Como desenvolvedor, quero registrar uma linha de base de tamanho e tempo de carregamento antes de otimizar, para que eu comprove os ganhos e detecte regressões.

#### Acceptance Criteria

1. WHEN a otimização começa, THE App SHALL ter a saída de `npm run build` registrada em `.kiro/specs/otimizacao-desempenho/baseline.md`, listando cada arquivo JavaScript e CSS com tamanho bruto e tamanho gzip.
2. THE Linha_Base SHALL identificar os 10 maiores Chunks e os módulos de `node_modules` que mais contribuem para o Bundle_Inicial (análise da saída do build, sem nova dependência).
3. WHERE for possível executar `vite preview` localmente, THE Linha_Base SHALL registrar o número de requisições e o total de bytes transferidos até a renderização da tela de Login.
4. WHEN a validação final termina, THE App SHALL ter um relatório `.kiro/specs/otimizacao-desempenho/resultado.md` comparando Linha_Base e build final, por Chunk, em bytes brutos e gzip.

### Requirement 2: Carregamento inicial sob demanda

**User Story:** Como usuário, quero que o app abra rápido, para que eu acesse minhas finanças sem esperar o download de telas que não vou usar.

#### Acceptance Criteria

1. THE App SHALL carregar por `React.lazy` e `Suspense` as páginas de todas as rotas, exceto Login e a tela de carregamento da sessão, e exceto a Home (`Dashboard`) e as rotas necessárias ao primeiro acesso autenticado conforme decidido no design.
2. THE App SHALL agrupar em Chunks próprios os módulos Pessoal (Receitas, Despesas, Cartões, Benefícios, Investimentos, Assinaturas, Projeção, Metas, Custo de Vida), Família (`AlmeidaFamilia`, `GrupoFamiliar`), Empresas (`Acessos` com `EmpresaFinanceiro`), Consultoria (`Consultoria`) e Administração (`Admin`, `AdminPlanos`, `AdminWhatsApp`).
3. THE `vite.config.js` SHALL definir `build.rollupOptions.output.manualChunks` separando, no mínimo, `react`/`react-dom`/`react-router-dom`, `@supabase/supabase-js`, `recharts` e `lucide-react` em Chunks de vendor.
4. THE Bundle_Inicial SHALL excluir `recharts`, `pdfjs-dist`, `xlsx` e `tesseract.js`.
5. WHEN o usuário abre a Central de Importação e seleciona um arquivo PDF, XLSX ou imagem, THE App SHALL baixar `pdfjs-dist`, `xlsx` e `tesseract.js` somente nesse momento, mantendo os `import()` dinâmicos existentes.
6. WHEN o Chunk de uma Rota_Lazy falha ao carregar, THE App SHALL exibir a mensagem de erro do `ErrorBoundary` com ação de tentar novamente, sem tela em branco.
7. WHEN o usuário aponta ou toca um item de navegação, THE Layout SHALL iniciar o pré-carregamento do Chunk da rota correspondente.
8. THE Bundle_Inicial SHALL ter tamanho gzip menor que o da Linha_Base em pelo menos 40%.

### Requirement 3: Navegação sem tela em branco

**User Story:** Como usuário, quero navegar entre telas sem tela em branco nem saltos de layout, para que a experiência continue premium.

#### Acceptance Criteria

1. WHILE o Chunk de uma Rota_Lazy está sendo carregado, THE Layout SHALL manter visíveis a sidebar, o header mobile e a `NavegacaoInferior`, e SHALL exibir o Fallback_Interno na área de conteúdo.
2. THE Fallback_Interno SHALL ocupar a mesma largura da área de conteúdo, reservar altura mínima equivalente à de uma tela padrão e usar a paleta e os tokens visuais existentes (`marca`, `card`).
3. WHILE uma tela exibe dados que ainda estão carregando, THE tela SHALL mostrar esqueleto com dimensões iguais às do conteúdo final, de modo que o conteúdo não desloque outros elementos ao aparecer.
4. WHEN o usuário abre uma Rota_Lazy já carregada, THE App SHALL exibir a tela sem Fallback_Interno.
5. IF a sessão está sendo verificada, THEN THE App SHALL manter o componente `Carregando` e a `Splash` existentes.

### Requirement 4: Consultas eficientes ao Supabase

**User Story:** Como usuário, quero que o app consulte o Supabase apenas quando necessário, para que as telas respondam mais rápido e usem menos dados móveis.

#### Acceptance Criteria

1. THE App SHALL manter um Cache_Dados em memória cujas chaves sigam a Chave_Cache (ambiente, `idEfetivo`, recurso e parâmetros).
2. WHEN duas partes da mesma tela solicitam a mesma Chave_Cache enquanto uma consulta idêntica está em andamento, THE Cache_Dados SHALL executar uma única requisição ao Supabase e entregar o mesmo resultado aos dois solicitantes.
3. WHEN uma consulta com Chave_Cache existente é solicitada dentro da janela de validade definida no design, THE Cache_Dados SHALL devolver o resultado armazenado sem nova requisição e SHALL atualizar em segundo plano apenas quando a janela expirar.
4. WHEN uma Operação_Financeira termina com sucesso, THE Cache_Dados SHALL invalidar todas as entradas dos recursos afetados para o `idEfetivo` correspondente, e a tela SHALL refletir o dado atualizado sem recarregar a página.
5. WHEN o usuário encerra a sessão, THE Cache_Dados SHALL descartar todas as entradas de todos os usuários e ambientes.
6. WHEN `idEfetivo` ou o Ambiente muda (troca de usuário, entrada ou saída do modo consultoria), THE Cache_Dados SHALL deixar de servir entradas do `idEfetivo` ou do Ambiente anterior.
7. THE Cache_Dados SHALL manter os resultados somente em memória, sem gravá-los em `localStorage`, `sessionStorage`, IndexedDB ou Cache Storage.
8. THE hooks `useReceitas`, `useDespesas`, `useCartoes`, `useInvestimentos` e `useBeneficios` SHALL solicitar somente as colunas usadas pelas telas, em vez de `select('*')`.
9. WHEN `useReceitas` carrega uma tela, THE hook SHALL reutilizar a consulta de receitas recorrentes entre `carregar` e `buscarRecorrentes` sem duplicar a requisição.
10. WHEN a Dashboard, a Projeção ou a Fechamento Mensal montam `useReceitas()` e `useDespesas()` sem filtro de mês junto com `useProjecao`, THE Cache_Dados SHALL servir essas chamadas com uma única requisição por recurso.
11. WHEN o usuário volta a uma tela já visitada dentro da janela de validade, THE App SHALL exibir os dados armazenados imediatamente.

### Requirement 5: Renderização fluida no celular

**User Story:** Como usuário de celular, quero que as telas rendam de forma fluida, para que a rolagem e a navegação não travem.

#### Acceptance Criteria

1. THE Layout SHALL memorizar a lista de itens de navegação filtrados por perfil e a `NavegacaoInferior` com `useMemo` e `React.memo`, de modo que a mudança de rota não recrie os itens do menu.
2. WHEN os provedores de contexto (`AuthContext`, `OcultarValoresContext`, `NotificacaoContext`, `DesfazerProvider`) atualizam um valor, THE provedor SHALL expor `value` memorizado para que consumidores que não usam o valor alterado não re-renderizem.
3. THE App SHALL aplicar `useMemo`, `useCallback` ou `React.memo` somente em componentes e cálculos cuja re-renderização repetida seja confirmada por medição (React Profiler ou contagem de renders) registrada em `resultado.md`.
4. THE App SHALL servir imagens e ícones de `public/branding` e `public/images` com dimensões iguais às exibidas, formato comprimido e atributos `width`, `height` e `decoding="async"`, sem alterar a aparência.
5. THE App SHALL declarar em `index.html` `preconnect` para o domínio do Supabase do Ambiente atual.
6. THE App SHALL manter `viewport-fit=cover` e o uso de `env(safe-area-inset-*)` no Layout, na `NavegacaoInferior` e nos modais.

### Requirement 6: PWA rápido com atualização automática

**User Story:** Como usuário do PWA, quero que o app abra rápido e se atualize sozinho após cada deploy, para que eu sempre use a versão mais recente.

#### Acceptance Criteria

1. THE Service_Worker SHALL continuar chamando `skipWaiting` e `clients.claim`, e `src/main.jsx` SHALL continuar registrando o worker com `updateViaCache: 'none'` e chamando `registro.update()` ao abrir e ao voltar para primeiro plano.
2. THE `vercel.json` SHALL servir `sw.js` e `index.html` com `Cache-Control: no-cache` e os arquivos em `/assets/` com `Cache-Control: public, max-age=31536000, immutable`.
3. WHEN um novo deploy altera os nomes de Chunks e o navegador mantém uma aba antiga aberta, THE App SHALL recuperar-se de falha de importação dinâmica recarregando a página uma única vez, sem laço de recarga.
4. IF a configuração do Service_Worker for alterada, THEN THE Service_Worker SHALL manter somente os handlers de push e de notificação existentes e não SHALL interceptar requisições `fetch` ao Supabase.

### Requirement 7: Não regressão de funcionalidades e segurança

**User Story:** Como responsável pelo produto, quero que nenhuma funcionalidade, cálculo ou regra de segurança seja alterada pela otimização, para que o ganho de desempenho não gere regressões.

#### Acceptance Criteria

1. THE App SHALL manter inalterada a estrutura da Home (`src/pages/Dashboard.jsx`), incluindo ordem, conteúdo e aparência dos cartões e do calendário.
2. THE App SHALL manter o calendário financeiro (`CalendarioFinanceiroHome` e a página `Calendario`) com os mesmos dados e comportamento.
3. THE App SHALL manter a cerimônia WebAuthn/passkey de `src/lib/biometria.js` e os fluxos de biometria no Login e nas Configurações sem alteração de código ou comportamento.
4. THE App SHALL manter o Almeida Empresas V2 (`src/components/EmpresaFinanceiro.jsx` e `src/lib/empresaFinanceiro.js`) sem alteração de código ou comportamento, aceitando-se apenas que a página `Acessos` passe a ser carregada sob demanda.
5. THE App SHALL produzir os mesmos resultados nos cálculos financeiros (saldo, limite diário, faturas, projeção, recorrências, investimentos, benefícios) para as mesmas entradas, comprovado pela Suíte_Unitária.
6. THE App SHALL manter as políticas de acesso e o isolamento de dados por RLS, sem alterar migrations, funções RPC ou o cliente `supabase` em `src/lib/supabase.js`, exceto adição de código de cache fora do cliente.
7. THE App SHALL manter as guardas `RotaPrivada`, `RotaAdmin`, `RotaPublica`, `AreaAutenticada` e o bloqueio de escrita em modo consultoria (`bloquearSeConsultoria`).
8. THE App SHALL manter todas as rotas e funcionalidades existentes, sem remoção de telas ou recursos.
9. THE App SHALL manter o layout visual aprovado, incluindo sidebar, `NavegacaoInferior`, paleta `marca` e splash de abertura.
10. THE trabalho desta especificação SHALL operar somente sobre código local, sem aplicar migrations, sem executar comandos contra o Supabase de PRODUÇÃO, sem publicar, sem `git push` e sem acionar deploy.
11. THE `package.json` SHALL manter o mesmo conjunto de `dependencies`; uma `devDependency` de análise de bundle só SHALL ser adicionada se a saída do build não bastar para a análise do Requisito 1.

### Requirement 8: Validação final

**User Story:** Como desenvolvedor, quero validar o resultado com testes e comparação de build, para que eu confirme ganho e ausência de regressões antes de publicar.

#### Acceptance Criteria

1. WHEN as alterações terminam, THE Suíte_Unitária SHALL passar sem falhas.
2. WHEN as alterações terminam, THE Suíte_E2E_Simulada SHALL passar sem falhas.
3. WHEN as alterações terminam, THE comando `npm run build` SHALL concluir sem erros.
4. THE Cache_Dados SHALL ter testes unitários em `tests/cache-dados.test.mjs`, incluídos no script `test:unit`, que verifiquem isolamento por usuário, isolamento por Ambiente, deduplicação de requisições em andamento, invalidação após escrita e limpeza no logout.
5. IF a validação encontrar regressão, THEN THE trabalho SHALL corrigir a causa e repetir a validação antes de concluir.

# Implementation Plan: Onboarding Simplificado

## Overview

Refatora `OnboardingNovo6Etapas.jsx` de 6 para 4 etapas (Boas-vindas, Seu dinheiro, Seus compromissos, Tudo pronto), introduz o módulo puro `src/lib/onboardingRascunho.js` para autosave e idempotência, e reutiliza hooks e funções existentes (`useReceitas`, `useDespesas`, `useCartoes`, `useFaturasCartao`, `calcularSaldoDisponivel`, `invalidarDados`) sem criar rotas, migrations ou dependências novas.

## Tasks

- [x] 1. Criar módulo puro `src/lib/onboardingRascunho.js`
  - Implementar `chaveRascunho`, `rascunhoVazio`, `validarRascunho`, `novoUid`, `definirItem`, `removerItem`, `ehCampoVazio`, `proximaDataAlvo`, `prepararRenda`, `prepararCartao`, `acaoGravacao`, `itensGravados`, `limiteHojeDisponivel`, `lerRascunho`, `gravarRascunho`
  - Sem imports de React ou Supabase nas funções de decisão
  - _Requirements: 2.6, 2.7, 3.5, 3.8, 5.3, 5.4, 5.7, 6.3, 6.4, 6.5, 6.6, 7.1, 7.2, 7.3, 7.5, 7.6_

- [ ] 2. Testes de propriedade e unitários do módulo puro
  - [ ]* 2.1 Testes unitários de exemplos e casos de borda
    - Formatação de dia (1-31), textos de aviso exatos, `rascunhoVazio`, `chaveRascunho`
    - _Requirements: 2.5, 2.6, 2.7, 3.8_
  - [ ]* 2.2 Propriedade: avanço sem objetivo e com campos vazios sempre permitido
    - **Property 1: Avanço sem objetivo selecionado nunca bloqueia**
    - **Property 2: Toda etapa é sempre avançável com campos vazios**
    - **Validates: Requirements 1.3, 1.4, 2.8, 3.4**
  - [ ]* 2.3 Propriedade: "Não possuo renda fixa" e dia de recebimento/vencimento
    - **Property 3: "Não possuo renda fixa" preserva as rendas digitadas**
    - **Property 4: Dia de recebimento/vencimento é sempre um inteiro entre 1 e 31**
    - **Validates: Requirements 2.3, 2.4, 2.5**
  - [ ]* 2.4 Propriedade: regras de renda sem descrição/valor e cartão sem nome
    - **Property 5: Regra de descrição/valor ausente em renda**
    - **Property 6: Cartão sem nome nunca é gravado**
    - **Validates: Requirements 2.6, 2.7, 3.5, 3.8**
  - [ ]* 2.5 Propriedade: "Não utilizo" em cartões e validação de fatura
    - **Property 7: "Não utilizo" em cartões oculta faturas e limpa cartões não gravados**
    - **Property 8: Fatura exige cartão e valor não negativo**
    - **Validates: Requirements 3.3, 3.6**
  - [ ]* 2.6 Propriedade: Campo_Vazio, data-alvo e idempotência de gravação
    - **Property 17: Gravação_Final nunca duplica um item já criado**
    - **Property 18: Edição de item gravado atualiza em vez de duplicar**
    - **Property 19: Remoção de item gravado remove o registro correspondente**
    - **Property 23: Campo_Vazio nunca é tratado como zero**
    - **Property 25: Data gravada de receita/despesa nunca é anterior ou igual a hoje**
    - **Validates: Requirements 6.1, 6.3, 6.4, 6.5, 6.6, 7.1, 7.2, 7.3, 7.5, 7.6**
  - [ ]* 2.7 Propriedade: validação do Rascunho e resumo final
    - **Property 13: Rascunho válido é restaurado; inválido é descartado sem perder dados do banco**
    - **Property 14: Isolamento do Rascunho por usuário**
    - **Property 9: Resumo final só lista o que foi gravado**
    - **Property 10: Limite_Hoje só aparece com saldo e renda gravados**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 5.3, 5.4**

- [x] 3. Checkpoint — Garantir que os testes do módulo puro passam
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Reescrever a Etapa 1 (Boas-vindas) em `OnboardingNovo6Etapas.jsx`
  - Apresentação curta, lista de objetivos (`OBJETIVOS_FINANCEIROS`, `alternarObjetivo` de `onboardingFluxo.js`), indicador "Etapa 1 de 4" com barra 1/4
  - Avanço sempre permitido; tentativa de `atualizarPerfilOpcional({ objetivos_financeiros })` com falha absorvida sem bloquear
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 5. Reescrever a Etapa 2 (Seu dinheiro) em `OnboardingNovo6Etapas.jsx`
  - Campo de saldo com `InputMoeda`, Campo_Vazio por padrão ou valor já cadastrado quando `saldo_base_data` existir
  - Checkbox "Não possuo renda fixa" preservando rendas digitadas; lista de rendas com descrição, valor e dia (1-31)
  - Usar `onboardingRascunho.js` para autosave (debounce ≤ 500 ms) e restauração ao montar
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.8, 5.1, 5.2, 5.8, 5.9, 7.4_

- [x] 6. Reescrever a Etapa 3 (Seus compromissos) em `OnboardingNovo6Etapas.jsx`
  - Três seções (despesas recorrentes, cartões, faturas atuais) com botão "Não utilizo" visível sem rolagem em cada uma
  - Campos de cartão obrigatórios apenas nome/dia de fechamento/dia de vencimento quando o usuário adiciona um cartão; demais campos opcionais
  - Fatura exige cartão escolhido e valor ≥ 0; texto de apoio para campos opcionais vazios
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 7. Implementar a orquestração da Gravação_Final
  - [x] 7.1 Função `executarGravacaoFinal`
    - Usar `useReceitas`, `useDespesas`, `useCartoes`, `useFaturasCartao`, `acaoGravacao`, `prepararRenda`, `prepararCartao`, `proximaDataAlvo`
    - Guard de "em andamento" ignorando novos toques; guard de modo consultoria antes de qualquer escrita
    - `invalidarDados` após cada escrita; atualização de `registrosCriados` no Rascunho antes do próximo item; preservação do Rascunho e mensagem de erro humanizada em caso de falha
    - Para reabertura por Cliente_Existente, listar registros já existentes dos hooks e excluí-los da gravação
    - _Requirements: 3.8, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 7.2, 7.3, 8.6, 9.6_

  - [x]* 7.2 Propriedade: cache, consultoria e exclusão de duplicados na reabertura
    - **Property 20: Clientes existentes não duplicam registros ao reabrir**
    - **Property 21: Toda escrita bem-sucedida invalida o cache do grupo afetado**
    - **Property 22: Falha de escrita preserva o Rascunho e mantém o usuário na Etapa 3**
    - **Property 26: Gravação final é bloqueada em modo consultoria**
    - **Validates: Requirements 6.7, 6.8, 6.9, 8.6**

- [x] 8. Reescrever a Etapa 4 (Tudo pronto) e conclusão
  - [x] 8.1 Tela "Tudo pronto" e conclusão do fluxo
    - Resumo via `itensGravados`; mensagem alternativa quando nada foi gravado
    - Limite_Hoje via `calcularSaldoDisponivel` (sem fórmula nova) quando saldo e renda gravados; texto alternativo caso contrário
    - Botão "Começar a usar" desabilitado durante conclusão; ao concluir: `marcarOnboardingConcluido`, apagar Rascunho, `navigate('/calendario', { replace: true })`; erro mantém Rascunho e permite nova tentativa
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 5.6, 9.1_

  - [ ]* 8.2 Propriedade: resumo, limite do dia e conclusão
    - **Property 11: Limite_Hoje nunca usa fórmula própria**
    - **Property 27: Conclusão apaga o Rascunho e nunca reabre o Onboarding depois**
    - **Validates: Requirements 4.6, 4.7, 5.6, 9.1**

- [x] 9. Estabilidade do fluxo e indicador de progresso comum
  - [x] 9.1 Ajustes de estabilidade e layout comuns às 4 etapas
    - Garantir que `App.jsx` mantenha o Onboarding montado durante `verificando` quando já estava aberto, sem exibir "Carregando..." por cima
    - Indicador "Etapa N de 4" com barra proporcional compartilhado pelas 4 etapas; safe-area e `min-h-[100dvh]` no contêiner externo
    - _Requirements: 1.2, 8.1, 8.2, 8.3, 8.4, 8.5, 10.1, 10.2, 10.3, 10.4, 10.5_

  - [ ]* 9.2 Propriedade: navegação entre etapas e falha de localStorage
    - **Property 12: Autosave sempre grava em até 500 ms por alteração**
    - **Property 15: Falha de escrita em localStorage não interrompe o fluxo**
    - **Property 16: Navegação entre etapas preserva dados de todas as etapas**
    - **Property 24: Saldo existente nunca é sobrescrito pelo Onboarding**
    - **Validates: Requirements 5.1, 5.7, 5.8, 5.9, 7.4**

- [x] 10. Checkpoint — Garantir que os testes unitários passam
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Adicionar `tests/onboarding-rascunho.test.mjs` à cadeia `test:unit`
  - Incluir o novo arquivo de testes no script `test:unit` do `package.json`, na mesma convenção dos demais arquivos `tests/*.test.mjs`
  - _Requirements: 11.3_

- [x] 12. Criar especificação Playwright simulada `tests/e2e/onboarding-simplificado-simulado.spec.js`
  - Mockar Supabase via `page.route` no padrão de `tests/e2e/empresa-financeiro-simulado.spec.js` (sessão, perfil com `onboarding_concluido: false`, tabelas `receitas`, `despesas`, `cartoes`, `faturas_cartao`)
  - Cobrir as 4 etapas, aviso de renda sem valor, aviso de cartão sem nome, "Não utilizo" em cartões/faturas, conclusão e redirecionamento para `/calendario`
  - Adicionar um projeto mobile (`devices['Pixel 5']`) ao `playwright.config.js` e rodar a spec nos projetos `chromium` e mobile
  - _Requirements: 4.1, 4.7, 10.3, 10.4_

- [x] 13. Checkpoint final — testes unitários, Playwright simulado e build
  - Rodar `npm run test:unit`, as specs Playwright simuladas (incluindo a nova) e `npm run build`; ensure all tests pass, ask the user if questions arise.

## Notes

- Tarefas marcadas com `*` são sub-tarefas de teste opcionais e podem ser puladas para um MVP mais rápido, exceto as tarefas 11 e 12, que são passos finais obrigatórios do plano de testes.
- Nenhuma migration, dependência npm nova ou alteração em Home/biometria/Almeida Família/Almeida Empresas é necessária.
- A rota e o ponto de montagem do Onboarding em `App.jsx` não mudam; apenas o conteúdo interno de `OnboardingNovo6Etapas.jsx` é reescrito.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7.1"] },
    { "id": 7, "tasks": ["7.2"] },
    { "id": 8, "tasks": ["8.1"] },
    { "id": 9, "tasks": ["8.2", "9.1"] },
    { "id": 10, "tasks": ["9.2"] },
    { "id": 11, "tasks": ["10"] },
    { "id": 12, "tasks": ["11"] },
    { "id": 13, "tasks": ["12"] },
    { "id": 14, "tasks": ["13"] }
  ]
}
```

# Documento de Design

## Overview

O Onboarding passa de 6 etapas (`OnboardingNovo6Etapas.jsx`) para 4: **Boas-vindas**, **Seu dinheiro**, **Seus compromissos** e **Tudo pronto**. É um refactor do componente existente, não um fluxo paralelo:

- A rota continua sendo a mesma: `App.jsx` já decide `emOnboarding` por `useOnboarding()` e renderiza `<OnboardingNovo6Etapas aoConcluir={encerrarOnboarding} etapaInicial={etapaInicial} />` fora do roteador (linha ~386). Esse ponto de montagem **não muda**.
- O arquivo `OnboardingNovo6Etapas.jsx` é reescrito internamente para 4 etapas, mas mantém o nome do arquivo, o nome do componente exportado e a assinatura de props (`aoConcluir`, `etapaInicial`) para que `App.jsx` não precise de alterações.
- A flag de conclusão continua sendo exclusivamente `perfis.onboarding_concluido`, gravada apenas por `marcarOnboardingConcluido()` (`AuthContext.jsx`). `useOnboarding.js` e `reiniciarOnboarding` permanecem inalterados (Requisito 9.2, 9.3).
- Clientes existentes (`onboarding_concluido === true`) nunca veem o componente, pois `useOnboarding` já bloqueia isso antes de montar `OnboardingNovo6Etapas`.

### Fora do escopo (sem alterações de comportamento)

Home/Dashboard, biometria, `calcularSaldoDisponivel`, `calcularLimiteDiario`, Almeida Família, Almeida Empresas, qualquer migration de banco, dependências npm novas, e o projeto de vídeo comercial (fora da árvore `src/`, não referenciado por este fluxo).

## Architecture

```
src/pages/OnboardingNovo6Etapas.jsx   (reescrito: 4 etapas, usa os módulos abaixo)
src/lib/onboardingFluxo.js            (mantido; TELAS_ONBOARDING/ETAPAS_ONBOARDING
                                        passam a refletir as 4 etapas novas — ver nota)
src/lib/onboardingRascunho.js         (NOVO — puro, sem React/Supabase: ler/gravar/
                                        validar Rascunho, idempotência, data-alvo)
src/components/InputMoeda.jsx         (reutilizado sem alteração)
src/hooks/useReceitas.js              (criar/atualizar/remover — reutilizado)
src/hooks/useDespesas.js              (criar/atualizar/remover — reutilizado)
src/hooks/useCartoes.js               (criar/atualizar/remover — reutilizado)
src/hooks/useFaturasCartao.js         (salvarFatura/removerFatura — reutilizado)
src/lib/cacheDados.js                 (invalidarDados — reutilizado)
src/lib/saldoDisponivel.js            (calcularSaldoDisponivel — reutilizado, sem fórmula nova)
src/contexts/AuthContext.jsx          (atualizarPerfilOpcional, atualizarPreferenciasLimite,
                                        marcarOnboardingConcluido — reutilizados sem alteração)
src/hooks/useOnboarding.js            (inalterado)
src/App.jsx                           (inalterado: ponto de montagem e flags de localStorage)
```

**Nota sobre `onboardingFluxo.js`:** o arquivo hoje descreve um fluxo de 8 etapas antigo (`perfil`, `importacao`, `saldo`, `renda`, ...) que não corresponde mais à tela real (`OnboardingNovo6Etapas` já usa sua própria constante `ETAPAS`/`ORDEM_ETAPAS` interna, divorciada de `onboardingFluxo.js`). Para não tocar em nada fora do escopo, o design **não exige alterar `onboardingFluxo.js`**: ele continua a exportar `OBJETIVOS_FINANCEIROS`, `normalizarObjetivos`, `alternarObjetivo` e `itensResumoFinal`, que são as únicas partes reutilizadas pelo novo Onboarding de 4 etapas. As constantes de etapas desse arquivo (`TELAS_ONBOARDING`, `ETAPAS_ONBOARDING`, `CHAVE_PARA_TELA`, `telaParaRetomar`) não são usadas pelo novo componente; a numeração de 1 a 4 e a navegação vivem em `OnboardingNovo6Etapas.jsx`, como já ocorre hoje com `ETAPAS`/`ORDEM_ETAPAS`.

### Módulo novo: `src/lib/onboardingRascunho.js`

Módulo puro (testável em Node, sem React/Supabase) que concentra as regras de Rascunho e idempotência exigidas pelos Requisitos 5, 6 e 7. Isso separa lógica testável por propriedade da camada de UI/IO.

Funções exportadas:

```js
// Chave de localStorage por usuário.
export function chaveRascunho(userId) // => `af_onboarding_rascunho_${userId}`

// Cria um Rascunho vazio na Etapa 1.
export function rascunhoVazio()
// => { versao: 1, etapa: 1, objetivos: [], saldo: '', naoTenhoRenda: false,
//      rendas: [], naoTenhoDespesa: false, despesas: [],
//      naoTenhoCartao: false, cartoes: [], naoTenhoFatura: false, faturas: [],
//      registrosCriados: {} /* uid -> { tabela, id } */ }

// Valida a forma do Rascunho lido do localStorage. Retorna o rascunho se
// válido, ou null se corrompido/versão desconhecida (Requisito 5.3).
export function validarRascunho(bruto)

// Gera um uid local estável para um novo Item_Rascunho (Requisito: Item_Rascunho).
export function novoUid()

// Adiciona/atualiza/remove itens de uma lista do Rascunho (rendas, despesas,
// cartoes, faturas) por uid, sem duplicar.
export function definirItem(lista, uid, campos)
export function removerItem(lista, uid)

// Campo_Vazio: trata '', null e undefined como ausência de dado; '0,00'/0 é valor informado.
export function ehCampoVazio(valor)

// Regra de data-alvo (Requisito 7.5, 7.6): primeira ocorrência do `dia`
// estritamente posterior a `hojeISO`; se `dia` for Campo_Vazio, usa o dia
// seguinte a hojeISO e frequencia 'mensal'.
export function proximaDataAlvo(dia, hojeISO)

// Decide o que uma renda deve gravar (Requisito 2.6, 2.7).
export function prepararRenda(renda, hojeISO)
// => { gravar: true, payload } | { gravar: false, aviso: 'Renda sem valor não será salva' }

// Decide o que um cartão do Rascunho deve gravar (Requisito 3.8).
export function prepararCartao(cartao)
// => { gravar: true, payload } | { gravar: false, aviso: 'Cartão sem nome não será salvo' }

// Idempotência (Requisito 6.3-6.6): dado um item do Rascunho e o mapa
// registrosCriados, decide a ação de gravação.
export function acaoGravacao(item, registrosCriados)
// => { tipo: 'criar' } | { tipo: 'atualizar', idBanco } | { tipo: 'pular', idBanco }
//    | { tipo: 'remover', idBanco }  (quando o item foi removido do Rascunho
//      mas ainda consta em registrosCriados)

// Resumo final (Requisito 4.2, 4.3) — itens efetivamente gravados.
export function itensGravados(resultadoGravacaoFinal)

// Limite_Hoje (Requisito 4.4-4.6): wrapper fino sobre calcularSaldoDisponivel,
// SEM fórmula nova — apenas decide se há dados suficientes para exibir.
export function limiteHojeDisponivel({ saldoInformado, rendasGravadas }) // boolean
```

`onboardingRascunho.js` não importa `supabase` nem `localStorage` diretamente nas funções de decisão — a leitura/escrita do `localStorage` fica em duas funções finas (`lerRascunho(userId)`, `gravarRascunho(userId, rascunho)`) que chamam `validarRascunho`/`JSON.stringify` e capturam exceções (Requisito 5.7), permitindo testar a lógica pura sem mocks de storage.

## Components and Interfaces

### Componentes e etapas da UI

`OnboardingNovo6Etapas.jsx` passa a ter 4 blocos de JSX, selecionados por `etapaAtual` (1 a 4), e um indicador de progresso comum "Etapa N de 4" com barra `N/4` (Requisito 1.2).

### Etapa 1 — Boas-vindas

- Texto de apresentação de até 3 frases.
- Lista de objetivos (`OBJETIVOS_FINANCEIROS` de `onboardingFluxo.js`), toque alterna seleção via `alternarObjetivo`.
- Avançar é sempre permitido (objetivos vazios é um estado válido).
- Ao avançar: tenta `atualizarPerfilOpcional({ objetivos_financeiros })`; falha é absorvida (log + mantém no Rascunho), nunca bloqueia o fluxo.

### Etapa 2 — Seu dinheiro

- Campo de saldo (`InputMoeda`, Campo_Vazio por padrão, ou valor já cadastrado se `perfis.saldo_base_data` existir — Requisito 7.4).
- Checkbox "Não possuo renda fixa": ao marcar, oculta a lista e guarda as rendas digitadas em memória no próprio Rascunho (não as apaga) para restaurar ao desmarcar (Requisito 2.3/2.4).
- Lista de rendas: descrição, valor (`InputMoeda`), dia de recebimento (`<input type="number" min="1" max="31">`, só inteiros 1-31).
- Sempre permite avançar, mesmo tudo vazio.

### Etapa 3 — Seus compromissos

Três seções, cada uma com botão "Não utilizo" visível sem rolagem:

1. **Despesas recorrentes**: descrição, valor, dia de vencimento — todos opcionais.
2. **Cartões de crédito**: nome, dia de fechamento, dia de vencimento são obrigatórios apenas para um cartão que o usuário decidiu adicionar; os demais campos do cartão são opcionais. "Não utilizo" aqui também oculta "Faturas atuais" e remove do Rascunho os cartões ainda não gravados (Requisito 3.3).
3. **Faturas atuais**: exige escolha de um cartão já adicionado e valor ≥ 0.

Texto de apoio "Você pode configurar depois em Despesas e Cartões" quando há campos opcionais vazios. Ao confirmar a Etapa 3, dispara a Gravação_Final (ver seção própria) e só avança para a Etapa 4 após sucesso.

### Etapa 4 — Tudo pronto

- Lista apenas itens efetivamente gravados (`itensGravados`), com quantidade/valor.
- Se nada foi gravado: mensagem "Você pode cadastrar seus dados quando quiser", sem lista.
- Se saldo informado e ao menos uma renda gravada: mostra Limite_Hoje via `calcularSaldoDisponivel` (mesma função do card da Home) — na prática, como ainda não há despesas de meses anteriores nem histórico de pagamentos no dia do onboarding, o card usa `calcularSaldoDisponivel({ saldoBase, marco: hojeISO, hoje: hojeISO, receitas: [rendasGravadas], despesas: [despesasGravadas] })` e exibe `saldo` resultante como "quanto você pode gastar hoje" — sem nenhuma fórmula nova.
- Senão: texto "Cadastre saldo e renda para ver quanto pode gastar hoje".
- Botão "Começar a usar": desabilitado enquanto a conclusão (gravar `onboarding_concluido=true` + apagar Rascunho + navegar) está em andamento; em caso de falha mostra erro e permite nova tentativa, mantendo o Rascunho.
- Navegação final para `/calendario` com substituição de histórico: `navigate('/calendario', { replace: true })` (precisa de `useNavigate` do `react-router-dom`, já usado em outras páginas do projeto; não é uma dependência nova).

## Fluxo de dados e Rascunho

- Toda alteração de campo chama um `atualizarRascunho(patch)` central que faz `setDados` (estado React) e agenda a gravação em `localStorage` com debounce de até 500 ms (Requisito 5.1), usando `gravarRascunho(usuario.id, novoRascunho)`.
- Ao montar, tenta `lerRascunho(usuario.id)`; se `validarRascunho` aceitar, restaura dados e etapa salva (Requisito 5.2); se rejeitar (corrompido/versão desconhecida), ignora e inicia na Etapa 1, preservando os dados já no banco (Requisito 5.3).
- O Rascunho é isolado por `usuario.id` na própria chave (Requisito 5.4); nunca lê a chave de outro usuário.
- Logout não apaga o Rascunho (Requisito 5.5); só é removido após sucesso da `Gravação_Final + marcarOnboardingConcluido` (Requisito 4.7, 5.6).
- Falha de escrita em `localStorage` (ex.: quota, modo privado) é capturada; os dados seguem em memória e o fluxo continua (Requisito 5.7).
- Navegar entre etapas preserva os dados das etapas já visitadas e das etapas seguintes (Requisito 5.8, 5.9) porque tudo vive no mesmo objeto `dados`/Rascunho.

## Gravação final (idempotente)

A `Gravação_Final` roda ao confirmar a Etapa 3 e é orquestrada por uma função `executarGravacaoFinal(dados, { hooks, usuario, hojeISO })` dentro do componente (pode chamar hooks porque os hooks (`useReceitas`, `useDespesas`, `useCartoes`, `useFaturasCartao`) só podem ser usados em componentes React):

1. Um guard de estado (`salvando`) ignora novos toques em "Continuar"/"Começar a usar" enquanto `true` (Requisito 6.2).
2. Para o **saldo**: só grava se `perfis.saldo_base_data` ainda não existir e o campo não for Campo_Vazio (`atualizarPreferenciasLimite`), incluindo saldo "0,00" como valor informado (Requisito 7.2, 7.3).
3. Para cada lista (`rendas`, `despesas`, `cartoes`, `faturas`), itera os itens do Rascunho e usa `acaoGravacao(item, rascunho.registrosCriados)`:
   - `criar`: chama `criar(...)` do hook correspondente; ao suceder, grava `registrosCriados[uid] = { tabela, id }` **antes** de processar o próximo item (Requisito 6.3) e persiste o Rascunho atualizado.
   - `atualizar`: chama `atualizar(idBanco, ...)` do hook — edição de item já gravado reutiliza o registro (Requisito 6.5).
   - `pular`: item já consta em `registrosCriados` e não foi alterado — não repete escrita (Requisito 6.4).
   - `remover`: item removido do Rascunho mas com registro em `registrosCriados` — chama `remover(idBanco)` do hook (Requisito 6.6).
   - Rendas sem valor (`prepararRenda` retorna `gravar:false`) e cartões sem nome (`prepararCartao` retorna `gravar:false`) são ignorados na gravação e geram um aviso exibido na tela (Requisito 2.7, 3.8), mas continuam no Rascunho até o usuário completá-los ou removê-los.
   - Data usada em receita/despesa: `proximaDataAlvo(diaInformado, hojeISO)` — sempre estritamente posterior a hoje, nunca altera `Saldo_Disponível` do dia (Requisito 7.5, 7.6).
4. Após cada escrita que afeta `receitas`, `despesas`, `cartoes` ou `faturas_cartao`, chama `invalidarDados(usuario.id, grupo)` (Requisito 6.8).
5. Se qualquer escrita falhar: mantém o usuário na Etapa 3, mostra um erro humanizado (reaproveitando o padrão de mensagem já usado em `concluirConfiguracao` hoje) e preserva o Rascunho com o que já foi gravado em `registrosCriados` (Requisito 6.9, 9.6 implicitamente pela repetição idempotente).
6. Reabertura do Onboarding por um **Cliente_Existente** (`etapaInicial` ou reabertura via "Complete sua configuração"): ao montar, além do Rascunho local, consulta os hooks de leitura (`useReceitas`, `useDespesas`, `useCartoes`, `useFaturasCartao`) para listar registros já existentes no banco como "já cadastrados" e os exclui da Gravação_Final, mapeando-os para `registrosCriados` por correspondência de conteúdo quando possível (Requisito 6.7).
7. Modo consultoria: `executarGravacaoFinal` verifica `modoConsultoria` antes de qualquer escrita e, se ativo, aborta exibindo "Modo consultoria: edição bloqueada" sem alterar nada (Requisito 8.6) — mesmo guard que hoje existe em `concluirConfiguracao`.

## Estabilidade do fluxo (Requisito 8)

- O componente `OnboardingNovo6Etapas` permanece montado durante atualizações de `perfil`/sessão porque a decisão de exibição continua em `App.jsx` (`emOnboarding`), e o componente em si não desmonta por re-render do `AuthContext`.
- `App.jsx` já trata `verificando` com um guard: quando o Onboarding está aberto (`emOnboarding === true`), a tela "Carregando..." não deve substituir o Onboarding se `useOnboarding` retornar a `verificando` por uma atualização de perfil em segundo plano. Isso é obtido mantendo a renderização condicional atual (`if (emOnboarding) return <OnboardingNovo6Etapas ... />` antes do `if (verificando) return <Carregando />`, invertendo a ordem de prioridade apenas quando `emOnboarding` já era `true` na renderização anterior — implementado com um `ref`/estado que "pisca" apenas da primeira verificação).
- Guardas de rota e convites pendentes continuam bloqueados pela mesma lógica de `deveBloquear`/`ROTAS_CONFIGURACAO` já existente em `App.jsx`; nenhuma rota nova é adicionada.
- Renovação de token de sessão não desmonta o componente (o Supabase client atualiza o token em segundo plano); como o estado do Onboarding vive em `useState` local e no Rascunho, a Etapa atual e os dados digitados não se perdem.

## Responsividade e identidade visual (Requisito 10)

Reaproveita as classes já usadas em `OnboardingNovo6Etapas.jsx` hoje: `bg-marca`, `card`, `btn-primary`, `btn-secondary`, `input`, `min-h-[100dvh]`. Acrescenta padding com `env(safe-area-inset-top)`/`env(safe-area-inset-bottom)` no contêiner externo (hoje ausente) e testa manualmente sem overflow horizontal entre 320px–1280px. Rótulos `aria-label`/`label` em português em todos os campos e botões. O carregamento sob demanda das Etapas 2-4 usando `carregarRota` é avaliado como melhoria quando viável sem redesenhar a árvore de componentes (o componente de Onboarding é montado fora do `<Suspense>` dos demais lazy routes em `App.jsx`); caso a divisão em sub-componentes por etapa introduza complexidade desproporcional para um ganho pequeno (o Onboarding já é a única tela carregada no primeiro acesso), o time pode manter o carregamento único do arquivo e registrar a decisão — isso não é um requisito bloqueante de dados ou idempotência.

## Data Models

### Modelo de dados (sem migrations novas)

Nenhuma tabela nova. Tabelas existentes utilizadas pela Gravação_Final: `perfis` (`saldo_base`, `saldo_base_data`, `objetivos_financeiros`, `onboarding_etapa`, `onboarding_concluido`), `receitas`, `despesas`, `cartoes`, `faturas_cartao`. As colunas opcionais de `perfis` (`objetivos_financeiros`, `onboarding_etapa`) só são usadas via `atualizarPerfilOpcional`, que já falha silenciosamente quando a coluna não existe (Requisito 11.4) — comportamento existente em `AuthContext.jsx`, não alterado.

Estrutura do Rascunho em `localStorage` (chave `af_onboarding_rascunho_<userId>`):

```json
{
  "versao": 1,
  "etapa": 2,
  "objetivos": ["organizar", "reserva"],
  "saldo": "1500.00",
  "naoTenhoRenda": false,
  "rendas": [{ "uid": "r1", "descricao": "Salário", "valor": "3000.00", "dia": "5" }],
  "naoTenhoDespesa": false,
  "despesas": [{ "uid": "d1", "descricao": "Aluguel", "valor": "1200.00", "dia": "10" }],
  "naoTenhoCartao": false,
  "cartoes": [{ "uid": "c1", "nome": "Nubank", "diaFechamento": "20", "diaVencimento": "27", "limite": "" }],
  "naoTenhoFatura": false,
  "faturas": [{ "uid": "f1", "cartaoUid": "c1", "valor": "450.00" }],
  "registrosCriados": { "r1": { "tabela": "receitas", "id": "uuid-banco" } }
}
```

## Error Handling

| Cenário | Comportamento |
|---|---|
| Gravação de objetivos falha (Etapa 1) | Segue o fluxo; mantém objetivos no Rascunho; sem alerta bloqueante (Requisito 1.6). |
| Renda com valor e sem descrição | Grava com descrição "Renda" (Requisito 2.6). |
| Renda com descrição e sem valor | Não grava; aviso "Renda sem valor não será salva" (Requisito 2.7). |
| Cartão sem nome no Rascunho | Não grava; aviso "Cartão sem nome não será salvo" (Requisito 3.8). |
| Falha em qualquer escrita da Gravação_Final | Permanece na Etapa 3; erro humanizado; Rascunho preservado com o progresso parcial em `registrosCriados` (Requisito 6.9). |
| Falha ao gravar `onboarding_concluido` | Mensagem de erro na Etapa 4; Rascunho mantido; permite nova tentativa (Requisito 4.9). |
| `localStorage.setItem` lança exceção | Continua em memória; fluxo não interrompe (Requisito 5.7). |
| Rascunho corrompido/versão desconhecida | Ignorado; inicia na Etapa 1; dados do banco preservados (Requisito 5.3). |
| Modo consultoria ativo ao confirmar Etapa 3 | Bloqueia a escrita; mensagem "Modo consultoria: edição bloqueada" (Requisito 8.6). |
| `onboarding_concluido` virou `true` em outro dispositivo durante o fluxo | Ao próximo toque em "Continuar", encerra o Onboarding sem gravar dados (Requisito 9.6) — verificado reconsultando `perfis.onboarding_concluido` antes de cada escrita de etapa. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Avanço sem objetivo selecionado nunca bloqueia

Para qualquer conjunto de objetivos selecionado na Etapa 1 (incluindo vazio), avançar da Etapa 1 deve ser sempre permitido e não deve alterar a lista de objetivos além do que o usuário escolheu.

**Validates: Requirements 1.3, 1.4**

### Property 2: Toda etapa é sempre avançável com campos vazios

Para quaisquer dados financeiros das Etapas 2 e 3 (incluindo todos os campos como Campo_Vazio), avançar para a etapa seguinte deve ser sempre permitido, sem exigir nenhum campo financeiro preenchido.

**Validates: Requirements 2.8, 3.4**

### Property 3: "Não possuo renda fixa" preserva as rendas digitadas

Para qualquer lista de rendas digitadas, marcar e em seguida desmarcar "Não possuo renda fixa" deve restaurar exatamente a mesma lista de rendas que existia antes de marcar.

**Validates: Requirements 2.3, 2.4**

### Property 4: Dia de recebimento/vencimento é sempre um inteiro entre 1 e 31

Para qualquer texto digitado no campo de dia, o valor aceito pelo Rascunho deve ser um Campo_Vazio ou um inteiro entre 1 e 31; nenhum outro valor deve ser aceito.

**Validates: Requirements 2.5**

### Property 5: Regra de descrição/valor ausente em renda

Para qualquer renda do Rascunho, se o valor está preenchido e a descrição é Campo_Vazio, a Gravação_Final deve gravar essa renda com descrição "Renda"; se a descrição está preenchida e o valor é Campo_Vazio, a Gravação_Final deve ignorar essa renda e emitir o aviso "Renda sem valor não será salva".

**Validates: Requirements 2.6, 2.7**

### Property 6: Cartão sem nome nunca é gravado

Para qualquer cartão do Rascunho com nome igual a Campo_Vazio, a Gravação_Final deve excluir esse cartão da gravação e emitir o aviso "Cartão sem nome não será salvo"; para qualquer cartão com nome preenchido, dia de fechamento e dia de vencimento válidos, a Gravação_Final deve incluí-lo.

**Validates: Requirements 3.5, 3.8**

### Property 7: "Não utilizo" em cartões oculta faturas e limpa cartões não gravados

Para qualquer Rascunho com cartões ainda não gravados (sem entrada em `registrosCriados`), tocar em "Não utilizo" na seção de cartões deve remover esses cartões do Rascunho e ocultar a seção de faturas atuais.

**Validates: Requirements 3.3**

### Property 8: Fatura exige cartão e valor não negativo

Para qualquer tentativa de adicionar uma fatura atual, ela só deve ser aceita no Rascunho quando há um cartão escolhido e o valor é um número maior ou igual a zero.

**Validates: Requirements 3.6**

### Property 9: Resumo final só lista o que foi gravado

Para qualquer resultado de Gravação_Final, a lista exibida na Etapa 4 deve conter exatamente os itens com gravação bem-sucedida (presentes em `registrosCriados` ao final), nunca itens ignorados ou que falharam.

**Validates: Requirements 4.2, 4.3**

### Property 10: Limite_Hoje só aparece com saldo e renda gravados

Para qualquer combinação de saldo informado (ou não) e lista de rendas gravadas (vazia ou não), a Etapa 4 deve exibir o Limite_Hoje se e somente se o saldo foi informado e existe ao menos uma renda gravada; caso contrário deve exibir o texto alternativo "Cadastre saldo e renda para ver quanto pode gastar hoje".

**Validates: Requirements 4.4, 4.5**

### Property 11: Limite_Hoje nunca usa fórmula própria

Para qualquer saldo base, receitas e despesas gravadas, o valor de Limite_Hoje exibido na Etapa 4 deve ser idêntico ao resultado de `calcularSaldoDisponivel` chamado com os mesmos parâmetros — nunca um cálculo divergente.

**Validates: Requirements 4.6**

### Property 12: Autosave sempre grava em até 500 ms por alteração

Para qualquer sequência de alterações de campo no Onboarding, cada alteração deve resultar em uma gravação do Rascunho em `localStorage` dentro de 500 ms daquela alteração (ou da última de um lote agrupado).

**Validates: Requirements 5.1**

### Property 13: Rascunho válido é restaurado; inválido é descartado sem perder dados do banco

Para qualquer Rascunho serializado, se `validarRascunho` o aceita, o Onboarding deve restaurar exatamente esses dados e a etapa salva; se `validarRascunho` o rejeita (estrutura corrompida ou campo `versao` desconhecido), o Onboarding deve ignorá-lo e iniciar na Etapa 1, sem apagar nenhum dado já existente no banco.

**Validates: Requirements 5.3**

### Property 14: Isolamento do Rascunho por usuário

Para quaisquer dois identificadores de usuário distintos, o Rascunho gravado para um deles nunca deve ser lido ou sobrescrito pela chave do outro.

**Validates: Requirements 5.4**

### Property 15: Falha de escrita em localStorage não interrompe o fluxo

Para qualquer tentativa de gravar o Rascunho que lance uma exceção (ex.: `localStorage` indisponível), o estado em memória do Onboarding deve permanecer consistente e a navegação entre etapas deve continuar funcionando.

**Validates: Requirements 5.7**

### Property 16: Navegação entre etapas preserva dados de todas as etapas

Para qualquer sequência de avançar e voltar entre as 4 etapas, os dados digitados em cada etapa visitada devem permanecer inalterados ao retornar a ela, independentemente de quantas vezes o usuário navegar entre etapas.

**Validates: Requirements 5.8, 5.9**

### Property 17: Gravação_Final nunca duplica um item já criado

Para qualquer item do Rascunho já presente em `registrosCriados`, repetir a Gravação_Final (inclusive após falha parcial anterior) deve pular esse item sem criar um segundo registro no banco.

**Validates: Requirements 6.1, 6.3, 6.4**

### Property 18: Edição de item gravado atualiza em vez de duplicar

Para qualquer item do Rascunho já presente em `registrosCriados` cujos campos foram alterados, repetir a Gravação_Final deve atualizar o registro existente identificado por `idBanco`, nunca criar um novo.

**Validates: Requirements 6.5**

### Property 19: Remoção de item gravado remove o registro correspondente

Para qualquer item presente em `registrosCriados` que foi removido do Rascunho antes da repetição da Gravação_Final, a próxima Gravação_Final deve remover o registro correspondente no banco.

**Validates: Requirements 6.6**

### Property 20: Clientes existentes não duplicam registros ao reabrir

Para qualquer Cliente_Existente com registros já cadastrados no banco, reabrir o Onboarding deve listá-los como "já cadastrados" e a Gravação_Final subsequente não deve criar registros duplicados para esses mesmos itens.

**Validates: Requirements 6.7**

### Property 21: Toda escrita bem-sucedida invalida o cache do grupo afetado

Para qualquer escrita de receita, despesa, cartão ou fatura durante a Gravação_Final, `invalidarDados` deve ser chamado para o grupo correspondente imediatamente após aquela escrita.

**Validates: Requirements 6.8**

### Property 22: Falha de escrita preserva o Rascunho e mantém o usuário na Etapa 3

Para qualquer falha ocorrida durante a Gravação_Final, o Onboarding deve permanecer na Etapa 3, preservar o Rascunho (incluindo os itens já gravados com sucesso antes da falha) e exibir uma mensagem de erro.

**Validates: Requirements 6.9**

### Property 23: Campo_Vazio nunca é tratado como zero

Para qualquer campo financeiro representado como Campo_Vazio, a Gravação_Final deve tratá-lo como ausência de dado, nunca como o valor numérico zero; para qualquer campo explicitamente preenchido com "0,00", a Gravação_Final deve tratá-lo como valor informado igual a zero.

**Validates: Requirements 7.1, 7.2, 7.3**

### Property 24: Saldo existente nunca é sobrescrito pelo Onboarding

Para qualquer perfil com `saldo_base_data` já definido, a Gravação_Final não deve alterar `saldo_base` nem `saldo_base_data`, independentemente do que for digitado na Etapa 2.

**Validates: Requirements 7.4**

### Property 25: Data gravada de receita/despesa nunca é anterior ou igual a hoje

Para qualquer dia informado (ou Campo_Vazio) e qualquer data atual, a data gravada para uma receita ou despesa criada pelo Onboarding deve ser estritamente posterior à data atual.

**Validates: Requirements 7.5, 7.6**

### Property 26: Gravação final é bloqueada em modo consultoria

Para qualquer tentativa de confirmar a Etapa 3 enquanto o modo consultoria está ativo, nenhuma escrita deve ocorrer e a mensagem "Modo consultoria: edição bloqueada" deve ser exibida.

**Validates: Requirements 8.6**

### Property 27: Conclusão apaga o Rascunho e nunca reabre o Onboarding depois

Para qualquer conclusão bem-sucedida do Onboarding, `onboarding_concluido` deve ser gravado como `true`, o Rascunho do usuário deve ser removido, e uma nova verificação de `useOnboarding` para o mesmo usuário deve retornar `precisaOnboarding = false`.

**Validates: Requirements 4.7, 5.6, 9.1**

## Testing Strategy

**Testes unitários** (exemplos e casos de borda) cobrem: formatação de moeda, validação de dia (1-31), textos de aviso exatos, estrutura do resumo final (`itensResumoFinal`), decisão de `limiteHojeDisponivel` nos casos de borda (saldo zero informado vs. Campo_Vazio).

**Testes de propriedade** (`node:test` + biblioteca de geração já usada no projeto, ou geração manual de casos aleatórios como em `tests/saldo-disponivel.test.mjs`) cobrem as 27 propriedades acima, com no mínimo 100 iterações cada, localizadas em um novo arquivo `tests/onboarding-rascunho.test.mjs` (mesma convenção de `tests/*.test.mjs` já usada e encadeada em `npm run test:unit`).

**Teste end-to-end simulado** (Playwright, Supabase mockado via `page.route`, no padrão de `tests/e2e/empresa-financeiro-simulado.spec.js`): percorre as 4 etapas com dados simulados, cobre o aviso de renda sem valor, cartão sem nome, "Não utilizo" em cartões/faturas, conclusão e redirecionamento para `/calendario`, executado nos projetos `chromium` (desktop) e um projeto mobile adicionado ao `playwright.config.js` (ex.: `devices['Pixel 5']`).

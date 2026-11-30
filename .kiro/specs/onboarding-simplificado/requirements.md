# Requirements Document

## Introduction

O Almeida Finance hoje abre o onboarding de 6 etapas (`OnboardingNovo6Etapas`) no primeiro acesso, ou quando o administrador reinicia a flag `perfis.onboarding_concluido`. Esta funcionalidade substitui esse fluxo por um onboarding de 4 etapas: Boas-vindas, Seu dinheiro, Seus compromissos e Tudo pronto. O fluxo grava o progresso automaticamente, permite voltar e avançar sem perder dados, não cria registros duplicados, nunca assume valores financeiros e termina no Calendário Financeiro. Home, biometria, cálculos financeiros, Almeida Família e Almeida Empresas não mudam.

## Glossary

- **Onboarding**: fluxo de 4 etapas exibido por `AreaAutenticada` quando `perfis.onboarding_concluido` não é `true` ou quando o usuário reabre a configuração.
- **Rascunho**: cópia local do progresso, gravada em `localStorage` na chave `af_onboarding_rascunho_<userId>`.
- **Etapa**: uma das quatro telas do Onboarding (1 Boas-vindas, 2 Seu dinheiro, 3 Seus compromissos, 4 Tudo pronto).
- **Item_Rascunho**: receita, despesa recorrente, cartão ou fatura atual digitado no Onboarding, com identificador local estável (`uid`).
- **Registro_Criado**: mapa `uid → id do banco` guardado no Rascunho para itens já gravados.
- **Campo_Vazio**: campo financeiro sem valor digitado, representado por string vazia ou `null`, nunca por `0`.
- **Gravação_Final**: operação que grava saldo, receitas, despesas, cartões e faturas ao concluir a Etapa 3.
- **Cliente_Existente**: usuário com `perfis.onboarding_concluido === true`.
- **Sistema**: o aplicativo web Almeida Finance (React, Vite, Supabase, PWA).
- **Saldo_Disponível**: valor retornado por `calcularSaldoDisponivel` em `src/lib/saldoDisponivel.js`.
- **Limite_Hoje**: valor de "quanto posso gastar hoje" calculado pela mesma regra do card da Home.
- **Calendário**: rota `/calendario`.

## Requirements

### Requirement 1: Boas-vindas e objetivos

**User Story:** Como novo usuário, quero uma apresentação curta do app e a escolha dos meus objetivos, para entender o que vou configurar e quanto falta.

#### Acceptance Criteria

1. WHEN o Onboarding é aberto sem Rascunho, THE Sistema SHALL exibir a Etapa 1 com uma apresentação de até três frases sobre o Almeida Finance.
2. THE Sistema SHALL exibir, em todas as Etapas, um indicador visual de progresso com o texto "Etapa N de 4" e uma barra proporcional a N/4.
3. WHEN o usuário toca em um objetivo financeiro da lista existente em `OBJETIVOS_FINANCEIROS`, THE Sistema SHALL alternar a seleção desse objetivo.
4. WHEN o usuário avança da Etapa 1 sem selecionar objetivo, THE Sistema SHALL permitir o avanço e manter a lista de objetivos vazia.
5. WHEN o usuário avança da Etapa 1, THE Sistema SHALL tentar gravar os objetivos em `perfis.objetivos_financeiros` por `atualizarPerfilOpcional` e manter a cópia no Rascunho.
6. IF a gravação dos objetivos falhar, THEN THE Sistema SHALL manter o fluxo e conservar os objetivos no Rascunho.

### Requirement 2: Seu dinheiro (saldo e rendas)

**User Story:** Como usuário, quero informar meu saldo e minhas rendas, para que o app conheça meu ponto de partida.

#### Acceptance Criteria

1. THE Sistema SHALL exibir na Etapa 2 o campo de saldo atual, a lista de rendas mensais e, para cada renda, os campos descrição, valor e dia de recebimento.
2. WHEN a Etapa 2 é exibida, THE Sistema SHALL apresentar todos os campos financeiros como Campo_Vazio.
3. WHEN o usuário marca "Não possuo renda fixa", THE Sistema SHALL ocultar a lista de rendas e permitir o avanço sem nenhuma renda.
4. WHEN o usuário desmarca "Não possuo renda fixa", THE Sistema SHALL exibir novamente as rendas digitadas antes da marcação.
5. WHEN o usuário informa um dia de recebimento, THE Sistema SHALL aceitar apenas inteiros de 1 a 31.
6. IF uma renda tem valor preenchido e descrição vazia, THEN THE Sistema SHALL usar a descrição "Renda" ao gravar essa renda.
7. IF uma renda tem descrição preenchida e valor vazio, THEN THE Sistema SHALL ignorar essa renda na Gravação_Final e exibir o aviso "Renda sem valor não será salva".
8. THE Sistema SHALL permitir avançar da Etapa 2 com todos os campos vazios.

### Requirement 3: Seus compromissos (despesas, cartões e faturas)

**User Story:** Como usuário, quero registrar meus compromissos fixos, cartões e faturas atuais, para ver o quadro real do meu mês.

#### Acceptance Criteria

1. THE Sistema SHALL exibir na Etapa 3 três seções: despesas recorrentes, cartões de crédito e faturas atuais.
2. THE Sistema SHALL exibir, em cada seção da Etapa 3, um botão "Não utilizo" visível sem rolagem dentro da seção.
3. WHEN o usuário toca em "Não utilizo" na seção de cartões, THE Sistema SHALL ocultar a seção de faturas atuais e remover do Rascunho os cartões ainda não gravados.
4. WHEN o usuário toca em "Não utilizo" em uma seção, THE Sistema SHALL registrar essa escolha no Rascunho e permitir o avanço sem itens nessa seção.
5. THE Sistema SHALL tratar como opcionais todos os campos da Etapa 3, exceto nome, dia de fechamento e dia de vencimento de um cartão que o usuário decidiu adicionar.
6. WHEN o usuário adiciona uma fatura atual, THE Sistema SHALL exigir a escolha de um cartão e um valor maior ou igual a zero.
7. WHEN a Etapa 3 exibe informações opcionais não preenchidas, THE Sistema SHALL mostrar o texto "Você pode configurar depois em Despesas e Cartões".
8. IF um cartão do Rascunho tem nome vazio, THEN THE Sistema SHALL excluir esse cartão da Gravação_Final e exibir o aviso "Cartão sem nome não será salvo".

### Requirement 4: Tudo pronto (resumo e conclusão)

**User Story:** Como usuário, quero ver um resumo do que cadastrei e começar a usar o app, para confirmar meus dados e chegar ao calendário.

#### Acceptance Criteria

1. WHEN o usuário confirma a Etapa 3, THE Sistema SHALL executar a Gravação_Final e exibir a Etapa 4 somente após o término sem erro.
2. THE Sistema SHALL listar na Etapa 4 apenas os itens efetivamente gravados, com quantidade ou valor.
3. WHEN nenhum dado financeiro foi gravado, THE Sistema SHALL exibir na Etapa 4 a mensagem "Você pode cadastrar seus dados quando quiser" e omitir a lista.
4. WHERE o saldo foi informado e existe ao menos uma renda gravada, THE Sistema SHALL exibir o Limite_Hoje na Etapa 4.
5. IF o saldo não foi informado ou nenhuma renda foi gravada, THEN THE Sistema SHALL omitir o Limite_Hoje e exibir o texto "Cadastre saldo e renda para ver quanto pode gastar hoje".
6. THE Sistema SHALL obter o Limite_Hoje pela mesma função usada pelo card da Home, sem fórmula nova.
7. WHEN o usuário toca em "Começar a usar", THE Sistema SHALL gravar `onboarding_concluido = true`, apagar o Rascunho e navegar para o Calendário com substituição do histórico.
8. WHILE a conclusão estiver em andamento, THE Sistema SHALL desabilitar o botão "Começar a usar".
9. IF a gravação de `onboarding_concluido` falhar, THEN THE Sistema SHALL exibir uma mensagem de erro, manter o Rascunho e permitir nova tentativa.

### Requirement 5: Autosave do rascunho

**User Story:** Como usuário, quero que meu progresso seja salvo sozinho, para não perder o que digitei.

#### Acceptance Criteria

1. WHEN qualquer campo do Onboarding muda, THE Sistema SHALL gravar o Rascunho em `af_onboarding_rascunho_<userId>` em até 500 ms.
2. WHEN o Onboarding é aberto e existe Rascunho válido para o usuário, THE Sistema SHALL restaurar os dados e abrir a última Etapa visitada.
3. IF o Rascunho estiver corrompido ou com versão desconhecida, THEN THE Sistema SHALL ignorá-lo, iniciar na Etapa 1 e manter os dados já gravados no banco.
4. THE Sistema SHALL isolar o Rascunho por `userId`, sem ler o Rascunho de outro usuário.
5. WHEN o usuário sai da conta, THE Sistema SHALL manter o Rascunho desse usuário para a próxima entrada.
6. WHEN a conclusão do Requirement 4.7 termina, THE Sistema SHALL remover o Rascunho do usuário.
7. IF a escrita no `localStorage` falhar, THEN THE Sistema SHALL manter os dados em memória e continuar o fluxo.
8. WHEN o usuário volta para uma Etapa anterior, THE Sistema SHALL exibir os dados digitados nessa Etapa sem alteração.
9. WHEN o usuário avança para a Etapa seguinte, THE Sistema SHALL preservar os dados das Etapas anteriores.

### Requirement 6: Gravação idempotente

**User Story:** Como usuário, quero que o app nunca duplique meus registros, para que meus totais fiquem corretos.

#### Acceptance Criteria

1. THE Sistema SHALL executar a Gravação_Final uma única vez por tentativa bem-sucedida.
2. WHILE a Gravação_Final estiver em andamento, THE Sistema SHALL ignorar novos toques em "Continuar" e "Começar a usar".
3. WHEN um Item_Rascunho é gravado, THE Sistema SHALL guardar o par `uid → id do banco` em Registro_Criado no Rascunho antes de gravar o próximo item.
4. WHEN a Gravação_Final é repetida após falha parcial, THE Sistema SHALL pular os itens que já constam em Registro_Criado.
5. IF o usuário editar um item já gravado e repetir a Gravação_Final, THEN THE Sistema SHALL atualizar o registro existente em vez de criar outro.
6. IF o usuário remover do Rascunho um item já gravado, THEN THE Sistema SHALL remover o registro correspondente do banco ao repetir a Gravação_Final.
7. WHEN o Onboarding é reaberto para um Cliente_Existente com dados cadastrados, THE Sistema SHALL listar os registros existentes como "já cadastrados" e excluí-los da Gravação_Final.
8. WHEN a Gravação_Final altera receitas, despesas, cartões ou faturas, THE Sistema SHALL invalidar o cache dos grupos afetados por `invalidarDados` após cada escrita.
9. IF uma escrita da Gravação_Final falhar, THEN THE Sistema SHALL manter o usuário na Etapa 3, exibir o erro humanizado e preservar o Rascunho.

### Requirement 7: Nenhum valor assumido

**User Story:** Como usuário, quero que o app respeite apenas o que eu informei, para não ver números inventados.

#### Acceptance Criteria

1. THE Sistema SHALL tratar Campo_Vazio como ausência de dado em toda a Gravação_Final.
2. WHEN o campo de saldo é um Campo_Vazio, THE Sistema SHALL manter `perfis.saldo_base` e `perfis.saldo_base_data` inalterados.
3. WHEN o usuário digita "0,00" no saldo, THE Sistema SHALL gravar saldo zero como valor informado.
4. IF `perfis.saldo_base_data` já existe, THEN THE Sistema SHALL manter o saldo existente e exibi-lo na Etapa 2 como valor já cadastrado.
5. WHEN uma renda ou despesa é gravada, THE Sistema SHALL usar como `data` a próxima ocorrência do dia informado, estritamente posterior ao dia atual, para não alterar o Saldo_Disponível.
6. IF o dia de recebimento ou de vencimento é um Campo_Vazio, THEN THE Sistema SHALL gravar a receita ou despesa com `data` igual ao dia seguinte e `frequencia = 'mensal'`.
7. THE Sistema SHALL usar `InputMoeda` de `src/components/InputMoeda.jsx` em todos os campos monetários.
8. THE Sistema SHALL calcular o Saldo_Disponível apenas por `calcularSaldoDisponivel`.

### Requirement 8: Estabilidade do fluxo (sem redirecionamento mid-flow)

**User Story:** Como usuário, quero digitar sem ser tirado da tela, para concluir o onboarding com calma.

#### Acceptance Criteria

1. WHILE o Onboarding está aberto, THE Sistema SHALL manter o componente montado durante atualizações de `perfil` e de sessão.
2. WHEN `useOnboarding` volta a estado `verificando` com o Onboarding aberto, THE Sistema SHALL manter o Onboarding visível sem exibir a tela "Carregando...".
3. WHILE o Onboarding está aberto, THE Sistema SHALL impedir navegação automática para a Home por guardas de rota ou por convite pendente.
4. WHEN a Gravação_Final atualiza `perfis`, THE Sistema SHALL manter o usuário na Etapa 3 até a gravação terminar.
5. IF o token de sessão for renovado durante o fluxo, THEN THE Sistema SHALL preservar a Etapa atual e os dados digitados.
6. WHILE o app está em modo consultoria, THE Sistema SHALL bloquear a Gravação_Final e exibir "Modo consultoria: edição bloqueada".

### Requirement 9: Clientes existentes nunca reiniciam

**User Story:** Como cliente que já usa o app, quero que o onboarding nunca recomece, para não perder minha rotina.

#### Acceptance Criteria

1. WHILE `perfis.onboarding_concluido` é `true`, THE Sistema SHALL abrir o app normal sem exibir o Onboarding.
2. THE Sistema SHALL gravar `perfis.onboarding_concluido` somente por `marcarOnboardingConcluido`.
3. THE Sistema SHALL manter inalterados `reiniciarOnboarding` e a regra de `useOnboarding` que decide `precisaOnboarding`.
4. WHEN o usuário abre o Onboarding por "Complete sua configuração" na Home, THE Sistema SHALL abrir a Etapa correspondente à chave `almeida_onboarding_etapa`, pré-preenchida com os dados existentes.
5. WHEN o Onboarding é concluído por um Cliente_Existente em modo de reabertura, THE Sistema SHALL navegar para o Calendário e apagar as flags `almeida_refazer_onboarding`, `almeida_onboarding_etapa` e `almeida_configurando_onboarding`.
6. WHEN `perfis.onboarding_concluido` se torna `true` por outro dispositivo durante o fluxo, THE Sistema SHALL encerrar o Onboarding ao próximo toque em "Continuar" sem gravar dados.

### Requirement 10: Identidade visual e responsividade

**User Story:** Como usuário de celular, desktop ou PWA, quero uma tela confortável e fiel à identidade do app, para configurar em qualquer dispositivo.

#### Acceptance Criteria

1. THE Sistema SHALL aplicar a identidade visual vinho premium usando as classes e variáveis CSS existentes (`bg-marca`, `card`, `btn-primary`, `btn-secondary`, `input`).
2. THE Sistema SHALL usar `min-h-[100dvh]` e `env(safe-area-inset-*)` nos espaçamentos superior e inferior do Onboarding.
3. THE Sistema SHALL evitar rolagem horizontal entre 320 px e 1280 px de largura.
4. THE Sistema SHALL manter os botões de ação principais acessíveis sem cobrir campos quando o teclado virtual está aberto.
5. THE Sistema SHALL oferecer a cada botão e campo um rótulo acessível em português.
6. THE Sistema SHALL carregar o Onboarding como rota eager somente para o primeiro acesso, e carregar o código das Etapas 2 a 4 sob demanda por `carregarRota`.

### Requirement 11: Preservação de performance e escopo

**User Story:** Como mantenedor, quero preservar desempenho e áreas intocadas, para evitar regressões.

#### Acceptance Criteria

1. THE Sistema SHALL reutilizar `useCartoes`, `useDespesas`, `useReceitas` e `useFaturasCartao` para toda gravação em tabelas de dados.
2. THE Sistema SHALL manter os arquivos de Almeida Família, Almeida Empresas, biometria e fórmulas financeiras sem alterações de comportamento.
3. THE Sistema SHALL operar sem novas dependências npm e sem novas migrations para produção.
4. WHERE uma coluna de `perfis` for necessária, THE Sistema SHALL usar apenas `objetivos_financeiros` e `onboarding_etapa` da migration existente `2026-11_onboarding_perfil.sql`, com falha silenciosa quando a coluna não existir.
5. WHEN o Onboarding grava o Rascunho, THE Sistema SHALL concluir a escrita em menos de 50 ms para até 50 itens.

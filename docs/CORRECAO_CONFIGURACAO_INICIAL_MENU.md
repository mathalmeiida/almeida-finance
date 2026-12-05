# Correção: configuração inicial, Saúde Financeira e Reserva de Emergência

Branch: `correcao/configuracao-inicial-menu` (base `integracao/geral` be61ebb). Sem merge na `main`, sem publicação.

## O que mudou

### Configuração inicial (`src/components/CardConfiguracaoInicial.jsx`, `src/pages/Dashboard.jsx`)
- Removido da Home Individual o card duplicado "Complete sua configuração" (`CardComecePorAqui`). Fica só "Configure seu Almeida Finance".
- O card sempre abre recolhido. Mostra título, subtítulo, barra, percentual e seta. Só a seta expande e recolhe as oito etapas (transição de altura). O estado aberto/fechado não é mais gravado no perfil.
- Progresso: a detecção usava `data` de consultas `head: true` (sempre `null`) e nunca detectava receitas, despesas, cartões etc. Agora usa `count`. Recalcula ao voltar para a aba/janela.
- Percentual limitado a 100%: "Não possuo" conta como etapa respondida, sobre o total fixo de oito.
- "Não possuo" e "Desfazer" preservados. O "Desfazer" continua visível enquanto a marcação existir.
- Saldo R$ 0,00 conta como informado (`saldo_base != null`). Os modais de saldo da Home já aceitavam zero.
- O card se oculta quando saldo, receitas e despesas (ou "Não possuo") estão concluídos.
- O sininho continua avisando de configuração pendente (mesmo critério de antes).

### Saúde Financeira
- Saiu do menu principal. O conteúdo aparece como seção no fim de Custo de Vida (`/custo-de-vida#saude-financeira`), com o mesmo hook `useSaudeFinanceira` e os mesmos cálculos.
- `/saude-financeira` redireciona para a seção. Os links de Funcionalidades e do Diagnóstico da Consultoria apontam para a nova âncora.

### Reserva de Emergência
- Saiu do menu principal. Aparece como seção na página Metas (`/metas#reserva-emergencia`), com o mesmo `situacaoReserva`. "Criar meta de reserva" abre o formulário de nova meta na própria página.
- `/reserva-emergencia` redireciona. Os alertas e a etapa "Configurar reserva financeira" apontam para a nova âncora.
- A reserva protegida do "Quanto posso gastar hoje" não foi alterada (continua calculada na Home por `reserva_percentual`).

## Coordenação com Família e Empresas
- Esta branch **não altera** `FamiliaHome.jsx` nem `EmpresaHome.jsx`. As duas Homes já usam o mesmo `CardConfiguracaoInicial`, então recebem o comportamento recolhido, a seta e a ocultação sem código duplicado.
- `feature/almeida-familia` (commits) e `feature/almeida-empresas` não tocam em `CardConfiguracaoInicial.jsx`: não há conflito com os commits dessas branches.
- Atenção: a worktree `posso-comprar` (`feature/almeida-familia`) tem alterações **não commitadas** em `CardConfiguracaoInicial.jsx` (configuração por ambiente/grupo e filtro por coluna `ambiente`, que depende da migration não publicada `20250604000005_ambientes_separados.sql`). Essas alterações vão conflitar com esta branch. Ao integrar, o responsável deve aplicar a parte por ambiente/grupo sobre esta versão e manter: início recolhido, só a seta expande, `count` na detecção e ocultação por etapas essenciais.
- A etapa de saldo e as rotas das etapas ainda são as do Individual também em Família e Empresas. Ajustar isso por ambiente é trabalho da branch de ambientes, não desta correção.

## Validação
- `npm run build`: ok.
- `npm run test:unit`: ok (inclui verificação de rotas e links internos).
- Navegador (DEV, conta de teste, somente leitura), celular 390px e desktop 1440px, temas claro, escuro e automático: Individual, Família e Empresas. Card inicia recolhido, o título não expande, a seta expande para oito etapas e recolhe, sem card duplicado, sem rolagem horizontal, sem erros de JavaScript. Seções de Saúde Financeira e Reserva presentes, redirecionamentos e o botão "Criar meta de reserva" funcionando.

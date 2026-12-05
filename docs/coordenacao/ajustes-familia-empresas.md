# Ajustes Almeida Família e Almeida Empresas

Branch: `feature/ajustes-familia-empresas` (base: `origin/main` 4209923). Não publicado.

## O que mudou
- **Família:** as grades "Organização familiar" e "Cartões e planejamento" saíram. Todos os itens continuam no carrossel personalizável; o atalho abre só o painel do item, com botão de fechar. Calendário, saldo, movimentações e menu inferior intactos.
- **Empresas:** a grade "Gestão empresarial" saiu; os itens seguem no carrossel. Novo card **Configure sua empresa** (só titular e administradores), fechado por padrão, com 8 etapas calculadas pelos dados reais: dados da empresa, saldo inicial (aceita zero), receitas, despesas, cartões empresariais, pró-labore, reserva de caixa e notificações. "Não possuo" nas etapas de cadastro, gravado por empresa. Equipe não é etapa.
- **Formulários reutilizados:** receitas, despesas, cartões (fatura) e pró-labore abrem o formulário do financeiro empresarial (`/empresas/financeiro?novo=receita|despesa|cartao|pro-labore`); reserva abre o formulário de meta da Home; saldo usa `af_empresa_definir_saldo_inicial`.
- **Equipe:** novos convites só como Administrador (somente o titular nomeia) ou Colaborador. O administrador define, por colaborador: visualizar o financeiro, registrar lançamentos, registrar pagamentos e relatórios. O titular segue protegido (não pode ser rebaixado, removido ou receber permissões individuais). Gestores existentes continuam com o acesso de antes.

## Migration `202612080001_af_empresa_permissoes_DEV.sql`
Idempotente, não exclui dados nem papéis, não amplia permissões. Validação no banco (RLS, gatilhos e RPCs), não só na interface.
- Novo: `af_empresa_permissoes`, `af_empresa_minhas_permissoes`, `af_empresa_pode`, `af_empresa_permissoes_acao`, `af_empresa_definir_dados`, `af_empresa_nao_possui`; colunas `cnpj`, `segmento`, `dados_informados_em`, `saldo_informado_em`, `nao_possui` em `af_empresas`.
- Gatilhos: novo convite de Gestor é recusado (renovação de convite antigo de Gestor continua); integrante ativo não passa a Gestor; mudança de papel ou retorno à empresa volta as permissões ao padrão.
- Políticas de lançamentos, movimentos, categorias e metas e as funções `af_emp_mov_validar`, `af_empresa_historico`, `af_empresa_fin_config` e `af_empresa_definir_saldo_inicial` passam a usar as permissões efetivas.
- Sem a migration, o front usa o padrão de cada papel (comportamento anterior) e avisa que as permissões individuais dependem da atualização.

## Testes
- `node supabase/tests/empresa-permissoes.mjs` (PGlite, dados fictícios): 64 verificações.
- `node tests/empresa-configuracao.test.mjs`: 36 verificações (progresso, saldo zero, papéis, Homes sem grade, sem gráficos).
- `npm run test:unit` verde; `npm run build` verde.
- Capturas reais no DEV (somente leitura): `docs/capturas/ajustes-familia-empresas/`.

## Pendente antes da publicação
1. Aplicar a migration no staging `wpmpfecbwygcieesydjx` (SQL Editor ou psql), reaplicar (idempotência) e rodar o E2E com titular, administrador, colaborador e um gestor antigo.
2. Testar o rollback descrito no fim da migration e reaplicar.
3. Só então produção, junto com o front desta branch (o front funciona antes e depois da migration).

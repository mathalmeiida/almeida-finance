# Retomada da Auditoria — Almeida Finance
**Pausa em:** 02/12/2026 01:34 BRT  
**Próxima sessão:** 03/12/2026

## 🎯 Onde paramos

**Concluído hoje:**
- ✅ 17 melhorias validadas (cálculos + interface)
- ✅ 1.091 testes aprovados
- ✅ Build de produção compilado
- ✅ Código pronto para publicação
- ✅ Documentação completa gerada

**Publicado:**
- ⏳ Aguardando execução dos comandos de publicação
- 📄 Ver `PUBLICACAO_REPARO_GERAL_360.md` para comandos

**Branch:** `reparo/geral-360` no commit `f7b45a3`  
**Main:** ainda no commit anterior (antes das melhorias)

---

## 📋 Checklist para amanhã

### 1️⃣ Primeira coisa: Verificar se foi publicado

```bat
cd /d "C:\Users\MATHEUS\Desktop\App Financas\posso-comprar"
git branch --show-current
git log --oneline -5
```

**Se ainda na branch `reparo/geral-360`:**
- Executar comandos de `PUBLICACAO_REPARO_GERAL_360.md`
- Verificar site em produção

**Se já mesclado em `main`:**
- Prosseguir para próxima fase

---

### 2️⃣ Validar ambiente DEV

#### Problema atual:
- DEV está desatualizado (falta `investimentos`, `metas_investimentos`, etc)
- Cadastro público do DEV retorna erro 500 (e-mail de confirmação)
- Não há conta de teste no DEV

#### Solução:
**OPÇÃO A (recomendado):** Desligar confirmação de e-mail
1. Acessar Supabase Dashboard do DEV (`gxfcfpdwyjqcrfssxgbi`)
2. Authentication → Providers → Email
3. Desmarcar "Confirm email"
4. Criar conta em `http://localhost:5173/cadastro` (com `npm run dev` apontando para DEV)

**OPÇÃO B:** Criar usuário manualmente
1. Supabase Dashboard DEV → Authentication → Users
2. "Add user" com "Auto Confirm User" marcado

**Depois:**
```bat
node tests/ferramentas/criar-conta-teste-dev.mjs
```
Isso cria `.env.auditoria.local` (fora do Git) com as credenciais.

---

### 3️⃣ Aplicar migrations no DEV

**Ordem de aplicação** (uma por vez no SQL Editor do DEV):

```sql
-- 1. Investimentos (base)
supabase/migrations/2026-10_investimentos.sql
supabase/migrations/2026-10_investimentos_rpc.sql

-- 2. Metas vinculadas a investimentos
supabase/migrations/2026-10_metas_investimentos.sql

-- 3. Recorrência de receitas
supabase/migrations/2026-10_receitas_recorrencia.sql (se ausente)
supabase/migrations/202612030002_receitas_frequencias_dias_do_mes.sql

-- 4. Sistema de pagamento de faturas
supabase/migrations/2026-10_faturas_cartao_pagamento.sql
supabase/migrations/2026-10_sistema_pagamentos_final.sql
supabase/migrations/202612010002_seguranca_pagamentos_fatura.sql
supabase/migrations/202612010005_protege_exclusao_pagamentos.sql
supabase/migrations/202612030001_pagamentos_fatura_despesa_id.sql

-- 5. Outras melhorias
supabase/migrations/20250128000000_perfis_preferencias.sql
supabase/migrations/202611270001_competencia_importacao_fatura.sql

-- 6. Verificar antes de aplicar (podem falhar num banco limpo):
-- supabase/migrations/202612010003_...sql
-- supabase/migrations/202612010004_...sql
-- supabase/migrations/202612010006_whatsapp_usage.sql
```

**Validar com:**
```bat
node supabase/tests/reparo_360_verificacao.sql
```
Executar no SQL Editor e conferir se todas as estruturas existem.

---

### 4️⃣ Executar auditoria Playwright completa

```bat
rem Com servidor local rodando (npm run dev apontando para DEV)
npm run auditoria:e2e
```

**O que será testado:**
- 32 páginas públicas (login, cadastro, apresentação, recuperar senha)
- ~40 páginas autenticadas (após criar conta teste)
- 8 larguras de tela (320px a 1920px)
- Tema claro e escuro
- Fluxos completos: criar receita, editar, excluir, conferir totais
- Busca por `NaN`, `undefined`, `Infinity`, erros de console

**Resultado esperado:**
- Screenshots em `auditoria-visual/depois/`
- Relatório de problemas visuais
- Testes funcionais aprovados

---

### 5️⃣ Corrigir problemas encontrados no Playwright

Após analisar os screenshots:
1. Listar todos os problemas visuais encontrados
2. Priorizar por gravidade (bloqueante > alto > médio > baixo)
3. Corrigir um por um
4. Executar `npm run auditoria:e2e` novamente
5. Comparar `antes/` vs `depois/`

---

### 6️⃣ Aplicar migrations em PRODUÇÃO

**⚠️ ATENÇÃO:** Apenas após validação completa no DEV

**Pré-requisitos:**
- ✅ Todas as migrations aplicadas no DEV sem erro
- ✅ Funcionalidades testadas no DEV (pagamento de fatura, importação, etc)
- ✅ Auditoria Playwright aprovada
- ✅ Sem regressões detectadas

**Ordem de aplicação:**
1. Backup do banco (Supabase faz automático, mas confirmar)
2. Aplicar uma migration por vez
3. Testar a funcionalidade relacionada
4. Se tudo OK, prosseguir para a próxima

**Tabela de migrations para produção:**

| Migration | Habilita | Teste |
|-----------|----------|-------|
| `20250128000000_perfis_preferencias.sql` | Ocultar valores | Home → ⋮ → Ocultar valores |
| `202611270001_competencia_importacao_fatura.sql` | Importação de fatura | Cartões → Importar fatura |
| `2026-10_sistema_pagamentos_final.sql` | Pagamento de fatura (base) | Cartões → Ver fatura → Pagar |
| `202612010002_seguranca_pagamentos_fatura.sql` | Segurança dos pagamentos | (automático) |
| `202612010005_protege_exclusao_pagamentos.sql` | Proteção de dados | (automático) |
| `202612030001_pagamentos_fatura_despesa_id.sql` | Link despesa↔pagamento | Cartões → Pagar fatura |
| `2026-10_metas_investimentos.sql` | Vínculo meta↔investimento | Metas + Investimentos |
| `202612030002_receitas_frequencias_dias_do_mes.sql` | Frequências avançadas | Receitas → dias específicos |

---

### 7️⃣ Continuar auditoria geral (módulos restantes)

**Prioridade alta:**
- [ ] Rentabilidade de investimentos (cálculos)
- [ ] Família (compartilhamento, permissões)
- [ ] Empresas (múltiplos usuários, hierarquia)
- [ ] Modo consultoria (admin visualizando como cliente)
- [ ] Planos (free, plus, premium, limites)

**Prioridade média:**
- [ ] WhatsApp (não funciona em DEV nem produção - `whatsapp_usage` ausente)
- [ ] Notificações (push, e-mail)
- [ ] Performance (tempo de carregamento, cache)
- [ ] Acessibilidade (leitores de tela, navegação por teclado)

**Prioridade baixa:**
- [ ] Admin (gestão de usuários, estatísticas)
- [ ] Integrações (exportação, APIs futuras)
- [ ] PWA (instalação, offline, ícones)

---

### 8️⃣ Tarefas de segurança

**CRÍTICO:**
- [ ] Rotacionar chave `service_role` vazada no Git (commit `545feab`, mencionado no PR #5)
  - Supabase Dashboard → Settings → API → Reset service_role key
  - Atualizar `.env.local` local (NÃO commitar)
  - Atualizar secrets da Vercel se necessário

**IMPORTANTE:**
- [ ] Revisar RLS de todas as tabelas com `supabase/tests/analisar-rls-estatico.mjs`
- [ ] Testar acesso entre usuários (não pode ver dados alheios)
- [ ] Validar permissões de família (membro não pode deletar conta principal)
- [ ] Validar consultoria (consultor só vê com autorização)

---

## 📂 Estrutura de arquivos para retomada

```
c:\Users\MATHEUS\Desktop\App Financas\posso-comprar\
│
├── AUDITORIA_GERAL_ALMEIDA_FINANCE.md    # Relatório completo
├── PUBLICACAO_REPARO_GERAL_360.md        # Comandos de publicação
├── RESUMO_PUBLICACAO.txt                  # Visão executiva
├── RETOMADA_AMANHA.md                     # Este arquivo (checklist)
│
├── .git/
│   └── logs/refs/heads/reparo/geral-360  # Histórico da branch
│
├── dist/                                  # Build de produção (pronto)
├── src/                                   # Código-fonte atualizado
├── tests/                                 # 36 arquivos de teste (1.091 PASS)
├── supabase/migrations/                   # Migrations para aplicar
└── supabase/tests/                        # Scripts de validação
```

---

## 🔍 Comandos úteis para retomada

### Verificar estado do projeto
```bat
cd /d "C:\Users\MATHEUS\Desktop\App Financas\posso-comprar"
git status
git log --oneline --graph --all -10
git diff main..reparo/geral-360 --stat
```

### Executar verificações
```bat
rem Todos os testes unitários
node tests/ferramentas/rodar-todos.mjs

rem Simulação de migrations
node supabase/tests/auditoria-migrations.mjs

rem Build de produção
npm run build

rem Rotas (verificar links quebrados)
node tests/ferramentas/verificar-rotas.mjs
```

### Trabalhar com o DEV
```bat
rem Verificar qual ambiente está configurado
type .env.development.local | findstr VITE_SUPABASE_URL

rem Iniciar servidor local (aponta para DEV)
npm run dev

rem Abrir no navegador
start http://localhost:5173
```

### Playwright (após configurar conta teste)
```bat
rem Auditoria visual completa
npm run auditoria:e2e

rem Ver relatório
start auditoria-visual/depois/relatorio.txt

rem Ver screenshots
explorer auditoria-visual\depois\
```

---

## ⚠️ Bloqueios conhecidos

1. **Conta teste no DEV**
   - Bloqueio: Confirmação de e-mail retorna 500
   - Solução: Desligar "Confirm email" ou criar usuário manualmente

2. **WhatsApp**
   - Bloqueio: Tabela `whatsapp_usage` não existe em produção
   - Solução: Investigar migration `20261119000001` (cita tabelas antes de criar)

3. **Playwright**
   - Bloqueio: Não roda sem conta de teste
   - Solução: Resolver item 1 primeiro

4. **DEV desatualizado**
   - Bloqueio: Faltam várias migrations
   - Solução: Aplicar migrations na ordem da seção 3️⃣

---

## 📊 Métricas de progresso

### Auditoria geral (progresso estimado)

| Fase | Status | Progresso |
|------|--------|-----------|
| Cálculos financeiros | ✅ Concluído | 100% |
| Rotas e navegação | ✅ Concluído | 100% |
| Interface (textos e acessibilidade) | ✅ Concluído | 100% |
| Migrations (simulação) | ✅ Concluído | 100% |
| Testes unitários | ✅ Concluído | 100% |
| Build de produção | ✅ Concluído | 100% |
| **Preparação para publicação** | **✅ Concluído** | **100%** |
| | | |
| Aplicação de migrations no DEV | ⏳ Pendente | 0% |
| Conta teste no DEV | ⏳ Pendente | 0% |
| Playwright (auditoria visual) | ⏳ Pendente | 0% |
| Correções visuais | ⏳ Pendente | 0% |
| Aplicação de migrations em produção | ⏳ Pendente | 0% |
| Investimentos (rentabilidade) | ⏳ Pendente | 0% |
| Família e empresas | ⏳ Pendente | 0% |
| Consultoria e planos | ⏳ Pendente | 0% |
| Segurança (rotação de chaves) | ⏳ Pendente | 0% |
| Performance e caching | ⏳ Pendente | 0% |
| | | |
| **TOTAL GERAL** | **Em progresso** | **~40%** |

---

## 🎯 Objetivo da próxima sessão

**Meta principal:**
Habilitar todas as funcionalidades dependentes de migrations (pagamento de fatura, ocultar valores, importação completa, frequências avançadas)

**Entregas esperadas:**
1. ✅ Migrations aplicadas no DEV e validadas
2. ✅ Auditoria Playwright executada (páginas públicas + autenticadas)
3. ✅ Problemas visuais corrigidos (se houver)
4. ✅ Migrations aplicadas em produção
5. ✅ Funcionalidades testadas em produção

**Critério de sucesso:**
- Usuário consegue pagar fatura (total e parcial)
- Usuário consegue ocultar valores sensíveis
- Usuário consegue importar fatura com competência detectada
- Usuário consegue criar receita "dias específicos do mês"
- Nenhuma regressão em funcionalidades existentes

---

## 📞 Informações de contato

**Projeto:** Almeida Finance  
**Repositório:** `maalmeida1837/posso-comprar`  
**Produção:** `https://almeida-finance.vercel.app`  
**Supabase Produção:** `ievccupeijzuzhomphwn`  
**Supabase DEV:** `gxfcfpdwyjqcrfssxgbi`

**Agente:** Kiro  
**Sessão atual:** `sess_30d3758e-9aba-4f93-9018-9c588713f460`  
**Cliente:** Kiro IDE (Windows)

---

**Última atualização:** 02/12/2026 01:34 BRT  
**Próxima sessão:** A confirmar (03/12/2026)

---

✅ **Auditoria pausada em ponto seguro. Código pronto para publicação.**  
🔜 **Amanhã: validação no DEV + Playwright + migrations em produção.**

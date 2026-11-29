// Cache de dados x hooks: invalidação após escritas, chaves por usuário efetivo,
// limpeza no AuthContext e isolamento de Empresas/Família.
// Inspeção estática do código-fonte (hooks React não rodam em Node puro) + testes
// reais de cacheDados.js/queryCache.js.
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { obterOuBuscar, tamanhoCache, limparTudo } from '../src/lib/queryCache.js'
import { AMBIENTE_CACHE, RECURSOS, invalidarDados, invalidarPorTabela } from '../src/lib/cacheDados.js'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ler = (p) => readFileSync(resolve(raiz, p), 'utf8')
let falhas = 0
let passou = 0

async function teste(nome, fn) {
  try {
    await fn()
    passou++
    console.log(`PASS  ${nome}`)
  } catch (e) {
    falhas++
    console.log(`FAIL  ${nome}\n      ${e.message}`)
  }
}
function afirmar(cond, msg) { if (!cond) throw new Error(msg) }

// Corpo de uma função declarada como `function nome(` / `async function nome(`.
function corpo(src, nome) {
  const m = new RegExp(`(?:async\\s+)?function\\s+${nome}\\s*\\(`).exec(src)
  afirmar(m, `função ${nome} não encontrada`)
  const resto = src.slice(m.index + m[0].length)
  const prox = resto.search(/\n {2}(?:async\s+)?function\s|\n {2}const\s+\w+\s*=|\nexport\s/)
  return prox === -1 ? resto : resto.slice(0, prox)
}

const receitas = ler('src/hooks/useReceitas.js')
const despesas = ler('src/hooks/useDespesas.js')
const auth = ler('src/contexts/AuthContext.jsx')

// ── 1. Receitas e despesas ──────────────────────────────────────────────────
await teste('cacheDados: grupos incluem as variações *-recorrentes', () => {
  afirmar(RECURSOS.receitas.includes('receitas-recorrentes'), 'receitas-recorrentes ausente')
  afirmar(RECURSOS.despesas.includes('despesas-recorrentes'), 'despesas-recorrentes ausente')
})

await teste('invalidarDados remove receitas, recorrentes e todas as variações de params', async () => {
  limparTudo()
  const f = async () => []
  await obterOuBuscar(AMBIENTE_CACHE, 'u1', 'receitas', { mes: 1, ano: 2026 }, f)
  await obterOuBuscar(AMBIENTE_CACHE, 'u1', 'receitas', { mes: 2, ano: 2026 }, f)
  await obterOuBuscar(AMBIENTE_CACHE, 'u1', 'receitas-recorrentes', {}, f)
  await obterOuBuscar(AMBIENTE_CACHE, 'u1', 'despesas', {}, f)
  await obterOuBuscar(AMBIENTE_CACHE, 'u2', 'receitas', {}, f)
  invalidarDados('u1', 'receitas')
  afirmar(tamanhoCache() === 2, `restaram ${tamanhoCache()} entradas (esperado: despesas de u1 e receitas de u2)`)
  invalidarDados('u1', 'despesas')
  afirmar(tamanhoCache() === 1, 'despesas de u1 deveriam sair')
  limparTudo()
})

await teste('invalidarPorTabela mapeia tabelas de movimentação para o grupo certo', async () => {
  limparTudo()
  const f = async () => []
  await obterOuBuscar(AMBIENTE_CACHE, 'u1', 'beneficios-movimentacoes', {}, f)
  await obterOuBuscar(AMBIENTE_CACHE, 'u1', 'investimentos-movimentacoes', {}, f)
  invalidarPorTabela('u1', 'beneficios_movimentacoes')
  invalidarPorTabela('u1', 'investimentos_movimentacoes')
  afirmar(tamanhoCache() === 0, 'movimentações deveriam ser invalidadas')
})

for (const [nome, src, grupo] of [['useReceitas', receitas, 'receitas'], ['useDespesas', despesas, 'despesas']]) {
  await teste(`${nome}: leituras usam AMBIENTE_CACHE + idEfetivo`, () => {
    const usos = src.match(/obterOuBuscar\(\s*AMBIENTE_CACHE,\s*idEfetivo,/g) || []
    afirmar(usos.length >= 2, `esperado >= 2 leituras com chave (ambiente, idEfetivo); achou ${usos.length}`)
    afirmar(!/obterOuBuscar\(\s*AMBIENTE_CACHE,\s*usuario/.test(src), 'leitura com chave por usuario.id (quebra consultoria)')
    afirmar(/\.eq\('usuario_id', idEfetivo\)/.test(src), 'leitura deve filtrar por idEfetivo')
  })
  await teste(`${nome}: leituras mantêm select('*') (colunas não foram reduzidas)`, () => {
    afirmar(/select\('\*'\)|CAMPOS = '\*,/.test(src), "select('*') ausente")
  })
}

await teste('useReceitas: criar/atualizar/remover invalidam antes de reler recorrentes', () => {
  for (const fn of ['criar', 'atualizar', 'remover']) {
    const c = corpo(receitas, fn)
    const i = c.indexOf("invalidarDados(usuario.id, 'receitas')")
    const r = c.indexOf('buscarRecorrentes()')
    afirmar(i > -1, `${fn}: sem invalidarDados`)
    afirmar(r > -1 && i < r, `${fn}: invalidação deve vir antes de buscarRecorrentes`)
    afirmar(c.indexOf('if (error) throw error') < i, `${fn}: invalidar só após o sucesso da escrita`)
    afirmar(c.indexOf('bloquearSeConsultoria(modoConsultoria)') > -1, `${fn}: sem bloqueio de consultoria`)
  }
})

await teste('useReceitas: recarregar invalida e carregar/buscarRecorrentes usam a mesma chave', () => {
  afirmar(/async function buscar\(\)[\s\S]*?invalidarDados\(idEfetivo, 'receitas'\)/.test(receitas), 'recarregar sem invalidar')
  afirmar((receitas.match(/'receitas-recorrentes'/g) || []).length === 1, 'chave de recorrentes duplicada (deve existir só em lerRecorrentesReceitas)')
})

await teste('useDespesas: sincronizar invalida e toda escrita passa por ele', () => {
  const s = corpo(despesas, 'sincronizar')
  afirmar(s.indexOf("invalidarDados(usuario?.id || idEfetivo, 'despesas')") > -1, 'sincronizar sem invalidar')
  afirmar(s.indexOf('invalidarDados') < s.indexOf('buscar()'), 'invalidar deve vir antes do refetch')
  for (const fn of ['criar', 'atualizar', 'remover']) {
    const c = corpo(despesas, fn)
    afirmar(c.indexOf('validarEscrita()') > -1, `${fn}: sem validarEscrita`)
    const iErro = c.indexOf('throw error')
    const iSinc = c.indexOf('await sincronizar()')
    afirmar(iSinc > iErro && iErro > -1, `${fn}: sincronizar deve ocorrer após o sucesso`)
  }
})

await teste('useDespesas: alterarTipo/anteciparPagamento/desfazerAntecipacao passam por atualizar', () => {
  for (const fn of ['alterarTipo', 'anteciparPagamento', 'desfazerAntecipacao']) {
    afirmar(/return atualizar\(/.test(corpo(despesas, fn)), `${fn} não usa atualizar (sem invalidação)`)
  }
  afirmar(/recarregar: \(\) => buscar\(true\)/.test(despesas), 'recarregar deve forçar invalidação')
})

// ── 2. Pagamentos de fatura e estornos ──────────────────────────────────────
const pag = ler('src/hooks/usePagamentosFatura.js')
const trigger = ler('supabase/migrations/2026-10_sistema_pagamentos_final.sql')

await teste('trigger de pagamento_fatura cria/exclui despesas (dado que está em cache)', () => {
  afirmar(/INSERT INTO despesas/.test(trigger) && /DELETE FROM despesas WHERE id = OLD\.despesa_id/.test(trigger), 'trigger não mexe em despesas')
})

await teste('usePagamentosFatura: registrar e estornar invalidam o cache de despesas após sucesso', () => {
  for (const fn of ['registrarPagamento', 'estornarPagamento']) {
    const c = corpo(pag, fn)
    const i = c.indexOf("invalidarDados(usuario.id, 'despesas')")
    afirmar(i > -1, `${fn}: sem invalidação de despesas`)
    afirmar(c.indexOf('if (error) {') > -1 && c.indexOf('if (error) {') < i, `${fn}: invalidar só após o sucesso`)
    afirmar(c.indexOf('bloquearSeConsultoria(modoConsultoria)') > -1, `${fn}: sem bloqueio de consultoria`)
  }
})

await teste('faturas, pagamentos e compras de cartão não são servidos pelo cache (ficam sempre frescos)', () => {
  for (const arq of ['usePagamentosFatura', 'useComprasCartao', 'useFaturasCartao']) {
    const s = ler(`src/hooks/${arq}.js`)
    afirmar(!/obterOuBuscar/.test(s), `${arq} usa o cache`)
  }
  afirmar(!/obterOuBuscar/.test(ler('src/lib/faturaCartao.js')), 'faturaCartao usa o cache')
})

await teste('useCartoes: escritas invalidam cartoes (limite/dados do cartão)', () => {
  const s = ler('src/hooks/useCartoes.js')
  afirmar((s.match(/invalidarDados\(usuario\.id, 'cartoes'\)/g) || []).length >= 3, 'criar/atualizar/remover devem invalidar')
})

await teste('zerar dados financeiros descarta todo o cache do usuário', () => {
  const s = ler('src/hooks/useZerarDados.js')
  afirmar(/invalidarUsuario\(AMBIENTE_CACHE, usuario\.id\)/.test(s), 'sem invalidarUsuario')
  afirmar(s.indexOf('if (!sucesso)') < s.indexOf('invalidarUsuario('), 'invalidar só após sucesso da RPC')
})

await teste('gravações da importação fora dos hooks invalidam as tabelas afetadas', () => {
  const s = ler('src/lib/importacaoGravar.js')
  afirmar(/invalidarPorTabela\(usuarioId, tabela\)/.test(s) && /invalidarPorTabela\(usuarioId, 'beneficios_movimentacoes'\)/.test(s), 'sem invalidação')
})

// ── 3. AuthContext ──────────────────────────────────────────────────────────
await teste('AuthContext: limparTudo no onAuthStateChange (SIGNED_OUT, USER_DELETED, troca de usuário)', () => {
  afirmar(/mudouUsuario \|\| _event === 'SIGNED_OUT' \|\| _event === 'USER_DELETED'\) limparTudo\(\)/.test(auth), 'condição de limpeza incompleta')
  afirmar(/const mudouUsuario = idAnterior !== idNovo/.test(auth), 'mudouUsuario não compara ids')
})

await teste('AuthContext: sair, encerrarMinhaConta e consultoria (entrar/sair) chamam limparTudo', () => {
  afirmar((corpo(auth, 'sair').match(/limparTudo\(\)/g) || []).length === 2, 'sair: limpar antes e depois do signOut')
  afirmar(/limparTudo\(\)[\s\S]*signOut/.test(corpo(auth, 'encerrarMinhaConta')), 'encerrarMinhaConta sem limparTudo')
  const entrar = corpo(auth, 'entrarModoConsultoria')
  afirmar(/limparTudo\(\)/.test(entrar), 'entrarModoConsultoria sem limparTudo')
  afirmar(entrar.indexOf('consultor_autorizado') < entrar.indexOf('limparTudo()'), 'limpar só após autorização')
  afirmar(/limparTudo\(\)/.test(corpo(auth, 'sairModoConsultoria')), 'sairModoConsultoria sem limparTudo')
})

await teste('AuthContext: idEfetivo = cliente em consultoria, senão o próprio usuário', () => {
  afirmar(/const idEfetivo = modoConsultoria \? consultoriaAlvo\.id : \(usuario\?\.id \?\? null\)/.test(auth), 'definição de idEfetivo mudou')
})

// ── 4. Pessoal / Família / Empresas / Consultoria ───────────────────────────
await teste('Empresas (EmpresaFinanceiro, empresaFinanceiro.js, afAcessos) não usam o cache', () => {
  for (const f of ['src/components/EmpresaFinanceiro.jsx', 'src/lib/empresaFinanceiro.js', 'src/lib/afAcessos.js', 'src/pages/Acessos.jsx']) {
    const s = ler(f)
    afirmar(!/queryCache|cacheDados|obterOuBuscar/.test(s), `${f} usa o cache`)
  }
  afirmar(/\.eq\('empresa_id', empresaId\)/.test(ler('src/components/EmpresaFinanceiro.jsx')), 'leituras de empresa devem filtrar por empresa_id')
})

await teste('Família não usa o cache (leituras por grupo/usuário, direto no Supabase)', () => {
  for (const f of ['useFamilyGroups', 'useFamilyMembers', 'useFamilyGoals', 'useFamilyInvitations', 'useFamilyExpenseSplits']) {
    afirmar(!/queryCache|cacheDados|obterOuBuscar/.test(ler(`src/hooks/${f}.js`)), `${f} usa o cache`)
  }
  for (const f of ['AlmeidaFamilia', 'GrupoFamiliar']) {
    afirmar(!/queryCache|cacheDados|obterOuBuscar/.test(ler(`src/pages/${f}.jsx`)), `${f} usa o cache`)
  }
})

await teste('Consultoria: hooks em cache leem com idEfetivo e escrevem com usuario.id bloqueado', () => {
  for (const h of ['useReceitas', 'useDespesas', 'useCartoes', 'useInvestimentos', 'useBeneficios']) {
    const s = ler(`src/hooks/${h}.js`)
    afirmar(/idEfetivo,/.test(s) && /AMBIENTE_CACHE, idEfetivo,/.test(s), `${h}: chave sem idEfetivo`)
    afirmar(/bloquearSeConsultoria\(modoConsultoria\)/.test(s), `${h}: escrita sem bloqueio de consultoria`)
  }
  const g = ler('src/lib/consultoriaGuard.js')
  afirmar(/if \(modoConsultoria\)\s*\{\s*throw new Error/.test(g.replace(/\/\/.*$/gm, '')), 'guarda deve lançar em modo consultoria')
})

await teste('chaves de cache de usuários/ambientes distintos não colidem', async () => {
  limparTudo()
  let n = 0
  const f = async () => ++n
  const a = await obterOuBuscar(AMBIENTE_CACHE, 'cliente', 'despesas', {}, f)
  const b = await obterOuBuscar(AMBIENTE_CACHE, 'consultor', 'despesas', {}, f)
  const c = await obterOuBuscar('outro-ambiente', 'cliente', 'despesas', {}, f)
  afirmar(a !== b && b !== c && n === 3, 'dados misturados entre usuários/ambientes')
  limparTudo()
})

console.log(`\n${passou} passaram, ${falhas} falharam`)
if (falhas) process.exit(1)

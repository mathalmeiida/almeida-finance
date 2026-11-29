// Testes do cache de dados em memória (src/lib/queryCache.js)
import {
  chaveCache, obterOuBuscar, invalidarRecurso, invalidarRecursos,
  invalidarUsuario, limparTudo, tamanhoCache,
} from '../src/lib/queryCache.js'

let falhas = 0
let ok = 0
async function teste(nome, fn) {
  limparTudo()
  try {
    await fn()
    ok++
    console.log(`PASS ${nome}`)
  } catch (e) {
    falhas++
    console.log(`FAIL ${nome}: ${e.message}`)
  }
}
function igual(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg || 'valores diferentes'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`)
}
function verdade(c, msg) { if (!c) throw new Error(msg) }

// Gerador pseudoaleatório com semente (mulberry32)
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// busca controlável
function busca(valor) {
  let resolver, rejeitar
  const chamadas = { n: 0 }
  const fn = () => { chamadas.n++; return new Promise((res, rej) => { resolver = res; rejeitar = rej }) }
  return { fn, chamadas, resolver: (v = valor) => resolver(v), rejeitar: (e) => rejeitar(e) }
}
const imediata = (valor, c) => () => { if (c) c.n++; return Promise.resolve(valor) }
const tick = () => new Promise((r) => setTimeout(r, 0))

const DEV = 'https://dev.supabase.co'
const PROD = 'https://prod.supabase.co'

await teste('1. usuários diferentes não compartilham dados', async () => {
  const c = { n: 0 }
  const a = await obterOuBuscar(PROD, 'A', 'receitas', { m: 1 }, imediata('dadosA', c))
  const b = await obterOuBuscar(PROD, 'B', 'receitas', { m: 1 }, imediata('dadosB', c))
  igual(a, 'dadosA'); igual(b, 'dadosB'); igual(c.n, 2)
  igual(await obterOuBuscar(PROD, 'A', 'receitas', { m: 1 }, imediata('x', c)), 'dadosA')
  igual(c.n, 2, 'A deve vir do cache')
})

await teste('1. ambientes DEV/PROD não compartilham dados', async () => {
  const c = { n: 0 }
  await obterOuBuscar(PROD, 'A', 'receitas', {}, imediata('prod', c))
  igual(await obterOuBuscar(DEV, 'A', 'receitas', {}, imediata('dev', c)), 'dev')
  igual(c.n, 2)
})

await teste('1. params em ordem diferente geram a mesma chave; valores diferentes, chaves diferentes', async () => {
  igual(chaveCache('e', 'u', 'r', { a: 1, b: 2 }), chaveCache('e', 'u', 'r', { b: 2, a: 1 }))
  verdade(chaveCache('e', 'u', 'r', { a: 1 }) !== chaveCache('e', 'u', 'r', { a: 2 }), 'deveriam diferir')
})

await teste('1. propriedade: chaves distintas para tuplas distintas (200 iterações)', async () => {
  const r = rng(42)
  const pick = (arr) => arr[Math.floor(r() * arr.length)]
  const vistos = new Map()
  for (let i = 0; i < 200; i++) {
    const t = [pick(['d', 'p']), pick(['u1', 'u10', 'u2']), pick(['receitas', 'receitas-recorrentes', 'despesas']), { m: Math.floor(r() * 3) }]
    const k = chaveCache(...t)
    const id = JSON.stringify(t)
    if (vistos.has(k)) igual(vistos.get(k), id, 'colisão de chave')
    vistos.set(k, id)
  }
})

await teste('2. logout e login com outra conta: B busca de novo, A não vaza', async () => {
  const c = { n: 0 }
  await obterOuBuscar(PROD, 'A', 'despesas', {}, imediata('A-dados', c))
  limparTudo()
  igual(tamanhoCache(), 0)
  const b = await obterOuBuscar(PROD, 'B', 'despesas', {}, imediata('B-dados', c))
  igual(b, 'B-dados')
  // mesma chave de A após logout também busca de novo
  igual(await obterOuBuscar(PROD, 'A', 'despesas', {}, imediata('A-novo', c)), 'A-novo')
  igual(c.n, 3)
})

await teste('3. busca iniciada antes do logout não repovoa o cache', async () => {
  const f = busca()
  const p = obterOuBuscar(PROD, 'A', 'receitas', {}, f.fn)
  limparTudo()
  f.resolver('A-antigo')
  igual(await p, 'A-antigo', 'o chamador original recebe seu valor')
  igual(tamanhoCache(), 0, 'cache deve continuar vazio')
  const c = { n: 0 }
  igual(await obterOuBuscar(PROD, 'A', 'receitas', {}, imediata('A-novo', c)), 'A-novo')
  igual(c.n, 1)
})

await teste('3. busca de A iniciada antes do logout não é entregue a B', async () => {
  const f = busca()
  const pA = obterOuBuscar(PROD, 'A', 'receitas', {}, f.fn)
  limparTudo()
  const c = { n: 0 }
  const b = await obterOuBuscar(PROD, 'B', 'receitas', {}, imediata('B-dados', c))
  f.resolver('A-dados')
  await pA
  igual(b, 'B-dados')
  igual(await obterOuBuscar(PROD, 'B', 'receitas', {}, imediata('x', c)), 'B-dados')
})

await teste('3. busca em voo iniciada antes de invalidarRecurso não repovoa o cache', async () => {
  const f = busca()
  const p = obterOuBuscar(PROD, 'A', 'receitas', {}, f.fn)
  invalidarRecurso(PROD, 'A', 'receitas')
  f.resolver('velho')
  await p
  igual(tamanhoCache(), 0)
  const c = { n: 0 }
  igual(await obterOuBuscar(PROD, 'A', 'receitas', {}, imediata('novo', c)), 'novo')
  igual(c.n, 1)
})

await teste('3. dedupe não entrega promessa pré-invalidação a chamador pós-invalidação', async () => {
  const f1 = busca()
  const p1 = obterOuBuscar(PROD, 'A', 'receitas', {}, f1.fn)
  const p1b = obterOuBuscar(PROD, 'A', 'receitas', {}, () => { throw new Error('não deveria buscar (dedupe)') })
  igual(f1.chamadas.n, 1)
  invalidarRecurso(PROD, 'A', 'receitas')
  const f2 = busca()
  const p2 = obterOuBuscar(PROD, 'A', 'receitas', {}, f2.fn)
  igual(f2.chamadas.n, 1, 'pós-invalidação deve disparar nova busca')
  f2.resolver('novo')
  f1.resolver('velho')
  igual(await p2, 'novo'); igual(await p1, 'velho'); igual(await p1b, 'velho')
  // cache final deve conter o valor novo, não o velho
  igual(await obterOuBuscar(PROD, 'A', 'receitas', {}, imediata('x')), 'novo')
})

await teste('3. busca antiga resolvendo depois de nova não sobrescreve o cache (via invalidarUsuario)', async () => {
  const f1 = busca()
  const p1 = obterOuBuscar(PROD, 'A', 'receitas', {}, f1.fn)
  invalidarUsuario(PROD, 'A')
  await obterOuBuscar(PROD, 'A', 'receitas', {}, imediata('novo'))
  f1.resolver('velho'); await p1
  igual(await obterOuBuscar(PROD, 'A', 'receitas', {}, imediata('x')), 'novo')
})

await teste('4. invalidarUsuario afeta apenas o id indicado (inclui prefixo parecido)', async () => {
  const c = { n: 0 }
  for (const id of ['u1', 'u10', 'cliente1']) await obterOuBuscar(PROD, id, 'receitas', {}, imediata('v-' + id, c))
  await obterOuBuscar(DEV, 'u1', 'receitas', {}, imediata('dev-u1', c))
  invalidarUsuario(PROD, 'u1')
  igual(tamanhoCache(), 3)
  igual(await obterOuBuscar(PROD, 'u10', 'receitas', {}, imediata('x', c)), 'v-u10')
  igual(await obterOuBuscar(PROD, 'cliente1', 'receitas', {}, imediata('x', c)), 'v-cliente1')
  igual(await obterOuBuscar(DEV, 'u1', 'receitas', {}, imediata('x', c)), 'dev-u1')
  igual(await obterOuBuscar(PROD, 'u1', 'receitas', {}, imediata('refeito', c)), 'refeito')
})

await teste('4. consultor, dono da família e cliente da consultoria têm chaves separadas', async () => {
  const c = { n: 0 }
  await obterOuBuscar(PROD, 'consultor', 'despesas', {}, imediata('do-consultor', c))
  await obterOuBuscar(PROD, 'cliente', 'despesas', {}, imediata('do-cliente', c))
  await obterOuBuscar(PROD, 'donoFamilia', 'despesas', {}, imediata('da-familia', c))
  igual(c.n, 3)
  invalidarUsuario(PROD, 'cliente')
  igual(await obterOuBuscar(PROD, 'consultor', 'despesas', {}, imediata('x', c)), 'do-consultor')
  igual(await obterOuBuscar(PROD, 'donoFamilia', 'despesas', {}, imediata('x', c)), 'da-familia')
  igual(await obterOuBuscar(PROD, 'cliente', 'despesas', {}, imediata('cliente-novo', c)), 'cliente-novo')
})

await teste('5. invalidarRecurso(receitas) preserva receitas-recorrentes', async () => {
  const c = { n: 0 }
  await obterOuBuscar(PROD, 'A', 'receitas', { m: 1 }, imediata('r1', c))
  await obterOuBuscar(PROD, 'A', 'receitas', { m: 2 }, imediata('r2', c))
  await obterOuBuscar(PROD, 'A', 'receitas-recorrentes', {}, imediata('rec', c))
  invalidarRecurso(PROD, 'A', 'receitas')
  igual(tamanhoCache(), 1)
  igual(await obterOuBuscar(PROD, 'A', 'receitas-recorrentes', {}, imediata('x', c)), 'rec')
  igual(await obterOuBuscar(PROD, 'A', 'receitas', { m: 1 }, imediata('r1b', c)), 'r1b')
})

await teste('5. invalidarRecursos limpa vários recursos e preserva os demais', async () => {
  const c = { n: 0 }
  for (const r of ['despesas', 'cartoes', 'receitas', 'metas']) await obterOuBuscar(PROD, 'A', r, {}, imediata(r, c))
  invalidarRecursos(PROD, 'A', ['despesas', 'cartoes', 'receitas'])
  igual(tamanhoCache(), 1)
  igual(await obterOuBuscar(PROD, 'A', 'metas', {}, imediata('x', c)), 'metas')
})

await teste('5. TTL expirado refaz a busca; dentro do TTL usa cache', async () => {
  const c = { n: 0 }
  await obterOuBuscar(PROD, 'A', 'r', {}, imediata(1, c), 30)
  await obterOuBuscar(PROD, 'A', 'r', {}, imediata(2, c), 30)
  igual(c.n, 1)
  await new Promise((r) => setTimeout(r, 50))
  igual(await obterOuBuscar(PROD, 'A', 'r', {}, imediata(3, c), 30), 3)
  igual(c.n, 2)
})

await teste('5. TTL 0 nunca serve cache', async () => {
  const c = { n: 0 }
  await obterOuBuscar(PROD, 'A', 'r', {}, imediata(1, c), 0)
  await tick()
  await obterOuBuscar(PROD, 'A', 'r', {}, imediata(2, c), 0)
  igual(c.n, 2)
})

await teste('5. erros não são cacheados (assíncronos e síncronos)', async () => {
  const f = busca()
  const p = obterOuBuscar(PROD, 'A', 'r', {}, f.fn)
  f.rejeitar(new Error('falha'))
  let erro = null
  try { await p } catch (e) { erro = e }
  verdade(erro && erro.message === 'falha', 'deveria rejeitar')
  igual(tamanhoCache(), 0)
  igual(await obterOuBuscar(PROD, 'A', 'r', {}, imediata('ok')), 'ok')
  limparTudo()
  erro = null
  try { await obterOuBuscar(PROD, 'A', 'r2', {}, () => { throw new Error('sync') }) } catch (e) { erro = e }
  verdade(erro && erro.message === 'sync', 'erro síncrono deve rejeitar')
  igual(tamanhoCache(), 0)
})

await teste('5. dedupe de requisições concorrentes (propriedade, 100 iterações)', async () => {
  const r = rng(7)
  for (let i = 0; i < 100; i++) {
    limparTudo()
    const n = 2 + Math.floor(r() * 6)
    const f = busca()
    const ps = Array.from({ length: n }, () => obterOuBuscar(PROD, 'A', 'r', { i }, f.fn))
    igual(f.chamadas.n, 1)
    f.resolver(i)
    const vals = await Promise.all(ps)
    verdade(vals.every((v) => v === i), 'todos devem receber o mesmo valor')
  }
})

limparTudo()
console.log(`\n${ok} passaram, ${falhas} falharam`)
if (falhas > 0) process.exit(1)
console.log('OK — todos os testes passaram')

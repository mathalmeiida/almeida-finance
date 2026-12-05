// Manifesto das migrations: classifica cada arquivo de supabase/migrations de uma ou mais
// branches, aponta versões repetidas, nomes incompatíveis com o Supabase CLI, arquivos de
// teste misturados e dependências fora de ordem (objeto usado antes de ser criado).
// Somente leitura (git show); não toca banco nem arquivos.
// Uso: node tests/ferramentas/manifesto-migrations.mjs [ref ...]   (padrão: HEAD)
//      --markdown  imprime a tabela do manifesto
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const markdown = args.includes('--markdown')
const refs = args.filter(a => !a.startsWith('--'))
if (!refs.length) refs.push('HEAD')
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

// Uma lista por caminho (a mesma migration em várias branches conta uma vez).
const arquivos = new Map()
for (const ref of refs) {
  for (const p of git('ls-tree', '-r', '--name-only', ref, 'supabase/migrations').split('\n').filter(Boolean)) {
    if (!p.endsWith('.sql')) continue
    const atual = arquivos.get(p) || { caminho: p, refs: [], sql: null }
    atual.refs.push(ref)
    if (atual.sql == null) atual.sql = git('show', `${ref}:${p}`)
    arquivos.set(p, atual)
  }
}

const nome = p => p.split('/').pop()
function classificar(p, sql) {
  const n = nome(p)
  if (p.includes('/_obsoletas/')) return 'obsoleta'
  if (/TESTE|_TESTES|^teste/i.test(n) || /^\s*--\s*(somente|apenas)\s+testes?/im.test(sql.slice(0, 400))) return 'teste'
  if (/^\d{14}_|^\d{12}_|^\d{8}_|^\d{8}\d+_/.test(n)) return 'executavel'
  return 'executavel-sem-versao'
}
const versao = n => (n.match(/^(\d+)_/) || [])[1] || null
// Compatível com o CLI: <dígitos>_<nome>.sql, versão única, fora de subpastas.
const compativelCli = (p, v) => !!v && !p.slice('supabase/migrations/'.length).includes('/')

const CRIA = /create\s+(?:or\s+replace\s+)?(?:table|view|function|type)\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi
const USA = /(?:public\.)([a-z_][a-z0-9_]*)/gi
const lista = [...arquivos.values()].map(a => ({ ...a, nome: nome(a.caminho), tipo: classificar(a.caminho, a.sql), versao: versao(nome(a.caminho)) }))
  // Ordem de bytes (a mesma de `ls`/SQL Editor por nome); o CLI ordena pela versão numérica.
  .sort((x, y) => (x.nome < y.nome ? -1 : x.nome > y.nome ? 1 : x.caminho < y.caminho ? -1 : 1))

const versoes = new Map()
for (const a of lista) if (a.tipo === 'executavel' && a.versao) versoes.set(a.versao, [...(versoes.get(a.versao) || []), a.nome])
const repetidas = [...versoes.entries()].filter(([, l]) => l.length > 1)

// Primeiro arquivo (em ordem de nome) que cria cada objeto.
const criador = new Map()
const executaveis = lista.filter(a => a.tipo === 'executavel' || a.tipo === 'executavel-sem-versao')
for (const a of executaveis) for (const m of a.sql.matchAll(CRIA)) if (!criador.has(m[1].toLowerCase())) criador.set(m[1].toLowerCase(), a.nome)
const foraDeOrdem = []
for (const a of executaveis) {
  const criados = new Set([...a.sql.matchAll(CRIA)].map(m => m[1].toLowerCase()))
  const deps = new Set()
  for (const m of a.sql.replace(/--.*$/gm, '').matchAll(USA)) {
    const o = m[1].toLowerCase(), c = criador.get(o)
    if (c && c !== a.nome && !criados.has(o)) deps.add(c)
  }
  a.dependeDe = [...deps].sort()
  for (const d of a.dependeDe) if (d > a.nome) foraDeOrdem.push({ arquivo: a.nome, depende: d })
}

const contagem = lista.reduce((m, a) => ({ ...m, [a.tipo]: (m[a.tipo] || 0) + 1 }), {})
console.log(`Refs: ${refs.join(', ')}`)
console.log(`Arquivos: ${lista.length} • ${Object.entries(contagem).map(([k, v]) => `${k}=${v}`).join(' • ')}`)
console.log(`Incompatíveis com o Supabase CLI (sem versão numérica ou em subpasta): ${lista.filter(a => a.tipo !== 'obsoleta' && !compativelCli(a.caminho, a.versao)).map(a => a.nome).join(', ') || 'nenhum'}`)
console.log(`Versões repetidas: ${repetidas.map(([v, l]) => `${v} (${l.join(' | ')})`).join('; ') || 'nenhuma'}`)
console.log(`Arquivos de teste dentro de migrations/: ${lista.filter(a => a.tipo === 'teste').map(a => a.nome).join(', ') || 'nenhum'}`)
console.log(`Dependência criada só depois (ordem de nome): ${foraDeOrdem.map(f => `${f.arquivo} → ${f.depende}`).join('; ') || 'nenhuma'}`)
if (markdown) {
  console.log('\n| # | Arquivo | Tipo | CLI | Depende de | Branches |\n|---|---|---|---|---|---|')
  lista.forEach((a, i) => console.log(`| ${i + 1} | \`${a.nome}\` | ${a.tipo} | ${compativelCli(a.caminho, a.versao) ? 'sim' : 'não'} | ${(a.dependeDe || []).map(d => `\`${d.replace(/\.sql$/, '')}\``).join(', ')} | ${a.refs.length === refs.length ? 'todas' : a.refs.join(', ')} |`))
}

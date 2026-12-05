// Regressão (reparo 360°): telas liam campos de resumoMes que useProjecao não
// devolve (ex.: Reserva de Emergência lia resumoMes.reservaAtual, receitaMes e
// compromissosMes, sempre undefined → "Sem reserva" para todos).
// Confere que todo resumoMes.<campo> usado em src/ existe no retorno do hook.
import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { fileURLToPath } from 'url'

const raiz = fileURLToPath(new URL('../', import.meta.url))
const hook = readFileSync(join(raiz, 'src/hooks/useProjecao.js'), 'utf8').replace(/\r\n/g, '\n')
const bloco = hook.slice(hook.indexOf('resumoMes: {'), hook.indexOf('},', hook.indexOf('resumoMes: {')))
const campos = new Set([...bloco.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*(?::|,|$)/gm)].map(m => m[1]).filter(c => c !== 'resumoMes'))

const arquivos = d => readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? arquivos(join(d, e.name)) : /\.jsx?$/.test(e.name) ? [join(d, e.name)] : [])

let falhas = 0
const usados = new Map()
for (const f of arquivos(join(raiz, 'src'))) {
  if (f.endsWith('useProjecao.js')) continue
  const s = readFileSync(f, 'utf8')
  // Ignora comentários (// ...), que citam campos antigos de propósito.
  // Split em \r?\n: em arquivos CRLF o "." do regex não casa "\r".
  const codigo = s.split(/\r?\n/).map(l => l.replace(/\/\/.*$/, '')).join('\n')
  for (const m of codigo.matchAll(/\bresumoMes\??\.([A-Za-z_$][\w$]*)/g)) {
    if (!usados.has(m[1])) usados.set(m[1], new Set())
    usados.get(m[1]).add(f.slice(raiz.length))
  }
}
for (const [campo, fs] of usados) {
  const ok = campos.has(campo)
  if (!ok) falhas++
  console.log(`${ok ? 'PASS' : 'FALHA'} — resumoMes.${campo}${ok ? '' : ` não existe (usado em ${[...fs].join(', ')})`}`)
}
// Colunas da tabela metas (pessoal): valor_desejado. valor_alvo é de family_goals.
const semComentarios = f => readFileSync(join(raiz, f), 'utf8').split(/\r?\n/).map(l => l.replace(/\/\/.*$/, '')).join('\n')
for (const f of ['src/pages/Dashboard.jsx', 'src/components/CardReservaEmergencia.jsx', 'src/pages/Metas.jsx']) {
  const ok = !/\bm\.valor_alvo\b|metaReservaExistente\.valor_alvo|\.atingida\b/.test(semComentarios(f))
  if (!ok) falhas++
  console.log(`${ok ? 'PASS' : 'FALHA'} — ${f} não lê valor_alvo/atingida da tabela metas`)
}
{
  const ok = !/data_vencimento/.test(semComentarios('src/components/CardReservaEmergencia.jsx'))
  if (!ok) falhas++
  console.log(`${ok ? 'PASS' : 'FALHA'} — Reserva de Emergência não filtra por despesas.data_vencimento (coluna inexistente)`)
}
console.log(`\n${campos.size} campos devolvidos, ${usados.size} usados`)
if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1) }
console.log('OK — todos os testes passaram')

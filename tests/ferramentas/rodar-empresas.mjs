// Executa as verificações do Almeida Empresas nesta worktree e grava o
// resultado em _verificacao-empresas.log (sem depender de redirecionamento
// do terminal). Uso: node tests/ferramentas/rodar-empresas.mjs [grupo...]
// Grupos: codigo, unit, banco, build, e2e (padrão: codigo unit banco build).
import { spawnSync } from 'node:child_process'
import { writeFileSync, appendFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(fileURLToPath(new URL('../../', import.meta.url)))
const log = join(raiz, '_verificacao-empresas.log')
const node = process.execPath
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const GRUPOS = {
  codigo: [['verificar-codigo', node, ['tests/ferramentas/verificar-codigo.mjs']], ['verificar-rotas', node, ['tests/ferramentas/verificar-rotas.mjs']]],
  unit: ['empresa-financeiro', 'empresa-inteligencia', 'empresa-gestao', 'financas-compartilhadas', 'sem-graficos', 'sem-segredos', 'rls-estatico', 'campos-resumo', 'erros-amigaveis', 'motor-financeiro'].map(t => [t, node, [`tests/${t}.test.mjs`]]),
  banco: [['empresas-completo (PGlite)', node, ['supabase/tests/empresas-completo.mjs']], ['empresas-v4 (PGlite)', node, ['supabase/tests/empresas-v4.mjs']], ['ambientes-notificacoes (PGlite)', node, ['supabase/tests/ambientes-notificacoes.mjs']]],
  build: [['vite build', npx, ['vite', 'build', '--outDir', '.build-empresas', '--emptyOutDir'], { VITE_SUPABASE_URL: 'https://gxfcfpdwyjqcrfssxgbi.supabase.co', VITE_SUPABASE_ANON_KEY: 'chave-simulada-sem-acesso' }]],
  e2e: [['playwright empresas', npx, ['playwright', 'test', '-c', 'playwright.empresas.config.js', '--reporter=line']]],
}
const pedidos = process.argv.slice(2).length ? process.argv.slice(2) : ['codigo', 'unit', 'banco', 'build']
writeFileSync(log, `Verificação Almeida Empresas — ${new Date().toISOString()}\nPasta: ${raiz}\n`)
const resumo = []
for (const g of pedidos) for (const [nome, cmd, args, env] of GRUPOS[g] || []) {
  const inicio = Date.now()
  const r = spawnSync(cmd, args, { cwd: raiz, encoding: 'utf8', shell: process.platform === 'win32' && cmd === npx, env: { ...process.env, ...(env || {}) }, timeout: 15 * 60 * 1000 })
  const ok = r.status === 0
  resumo.push(`${ok ? 'OK    ' : 'FALHOU'} ${g}/${nome} (${((Date.now() - inicio) / 1000).toFixed(1)}s)`)
  appendFileSync(log, `\n===== ${g}/${nome} → ${ok ? 'OK' : 'FALHOU (status ' + r.status + (r.error ? ', ' + r.error.message : '') + ')'}\n${(r.stdout || '').slice(-12000)}${r.stderr ? '\n[stderr]\n' + r.stderr.slice(-6000) : ''}\n`)
}
appendFileSync(log, `\n===== RESUMO\n${resumo.join('\n')}\n`)
console.log(resumo.join('\n'))
process.exit(resumo.some(l => l.startsWith('FALHOU')) ? 1 : 0)

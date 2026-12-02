// Regressão (auditoria 2026-12): o analisador estático de RLS/SECURITY DEFINER
// não pode encontrar nada de gravidade ALTA ou MÉDIA nas migrations.
import { execFileSync } from 'node:child_process'

let saida
try {
  saida = execFileSync(process.execPath, ['supabase/tests/analisar-rls-estatico.mjs', '--json'], { encoding: 'utf8' })
} catch (e) {
  saida = e.stdout?.toString() || ''
}
const r = JSON.parse(saida)
const graves = r.achados.filter(a => a.sev === 'ALTA' || a.sev === 'MÉDIA')
if (graves.length) {
  console.log('✗ Achados:\n  ' + graves.map(a => `[${a.sev}] ${a.onde}: ${a.msg}`).join('\n  '))
  process.exit(1)
}
console.log(`✓ ${r.tabelas} tabelas e ${r.funcoesDefiner} funções SECURITY DEFINER sem achados ALTA/MÉDIA`)

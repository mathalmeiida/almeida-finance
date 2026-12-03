// Copia o motor financeiro da Home (src/lib) para a Edge Function
// (supabase/functions/_shared/financeiro). A Edge Function só enxerga a pasta
// supabase/functions no deploy; as cópias são idênticas byte a byte e o teste
// tests/motor-financeiro.test.mjs falha se divergirem.
// Uso: npm run sync:motor   |   --verificar: só confere, sem copiar.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'

export const ARQUIVOS_MOTOR = ['motorFinanceiro.js', 'saldoDisponivel.js', 'ocorrencias.js', 'recorrenciaReceita.js', 'recorrenciaDespesa.js', 'parcelamentoMes.js', 'calcularParcelas.js', 'faturaCartao.js', 'calendarioBancario.js', 'utils.js']
const raiz = new URL('../../', import.meta.url)
const origem = n => new URL(`src/lib/${n}`, raiz)
const destino = n => new URL(`supabase/functions/_shared/financeiro/${n}`, raiz)

export function divergentes() {
  return ARQUIVOS_MOTOR.filter(n => !existsSync(destino(n)) || readFileSync(origem(n), 'utf8') !== readFileSync(destino(n), 'utf8'))
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  if (process.argv.includes('--verificar')) {
    const d = divergentes()
    console.log(d.length ? `Cópias desatualizadas: ${d.join(', ')} (rode npm run sync:motor)` : 'Motor sincronizado.')
    process.exit(d.length ? 1 : 0)
  }
  mkdirSync(new URL('supabase/functions/_shared/financeiro/', raiz), { recursive: true })
  for (const n of ARQUIVOS_MOTOR) writeFileSync(destino(n), readFileSync(origem(n), 'utf8'))
  console.log(`Motor copiado: ${ARQUIVOS_MOTOR.length} arquivos.`)
}

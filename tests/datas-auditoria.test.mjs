// Regressão (auditoria 2026-12): datas de calendário não podem depender do fuso
// do aparelho nem "estourar" para o mês seguinte (ex.: vencimento no dia 31).
// O teste reexecuta a si mesmo em vários fusos via variável TZ.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rangeDoMes, isoLocal, ultimoDiaDoMes, dataNoMes } from '../src/lib/utils.js'

if (!process.env.AF_TZ_FILHO) {
  let falhou = false
  for (const tz of ['America/Sao_Paulo', 'UTC', 'Europe/Lisbon', 'Asia/Tokyo', 'Pacific/Auckland']) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
      env: { ...process.env, TZ: tz, AF_TZ_FILHO: '1' }, encoding: 'utf8',
    })
    process.stdout.write(`[${tz}] ${r.stdout}${r.stderr}`)
    if (r.status !== 0) falhou = true
  }
  process.exit(falhou ? 1 : 0)
}

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}

igual('rangeDoMes nov/2026', rangeDoMes(2026, 11), { inicio: '2026-11-01', fim: '2026-11-30' })
igual('rangeDoMes dez/2026 (virada de ano)', rangeDoMes(2026, 12), { inicio: '2026-12-01', fim: '2026-12-31' })
igual('rangeDoMes fev/2028 (bissexto)', rangeDoMes(2028, 2), { inicio: '2028-02-01', fim: '2028-02-29' })
igual('rangeDoMes fev/2027', rangeDoMes(2027, 2), { inicio: '2027-02-01', fim: '2027-02-28' })
igual('isoLocal meia-noite local', isoLocal(new Date(2026, 10, 30, 0, 0, 0)), '2026-11-30')
igual('isoLocal 23:59 local', isoLocal(new Date(2026, 10, 30, 23, 59, 59)), '2026-11-30')
igual('ultimoDiaDoMes', [ultimoDiaDoMes(2026, 2), ultimoDiaDoMes(2028, 2), ultimoDiaDoMes(2026, 4), ultimoDiaDoMes(2026, 12)], [28, 29, 30, 31])
igual('vencimento dia 31 em novembro vira dia 30', isoLocal(dataNoMes(2026, 10, 31)), '2026-11-30')
igual('vencimento dia 31 em fevereiro vira dia 28', isoLocal(dataNoMes(2027, 1, 31)), '2027-02-28')
igual('vencimento dia 30 em fevereiro bissexto vira dia 29', isoLocal(dataNoMes(2028, 1, 30)), '2028-02-29')
igual('virada de ano: mês 12 (índice) vira janeiro do ano seguinte', isoLocal(dataNoMes(2026, 12, 31)), '2027-01-31')
igual('dia inválido (0) vira dia 1', isoLocal(dataNoMes(2026, 10, 0)), '2026-11-01')
igual('dia inválido (texto) vira dia 1', isoLocal(dataNoMes(2026, 10, 'x')), '2026-11-01')

// Filtro "Últimos N meses": mesmo dia, ou último dia do mês quando não existe.
const mesesAtras = (iso, n) => { const [a, m, d] = iso.split('-').map(Number); return isoLocal(dataNoMes(a, m - 1 - n, d)) }
igual('3 meses antes de 31/05/2026 = 28/02/2026', mesesAtras('2026-05-31', 3), '2026-02-28')
igual('3 meses antes de 15/01/2027 cruza o ano = 15/10/2026', mesesAtras('2027-01-15', 3), '2026-10-15')
igual('6 meses antes de 31/08/2026 = 28/02/2026', mesesAtras('2026-08-31', 6), '2026-02-28')
igual('6 meses antes de 01/12/2026 = 01/06/2026', mesesAtras('2026-12-01', 6), '2026-06-01')

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

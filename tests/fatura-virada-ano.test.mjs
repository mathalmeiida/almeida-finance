// Regressão (auditoria 2026-12): compras parceladas atravessando virada de mês/ano,
// fechamento em meses curtos e soma exata das parcelas (sem perder centavos).
import { competenciaPrimeiraParcela, parcelaCompraNoMes, valorFaturaCartaoNoMes } from '../src/lib/faturaCartao.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}

igual('compra após o fechamento em dezembro cai em janeiro do ano seguinte',
  competenciaPrimeiraParcela('2026-12-20', 15), { ano: 2027, mes: 1 })
igual('compra antes do fechamento fica no mês',
  competenciaPrimeiraParcela('2026-12-10', 15), { ano: 2026, mes: 12 })
igual('fechamento dia 31 em fevereiro usa o último dia do mês',
  competenciaPrimeiraParcela('2027-02-28', 31), { ano: 2027, mes: 2 })
igual('fechamento dia 30 em fevereiro bissexto: dia 29 ainda é do mês',
  competenciaPrimeiraParcela('2028-02-29', 30), { ano: 2028, mes: 2 })

// 3x de R$ 100,00 (não divide em centavos exatos): 33,33 + 33,33 + 33,34
const compra = { data_compra: '2026-11-25', valor_total: 100, numero_parcelas: 3 }
const fech = 10
const meses = [[2026, 12], [2027, 1], [2027, 2]] // 25/11 com fechamento dia 10 => 1ª parcela em dezembro
const valores = meses.map(([a, m]) => parcelaCompraNoMes(compra, fech, a, m)?.valor)
igual('parcelas 33,33 / 33,33 / 33,34 atravessando o ano', valores, [33.33, 33.33, 33.34])
igual('soma das parcelas = valor total', Math.round(valores.reduce((a, b) => a + b, 0) * 100) / 100, 100)
igual('não há parcela antes do início', parcelaCompraNoMes(compra, fech, 2026, 11), null)
igual('não há parcela depois da última', parcelaCompraNoMes(compra, fech, 2027, 3), null)
igual('12x de 1.000,01 soma exatamente 1000,01',
  (() => {
    const c = { data_compra: '2026-12-05', valor_total: 1000.01, numero_parcelas: 12 }
    let soma = 0
    for (let i = 0; i < 12; i++) { const idx = 12 + i; soma += Math.round(parcelaCompraNoMes(c, 20, 2026 + Math.floor((idx - 1) / 12), ((idx - 1) % 12) + 1).valor * 100) }
    return soma / 100
  })(), 1000.01)
igual('fatura do mês soma compras de vários parcelamentos',
  valorFaturaCartaoNoMes([compra, { data_compra: '2026-12-01', valor_total: 50, numero_parcelas: 1 }], fech, 2026, 12), 83.33)
igual('crédito/estorno na fatura reduz o total',
  valorFaturaCartaoNoMes([{ data_compra: '2026-12-01', valor_total: 80, numero_parcelas: 1 }, { data_compra: '2026-12-02', valor_total: 30, numero_parcelas: 1, credito_fatura: true }], 20, 2026, 12), 50)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

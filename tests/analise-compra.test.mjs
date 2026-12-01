// Regressão (auditoria 2026-12): a análise detalhada de "Posso comprar?" usava campos
// inexistentes e mostrava saldo 0 e "disponível" negativo. Agora usa o motor da Home.
import { readFileSync } from 'node:fs'
import { calcularAnaliseCompra } from '../src/lib/analiseCompra.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}

const resumo = { saldoDisponivelAgora: 2000, receitasFuturasMes: 3000, compromissosFuturosMes: 1800.5, reservaAtual: 500 }
const a = calcularAnaliseCompra({ valorCompra: 1000, opcaoPagamento: 'avista', resumoMes: resumo })
igual('disponível = saldo + entradas − compromissos (igual à previsão da Home)', a.disponivel, 3199.5)
igual('à vista: sobra após a compra', a.saldoApos, 2199.5)
igual('impacto em % do disponível', a.pctImpacto, 31)
igual('mostra o saldo e as entradas do motor', [a.saldoAtual, a.receitasFuturas, a.despesasPrevistas], [2000, 3000, 1800.5])

const p = calcularAnaliseCompra({ valorCompra: 1200, opcaoPagamento: 'parcelado', numeroParcelas: 12, resumoMes: resumo })
igual('parcelado: impacto é só a 1ª parcela (R$ 100)', [p.valorParcela, p.saldoApos], [100, 3099.5])
igual('parcelas inválidas (0) viram 1', calcularAnaliseCompra({ valorCompra: 100, opcaoPagamento: 'parcelado', numeroParcelas: 0, resumoMes: resumo }).valorParcela, 100)

const neg = calcularAnaliseCompra({ valorCompra: 500, resumoMes: { saldoDisponivelAgora: 100, receitasFuturasMes: 0, compromissosFuturosMes: 400 } })
igual('disponível negativo: impacto 100% e sobra negativa', [neg.disponivel, neg.pctImpacto, neg.saldoApos], [-300, 100, -800])
igual('valor zero ou vazio devolve null', [calcularAnaliseCompra({ valorCompra: 0, resumoMes: resumo }), calcularAnaliseCompra({ valorCompra: '', resumoMes: resumo })], [null, null])
igual('resumo vazio não gera NaN', calcularAnaliseCompra({ valorCompra: 10, resumoMes: {} }).disponivel, 0)
igual('centavos sem erro de ponto flutuante', calcularAnaliseCompra({ valorCompra: 0.3, resumoMes: { saldoDisponivelAgora: 0.1, receitasFuturasMes: 0.2, compromissosFuturosMes: 0 } }).disponivel, 0.3)

const hook = readFileSync(new URL('../src/hooks/usePossoComprar2.js', import.meta.url), 'utf8')
for (const proibido of ['data_recebimento', 'data_vencimento', 'fatura_atual', 'p.quitado']) igual(`hook não usa "${proibido}"`, hook.includes(proibido), false)
const projecao = readFileSync(new URL('../src/hooks/useProjecao.js', import.meta.url), 'utf8')
igual('useProjecao exporta receitasFuturasMes no resumo', /receitasFuturasMes,\s+\/\/ entradas previstas/.test(projecao), true)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

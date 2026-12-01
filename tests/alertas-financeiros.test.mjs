// Regressão (auditoria 2026-12): os alertas liam campos inexistentes (data_vencimento, pago,
// fatura_atual, nome_cartao, valor_alvo, data_alvo...) e quase nunca disparavam.
import { readFileSync } from 'node:fs'
import { gerarAlertas, metaEmRisco, mesesDeReserva, diasEntre } from '../src/lib/alertasFinanceiros.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}
const ids = (a) => a.map(x => x.id)
const HOJE = '2026-12-01'

igual('diasEntre cruza o ano', diasEntre('2026-12-30', '2027-01-02'), 3)
igual('diasEntre inválido', diasEntre('x', '2027-01-02'), null)
igual('meses de reserva', mesesDeReserva(3000, 2000), 1.5)
igual('sem custo mensal não dá para medir reserva', mesesDeReserva(3000, 0), null)

// Sem dados: nenhum alerta (sem falsos positivos)
igual('sem dados não gera alertas', gerarAlertas({ hojeISO: HOJE }), [])

// Reserva
igual('sem reserva com custo registrado: avisa', ids(gerarAlertas({ hojeISO: HOJE, reservaAtual: 0, custoMes: { total: 3000, temDados: true } })), ['sem-reserva'])
igual('sem reserva e sem custo registrado: não avisa (não dá para medir)', ids(gerarAlertas({ hojeISO: HOJE, reservaAtual: 0, custoMes: { total: 0, temDados: false } })), [])
igual('reserva de 0,5 mês: avisa', ids(gerarAlertas({ hojeISO: HOJE, reservaAtual: 1500, custoMes: { total: 3000, temDados: true } })), ['reserva-baixa'])
igual('reserva de 3 meses: não avisa', ids(gerarAlertas({ hojeISO: HOJE, reservaAtual: 9000, custoMes: { total: 3000, temDados: true } })), [])

// Média
igual('gasto 30% acima da média', ids(gerarAlertas({ hojeISO: HOJE, reservaAtual: 99999, custoMes: { total: 3900, temDados: true }, mediaCusto: { media: 3000 } })), ['gastos-acima-media'])
igual('gasto 10% acima da média: não avisa', ids(gerarAlertas({ hojeISO: HOJE, reservaAtual: 99999, custoMes: { total: 3300, temDados: true }, mediaCusto: { media: 3000 } })), [])

// Cartões
const cartoes = [{ id: 'a', nome: 'Roxo', limite: 1000, comprometido: 850 }, { id: 'b', nome: 'Azul', limite: 1000, comprometido: 1000 }, { id: 'c', nome: 'Verde', limite: 1000, comprometido: 500 }, { id: 'd', nome: 'Sem limite', limite: 0, comprometido: 10 }]
const ac = gerarAlertas({ hojeISO: HOJE, cartoesUso: cartoes })
igual('cartões: 85% atenção, 100% crítico, 50% e sem limite ignorados', ac.map(x => [x.id, x.tipo]), [['cartao-limite-b', 'critico'], ['cartao-limite-a', 'atencao']])
igual('crítico vem antes de atenção', ac[0].tipo, 'critico')

// Contas próximas
igual('2 contas próximas', gerarAlertas({ hojeISO: HOJE, contasProximas: [{}, {}] })[0].titulo, '2 contas vencem nos próximos 7 dias')
igual('1 conta próxima (singular)', gerarAlertas({ hojeISO: HOJE, contasProximas: [{}] })[0].titulo, '1 conta vence nos próximos 7 dias')

// Metas
const meta = (extra) => ({ id: 'm1', nome: 'Viagem', valor_desejado: 1000, valor_atual: 0, criado_em: '2026-01-01T10:00:00Z', prazo: '2026-12-31', ...extra })
igual('meta sem progresso no fim do ano está em risco', metaEmRisco(meta(), HOJE), true)
igual('meta no ritmo não está em risco', metaEmRisco(meta({ valor_atual: 900 }), HOJE), false)
igual('meta já atingida', metaEmRisco(meta({ valor_atual: 1000 }), HOJE), false)
igual('meta no começo (menos de 25% do prazo) ainda não alerta', metaEmRisco(meta({ criado_em: '2026-11-25T00:00:00Z', prazo: '2027-11-25' }), HOJE), false)
igual('meta com prazo vencido e incompleta', metaEmRisco(meta({ prazo: '2026-11-01', valor_atual: 500 }), HOJE), true)
igual('meta sem prazo', metaEmRisco(meta({ prazo: null }), HOJE), false)
igual('valor desejado zero', metaEmRisco(meta({ valor_desejado: 0 }), HOJE), false)

// Parcelamentos
const parcs = [{ id: 1, descricao: 'Geladeira', ativo: true, parcelasRestantes: 1 }, { id: 2, descricao: 'TV', ativo: true, parcelasRestantes: 3 }, { id: 3, descricao: 'Carro', ativo: true, parcelasRestantes: 20 }, { id: 4, descricao: 'Antigo', ativo: false, parcelasRestantes: 2 }]
igual('parcelamentos perto do fim (ativos e <= 3)', gerarAlertas({ hojeISO: HOJE, parcelamentos: parcs }).map(a => a.titulo), ['Geladeira: falta 1 parcela', 'TV: faltam 3 parcelas'])

// Guarda: o hook não pode voltar a usar campos inexistentes.
const hook = readFileSync(new URL('../src/hooks/useAlertasFinanceiros.js', import.meta.url), 'utf8')
for (const proibido of ['data_vencimento', 'fatura_atual', 'nome_cartao', 'valor_alvo', 'data_alvo', 'numero_total_parcelas', 'data_recebimento', 'd.pago ']) {
  igual(`hook não usa "${proibido}"`, hook.includes(proibido), false)
}

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

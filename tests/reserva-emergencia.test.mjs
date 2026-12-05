// Reserva de emergência integrada a Metas: fonte única do valor, metas sobre
// despesas essenciais, "A calcular" sem despesas e nenhuma contagem dupla.
import { readFileSync, existsSync } from 'node:fs'
import {
  modoReserva, valorReservaEfetivo, reservaFoiInformada, diagnosticoReserva,
} from '../src/lib/regrasFinanceiras.js'
import { gerarAlertas } from '../src/lib/alertasFinanceiros.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}
const ler = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const semComentarios = s => s.split(/\r?\n/).map(l => l.replace(/\/\/.*$/, '')).join('\n')

const invs = [
  { id: 'a', valor_atual: 10000, reserva_valor: 4000 },
  { id: 'b', valor_atual: 3000, reserva_valor: 3000 },
  { id: 'c', valor_atual: 8000, reserva_valor: 0 },
]

// Fonte do valor
igual('modo padrão é manual', [modoReserva(null), modoReserva({}), modoReserva({ reserva_modo: 'vinculada' })], ['manual', 'manual', 'vinculada'])
igual('manual usa só o valor informado', valorReservaEfetivo({ modo: 'manual', reservaManual: 5000, investimentos: invs }), 5000)
igual('vinculada soma só reserva_valor (não soma o manual)', valorReservaEfetivo({ modo: 'vinculada', reservaManual: 5000, investimentos: invs }), 7000)
igual('vinculada nunca conta mais que o saldo do investimento', valorReservaEfetivo({ modo: 'vinculada', investimentos: [{ valor_atual: 100, reserva_valor: 500 }] }), 100)
igual('valores inválidos viram zero', valorReservaEfetivo({ modo: 'manual', reservaManual: 'abc' }), 0)
igual('soma em centavos (0,1 + 0,2)', valorReservaEfetivo({ modo: 'vinculada', investimentos: [{ valor_atual: 1, reserva_valor: 0.1 }, { valor_atual: 1, reserva_valor: 0.2 }] }), 0.3)

// Informada x ausente
igual('conta nova: não informada', reservaFoiInformada({ reserva_atual: 0, reserva_configurada: false }), false)
igual('R$ 0,00 informado conscientemente: informada', reservaFoiInformada({ reserva_atual: 0, reserva_configurada: true }), true)
igual('conta antiga com valor: informada', reservaFoiInformada({ reserva_atual: 100 }), true)
igual('modo vinculado: informada', reservaFoiInformada({ reserva_modo: 'vinculada' }), true)

// Metas sobre despesas essenciais
const d = diagnosticoReserva({ reservaAtual: 7000, informada: true, custoEssencial: 2000, sobraMensal: 1000 })
igual('meta mínima = 3 × essenciais; referência = 6 ×', [d.metaMinima, d.metaReferencia], [6000, 12000])
igual('meses de proteção (7.000 / 2.000 = 3,5)', d.mesesProtecao, 3.5)
igual('falta para a mínima e para a referência', [d.faltaMinimo, d.faltaReferencia, d.status], [0, 5000, 'minima'])
const e = diagnosticoReserva({ reservaAtual: 1000, informada: true, custoEssencial: 2000, sobraMensal: 1000 })
igual('em construção: falta 5.000, 5 meses guardando a sobra', [e.status, e.faltaMinimo, e.mesesParaMinimo], ['em_construcao', 5000, 5])
igual('meses truncados (5.980 / 2.000 = 2,9)', diagnosticoReserva({ reservaAtual: 5980, custoEssencial: 2000 }).mesesProtecao, 2.9)
igual('completa', diagnosticoReserva({ reservaAtual: 12000, custoEssencial: 2000 }).status, 'completa')
igual('zerada (informada)', diagnosticoReserva({ reservaAtual: 0, informada: true, custoEssencial: 2000 }).status, 'zerada')
igual('não informada', diagnosticoReserva({ reservaAtual: 0, informada: false, custoEssencial: 2000 }).status, 'nao_informada')
igual('sobra zero: sem prazo estimado', diagnosticoReserva({ reservaAtual: 0, custoEssencial: 2000, sobraMensal: 0 }).mesesParaMinimo, null)

// Sem despesas: "A calcular", nunca meta de R$ 0,00
const ac = diagnosticoReserva({ reservaAtual: 5000, informada: true, custoEssencial: 0 })
igual('sem despesas essenciais: a calcular, metas nulas', [ac.aCalcular, ac.status, ac.metaMinima, ac.metaReferencia, ac.mesesProtecao], [true, 'a_calcular', null, null, null])
igual('saldo/reserva zero e sem despesas: a calcular', diagnosticoReserva({}).aCalcular, true)

// Alertas usam a mesma base (essenciais) e o novo destino
const alertaBase = gerarAlertas({ hojeISO: '2026-12-10', reservaAtual: 1500, custoBaseReserva: 2000, custoMes: { total: 4000, temDados: true } })
igual('alerta: 1.500 / 2.000 essenciais = 0,75 mês → reserva baixa', alertaBase.some(a => a.id === 'reserva-baixa'), true)
igual('alerta: sem essenciais não avisa (a calcular)', gerarAlertas({ hojeISO: '2026-12-10', reservaAtual: 0, custoBaseReserva: 0, custoMes: { total: 4000, temDados: true } }).some(a => /reserva/.test(a.id)), false)
igual('alerta leva ao card de Metas', alertaBase.find(a => a.id === 'reserva-baixa')?.acao?.link, '/metas#reserva-emergencia')

// Integração e regressão
igual('página exclusiva de Reserva removida', existsSync(new URL('../src/pages/ReservaEmergenciaPage.jsx', import.meta.url)), false)
const metas = ler('src/pages/Metas.jsx')
igual('Metas mostra o card prioritário antes da lista', metas.indexOf('<CardReservaEmergencia') > 0 && metas.indexOf('<CardReservaEmergencia') < metas.indexOf('Grade de metas'), true)
igual('Metas passa a mesma instância de investimentos ao card', /investimentos=\{investimentos\}[\s\S]*atualizarInvestimento=\{atualizarInvestimento\}/.test(metas), true)
igual('link antigo redireciona para Metas', /path="\/reserva-emergencia" element=\{<Navigate to="\/metas#reserva-emergencia"/.test(ler('src/App.jsx')), true)
const card = semComentarios(ler('src/components/CardReservaEmergencia.jsx'))
igual('card mostra "A calcular"', /A calcular/.test(card), true)
igual('card sem gráficos/emoji de status', /[\u{1F300}-\u{1FAFF}\u2705\u274C\u26A0]/u.test(card), false)

// "Quanto posso gastar hoje" continua sem usar a reserva guardada
const motor = semComentarios(ler('src/lib/motorFinanceiro.js'))
igual('motor do limite diário não lê reserva_atual nem reserva_valor', /reserva_atual|reserva_valor/.test(motor), false)
const dash = semComentarios(ler('src/pages/Dashboard.jsx'))
igual('Home exibe a reserva pela mesma fonte de Metas', /valorReservaEfetivo\(\{ modo: reservaModo/.test(dash), true)
igual('Home não desconta a reserva guardada do disponível', /(disponivel|saldoSeguro|limiteAuto)[^\n]*-\s*reservaAtual/.test(dash), false)

// Simuladores usam a mesma fonte (useReservaEfetiva → valorReservaEfetivo), nunca perfis.reserva_atual direto
for (const f of ['src/pages/PossoCComprar.jsx', 'src/hooks/usePossoComprar2.js', 'src/pages/SimuladorFinanciamento.jsx',
  'src/pages/SimuladorConsorcio.jsx', 'src/pages/SimuladorAutomovel.jsx', 'src/pages/PaginaCenarios.jsx']) {
  const src = semComentarios(ler(f))
  igual(`${f}: reserva pela fonte única`, /useReservaEfetiva\(\)/.test(src) && !/reserva_atual/.test(src), true)
}
igual('useReservaEfetiva usa a regra única', /valorReservaEfetivo\(\{ modo: modoReserva\(perfil\)/.test(semComentarios(ler('src/hooks/useReservaEfetiva.js'))), true)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

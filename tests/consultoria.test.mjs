// Regras da Almeida Consultoria: agenda, sala de vídeo, progresso do plano e push.
import { writeFileSync, appendFileSync, mkdirSync } from 'fs'
import {
  agruparHorarios, diaISO, formatarDataLonga, inicioAgendamento, podeAlterar, separarAgendamentos, situacaoSala, tempoAte,
} from '../src/lib/consultoria.js'
import { calcularObjetivo, proximasAcoes, resumirPlano } from '../src/lib/progressoPlano.js'
import { endpointSeguro, montarPushConsultoria } from '../supabase/functions/push-consultoria/mensagem.js'
import { urlSalaComToken } from '../src/lib/consultoria.js'

const LOG = new URL('../test-results/consultoria-unit.txt', import.meta.url)
mkdirSync(new URL('./', LOG), { recursive: true }); writeFileSync(LOG, '')
let falhas = 0
const ok = (nome, cond, det = '') => {
  if (!cond) falhas++
  const linha = `${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' ' + det}`
  console.log(linha); appendFileSync(LOG, linha + '\n')
}

// Referência fixa: 10/12/2026 12:00 em Brasília.
const AGORA = new Date('2026-12-10T12:00:00-03:00')
const ag = (data, horario, status = 'confirmado', extra = {}) => ({ id: `${data}${horario}${status}`, data, horario, status, duracao_minutos: 60, ...extra })

// ── Agenda ──
ok('início no fuso de Brasília', inicioAgendamento(ag('2026-12-10', '15:00:00')).toISOString() === '2026-12-10T18:00:00.000Z')
ok('data longa em português', formatarDataLonga('2026-12-10') === 'quinta-feira, 10 de dezembro')
ok('tempo até: minutos', tempoAte(new Date(AGORA.getTime() + 20 * 60000), AGORA) === 'em 20 min')
ok('tempo até: amanhã', tempoAte(new Date(AGORA.getTime() + 26 * 3600000), AGORA) === 'amanhã')
const lista = [
  ag('2026-12-12', '10:00'), ag('2026-12-11', '09:00', 'pendente'), ag('2026-12-01', '10:00', 'concluido'),
  ag('2026-12-05', '10:00', 'cancelado'), ag('2026-12-20', '10:00', 'reagendado'), ag('2026-12-02', '10:00', 'confirmado'),
]
const s = separarAgendamentos(lista, AGORA)
ok('próximo é o mais cedo dos ativos', s.proximo?.data === '2026-12-11')
ok('ativos não incluem passados nem reagendados', s.ativos.length === 2)
ok('histórico em ordem decrescente, sem reagendados', s.historico.map(a => a.data).join() === '2026-12-05,2026-12-02,2026-12-01')
ok('pode alterar antes do início', podeAlterar(ag('2026-12-11', '09:00'), AGORA))
ok('não altera depois do início', !podeAlterar(ag('2026-12-10', '11:00'), AGORA))
ok('não altera concluído', !podeAlterar(ag('2026-12-20', '10:00', 'concluido'), AGORA))
ok('agrupa horários por data em ordem', JSON.stringify(agruparHorarios([{ data: '2026-12-12', horario: '10:00:00' }, { data: '2026-12-11', horario: '11:00:00' }, { data: '2026-12-11', horario: '09:00:00' }]))
  === JSON.stringify([{ data: '2026-12-11', horarios: ['09:00', '11:00'] }, { data: '2026-12-12', horarios: ['10:00'] }]))
ok('dia ISO no fuso de Brasília', diaISO(0, new Date('2026-12-11T01:30:00Z')) === '2026-12-10')

// ── Sala de vídeo ──
const daqui = min => { const d = new Date(AGORA.getTime() + min * 60000); return { data: d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), horario: d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hourCycle: 'h23' }) } }
const em10 = daqui(10), em40 = daqui(40)
ok('pendente não entra', !situacaoSala(ag(em10.data, em10.horario, 'pendente'), AGORA).podeEntrar)
ok('cliente espera o consultor abrir a sala', situacaoSala(ag(em10.data, em10.horario), AGORA).aguardando === true)
ok('cliente entra com a sala aberta', situacaoSala(ag(em10.data, em10.horario, 'confirmado', { sala_video_url: 'https://x.daily.co/s' }), AGORA).podeEntrar)
ok('cliente entra quando em andamento', situacaoSala(ag(em10.data, em10.horario, 'em_andamento'), AGORA).podeEntrar)
ok('cliente não entra 40 min antes', !situacaoSala(ag(em40.data, em40.horario, 'confirmado', { sala_video_url: 'https://x.daily.co/s' }), AGORA).podeEntrar)
ok('consultor abre 30 min antes', situacaoSala(ag(daqui(25).data, daqui(25).horario), AGORA, { ehAdmin: true }).podeEntrar)
ok('sala fecha 1h após o fim', !situacaoSala(ag('2026-12-10', '09:00', 'em_andamento'), AGORA).podeEntrar)
ok('URL da sala só aceita Daily em https', urlSalaComToken('https://almeida.daily.co/consultoria-1', 'abc') === 'https://almeida.daily.co/consultoria-1?t=abc'
  && urlSalaComToken('https://evil.com/x', 'a') === null && urlSalaComToken('http://a.daily.co/x', 'a') === null && urlSalaComToken('javascript:alert(1)', 'a') === null)

// ── Progresso do plano ──
const dados = {
  hoje: '2026-12-10', reservaAtual: 3000, metaReserva: 12000,
  metas: [{ id: 'm1', nome: 'Viagem', valor_atual: 1000, valor_desejado: 4000 }], vinculadoMeta: id => (id === 'm1' ? 1000 : 0),
  totalInvestido: 25000, rendaMes: 6000, gastosMes: 4500, gastosPorCategoria: { alimentacao: 1300 },
}
const r = calcularObjetivo({ tipo: 'reserva' }, dados)
ok('reserva usa a meta da Home sem valor próprio', r.alvo === 12000 && r.percentual === 25 && r.situacao === 'andamento')
ok('reserva com valor próprio', calcularObjetivo({ tipo: 'reserva', valor_alvo: 3000 }, dados).situacao === 'concluido')
const m = calcularObjetivo({ tipo: 'meta', vinculo_id: 'm1' }, dados)
ok('meta soma valor manual e investimentos vinculados', m.atual === 2000 && m.alvo === 4000 && m.percentual === 50)
ok('meta removida fica sem dados', calcularObjetivo({ tipo: 'meta', vinculo_id: 'x' }, dados).situacao === 'sem_dados')
ok('investimento concluído', calcularObjetivo({ tipo: 'investimento', valor_alvo: 20000 }, dados).situacao === 'concluido')
ok('limite de gastos respeitado', calcularObjetivo({ tipo: 'gastos_mes', valor_alvo: 5000 }, dados).situacao === 'em_dia')
const cat = calcularObjetivo({ tipo: 'gasto_categoria', vinculo_id: 'alimentacao', valor_alvo: 1000 }, dados)
ok('categoria acima do limite', cat.situacao === 'atencao' && cat.restante === -300 && cat.percentual === 130)
ok('categoria sem gastos fica dentro do limite', calcularObjetivo({ tipo: 'gasto_categoria', vinculo_id: 'lazer', valor_alvo: 300 }, dados).situacao === 'em_dia')
ok('renda abaixo do objetivo com prazo vencido', calcularObjetivo({ tipo: 'renda_mes', valor_alvo: 8000, prazo: '2026-12-01' }, dados).situacao === 'atrasado')
ok('tarefa pendente', calcularObjetivo({ tipo: 'tarefa' }, dados).situacao === 'pendente')
ok('tarefa concluída', calcularObjetivo({ tipo: 'tarefa', concluido_em: '2026-12-09T10:00:00Z' }, dados).situacao === 'concluido')
ok('tipo desconhecido não quebra', calcularObjetivo({ tipo: 'xyz' }, dados).situacao === 'sem_dados')
ok('sem dados não gera NaN', calcularObjetivo({ tipo: 'investimento', valor_alvo: 1000 }, {}).percentual === 0)
const plano = [
  { id: 1, tipo: 'tarefa', prioridade: 'baixa', ordem: 1 }, { id: 2, tipo: 'tarefa', prioridade: 'alta', prazo: '2026-12-20', ordem: 2 },
  { id: 3, tipo: 'gastos_mes', valor_alvo: 5000 }, { id: 4, tipo: 'gasto_categoria', vinculo_id: 'alimentacao', valor_alvo: 1000 },
  { id: 5, tipo: 'tarefa', concluido_em: '2026-12-01' },
]
const res = resumirPlano(plano, dados)
ok('resumo conta cumpridos, atenção e tarefas', res.total === 5 && res.cumpridos === 2 && res.atencao === 1 && res.tarefasPendentes === 2 && res.percentual === 40, JSON.stringify(res))
ok('próximas ações priorizam alta prioridade', proximasAcoes(plano).map(o => o.id).join() === '2,1')

// ── Push ──
const p = montarPushConsultoria({ titulo: ' Consultoria   confirmada ', mensagem: 'x'.repeat(300), rota: '/admin/agenda', tipo: 'confirmacao' })
ok('push limpa e limita textos', p.title === 'Consultoria confirmada' && p.body.length === 180 && p.url === '/admin/agenda' && p.tag === 'af-consultoria-confirmacao')
ok('push recusa rota desconhecida', montarPushConsultoria({ titulo: 'a', mensagem: 'b', rota: 'https://evil.com', tipo: 't' }).url === '/consultoria/agendar')
ok('tag do push aceita pelo service worker', /^af-consultoria-[a-z0-9_]{1,40}$/.test(montarPushConsultoria({ tipo: 'lembrete_15min' }).tag))
ok('endpoint de push seguro', endpointSeguro({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'a', auth: 'b' } }) && !endpointSeguro({ endpoint: 'https://evil.com/x', keys: { p256dh: 'a', auth: 'b' } }))

const fim = falhas ? `\n${falhas} FALHA(S)` : '\nOK — regras da Consultoria'
console.log(fim); appendFileSync(LOG, fim + '\n')
process.exitCode = falhas ? 1 : 0

// Motor financeiro único: Home (caminho dos hooks) × Edge Function (tabelas
// completas lidas no envio). O valor da notificação precisa ser IGUAL ao da Home.
import { resumoMesFinanceiro, limiteDeHoje, calcularDisponivelHoje, hojeBrasilEm, derivarResumoGastar } from '../src/lib/motorFinanceiro.js'
import { diasPlanejamento } from '../src/lib/utils.js'
import { divergentes } from './ferramentas/sincronizar-motor.mjs'
import { limiteDaManha, lerTudo, estadoDoValor } from '../supabase/functions/push-notificacoes/limite.js'
import { montarNotificacao } from '../supabase/functions/push-notificacoes/mensagem.js'

let falhas = 0
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' → ' + det}`) }
const perto = (a, b) => Math.abs(a - b) < 0.005

ok('cópia da Edge Function idêntica a src/lib', divergentes().length === 0, divergentes().join(', '))

// 08h de 10/12/2026 em Brasília (11h UTC).
const INSTANTE = new Date('2026-12-10T11:00:00Z')
const H = hojeBrasilEm(INSTANTE)
ok('hoje no fuso de Brasília', H.iso === '2026-12-10' && H.dia === 10 && H.data.getHours() === 12)
ok('00h30 UTC ainda é o dia anterior em Brasília', hojeBrasilEm(new Date('2026-12-11T00:30:00Z')).iso === '2026-12-10')

const U = 'u1'
let seq = 0
const id = () => `id-${++seq}`
const base = {
  perfil: { saldo_base: 3000, saldo_base_data: '2026-11-25', saldo_base_atualizado_em: '2026-11-25T10:00:00Z', reserva_percentual: 20, modo_limite: 'auto', limite_diario: null },
  receitas: [
    { id: id(), usuario_id: U, descricao: 'Salário', valor: 5000, data: '2026-10-05', recorrente: true, frequencia: 'mensal', criado_em: '2026-10-01T10:00:00Z' },
    { id: id(), usuario_id: U, descricao: 'Freela de novembro', valor: 400, data: '2026-11-28', recorrente: false, criado_em: '2026-11-28T10:00:00Z' },
    { id: id(), usuario_id: U, descricao: 'Bônus futuro', valor: 900, data: '2026-12-20', recorrente: false, criado_em: '2026-12-01T10:00:00Z' },
  ],
  despesas: [
    { id: id(), usuario_id: U, descricao: 'Aluguel', valor: 1500, data: '2026-10-08', recorrente: true, frequencia: 'mensal', tipo_despesa: 'fixa', criado_em: '2026-10-01T10:00:00Z' },
    { id: id(), usuario_id: U, descricao: 'Mercado nov', valor: 200, data: '2026-11-27', recorrente: false, criado_em: '2026-11-27T10:00:00Z' },
    { id: id(), usuario_id: U, descricao: 'Farmácia', valor: 80, data: '2026-12-03', recorrente: false, criado_em: '2026-12-03T10:00:00Z' },
    { id: id(), usuario_id: U, descricao: 'Lanche de hoje', valor: 35.5, data: '2026-12-10', recorrente: false, criado_em: '2026-12-10T10:30:00Z' },
    { id: id(), usuario_id: U, descricao: 'Internet', valor: 120, data: '2026-12-12', recorrente: false, criado_em: '2026-12-01T10:00:00Z' },
    { id: id(), usuario_id: U, descricao: 'Seguro após o bônus', valor: 300, data: '2026-12-22', recorrente: false, criado_em: '2026-12-01T10:00:00Z' },
  ],
  parcelamentos: [
    { id: id(), usuario_id: U, descricao: 'Notebook', valor_total: 1200, numero_parcelas: 6, valor_parcela: 200, primeira_parcela: '2026-11-15', ativo: true, quitado_em: null, cartao_id: null },
  ],
  cartoes: [
    { id: 'c1', usuario_id: U, nome: 'Cartão', dia_fechamento: 1, dia_vencimento: 15, limite: 5000 },
    // Fecha dia 28 e vence dia 5 do mês seguinte: a compra de hoje entra na fatura de dezembro.
    { id: 'c2', usuario_id: U, nome: 'Cartão 2', dia_fechamento: 28, dia_vencimento: 5, limite: 3000 },
  ],
  comprasCartao: [
    { id: id(), usuario_id: U, cartao_id: 'c1', descricao: 'Tênis', valor_total: 300, numero_parcelas: 1, data_compra: '2026-11-20' },
    { id: id(), usuario_id: U, cartao_id: 'c2', descricao: 'Fone hoje', valor_total: 240, numero_parcelas: 3, data_compra: '2026-12-10' },
  ],
  faturasInformadas: [],
}

// Caminho da Home: as mesmas listas que useReceitas(mes)/useDespesas(mes),
// recorrentes, "anteriores" (marco → início do mês) e o Dashboard usam.
function caminhoHome(d, H) {
  const inicio = `${H.iso.slice(0, 7)}-01`, fim = `${H.iso.slice(0, 7)}-31`
  const noMes = l => l.data >= inicio && l.data <= fim
  const marco = d.perfil.saldo_base_data
  const anteriores = marco < inicio ? { receitas: d.receitas.filter(l => l.data >= marco && l.data < inicio), despesas: d.despesas.filter(l => l.data >= marco && l.data < inicio) } : { receitas: [], despesas: [] }
  const r = resumoMesFinanceiro({ receitasMes: d.receitas.filter(noMes), receitasRecorrentes: d.receitas.filter(x => x.recorrente), despesasMes: d.despesas.filter(noMes), despesasRecorrentes: d.despesas.filter(x => x.recorrente), anteriores, parcelamentos: d.parcelamentos, cartoes: d.cartoes, comprasCartao: d.comprasCartao, faturasInformadas: d.faturasInformadas, perfil: d.perfil, hoje: H })
  // Dashboard: resumoMes.receitaTotal/sobraPrevista → limiteDeHoje
  return limiteDeHoje({ resumo: { totalReceitas: r.totalReceitas, sobraMes: r.sobraMes, saldoSeguroHoje: r.saldoSeguroHoje, saldoConfigurado: r.saldoConfigurado, dataProximaReceita: r.dataProximaReceita }, perfil: d.perfil, hoje: H, hojeData: H.data, despesasMes: d.despesas.filter(noMes), comprasCartao: d.comprasCartao, cartoes: d.cartoes })
}

{
  const home = caminhoHome(base, H)
  const srv = calcularDisponivelHoje({ ...base, instante: INSTANTE })
  ok('notificação = Home (limite)', srv.limiteHoje === home.limiteHoje, `${srv.limiteHoje} × ${home.limiteHoje}`)
  ok('notificação = Home (disponível hoje)', srv.disponivelHoje === home.disponivelHoje, `${srv.disponivelHoje} × ${home.disponivelHoje}`)
  // Conta à mão: saldo 3000 em 25/11; +400 (28/11) −200 (27/11); dez: +5000 salário (05) −1500 aluguel (08) −80 (03) −35,50 hoje
  // fatura de 15/12 (compras de nov: 300) e parcela de 15/12 (200) vencem antes do bônus (20/12) → saem do saldo seguro.
  // A receita futura de 20/12 NÃO é antecipada; o seguro de 22/12 fica fora (vence depois da próxima receita).
  const r = resumoMesFinanceiro({ receitasMes: base.receitas.filter(x => x.data >= '2026-12-01'), receitasRecorrentes: base.receitas.filter(x => x.recorrente), despesasMes: base.despesas.filter(x => x.data >= '2026-12-01'), despesasRecorrentes: base.despesas.filter(x => x.recorrente), anteriores: { receitas: base.receitas.filter(x => x.data >= '2026-11-25' && x.data < '2026-12-01'), despesas: base.despesas.filter(x => x.data >= '2026-11-25' && x.data < '2026-12-01') }, parcelamentos: base.parcelamentos, cartoes: base.cartoes, comprasCartao: base.comprasCartao, faturasInformadas: [], perfil: base.perfil, hoje: H })
  ok('saldo de hoje considera receitas/despesas desde o marco', perto(r.saldoDisponivelAgora, 3000 + 400 - 200 + 5000 - 1500 - 80 - 35.5), r.saldoDisponivelAgora)
  ok('próxima receita = 20/12 (não antecipa)', r.dataProximaReceita === '2026-12-20')
  const esperadoSeguro = r.saldoDisponivelAgora - 120 - 200 - 300
  ok('saldo seguro desconta internet, parcela e fatura antes da receita', perto(r.saldoSeguroHoje, esperadoSeguro), `${r.saldoSeguroHoje} × ${esperadoSeguro}`)
  const dias = diasPlanejamento(H.data, '2026-12-20')
  const reserva = Math.round(esperadoSeguro * 20) / 100
  const limiteEsperado = Math.floor(Math.round((esperadoSeguro - reserva) * 100) / dias) / 100
  ok('limite = (seguro − 20%) ÷ dias até a receita', perto(srv.limiteHoje, limiteEsperado) && dias === 10, `${srv.limiteHoje} × ${limiteEsperado} (${dias} dias)`)
  ok('gastos de hoje: à vista + parcela do cartão do mês', perto(srv.gastosDeHoje, 35.5 + 80), srv.gastosDeHoje)
  ok('disponível hoje = limite − gastos de hoje', perto(srv.disponivelHoje, limiteEsperado - 115.5))
}

// Modo manual e saldo não informado.
{
  const manual = { ...base, perfil: { ...base.perfil, modo_limite: 'manual', limite_diario: 150 } }
  const a = calcularDisponivelHoje({ ...manual, instante: INSTANTE }), b = caminhoHome(manual, H)
  ok('modo manual: valor fixo do usuário, igual à Home', a.limiteHoje === 150 && b.limiteHoje === 150)
  const sem = calcularDisponivelHoje({ ...base, perfil: { ...base.perfil, saldo_base: null }, instante: INSTANTE })
  ok('sem saldo informado: limite 0 e cálculo marcado como indisponível', sem.limiteHoje === 0 && sem.saldoConfigurado === false)
}

// Dados mudam → valor muda no mesmo dia (nada de valor de dias anteriores).
{
  const antes = calcularDisponivelHoje({ ...base, instante: INSTANTE }).disponivelHoje
  const depois = calcularDisponivelHoje({ ...base, despesas: [...base.despesas, { id: id(), usuario_id: U, valor: 50, data: '2026-12-10', recorrente: false, criado_em: '2026-12-10T10:50:00Z' }], instante: INSTANTE }).disponivelHoje
  // −50 no gasto de hoje e −50 × 80% ÷ 10 dias = −4 no limite.
  ok('nova despesa de hoje reduz o valor imediatamente', perto(antes - depois, 54), `${antes} → ${depois}`)
  const amanha = calcularDisponivelHoje({ ...base, instante: new Date('2026-12-11T11:00:00Z') })
  ok('outro dia: recalcula com o "hoje" do envio', amanha.hoje === '2026-12-11')
}

// Fórmula preservada (mesmos números de antes da extração).
{
  const d = derivarResumoGastar({ modo: 'auto', pct: 20, saldoConfigurado: true, saldoSeguroHoje: 1000, hoje: new Date(2026, 11, 10, 12), dataProximaReceita: '2026-12-15' })
  ok('derivarResumoGastar: 1000 − 20% em 5 dias = 160', d.limiteExibido === 160 && d.reserva === 200 && d.dias === 5)
}

// ── Edge Function: leitura no envio ──
function bancoFalso(tabelas, { falharEm = null } = {}) {
  return {
    // Mesmo formato de public.af_push_dados_financeiros (migration 202612030005).
    async rpc(nome, { p_usuario }) {
      if (nome !== 'af_push_dados_financeiros') return { data: null, error: { message: 'rpc desconhecida' } }
      if (falharEm) return { data: null, error: { message: 'falha' } }
      const doUsuario = t => (tabelas[t] || []).filter(l => l.usuario_id === p_usuario)
      const p = (tabelas.perfis || []).find(x => x.id === p_usuario)
      return { data: { perfil: p ? { ...p } : null, receitas: doUsuario('receitas'), despesas: doUsuario('despesas'), parcelamentos: doUsuario('parcelamentos'), cartoes: doUsuario('cartoes'), comprasCartao: doUsuario('compras_cartao'), faturasInformadas: doUsuario('faturas_cartao') }, error: null }
    },
    from(t) {
      const q = { filtros: {}, de: 0, ate: 999,
        select() { return q }, eq(c, v) { q.filtros[c] = v; return q }, order() { return q },
        range(a, b) { q.de = a; q.ate = b; return q },
        maybeSingle() { const linhas = (tabelas[t] || []).filter(l => Object.entries(q.filtros).every(([c, v]) => l[c] === v)); return Promise.resolve({ data: linhas[0] || null, error: null }) },
        then(res, rej) {
          if (t === falharEm) return Promise.resolve({ data: null, error: { message: 'falha' } }).then(res, rej)
          const linhas = (tabelas[t] || []).filter(l => Object.entries(q.filtros).every(([c, v]) => l[c] === v)).slice(q.de, q.ate + 1)
          return Promise.resolve({ data: linhas, error: null }).then(res, rej)
        },
      }
      return q
    },
  }
}
const tabelas = { perfis: [{ id: U, ...base.perfil }], receitas: base.receitas, despesas: base.despesas, parcelamentos: base.parcelamentos, cartoes: base.cartoes, compras_cartao: base.comprasCartao, faturas_cartao: [] }
{
  const v = await limiteDaManha(bancoFalso(tabelas), U, INSTANTE)
  const home = caminhoHome(base, H)
  ok('Edge Function envia o mesmo valor da Home (centavos)', v && v.limiteCentavos === Math.round(home.disponivelHoje * 100) && v.estado === 'positivo' && v.dia === '2026-12-10', JSON.stringify(v))
  const msg = montarNotificacao({ periodo: 'manha', primeiroNome: 'Ana', limiteCentavos: v.limiteCentavos, estado: v.estado })
  ok('mensagem da manhã com o valor da Home', msg.body === `Você pode gastar ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v.limiteCentavos / 100).replace(/\u00a0/g, ' ')} hoje.`, msg.body)
  ok('falha de leitura → sem valor', (await limiteDaManha(bancoFalso(tabelas, { falharEm: 'despesas' }), U, INSTANTE)) === null)
  ok('saldo não informado → sem valor', (await limiteDaManha(bancoFalso({ ...tabelas, perfis: [{ id: U, ...base.perfil, saldo_base: null }] }), U, INSTANTE)) === null)
  ok('usuário sem perfil → sem valor', (await limiteDaManha(bancoFalso(tabelas), 'outro', INSTANTE)) === null)
  const muitas = Array.from({ length: 2345 }, (_, i) => ({ id: `r${i}`, usuario_id: U, valor: 1, data: '2026-12-01' }))
  ok('lê todas as linhas (paginado acima de 1.000)', (await lerTudo(bancoFalso({ receitas: muitas }), 'receitas', U)).length === 2345)
  ok('só lê linhas do próprio usuário', (await lerTudo(bancoFalso({ receitas: [...muitas.slice(0, 3), { id: 'x', usuario_id: 'outro', valor: 9 }] }), 'receitas', U)).length === 3)
  ok('estado: previsão negativa', estadoDoValor({ disponivelHoje: 50, previsaoFimMes: -1 }) === 'negativo')
  ok('estado: zerado', estadoDoValor({ disponivelHoje: -20, previsaoFimMes: 10 }) === 'zerado' && estadoDoValor({ disponivelHoje: 0.004, previsaoFimMes: 10 }) === 'zerado')
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — motor financeiro único (Home = notificação)')
process.exit(falhas ? 1 : 0)

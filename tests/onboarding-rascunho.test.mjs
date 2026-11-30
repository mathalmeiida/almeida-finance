import * as R from '../src/lib/onboardingRascunho.js'

let falhas = 0
let ok = 0
function teste(nome, fn) {
  try { fn(); ok++; console.log(`PASS ${nome}`) } catch (e) { falhas++; console.log(`FAIL ${nome}: ${e.message}`) }
}
function igual(a, b, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)}`)
}
function verdade(c, msg = 'condição falsa') { if (!c) throw new Error(msg) }

function storageFake() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }
}

teste('chaveRascunho isola por usuário', () => {
  igual(R.chaveRascunho('abc'), 'af_onboarding_rascunho_abc')
  verdade(R.chaveRascunho('a') !== R.chaveRascunho('b'))
})

teste('rascunhoVazio começa na etapa 1 sem zeros', () => {
  const r = R.rascunhoVazio()
  igual(r.etapa, 1); igual(r.saldo, ''); igual(r.rendas, []); igual(r.registrosCriados, {})
})

teste('validarRascunho aceita válido e rejeita corrompido', () => {
  const r = R.rascunhoVazio()
  verdade(R.validarRascunho(JSON.stringify(r)) !== null)
  igual(R.validarRascunho('{xx'), null)
  igual(R.validarRascunho({ ...r, versao: 99 }), null)
  igual(R.validarRascunho({ ...r, etapa: 7 }), null)
  igual(R.validarRascunho({ ...r, rendas: 'x' }), null)
  igual(R.validarRascunho(null), null)
})

teste('lerRascunho/gravarRascunho isolam usuários e toleram falhas', () => {
  const st = storageFake()
  const r = { ...R.rascunhoVazio(), etapa: 3, saldo: '10,00' }
  verdade(R.gravarRascunho('u1', r, st))
  igual(R.lerRascunho('u1', st).etapa, 3)
  igual(R.lerRascunho('u2', st), null)
  const quebrado = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') }, removeItem() { throw new Error('x') } }
  igual(R.gravarRascunho('u1', r, quebrado), false)
  igual(R.lerRascunho('u1', quebrado), null)
  igual(R.apagarRascunho('u1', quebrado), false)
  igual(R.gravarRascunho('u1', r, null), false)
  verdade(R.apagarRascunho('u1', st)); igual(R.lerRascunho('u1', st), null)
})

teste('definirItem não duplica e removerItem remove', () => {
  let l = R.definirItem([], 'a', { valor: '1' })
  l = R.definirItem(l, 'a', { valor: '2' })
  igual(l.length, 1); igual(l[0].valor, '2')
  igual(R.removerItem(l, 'a'), [])
  verdade(R.novoUid() !== R.novoUid())
})

teste('ehCampoVazio: zero informado não é vazio', () => {
  verdade(R.ehCampoVazio('')); verdade(R.ehCampoVazio(null)); verdade(R.ehCampoVazio(undefined))
  verdade(!R.ehCampoVazio('0,00')); verdade(!R.ehCampoVazio(0))
})

teste('normalizarDia aceita só 1-31', () => {
  igual(R.normalizarDia('5'), '5'); igual(R.normalizarDia('31'), '31')
  igual(R.normalizarDia('0'), ''); igual(R.normalizarDia('32'), ''); igual(R.normalizarDia('a'), ''); igual(R.normalizarDia('1.5'), '')
})

teste('proximaDataAlvo é estritamente posterior a hoje', () => {
  igual(R.proximaDataAlvo('', '2025-01-31'), { data: '2025-02-01', frequencia: 'mensal' })
  igual(R.proximaDataAlvo('10', '2025-01-10').data, '2025-02-10')
  igual(R.proximaDataAlvo('15', '2025-01-10').data, '2025-01-15')
  igual(R.proximaDataAlvo('31', '2025-01-31').data, '2025-02-28')
  igual(R.proximaDataAlvo('5', '2025-12-20').data, '2026-01-05')
})

teste('prepararRenda: descrição vazia vira "Renda"; sem valor não grava', () => {
  const a = R.prepararRenda({ descricao: '', valor: '3000.00', dia: '5' }, '2025-01-10')
  verdade(a.gravar); igual(a.payload.descricao, 'Renda'); igual(a.payload.valor, 3000)
  const b = R.prepararRenda({ descricao: 'Salário', valor: '' }, '2025-01-10')
  igual(b, { gravar: false, aviso: 'Renda sem valor não será salva' })
  const c = R.prepararRenda({ descricao: 'x', valor: '0,00' }, '2025-01-10')
  verdade(c.gravar); igual(c.payload.valor, 0)
})

teste('prepararCartao: sem nome não grava', () => {
  igual(R.prepararCartao({ nome: ' ', diaFechamento: '1', diaVencimento: '8' }), { gravar: false, aviso: 'Cartão sem nome não será salvo' })
  const ok = R.prepararCartao({ nome: 'Nubank', diaFechamento: '20', diaVencimento: '27', limite: '' })
  verdade(ok.gravar); igual(ok.payload.limite_total, 0)
})

teste('acaoGravacao: criar, pular, atualizar, remover', () => {
  const item = { uid: 'r1', descricao: 'A', valor: '1' }
  igual(R.acaoGravacao(item, {}), { tipo: 'criar' })
  const regs = R.registrarCriado({}, item, 'receitas', 'id1')
  igual(R.acaoGravacao(item, regs), { tipo: 'pular', idBanco: 'id1' })
  igual(R.acaoGravacao({ ...item, valor: '2' }, regs), { tipo: 'atualizar', idBanco: 'id1' })
  igual(R.acaoGravacao({ uid: 'r1', removido: true }, regs), { tipo: 'remover', idBanco: 'id1' })
  igual(R.itensParaRemover([], regs, 'receitas'), [{ uid: 'r1', removido: true, idBanco: 'id1' }])
  igual(R.removerRegistro(regs, 'r1'), {})
})

teste('itensGravados lista só o gravado', () => {
  igual(R.itensGravados({}), [])
  const it = R.itensGravados({ saldo: '0,00', rendas: [{}], cartoes: [] })
  igual(it.map(i => i.tipo), ['saldo', 'renda'])
})

teste('limiteHojeDisponivel exige saldo e renda', () => {
  verdade(R.limiteHojeDisponivel({ saldoInformado: '0,00', rendasGravadas: [{}] }))
  verdade(!R.limiteHojeDisponivel({ saldoInformado: '', rendasGravadas: [{}] }))
  verdade(!R.limiteHojeDisponivel({ saldoInformado: '10', rendasGravadas: [] }))
})

if (falhas > 0) { console.log(`\n${falhas} teste(s) falharam`); process.exit(1) }
console.log(`\nOK — todos os testes passaram (${ok})`)

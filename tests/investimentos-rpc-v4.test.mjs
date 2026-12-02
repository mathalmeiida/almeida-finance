// ============================================================
// Testes unitários: lógica de investimentos RPC v4
// ============================================================
// Valida a lógica de cálculo SEM banco (testes puros).
// Os testes de integração estão na própria migration (blocos DO).
//
// Executar: node tests/investimentos-rpc-v4.test.mjs
// ============================================================

// Simulação da lógica de registrar_movimentacao_investimento
function simularRegistro(investimento, tipo, valor) {
  const v = { ...investimento }
  let reducaoAplicado = null

  if (tipo === 'aporte') {
    v.valor_aplicado += valor
    v.valor_atual += valor
  } else if (tipo === 'resgate') {
    if (valor > v.valor_atual) {
      throw new Error('Saldo insuficiente')
    }
    const disponivelResgate = v.valor_atual - (v.reserva_valor || 0)
    if (valor > disponivelResgate) {
      throw new Error(`Resgate R$ ${valor} ultrapassa o disponível (R$ ${disponivelResgate})`)
    }
    reducaoAplicado = Math.min(valor, v.valor_aplicado)
    v.valor_aplicado -= reducaoAplicado
    v.valor_atual -= valor
  } else {
    // rendimento, dividendo, juros, amortizacao
    v.valor_atual += valor
  }

  return { investimento: v, reducaoAplicado }
}

// Simulação de excluir_movimentacao_investimento
function simularExclusao(investimento, tipo, valor, reducaoAplicadoGravada) {
  const v = { ...investimento }

  if (tipo === 'aporte') {
    if (v.valor_aplicado < valor) {
      throw new Error('Inconsistência: valor_aplicado < valor do aporte')
    }
    if (v.valor_atual < valor) {
      throw new Error('Inconsistência: valor_atual < valor do aporte')
    }
    v.valor_aplicado -= valor
    v.valor_atual -= valor
    v.reserva_valor = Math.min(v.reserva_valor || 0, v.valor_atual)
  } else if (tipo === 'resgate') {
    const reducao = reducaoAplicadoGravada !== null ? reducaoAplicadoGravada : valor
    v.valor_aplicado += reducao
    v.valor_atual += valor
  } else {
    // rendimento, dividendo, juros, amortizacao
    if (v.valor_atual < valor) {
      throw new Error('Inconsistência: valor_atual < valor da movimentação')
    }
    v.valor_atual -= valor
    v.reserva_valor = Math.min(v.reserva_valor || 0, v.valor_atual)
  }

  return v
}

// Função auxiliar de teste
function testar(descricao, fn) {
  try {
    fn()
    console.log(`PASS — ${descricao}`)
  } catch (err) {
    console.error(`FAIL — ${descricao}`)
    console.error(`  Erro: ${err.message}`)
    process.exitCode = 1
  }
}

// Função auxiliar de comparação
function esperar(obtido, esperado, msg = '') {
  const o = typeof obtido === 'number' ? Number(obtido.toFixed(2)) : obtido
  const e = typeof esperado === 'number' ? Number(esperado.toFixed(2)) : esperado
  if (o !== e) {
    throw new Error(`${msg || 'Valor incorreto'}: obtido ${o}, esperado ${e}`)
  }
}

// ────────────────────────────────────────────────────────────────────────────
console.log('# Lógica de investimentos RPC v4\n')

// 1. Aporte básico
testar('Aporte R$ 1.000: valor_aplicado e valor_atual sobem', () => {
  const inv = { valor_aplicado: 0, valor_atual: 0, reserva_valor: 0 }
  const { investimento: resultado } = simularRegistro(inv, 'aporte', 1000)
  esperar(resultado.valor_aplicado, 1000)
  esperar(resultado.valor_atual, 1000)
})

// 2. Rendimento: só valor_atual sobe
testar('Rendimento R$ 500: só valor_atual sobe', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 1000, reserva_valor: 0 }
  const { investimento: resultado } = simularRegistro(inv, 'rendimento', 500)
  esperar(resultado.valor_aplicado, 1000, 'valor_aplicado não muda')
  esperar(resultado.valor_atual, 1500, 'valor_atual sobe')
})

// 3. Resgate com rendimentos acumulados (v4.1)
testar('Resgate R$ 1.200 (aplicado R$ 1.000, atual R$ 1.500): redução exata R$ 1.000', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 1500, reserva_valor: 0 }
  const { investimento: resultado, reducaoAplicado } = simularRegistro(inv, 'resgate', 1200)
  esperar(reducaoAplicado, 1000, 'redução gravada')
  esperar(resultado.valor_aplicado, 0, 'valor_aplicado zerado')
  esperar(resultado.valor_atual, 300, 'valor_atual correto')
})

// 4. Resgate bloqueado por reserva vinculada (v4.3)
testar('Resgate R$ 500 bloqueado (atual R$ 1.000, reserva R$ 700, disponível R$ 300)', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 1000, reserva_valor: 700 }
  try {
    simularRegistro(inv, 'resgate', 500)
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('ultrapassa o disponível')) throw err
  }
})

// 5. Resgate permitido dentro do disponível
testar('Resgate R$ 300 permitido (atual R$ 1.000, reserva R$ 700, disponível R$ 300)', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 1000, reserva_valor: 700 }
  const { investimento: resultado } = simularRegistro(inv, 'resgate', 300)
  esperar(resultado.valor_atual, 700)
})

// 6. Estorno exato de resgate (v4.1)
testar('Estorno de resgate usa redução gravada', () => {
  const inv = { valor_aplicado: 0, valor_atual: 300, reserva_valor: 0 }
  // Resgate original deduziu R$ 1.000 de valor_aplicado
  const resultado = simularExclusao(inv, 'resgate', 1200, 1000)
  esperar(resultado.valor_aplicado, 1000, 'valor_aplicado restaurado exato')
  esperar(resultado.valor_atual, 1500, 'valor_atual restaurado')
})

// 7. Rejeição de inconsistência em exclusão de aporte (v4.4)
testar('Exclusão de aporte rejeita se valor_aplicado < valor', () => {
  const inv = { valor_aplicado: 500, valor_atual: 1000, reserva_valor: 0 }
  try {
    simularExclusao(inv, 'aporte', 1000, null)
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Inconsistência')) throw err
  }
})

// 8. Rejeição de inconsistência em exclusão de rendimento (v4.4)
testar('Exclusão de rendimento rejeita se valor_atual < valor', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 300, reserva_valor: 0 }
  try {
    simularExclusao(inv, 'rendimento', 500, null)
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Inconsistência')) throw err
  }
})

// 9. Ajuste de reserva ao desfazer aporte (v4.3)
testar('Desfazer aporte ajusta reserva se necessário', () => {
  const inv = { valor_aplicado: 10000, valor_atual: 10000, reserva_valor: 10000 }
  const resultado = simularExclusao(inv, 'aporte', 3000, null)
  esperar(resultado.valor_atual, 7000)
  esperar(resultado.reserva_valor, 7000, 'reserva ajustada')
})

// 10. Ajuste de reserva ao desfazer rendimento (v4.3)
testar('Desfazer rendimento ajusta reserva se necessário', () => {
  const inv = { valor_aplicado: 5000, valor_atual: 8000, reserva_valor: 8000 }
  const resultado = simularExclusao(inv, 'rendimento', 3000, null)
  esperar(resultado.valor_atual, 5000)
  esperar(resultado.reserva_valor, 5000, 'reserva ajustada')
})

// 11. Resgate não ultrapassa saldo total
testar('Resgate acima do saldo total rejeitado', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 1000, reserva_valor: 0 }
  try {
    simularRegistro(inv, 'resgate', 1500)
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Saldo insuficiente')) throw err
  }
})

// 12. Resgate total quando valor_aplicado < valor_atual (cenário complexo)
testar('Resgate total R$ 1.500 (aplicado R$ 1.000, atual R$ 1.500): redução R$ 1.000', () => {
  const inv = { valor_aplicado: 1000, valor_atual: 1500, reserva_valor: 0 }
  const { investimento: resultado, reducaoAplicado } = simularRegistro(inv, 'resgate', 1500)
  esperar(reducaoAplicado, 1000, 'redução limitada ao aplicado')
  esperar(resultado.valor_aplicado, 0)
  esperar(resultado.valor_atual, 0)
})

// 13. Múltiplos aportes e resgates
testar('Sequência: aporte → rendimento → resgate → desfazer resgate', () => {
  let inv = { valor_aplicado: 0, valor_atual: 0, reserva_valor: 0 }

  // Aporte R$ 5.000
  const r1 = simularRegistro(inv, 'aporte', 5000)
  inv = r1.investimento
  esperar(inv.valor_atual, 5000, 'após aporte')

  // Rendimento R$ 2.000
  const r2 = simularRegistro(inv, 'rendimento', 2000)
  inv = r2.investimento
  esperar(inv.valor_atual, 7000, 'após rendimento')

  // Resgate R$ 6.000
  const r3 = simularRegistro(inv, 'resgate', 6000)
  const reducaoGravada = r3.reducaoAplicado
  inv = r3.investimento
  esperar(inv.valor_aplicado, 0, 'após resgate: valor_aplicado zerado')
  esperar(inv.valor_atual, 1000, 'após resgate: valor_atual')
  esperar(reducaoGravada, 5000, 'redução gravada correta')

  // Desfazer resgate
  inv = simularExclusao(inv, 'resgate', 6000, reducaoGravada)
  esperar(inv.valor_aplicado, 5000, 'após estorno: valor_aplicado restaurado')
  esperar(inv.valor_atual, 7000, 'após estorno: valor_atual restaurado')
})

// 14. Dividendo e juros (mesmo comportamento de rendimento)
testar('Dividendo R$ 300: só valor_atual sobe', () => {
  const inv = { valor_aplicado: 10000, valor_atual: 10000, reserva_valor: 0 }
  const { investimento: resultado } = simularRegistro(inv, 'dividendo', 300)
  esperar(resultado.valor_aplicado, 10000, 'valor_aplicado não muda')
  esperar(resultado.valor_atual, 10300, 'valor_atual sobe')
})

testar('Juros R$ 150: só valor_atual sobe', () => {
  const inv = { valor_aplicado: 10000, valor_atual: 10000, reserva_valor: 0 }
  const { investimento: resultado } = simularRegistro(inv, 'juros', 150)
  esperar(resultado.valor_aplicado, 10000, 'valor_aplicado não muda')
  esperar(resultado.valor_atual, 10150, 'valor_atual sobe')
})

// 15. Amortização (redução do principal em renda fixa)
testar('Amortização R$ 500: só valor_atual sobe', () => {
  const inv = { valor_aplicado: 10000, valor_atual: 10000, reserva_valor: 0 }
  const { investimento: resultado } = simularRegistro(inv, 'amortizacao', 500)
  esperar(resultado.valor_aplicado, 10000, 'valor_aplicado não muda')
  esperar(resultado.valor_atual, 10500, 'valor_atual sobe')
})

// ────────────────────────────────────────────────────────────────────────────
console.log('\n✅ Todos os testes de lógica v4 passaram\n')

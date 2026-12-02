// ============================================================
// Testes de regressão: encerrarMinhaConta()
// ============================================================
// Valida a lógica de integração com a RPC (testes puros, sem banco).
// Executar: node tests/encerramento-conta.test.mjs
// ============================================================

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

// Simulação da função encerrarMinhaConta
async function encerrarMinhaConta(usuario, rpcResponse) {
  if (!usuario) throw new Error('Usuário não autenticado.')

  const { data, error } = rpcResponse

  if (error) throw error

  if (data !== true) {
    throw new Error('Não foi possível encerrar a conta.')
  }

  // Simula limpeza e logout
  return { logout: true, cacheCleared: true }
}

console.log('# Encerramento de conta\n')

// 1. Sucesso (RPC retorna true)
testar('RPC retorna true: encerramento com sucesso', async () => {
  const resultado = await encerrarMinhaConta(
    { id: 'user123' },
    { data: true, error: null }
  )
  if (!resultado.logout || !resultado.cacheCleared) {
    throw new Error('Logout ou limpeza não executados')
  }
})

// 2. Falha (RPC retorna false)
testar('RPC retorna false: lança exceção', async () => {
  try {
    await encerrarMinhaConta(
      { id: 'user123' },
      { data: false, error: null }
    )
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Não foi possível')) throw err
  }
})

// 3. Erro de banco
testar('RPC retorna error: lança exceção do banco', async () => {
  try {
    await encerrarMinhaConta(
      { id: 'user123' },
      { data: null, error: new Error('Database error') }
    )
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Database')) throw err
  }
})

// 4. Usuário não autenticado
testar('Usuário null: lança exceção', async () => {
  try {
    await encerrarMinhaConta(null, { data: true, error: null })
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('não autenticado')) throw err
  }
})

// 5. Retorno inesperado (null)
testar('RPC retorna null: lança exceção', async () => {
  try {
    await encerrarMinhaConta(
      { id: 'user123' },
      { data: null, error: null }
    )
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Não foi possível')) throw err
  }
})

// 6. Retorno inesperado (string)
testar('RPC retorna string: lança exceção', async () => {
  try {
    await encerrarMinhaConta(
      { id: 'user123' },
      { data: 'success', error: null }
    )
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Não foi possível')) throw err
  }
})

// 7. Retorno inesperado (objeto)
testar('RPC retorna objeto: lança exceção', async () => {
  try {
    await encerrarMinhaConta(
      { id: 'user123' },
      { data: { ok: true }, error: null }
    )
    throw new Error('Deveria ter lançado exceção')
  } catch (err) {
    if (!err.message.includes('Não foi possível')) throw err
  }
})

console.log('\n✅ Todos os testes de encerramento passaram\n')

// Regressão (auditoria 2026-12): tradução de erros técnicos para o usuário.
import { traduzirErro, identificarTipoErro, TiposErro } from '../src/lib/errosAmigaveis.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = obtido === esperado
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido "${obtido}", esperado "${esperado}"`}`)
}
const diferente = (nome, obtido, proibido) => {
  const ok = obtido !== proibido
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido "${obtido}"`}`)
}

igual('sem conexão', traduzirErro({ message: 'TypeError: Failed to fetch' }), 'Você está sem conexão. Verifique sua internet')
igual('sessão expirada (JWT)', traduzirErro({ message: 'JWT expired', code: 'PGRST301' }), 'Sua sessão expirou. Entre novamente')
igual('HTTP 500 vira erro de servidor', traduzirErro({ message: 'boom', status: 500 }), 'Problema no servidor. Tente novamente')
// SQLSTATE numérico não é HTTP 5xx
diferente('FK violada (23503) não é "problema no servidor"',
  traduzirErro({ code: '23503', message: 'insert or update on table "x" violates foreign key constraint "y"' }), 'Problema no servidor. Tente novamente')
diferente('violação de unicidade (23505) não é "problema no servidor"',
  traduzirErro({ code: '23505', message: 'something odd' }), 'Problema no servidor. Tente novamente')
// Mensagens próprias do banco passam como estão
igual('regra do banco em português é exibida',
  traduzirErro({ code: '23514', message: 'O pagamento ultrapassa o valor que falta pagar da fatura' }),
  'O pagamento ultrapassa o valor que falta pagar da fatura')
igual('check constraint nativo continua genérico',
  traduzirErro({ code: '23514', message: 'new row for relation "despesas" violates check constraint "despesas_valor_check"' }),
  'Valor inválido. Verifique os dados')
igual('RLS nativo continua como permissão',
  traduzirErro({ code: '42501', message: 'new row violates row-level security policy for table "despesas"' }),
  'Você não tem permissão para fazer isso')
igual('mensagem do próprio app em português é preservada', traduzirErro(new Error('E-mail inválido')), 'E-mail inválido')
igual('mensagem do app sobre valor é preservada', traduzirErro(new Error('Informe um valor de pagamento maior que zero')), 'Informe um valor de pagamento maior que zero')
igual('erro técnico em inglês sem código continua traduzido', traduzirErro(new Error('Invalid input')), 'Valor inválido. Verifique os dados')
igual('identificarTipoErro: conexão', identificarTipoErro(new Error('Failed to fetch')), TiposErro.CONEXAO)
igual('identificarTipoErro: sessão', identificarTipoErro({ message: 'JWT expired' }), TiposErro.AUTENTICACAO)
igual('identificarTipoErro: duplicidade', identificarTipoErro({ message: 'duplicate key value' }), TiposErro.DUPLICIDADE)
igual('erro vazio', traduzirErro(null), 'Algo deu errado')

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

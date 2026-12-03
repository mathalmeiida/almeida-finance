// Valor da notificação da manhã, calculado NO MOMENTO DO ENVIO com os dados
// atuais do banco e o MESMO motor da Home (cópia sincronizada de src/lib).
// Os dados vêm de af_push_dados_financeiros (só service_role, só o usuário
// pedido). Sem saldo configurado ou com qualquer falha: devolve null e a
// mensagem sai sem valor (nunca um número incorreto ou de outro dia).
import { calcularDisponivelHoje } from '../_shared/financeiro/motorFinanceiro.js'

const PAGINA = 1000

// Lê todas as linhas de um usuário em uma tabela (paginado). Usado pela
// validação no DEV com a sessão do próprio usuário (mesmo caminho da Home).
export async function lerTudo(db, tabela, uid) {
  const linhas = []
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await db.from(tabela).select('*').eq('usuario_id', uid).order('id', { ascending: true }).range(de, de + PAGINA - 1)
    if (error) throw error
    linhas.push(...(data || []))
    if (!data || data.length < PAGINA) return linhas
  }
}

export function estadoDoValor({ disponivelHoje, previsaoFimMes }) {
  if (Number(previsaoFimMes) < 0) return 'negativo'
  return Math.round(Math.max(0, Number(disponivelHoje) || 0) * 100) > 0 ? 'positivo' : 'zerado'
}

export async function limiteDaManha(db, uid, instante = new Date()) {
  try {
    const { data, error } = await db.rpc('af_push_dados_financeiros', { p_usuario: uid })
    const perfil = data?.perfil
    if (error || !perfil || perfil.saldo_base == null) return null
    const lista = k => (Array.isArray(data[k]) ? data[k] : [])
    const r = calcularDisponivelHoje({
      receitas: lista('receitas'), despesas: lista('despesas'), parcelamentos: lista('parcelamentos'),
      cartoes: lista('cartoes'), comprasCartao: lista('comprasCartao'), faturasInformadas: lista('faturasInformadas'),
      perfil, instante,
    })
    if (!r.saldoConfigurado || !Number.isFinite(r.disponivelHoje)) return null
    return { limiteCentavos: Math.max(0, Math.round(r.disponivelHoje * 100)), estado: estadoDoValor(r), dia: r.hoje }
  } catch {
    return null
  }
}

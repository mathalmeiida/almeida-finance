// Valor da notificação da manhã, calculado NO MOMENTO DO ENVIO com os dados
// atuais do banco e o MESMO motor da Home (cópia sincronizada de src/lib).
// Sem saldo configurado ou com qualquer falha de leitura: devolve null e a
// mensagem sai sem valor (nunca um número incorreto ou de outro dia).
import { calcularDisponivelHoje } from '../_shared/financeiro/motorFinanceiro.js'

const TABELAS = { receitas: 'receitas', despesas: 'despesas', parcelamentos: 'parcelamentos', cartoes: 'cartoes', comprasCartao: 'compras_cartao', faturasInformadas: 'faturas_cartao' }
const CAMPOS_PERFIL = 'saldo_base,saldo_base_data,saldo_base_atualizado_em,reserva_percentual,modo_limite,limite_diario'
const PAGINA = 1000

// Lê todas as linhas do usuário (paginado; sem o teto padrão de 1.000 linhas).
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
    const { data: perfil, error } = await db.from('perfis').select(CAMPOS_PERFIL).eq('id', uid).maybeSingle()
    if (error || !perfil || perfil.saldo_base == null) return null
    const entradas = await Promise.all(Object.entries(TABELAS).map(async ([chave, tabela]) => [chave, await lerTudo(db, tabela, uid)]))
    const r = calcularDisponivelHoje({ ...Object.fromEntries(entradas), perfil, instante })
    if (!r.saldoConfigurado || !Number.isFinite(r.disponivelHoje)) return null
    return { limiteCentavos: Math.max(0, Math.round(r.disponivelHoje * 100)), estado: estadoDoValor(r), dia: r.hoje }
  } catch {
    return null
  }
}

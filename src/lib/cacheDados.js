// Ponte entre os hooks de dados e o queryCache: resolve o ambiente (produção/dev)
// uma vez e padroniza a invalidação após escritas.
import { ambienteSupabase } from './dominio.js'
import { invalidarRecursos } from './queryCache.js'

export const AMBIENTE_CACHE = ambienteSupabase(import.meta.env?.VITE_SUPABASE_URL)

// Recursos de cache usados pelos hooks financeiros.
export const RECURSOS = {
  receitas: ['receitas', 'receitas-recorrentes'],
  despesas: ['despesas', 'despesas-recorrentes'],
  cartoes: ['cartoes'],
  investimentos: ['investimentos', 'investimentos-movimentacoes'],
  beneficios: ['beneficios', 'beneficios-movimentacoes'],
}

// Invalida os grupos informados (ex.: 'receitas', 'despesas') para o usuário.
export function invalidarDados(idUsuario, ...grupos) {
  if (!idUsuario) return
  const recursos = grupos.flatMap(g => RECURSOS[g] || [g])
  invalidarRecursos(AMBIENTE_CACHE, idUsuario, recursos)
}

// Mapeia o nome de tabela do banco para os grupos de cache afetados.
export function invalidarPorTabela(idUsuario, tabela) {
  const mapa = {
    receitas: ['receitas'],
    despesas: ['despesas'],
    cartoes: ['cartoes'],
    investimentos: ['investimentos'],
    investimentos_movimentacoes: ['investimentos'],
    beneficios: ['beneficios'],
    beneficios_movimentacoes: ['beneficios'],
  }
  if (mapa[tabela]) invalidarDados(idUsuario, ...mapa[tabela])
}

import { supabase } from './supabase'
import { agruparHorarios, diaISO } from './consultoria'

// Horários livres calculados no banco (af_cons_horarios_livres): considera a
// disponibilidade do consultor, bloqueios, agendamentos de todos os clientes e
// antecedência mínima de 2 horas, sem expor quem agendou.
export async function buscarHorariosLivres({ dias = 45, duracao = 60 } = {}) {
  const { data, error } = await supabase.rpc('af_cons_horarios_livres', {
    p_inicio: diaISO(0),
    p_fim: diaISO(Math.min(Math.max(dias, 1), 62)),
    p_duracao: duracao,
  })
  if (error) throw error
  return agruparHorarios(data || [])
}

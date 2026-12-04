import { supabase } from './supabase'

/**
 * Calcula horários disponíveis considerando:
 * - Configuração de disponibilidade (dias/horários)
 * - Bloqueios (períodos indisponíveis)
 * - Agendamentos existentes
 */

/**
 * Busca horários disponíveis para uma data específica
 */
export async function buscarHorariosDisponiveis(data, duracaoMinutos = 60) {
  if (!data) return []

  try {
    const dataObj = new Date(data + 'T12:00:00')
    const diaSemana = dataObj.getDay()

    // 1. Busca configuração de disponibilidade para este dia
    const { data: disponibilidades } = await supabase
      .from('consultoria_disponibilidade')
      .select('*')
      .eq('dia_semana', diaSemana)
      .eq('ativo', true)

    if (!disponibilidades || disponibilidades.length === 0) {
      return [] // Nenhuma disponibilidade configurada para este dia
    }

    // 2. Busca bloqueios que afetam esta data
    const { data: bloqueios } = await supabase
      .from('consultoria_bloqueios')
      .select('*')
      .lte('data_inicio', data)
      .gte('data_fim', data)

    // 3. Busca agendamentos existentes nesta data (não cancelados/reagendados)
    const { data: agendamentos } = await supabase
      .from('agendamentos')
      .select('horario, duracao_minutos')
      .eq('data', data)
      .not('status', 'in', '(cancelado,reagendado)')

    // 4. Gera slots disponíveis
    const slots = []

    for (const disp of disponibilidades) {
      const horaInicio = converterHoraParaMinutos(disp.hora_inicio)
      const horaFim = converterHoraParaMinutos(disp.hora_fim)

      // Gera slots de acordo com a duração
      for (let minutos = horaInicio; minutos + duracaoMinutos <= horaFim; minutos += duracaoMinutos) {
        const horario = formatarMinutosParaHora(minutos)
        
        // Verifica se está bloqueado
        const estaBloqueado = bloqueios?.some(b => {
          if (b.hora_inicio && b.hora_fim) {
            const bloqInicio = converterHoraParaMinutos(b.hora_inicio)
            const bloqFim = converterHoraParaMinutos(b.hora_fim)
            return minutos >= bloqInicio && minutos < bloqFim
          }
          return true // Bloqueio de dia inteiro
        })

        if (estaBloqueado) continue

        // Verifica conflito com agendamentos existentes
        const temConflito = agendamentos?.some(a => {
          const agendInicio = converterHoraParaMinutos(a.horario)
          const agendFim = agendInicio + (a.duracao_minutos || 60)
          const slotFim = minutos + duracaoMinutos

          return (
            (minutos >= agendInicio && minutos < agendFim) ||
            (slotFim > agendInicio && slotFim <= agendFim) ||
            (minutos <= agendInicio && slotFim >= agendFim)
          )
        })

        if (!temConflito) {
          slots.push({
            value: horario + ':00',
            label: formatarHoraAmigavel(horario),
            minutos,
          })
        }
      }
    }

    return slots.sort((a, b) => a.minutos - b.minutos)
  } catch (error) {
    console.error('[Disponibilidade] Erro ao buscar horários:', error)
    return []
  }
}

/**
 * Busca datas disponíveis nos próximos N dias
 */
export async function buscarDatasDisponiveis(diasFuturos = 60) {
  try {
    // Busca dias da semana configurados
    const { data: disponibilidades } = await supabase
      .from('consultoria_disponibilidade')
      .select('dia_semana')
      .eq('ativo', true)

    if (!disponibilidades || disponibilidades.length === 0) {
      return [] // Nenhuma disponibilidade configurada
    }

    const diasDisponiveis = new Set(disponibilidades.map(d => d.dia_semana))

    // Busca bloqueios futuros
    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)
    const { data: bloqueios } = await supabase
      .from('consultoria_bloqueios')
      .select('*')
      .gte('data_fim', hoje.toISOString().split('T')[0])

    // Gera lista de datas
    const datas = []
    
    for (let i = 1; i <= diasFuturos; i++) {
      const data = new Date(hoje)
      data.setDate(hoje.getDate() + i)
      
      const diaSemana = data.getDay()
      const dataISO = data.toISOString().split('T')[0]

      // Verifica se dia da semana está configurado
      if (!diasDisponiveis.has(diaSemana)) continue

      // Verifica se está bloqueado (dia inteiro)
      const estaBloqueado = bloqueios?.some(b => {
        return dataISO >= b.data_inicio && dataISO <= b.data_fim &&
               (!b.hora_inicio || !b.hora_fim) // Bloqueio de dia inteiro
      })

      if (!estaBloqueado) {
        datas.push({
          iso: dataISO,
          label: formatarDataCompleta(data),
          diaSemana: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][diaSemana],
          obj: data,
        })
      }
    }

    return datas
  } catch (error) {
    console.error('[Disponibilidade] Erro ao buscar datas:', error)
    return []
  }
}

// Helpers
function converterHoraParaMinutos(hora) {
  if (!hora) return 0
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

function formatarMinutosParaHora(minutos) {
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`
}

function formatarHoraAmigavel(hora) {
  const [h, m] = hora.split(':')
  return `${h}:${m}`
}

function formatarDataCompleta(data) {
  const dia = data.getDate().toString().padStart(2, '0')
  const mes = (data.getMonth() + 1).toString().padStart(2, '0')
  return `${dia}/${mes}`
}

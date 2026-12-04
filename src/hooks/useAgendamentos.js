import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { traduzirErro } from '../lib/errosAmigaveis'
import { notificarCliente, agendarLembretes, cancelarLembretes } from '../lib/notificacoesAgendamento'

/**
 * Hook para gerenciar agendamentos de consultoria
 * - Cliente: vê apenas seus próprios agendamentos
 * - Admin: vê todos os agendamentos
 */
export function useAgendamentos() {
  const { usuario, ehAdmin } = useAuth()
  const [agendamentos, setAgendamentos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const buscar = useCallback(async () => {
    if (!usuario) return
    
    setCarregando(true)
    setErro(null)

    try {
      let query = supabase
        .from('agendamentos')
        .select('*')
        .order('data', { ascending: true })
        .order('horario', { ascending: true })

      // RLS cuida do filtro, mas podemos otimizar a query
      if (!ehAdmin) {
        query = query.eq('cliente_id', usuario.id)
      }

      const { data, error } = await query

      if (error) throw error
      setAgendamentos(data || [])
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setCarregando(false)
    }
  }, [usuario, ehAdmin])

  useEffect(() => {
    if (usuario) buscar()
  }, [usuario?.id, ehAdmin, buscar])

  /**
   * Cria um novo agendamento
   */
  async function criarAgendamento(dados) {
    const payload = {
      ...dados,
      cliente_id: dados.cliente_id || usuario.id,
      status: dados.status || 'pendente',
      duracao_minutos: dados.duracao_minutos || 60,
    }

    const { data, error } = await supabase
      .from('agendamentos')
      .insert([payload])
      .select()
      .single()

    if (error) throw error
    
    setAgendamentos(prev => [...prev, data].sort(ordenarPorDataHorario))
    return data
  }

  /**
   * Atualiza um agendamento existente
   */
  async function atualizarAgendamento(id, dados) {
    const { data, error } = await supabase
      .from('agendamentos')
      .update(dados)
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    
    setAgendamentos(prev => prev.map(a => a.id === id ? data : a).sort(ordenarPorDataHorario))
    return data
  }

  /**
   * Cancela um agendamento
   */
  async function cancelarAgendamento(id, motivo) {
    const agendamento = agendamentos.find(a => a.id === id)
    
    const result = await atualizarAgendamento(id, {
      status: 'cancelado',
      motivo_cancelamento: motivo,
    })

    // Cancela lembretes pendentes e notifica
    await cancelarLembretes(id)
    
    if (agendamento?.cliente_id) {
      await notificarCliente({
        clienteId: agendamento.cliente_id,
        tipo: 'cancelamento',
        agendamento: { ...agendamento, motivo_cancelamento: motivo },
      })
    }

    return result
  }

  /**
   * Reagenda um agendamento (cria novo e marca o antigo como reagendado)
   */
  async function reagendarAgendamento(idOriginal, novosDados) {
    const original = agendamentos.find(a => a.id === idOriginal)
    
    // Cria novo agendamento
    const novoAgendamento = await criarAgendamento({
      ...novosDados,
      reagendado_de: idOriginal,
    })

    // Marca o original como reagendado
    await atualizarAgendamento(idOriginal, {
      status: 'reagendado',
    })

    // Cancela lembretes do original e cria novos
    await cancelarLembretes(idOriginal)
    
    if (original?.cliente_id) {
      await notificarCliente({
        clienteId: original.cliente_id,
        tipo: 'reagendamento',
        agendamento: novoAgendamento,
      })
    }

    return novoAgendamento
  }

  /**
   * Confirma um agendamento (admin)
   */
  async function confirmarAgendamento(id) {
    const result = await atualizarAgendamento(id, {
      status: 'confirmado',
      confirmado: true,
    })

    // Envia notificação de confirmação e agenda lembretes
    if (result?.cliente_id) {
      await notificarCliente({
        clienteId: result.cliente_id,
        tipo: 'confirmacao',
        agendamento: result,
      })
      await agendarLembretes(result)
    }

    return result
  }

  /**
   * Inicia uma consultoria
   */
  async function iniciarConsultoria(id) {
    const agendamento = agendamentos.find(a => a.id === id)
    
    const result = await atualizarAgendamento(id, {
      status: 'em_andamento',
      iniciado_em: new Date().toISOString(),
    })

    // Notifica que consultoria está disponível
    if (agendamento?.cliente_id) {
      await notificarCliente({
        clienteId: agendamento.cliente_id,
        tipo: 'disponivel',
        agendamento: result,
      })
    }

    return result
  }

  /**
   * Finaliza uma consultoria
   */
  async function finalizarConsultoria(id) {
    return atualizarAgendamento(id, {
      status: 'concluido',
      finalizado_em: new Date().toISOString(),
    })
  }

  /**
   * Remove um agendamento (admin apenas)
   */
  async function removerAgendamento(id) {
    const { error } = await supabase
      .from('agendamentos')
      .delete()
      .eq('id', id)

    if (error) throw error
    
    setAgendamentos(prev => prev.filter(a => a.id !== id))
  }

  return {
    agendamentos,
    carregando,
    erro,
    criarAgendamento,
    atualizarAgendamento,
    cancelarAgendamento,
    reagendarAgendamento,
    confirmarAgendamento,
    iniciarConsultoria,
    finalizarConsultoria,
    removerAgendamento,
    recarregar: buscar,
  }
}

/**
 * Hook para gerenciar disponibilidade de horários (admin)
 */
export function useDisponibilidade() {
  const { ehAdmin } = useAuth()
  const [disponibilidade, setDisponibilidade] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const buscar = useCallback(async () => {
    if (!ehAdmin) {
      setDisponibilidade([])
      setCarregando(false)
      return
    }

    setCarregando(true)
    setErro(null)

    try {
      const { data, error } = await supabase
        .from('consultoria_disponibilidade')
        .select('*')
        .order('dia_semana', { ascending: true })
        .order('hora_inicio', { ascending: true })

      if (error) throw error
      setDisponibilidade(data || [])
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setCarregando(false)
    }
  }, [ehAdmin])

  useEffect(() => {
    buscar()
  }, [buscar])

  async function criarDisponibilidade(dados) {
    const { data, error } = await supabase
      .from('consultoria_disponibilidade')
      .insert([dados])
      .select()
      .single()

    if (error) throw error
    
    setDisponibilidade(prev => [...prev, data])
    return data
  }

  async function atualizarDisponibilidade(id, dados) {
    const { data, error } = await supabase
      .from('consultoria_disponibilidade')
      .update(dados)
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    
    setDisponibilidade(prev => prev.map(d => d.id === id ? data : d))
    return data
  }

  async function removerDisponibilidade(id) {
    const { error } = await supabase
      .from('consultoria_disponibilidade')
      .delete()
      .eq('id', id)

    if (error) throw error
    
    setDisponibilidade(prev => prev.filter(d => d.id !== id))
  }

  return {
    disponibilidade,
    carregando,
    erro,
    criarDisponibilidade,
    atualizarDisponibilidade,
    removerDisponibilidade,
    recarregar: buscar,
  }
}

/**
 * Hook para gerenciar bloqueios de agenda (admin)
 */
export function useBloqueios() {
  const { ehAdmin } = useAuth()
  const [bloqueios, setBloqueios] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const buscar = useCallback(async () => {
    if (!ehAdmin) {
      setBloqueios([])
      setCarregando(false)
      return
    }

    setCarregando(true)
    setErro(null)

    try {
      const { data, error } = await supabase
        .from('consultoria_bloqueios')
        .select('*')
        .order('data_inicio', { ascending: true })

      if (error) throw error
      setBloqueios(data || [])
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setCarregando(false)
    }
  }, [ehAdmin])

  useEffect(() => {
    buscar()
  }, [buscar])

  async function criarBloqueio(dados) {
    const { data, error } = await supabase
      .from('consultoria_bloqueios')
      .insert([dados])
      .select()
      .single()

    if (error) throw error
    
    setBloqueios(prev => [...prev, data])
    return data
  }

  async function atualizarBloqueio(id, dados) {
    const { data, error } = await supabase
      .from('consultoria_bloqueios')
      .update(dados)
      .eq('id', id)
      .select()
      .single()

    if (error) throw error
    
    setBloqueios(prev => prev.map(b => b.id === id ? data : b))
    return data
  }

  async function removerBloqueio(id) {
    const { error } = await supabase
      .from('consultoria_bloqueios')
      .delete()
      .eq('id', id)

    if (error) throw error
    
    setBloqueios(prev => prev.filter(b => b.id !== id))
  }

  return {
    bloqueios,
    carregando,
    erro,
    criarBloqueio,
    atualizarBloqueio,
    removerBloqueio,
    recarregar: buscar,
  }
}

// Helpers
function ordenarPorDataHorario(a, b) {
  if (a.data !== b.data) return a.data < b.data ? -1 : 1
  if (a.horario !== b.horario) return a.horario < b.horario ? -1 : 1
  return 0
}

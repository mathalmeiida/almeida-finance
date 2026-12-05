import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { traduzirErro } from '../lib/errosAmigaveis'

const CAMPOS = 'id, cliente_id, interesse_id, nome, whatsapp, data, horario, duracao_minutos, objetivo, observacoes, status, motivo_cancelamento, cancelado_por, reagendado_de, sala_video_url, confirmado_em, iniciado_em, finalizado_em, resumo_cliente, proximos_passos, criado_em, atualizado_em'

function ordenar(a, b) {
  if (a.data !== b.data) return a.data < b.data ? -1 : 1
  return String(a.horario) < String(b.horario) ? -1 : String(a.horario) > String(b.horario) ? 1 : 0
}

/**
 * Agendamentos da consultoria.
 *  - Cliente (padrão): os próprios. No modo consultoria, os do cliente visualizado.
 *  - Consultor ({ todos: true }): a agenda inteira (RLS: só admin enxerga tudo).
 * Agendar, cancelar e reagendar do cliente passam pelas funções do banco
 * (validam dono, prazo e horário livre). O consultor altera direto (policy admin).
 * Atualiza ao voltar para a aba e a cada minuto (a sala pode abrir a qualquer momento).
 */
export function useAgendamentos({ todos = false } = {}) {
  const { usuario, ehAdmin, idEfetivo } = useAuth()
  const [agendamentos, setAgendamentos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)
  const req = useRef(0)
  const verTudo = todos && ehAdmin

  const buscar = useCallback(async ({ silencioso = false } = {}) => {
    if (!usuario) return
    const meu = ++req.current
    if (!silencioso) setCarregando(true)
    setErro(null)
    try {
      let q = supabase.from('agendamentos').select(CAMPOS).order('data', { ascending: true }).order('horario', { ascending: true })
      if (!verTudo) q = q.eq('cliente_id', idEfetivo)
      const { data, error } = await q
      if (error) throw error
      if (meu === req.current) setAgendamentos(data || [])
    } catch (err) {
      if (meu === req.current) setErro(traduzirErro(err))
    } finally {
      if (meu === req.current) setCarregando(false)
    }
  }, [usuario, verTudo, idEfetivo])

  useEffect(() => { buscar() }, [buscar])

  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') buscar({ silencioso: true }) }
    document.addEventListener('visibilitychange', aoVoltar)
    const t = setInterval(() => { if (document.visibilityState === 'visible') buscar({ silencioso: true }) }, 60000)
    return () => { document.removeEventListener('visibilitychange', aoVoltar); clearInterval(t) }
  }, [buscar])

  function substituir(linha) {
    setAgendamentos(prev => (prev.some(a => a.id === linha.id) ? prev.map(a => (a.id === linha.id ? linha : a)) : [...prev, linha]).sort(ordenar))
    return linha
  }

  async function atualizarComoConsultor(id, dados) {
    const { data, error } = await supabase.from('agendamentos').update(dados).eq('id', id).select(CAMPOS).single()
    if (error) throw error
    return substituir(data)
  }

  // ── Cliente ──────────────────────────────────────────────────────────────
  async function agendar({ objetivo, data, horario, observacoes }) {
    const { error } = await supabase.rpc('af_cons_agendar', {
      p_objetivo: objetivo, p_data: data, p_horario: horario, p_observacoes: observacoes || null,
    })
    if (error) throw error
    await buscar({ silencioso: true })
  }

  async function cancelar(id, motivo) {
    if (ehAdmin && verTudo) {
      return atualizarComoConsultor(id, { status: 'cancelado', cancelado_por: 'consultor', motivo_cancelamento: String(motivo || '').trim() || null })
    }
    const { error } = await supabase.rpc('af_cons_cancelar', { p_id: id, p_motivo: motivo })
    if (error) throw error
    await buscar({ silencioso: true })
  }

  async function reagendar(id, data, horario) {
    const { error } = await supabase.rpc('af_cons_reagendar', { p_id: id, p_data: data, p_horario: horario })
    if (error) throw error
    await buscar({ silencioso: true })
  }

  // ── Consultor ────────────────────────────────────────────────────────────
  const confirmar = id => atualizarComoConsultor(id, { status: 'confirmado', confirmado_em: new Date().toISOString() })
  const iniciar = id => atualizarComoConsultor(id, { status: 'em_andamento', iniciado_em: new Date().toISOString() })
  const concluir = (id, { resumo, proximos }) => atualizarComoConsultor(id, {
    status: 'concluido', finalizado_em: new Date().toISOString(),
    resumo_cliente: String(resumo || '').trim() || null, proximos_passos: String(proximos || '').trim() || null,
  })
  const registrarResumo = (id, { resumo, proximos }) => atualizarComoConsultor(id, {
    resumo_cliente: String(resumo || '').trim() || null, proximos_passos: String(proximos || '').trim() || null,
  })

  async function criarComoConsultor({ cliente_id, interesse_id, nome, whatsapp, data, horario, objetivo, observacoes, duracao_minutos = 60 }) {
    const { data: linha, error } = await supabase.from('agendamentos').insert([{
      cliente_id: cliente_id || null, interesse_id: interesse_id || null, nome, whatsapp: whatsapp || null,
      data, horario, objetivo: objetivo || null, observacoes: observacoes || null, duracao_minutos,
      status: 'confirmado', confirmado_em: new Date().toISOString(),
    }]).select(CAMPOS).single()
    if (error) throw error
    if (interesse_id) await supabase.from('consultoria_interesses').update({ status: 'agendado' }).eq('id', interesse_id)
    return substituir(linha)
  }

  return {
    agendamentos, carregando, erro, recarregar: buscar,
    agendar, cancelar, reagendar,
    confirmar, iniciar, concluir, registrarResumo, criarComoConsultor,
  }
}

function useTabelaAdmin(tabela, ordem) {
  const { ehAdmin } = useAuth()
  const [itens, setItens] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const buscar = useCallback(async () => {
    if (!ehAdmin) { setItens([]); setCarregando(false); return }
    setCarregando(true); setErro(null)
    try {
      let q = supabase.from(tabela).select('*')
      for (const c of ordem) q = q.order(c, { ascending: true })
      const { data, error } = await q
      if (error) throw error
      setItens(data || [])
    } catch (err) { setErro(traduzirErro(err)) } finally { setCarregando(false) }
  }, [ehAdmin, tabela]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { buscar() }, [buscar])

  async function criar(dados) {
    const { data, error } = await supabase.from(tabela).insert([dados]).select().single()
    if (error) throw error
    setItens(prev => [...prev, data])
    return data
  }
  async function atualizar(id, dados) {
    const { data, error } = await supabase.from(tabela).update(dados).eq('id', id).select().single()
    if (error) throw error
    setItens(prev => prev.map(i => (i.id === id ? data : i)))
    return data
  }
  async function remover(id) {
    const { error } = await supabase.from(tabela).delete().eq('id', id)
    if (error) throw error
    setItens(prev => prev.filter(i => i.id !== id))
  }
  return { itens, carregando, erro, criar, atualizar, remover, recarregar: buscar }
}

/** Horários de atendimento do consultor (somente admin). */
export function useDisponibilidade() {
  const t = useTabelaAdmin('consultoria_disponibilidade', ['dia_semana', 'hora_inicio'])
  return { disponibilidade: t.itens, carregando: t.carregando, erro: t.erro, criarDisponibilidade: t.criar, atualizarDisponibilidade: t.atualizar, removerDisponibilidade: t.remover, recarregar: t.recarregar }
}

/** Períodos bloqueados na agenda (somente admin). */
export function useBloqueios() {
  const t = useTabelaAdmin('consultoria_bloqueios', ['data_inicio'])
  return { bloqueios: t.itens, carregando: t.carregando, erro: t.erro, criarBloqueio: t.criar, atualizarBloqueio: t.atualizar, removerBloqueio: t.remover, recarregar: t.recarregar }
}

/** Notas internas do consultor sobre um cliente (somente admin). */
export function useNotasConsultoria(clienteId) {
  const { ehAdmin } = useAuth()
  const [notas, setNotas] = useState([])
  const [carregando, setCarregando] = useState(false)
  const buscar = useCallback(async () => {
    if (!ehAdmin || !clienteId) { setNotas([]); return }
    setCarregando(true)
    try {
      const { data, error } = await supabase.from('consultoria_notas').select('id, agendamento_id, texto, criado_em')
        .eq('cliente_id', clienteId).order('criado_em', { ascending: false }).limit(50)
      if (error) throw error
      setNotas(data || [])
    } catch { setNotas([]) } finally { setCarregando(false) }
  }, [ehAdmin, clienteId])
  useEffect(() => { buscar() }, [buscar])
  async function adicionar(texto, agendamentoId = null) {
    const { data, error } = await supabase.from('consultoria_notas')
      .insert([{ cliente_id: clienteId, agendamento_id: agendamentoId, texto: String(texto).trim() }])
      .select('id, agendamento_id, texto, criado_em').single()
    if (error) throw error
    setNotas(prev => [data, ...prev])
  }
  return { notas, carregando, adicionar, recarregar: buscar }
}

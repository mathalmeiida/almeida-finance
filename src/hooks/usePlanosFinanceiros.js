import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { traduzirErro } from '../lib/errosAmigaveis'
import { TIPOS_OBJETIVO } from '../lib/progressoPlano'

export { TIPOS_OBJETIVO }

const CAMPOS_PLANO = 'id, cliente_id, agendamento_id, titulo, descricao, diagnostico, status, data_inicio, data_fim, criado_em, publicado_em, concluido_em, atualizado_em'
const CAMPOS_OBJ = 'id, plano_id, ordem, titulo, orientacao, tipo, vinculo_id, valor_alvo, prazo, prioridade, concluido_em, observacoes_cliente, atualizado_em'
const ordenarObjetivos = p => ({ ...p, plano_objetivos: [...(p.plano_objetivos || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)) })

/**
 * Planos financeiros do cliente (o do usuário ou, no modo consultoria, o do
 * cliente visualizado). A RLS só entrega ao cliente planos publicados.
 */
export function usePlanosFinanceiros(clienteId) {
  const { idEfetivo } = useAuth()
  const alvo = clienteId || idEfetivo
  const [planos, setPlanos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const carregarPlanos = useCallback(async () => {
    if (!alvo) { setPlanos([]); setCarregando(false); return }
    setCarregando(true); setErro(null)
    try {
      const { data, error } = await supabase.from('planos_financeiros')
        .select(`${CAMPOS_PLANO}, plano_objetivos (${CAMPOS_OBJ})`)
        .eq('cliente_id', alvo)
        .neq('status', 'rascunho')
        .order('publicado_em', { ascending: false, nullsFirst: false })
      if (error) throw error
      setPlanos((data || []).map(ordenarObjetivos))
    } catch (err) {
      setErro(traduzirErro(err))
    } finally {
      setCarregando(false)
    }
  }, [alvo])

  useEffect(() => { carregarPlanos() }, [carregarPlanos])

  // Cliente conclui/reabre tarefa e registra observação (função do banco).
  async function atualizarObjetivo(objetivoId, { concluido = null, observacao = null } = {}) {
    const { error } = await supabase.rpc('af_cons_objetivo_atualizar', {
      p_id: objetivoId, p_concluido: concluido, p_observacao: observacao,
    })
    if (error) throw error
    await carregarPlanos()
  }

  const planoAtivo = planos.find(p => p.status === 'ativo') || null
  const anteriores = planos.filter(p => p.status !== 'ativo')
  return { planos, planoAtivo, anteriores, carregando, erro, carregarPlanos, atualizarObjetivo }
}

/** Gestão dos planos pelo consultor (somente admin; a RLS garante). */
export function useGestaoPlanos() {
  async function listar({ clienteId } = {}) {
    let q = supabase.from('planos_financeiros').select(`${CAMPOS_PLANO}, plano_objetivos (id, tipo, concluido_em)`).order('atualizado_em', { ascending: false })
    if (clienteId) q = q.eq('cliente_id', clienteId)
    const { data, error } = await q
    if (error) throw error
    return data || []
  }

  async function buscar(id) {
    const { data, error } = await supabase.from('planos_financeiros')
      .select(`${CAMPOS_PLANO}, plano_objetivos (${CAMPOS_OBJ})`).eq('id', id).single()
    if (error) throw error
    return ordenarObjetivos(data)
  }

  // Grava o plano e sincroniza os objetivos (insere novos, atualiza, remove os retirados).
  async function salvar(plano, objetivos) {
    const dados = {
      cliente_id: plano.cliente_id,
      agendamento_id: plano.agendamento_id || null,
      titulo: String(plano.titulo || '').trim(),
      descricao: String(plano.descricao || '').trim() || null,
      diagnostico: String(plano.diagnostico || '').trim() || null,
      data_inicio: plano.data_inicio || undefined,
      data_fim: plano.data_fim || null,
    }
    let id = plano.id
    if (id) {
      const { error } = await supabase.from('planos_financeiros').update(dados).eq('id', id)
      if (error) throw error
    } else {
      const { data, error } = await supabase.from('planos_financeiros').insert([{ ...dados, status: 'rascunho' }]).select('id').single()
      if (error) throw error
      id = data.id
    }

    const { data: atuais, error: e1 } = await supabase.from('plano_objetivos').select('id').eq('plano_id', id)
    if (e1) throw e1
    const manter = new Set(objetivos.filter(o => o.id).map(o => o.id))
    const remover = (atuais || []).map(o => o.id).filter(x => !manter.has(x))
    if (remover.length) {
      const { error } = await supabase.from('plano_objetivos').delete().in('id', remover)
      if (error) throw error
    }
    for (const [i, o] of objetivos.entries()) {
      const linha = {
        plano_id: id, ordem: i + 1, titulo: String(o.titulo || '').trim(), orientacao: String(o.orientacao || '').trim() || null,
        tipo: o.tipo, vinculo_id: o.vinculo_id || null,
        valor_alvo: o.valor_alvo === '' || o.valor_alvo == null ? null : Number(o.valor_alvo),
        prazo: o.prazo || null, prioridade: o.prioridade || 'media',
      }
      const { error } = o.id
        ? await supabase.from('plano_objetivos').update(linha).eq('id', o.id)
        : await supabase.from('plano_objetivos').insert([linha])
      if (error) throw error
    }
    return id
  }

  async function publicar(id) {
    const { error } = await supabase.rpc('af_cons_publicar_plano', { p_id: id })
    if (error) throw error
  }

  async function alterarStatus(id, status) {
    const extra = status === 'concluido' ? { concluido_em: new Date().toISOString() } : {}
    const { error } = await supabase.from('planos_financeiros').update({ status, ...extra }).eq('id', id)
    if (error) throw error
  }

  async function excluirRascunho(id) {
    const { error } = await supabase.from('planos_financeiros').delete().eq('id', id).eq('status', 'rascunho')
    if (error) throw error
  }

  return { listar, buscar, salvar, publicar, alterarStatus, excluirRascunho }
}

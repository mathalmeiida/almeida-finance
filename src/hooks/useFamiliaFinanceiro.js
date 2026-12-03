import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

// Financeiro compartilhado de um grupo do Almeida Família.
// Isolado por grupo no banco (RLS por integrante ativo); nunca lê nem grava
// as tabelas pessoais. Sem a migration 202612030001, devolve `pendente`.
const CAMPOS = 'id,group_id,tipo,descricao,valor_centavos,data,categoria,situacao,vencimento,valor_realizado_centavos,cartao,parcelamento_id,parcela,parcelas,responsavel_id,criado_por'
export const ehMigrationPendente = e => !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883' || /does not exist|could not find/i.test(e.message || ''))

export function useFamiliaFinanceiro(groupId) {
  const [estado, setEstado] = useState({ chave: null, lancamentos: [], config: null, carregando: !!groupId, erro: null, pendente: false })
  const versao = useRef(0)

  const carregar = useCallback(async () => {
    const n = ++versao.current
    if (!groupId) { setEstado({ chave: null, lancamentos: [], config: null, carregando: false, erro: null, pendente: false }); return }
    setEstado(s => ({ ...s, chave: groupId, carregando: true, erro: null }))
    const [l, c] = await Promise.all([
      supabase.from('af_familia_lancamentos').select(CAMPOS).eq('group_id', groupId).order('data', { ascending: false }).limit(2000),
      supabase.rpc('af_familia_fin_config', { p_group: groupId }),
    ])
    if (n !== versao.current) return
    const erro = l.error || c.error
    if (erro) {
      setEstado({ chave: groupId, lancamentos: [], config: null, carregando: false, erro: ehMigrationPendente(erro) ? null : (erro.message || 'Falha ao carregar'), pendente: ehMigrationPendente(erro) })
      return
    }
    setEstado({ chave: groupId, lancamentos: l.data || [], config: c.data || null, carregando: false, erro: null, pendente: false })
  }, [groupId])

  useEffect(() => { carregar(); return () => { versao.current++ } }, [carregar])

  async function exec(p) { const { error } = await p; if (error) throw error; await carregar() }
  const visivel = estado.chave === groupId ? estado : { lancamentos: [], config: null, carregando: !!groupId, erro: null, pendente: false }
  return {
    ...visivel,
    recarregar: carregar,
    criar: linhas => exec(supabase.from('af_familia_lancamentos').insert((Array.isArray(linhas) ? linhas : [linhas]).map(x => ({ ...x, group_id: groupId })))),
    atualizar: (id, patch) => exec(supabase.from('af_familia_lancamentos').update(patch).eq('id', id).eq('group_id', groupId)),
    excluir: id => exec(supabase.from('af_familia_lancamentos').delete().eq('id', id).eq('group_id', groupId)),
    marcarRealizado: (id, data) => exec(supabase.from('af_familia_lancamentos').update({ situacao: 'realizado', data }).eq('id', id).eq('group_id', groupId)),
    definirConfig: ({ saldoCentavos, data, reserva }) => exec(supabase.rpc('af_familia_fin_definir', { p_group: groupId, p_saldo_centavos: saldoCentavos, p_data: data, p_reserva: reserva })),
  }
}

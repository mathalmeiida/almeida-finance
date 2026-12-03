import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { empresaAcao, mensagemAcesso } from '../lib/afAcessos'
import { ehMigrationPendente } from './useFamiliaFinanceiro'

// Dados da Home do Almeida Empresas: empresas da conta (af_empresa_acao) e o
// financeiro da empresa selecionada (mesmas tabelas da tela de lançamentos).
const CAMPOS = 'id,tipo,descricao,valor_centavos,data,categoria,situacao,vencimento,valor_realizado_centavos'

export function useEmpresas(uid) {
  const [estado, setEstado] = useState({ empresas: [], carregando: !!uid, erro: '' })
  useEffect(() => {
    let vivo = true
    if (!uid) { setEstado({ empresas: [], carregando: false, erro: '' }); return undefined }
    setEstado(s => ({ ...s, carregando: true, erro: '' }))
    empresaAcao('listar').then(l => { if (vivo) setEstado({ empresas: l?.empresas || [], carregando: false, erro: '' }) },
      e => { if (vivo) setEstado({ empresas: [], carregando: false, erro: mensagemAcesso(e) }) })
    return () => { vivo = false }
  }, [uid])
  return estado
}

export function useEmpresaPainel(empresaId) {
  const vazio = { lancamentos: [], movimentos: [], config: { saldo: 0, data: null }, metas: [], metasPendente: false, legado: false }
  const [estado, setEstado] = useState({ chave: null, ...vazio, carregando: !!empresaId, erro: '' })
  const versao = useRef(0)
  const carregar = useCallback(async () => {
    const n = ++versao.current
    if (!empresaId) { setEstado({ chave: null, ...vazio, carregando: false, erro: '' }); return }
    setEstado(s => ({ ...s, chave: empresaId, carregando: true, erro: '' }))
    const r = await supabase.from('af_empresa_lancamentos').select(CAMPOS).eq('empresa_id', empresaId).order('data', { ascending: false }).limit(2000)
    if (n !== versao.current) return
    if (r.error && (r.error.code === '42703' || /column/i.test(r.error.message || ''))) {
      // Banco sem o financeiro v2: a Home mostra só o que o registro simples permite.
      const b = await supabase.from('af_empresa_lancamentos').select('id,tipo,descricao,valor_centavos,data').eq('empresa_id', empresaId).order('data', { ascending: false }).limit(2000)
      if (n !== versao.current) return
      setEstado({ chave: empresaId, ...vazio, legado: true, lancamentos: (b.data || []).map(l => ({ ...l, situacao: 'realizado', categoria: 'outros' })), carregando: false, erro: b.error ? b.error.message : '' })
      return
    }
    if (r.error) { setEstado({ chave: empresaId, ...vazio, carregando: false, erro: r.error.message }); return }
    const [m, cfg, mt] = await Promise.all([
      supabase.from('af_empresa_movimentos').select('id,lancamento_id,valor_centavos,data,estornado').eq('empresa_id', empresaId).limit(5000),
      supabase.rpc('af_empresa_fin_config', { p_empresa: empresaId }),
      supabase.from('af_empresa_metas').select('id,nome,tipo,valor_alvo_centavos,valor_atual_centavos,prazo').eq('empresa_id', empresaId).order('criado_em', { ascending: false }),
    ])
    if (n !== versao.current) return
    setEstado({
      chave: empresaId, legado: false,
      lancamentos: r.data || [], movimentos: m.data || [],
      config: !cfg.error && cfg.data ? { saldo: Number(cfg.data.saldo_inicial_centavos) || 0, data: cfg.data.saldo_inicial_data || null } : { saldo: 0, data: null },
      metas: mt.error ? [] : (mt.data || []), metasPendente: ehMigrationPendente(mt.error),
      carregando: false,
      erro: [m.error, cfg.error, mt.error && !ehMigrationPendente(mt.error) ? mt.error : null].filter(Boolean).map(e => e.message).join(' • '),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId])
  useEffect(() => { carregar(); return () => { versao.current++ } }, [carregar])
  const visivel = estado.chave === empresaId ? estado : { ...vazio, carregando: !!empresaId, erro: '' }
  async function exec(p) { const { error } = await p; if (error) throw error; await carregar() }
  return {
    ...visivel, recarregar: carregar,
    criarMeta: m => exec(supabase.from('af_empresa_metas').insert({ ...m, empresa_id: empresaId })),
    atualizarMeta: (id, m) => exec(supabase.from('af_empresa_metas').update(m).eq('id', id).eq('empresa_id', empresaId)),
    excluirMeta: id => exec(supabase.from('af_empresa_metas').delete().eq('id', id).eq('empresa_id', empresaId)),
  }
}

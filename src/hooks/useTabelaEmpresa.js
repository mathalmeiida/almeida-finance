import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { recursoAusente } from './useEmpresaPainel'

// Leitura e escrita de uma tabela do Almeida Empresas filtrada pela empresa
// (RLS por papel no banco). "pendente" = migration ainda não aplicada.
// empresaNoInsert=false: tabelas em que o servidor preenche empresa_id (ex.: cobranças).
export function useTabelaEmpresa(empresaId, tabela, { campos = '*', ordem = 'criado_em', crescente = false, limite = 1000, empresaNoInsert = true } = {}) {
  const [estado, setEstado] = useState({ chave: null, linhas: [], carregando: !!empresaId, erro: null, pendente: false })
  const versao = useRef(0)
  const carregar = useCallback(async () => {
    const n = ++versao.current
    if (!empresaId) { setEstado({ chave: null, linhas: [], carregando: false, erro: null, pendente: false }); return }
    setEstado(s => ({ ...s, carregando: true }))
    const { data, error } = await supabase.from(tabela).select(campos).eq('empresa_id', empresaId).order(ordem, { ascending: crescente }).limit(limite)
    if (n !== versao.current) return
    setEstado({ chave: empresaId, linhas: error ? [] : data || [], carregando: false, erro: error && !recursoAusente(error) ? error : null, pendente: recursoAusente(error) })
  }, [empresaId, tabela, campos, ordem, crescente, limite])
  useEffect(() => { carregar(); return () => { versao.current++ } }, [carregar])
  async function exec(p) { const { data, error } = await p; if (error) throw error; await carregar(); return data }
  const visivel = estado.chave === empresaId ? estado : { linhas: [], carregando: !!empresaId, erro: null, pendente: false }
  return {
    ...visivel, recarregar: carregar,
    inserir: linha => exec(supabase.from(tabela).insert(empresaNoInsert ? { ...linha, empresa_id: empresaId } : linha).select(campos).single()),
    atualizar: (id, linha) => exec(supabase.from(tabela).update(linha).eq('id', id).eq('empresa_id', empresaId).select(campos).single()),
    excluir: id => exec(supabase.from(tabela).delete().eq('id', id).eq('empresa_id', empresaId)),
  }
}

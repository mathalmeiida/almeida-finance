import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// Foto/logo e nome de cada Família ou Empresa (af_ambiente_identidade).
// Independente da foto pessoal. Cache em memória compartilhado entre o
// cabeçalho e o seletor de ambientes; atualizado na hora após salvar.
const cache = new Map() // `${tipo}:${id}` -> { nome, foto, pode_editar } | null
const ouvintes = new Set()

export function chaveIdentidade(tipo, id) { return `${tipo}:${id}` }

export function atualizarIdentidadeCache(tipo, id, dados) {
  const k = chaveIdentidade(tipo, id)
  cache.set(k, { ...(cache.get(k) || {}), ...dados })
  ouvintes.forEach(f => f(k))
}

async function buscar(tipo, id) {
  const { data, error } = await supabase.rpc('af_ambiente_identidade', { p_tipo: tipo, p_id: id })
  return error ? null : data
}

export function useIdentidadeAmbiente(tipo, id) {
  const k = tipo && id ? chaveIdentidade(tipo, id) : null
  const [dados, setDados] = useState(() => (k ? cache.get(k) ?? null : null))

  const recarregar = useCallback(async () => {
    if (!k) return
    const d = await buscar(tipo, id)
    cache.set(k, d)
    ouvintes.forEach(f => f(k))
  }, [k, tipo, id])

  useEffect(() => {
    if (!k) { setDados(null); return undefined }
    const aoMudar = chave => { if (chave === k) setDados(cache.get(k) ?? null) }
    ouvintes.add(aoMudar)
    if (cache.has(k)) setDados(cache.get(k)); else recarregar()
    return () => { ouvintes.delete(aoMudar) }
  }, [k, recarregar])

  return { identidade: dados, recarregar }
}

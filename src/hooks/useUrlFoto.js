import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { caminhoFoto } from '../lib/fotoPerfil'

// URL assinada (1 h) da foto do bucket privado 'avatares', com cache em
// memória compartilhado por todos os avatares da tela.
const cache = new Map() // caminho -> { url, expira }
const VALIDADE_S = 3600
const TENTATIVAS = 3

// Descarta a URL guardada (ex.: a imagem não abriu porque a assinatura venceu
// com o app em segundo plano). A próxima leitura pede uma URL nova.
export function invalidarUrlFoto(fotoUrl) {
  const caminho = caminhoFoto(fotoUrl)
  if (caminho) cache.delete(caminho)
}

function urlEmCache(caminho) {
  const c = caminho && cache.get(caminho)
  return c && c.expira > Date.now() ? c.url : null
}

// `versao`: incrementar força nova assinatura (usado após erro ao carregar a imagem).
export function useUrlFoto(fotoUrl, versao = 0) {
  const caminho = caminhoFoto(fotoUrl)
  const [estado, setEstado] = useState(() => ({ caminho, url: urlEmCache(caminho) }))

  useEffect(() => {
    let ativo = true, timer = null
    if (!caminho) { setEstado({ caminho: null, url: null }); return undefined }
    const atual = urlEmCache(caminho)
    if (atual) { setEstado({ caminho, url: atual }); return undefined }
    // Mantém a URL anterior do MESMO arquivo enquanto renova: a foto não some
    // durante a troca de tela ou de ambiente.
    setEstado(e => (e.caminho === caminho ? e : { caminho, url: null }))
    const assinar = tentativa => {
      supabase.storage.from('avatares').createSignedUrl(caminho, VALIDADE_S).then(({ data, error }) => {
        if (!ativo) return
        if (error || !data?.signedUrl) {
          // Falha passageira (rede, app voltando do segundo plano): tenta de novo.
          if (tentativa < TENTATIVAS) timer = setTimeout(() => assinar(tentativa + 1), 1500 * tentativa)
          return
        }
        cache.set(caminho, { url: data.signedUrl, expira: Date.now() + (VALIDADE_S - 120) * 1000 })
        setEstado({ caminho, url: data.signedUrl })
      }, () => { if (ativo && tentativa < TENTATIVAS) timer = setTimeout(() => assinar(tentativa + 1), 1500 * tentativa) })
    }
    assinar(1)
    return () => { ativo = false; clearTimeout(timer) }
  }, [caminho, versao])

  // Nunca devolve a URL de outro arquivo (troca de foto ou de usuário).
  return estado.caminho === caminho ? estado.url : null
}

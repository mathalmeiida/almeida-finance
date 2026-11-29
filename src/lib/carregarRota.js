import React from 'react'

// Flag técnica de sessão de aba (não é dado do usuário) com timestamp do último
// reload provocado por falha de chunk. Evita laço de reloads.
export const CHAVE_RELOAD_CHUNK = 'af_reload_chunk_falho'
export const JANELA_RELOAD_MS = 60_000

function lerFlag() {
  try {
    const n = Number(sessionStorage.getItem(CHAVE_RELOAD_CHUNK))
    return Number.isFinite(n) ? n : 0
  } catch { return 0 }
}

function limparFlag() {
  try { sessionStorage.removeItem(CHAVE_RELOAD_CHUNK) } catch { /* ignora */ }
}

// Recarrega no máximo uma vez dentro da janela. Retorna true se disparou reload.
export function tentarReloadUnico(agora = Date.now()) {
  const ultimo = lerFlag()
  if (ultimo && agora - ultimo < JANELA_RELOAD_MS) return false
  try { sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(agora)) } catch { return false }
  window.location.reload()
  return true
}

// Envolve um import() dinâmico: em falha (chunk antigo após novo deploy) recarrega
// a página uma vez; se já recarregou, propaga o erro para o ErrorBoundary.
export function carregarRota(importador) {
  const carregarComRecuperacao = () =>
    importador().then(
      (modulo) => { limparFlag(); return modulo },
      (erro) => {
        if (tentarReloadUnico()) return new Promise(() => {}) // o reload interrompe
        throw erro
      }
    )
  const Componente = React.lazy(carregarComRecuperacao)
  // Aquece o cache de módulos (hover/touch). Erros são ignorados.
  Componente.preload = () => { importador().catch(() => {}) }
  return Componente
}

export default carregarRota

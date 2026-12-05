import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Rola até a seção `id` quando a URL traz #id (ex.: /metas#reserva-emergencia),
// assim que o conteúdo estiver pronto. Usado pelas seções incorporadas em outras páginas.
export function useRolarParaAncora(id, pronto = true) {
  const { hash } = useLocation()
  useEffect(() => {
    if (!pronto || hash !== `#${id}`) return
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    return () => clearTimeout(t)
  }, [id, hash, pronto])
}

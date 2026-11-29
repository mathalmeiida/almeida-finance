// Registro caminho -> função de pré-carregamento. Não importa componentes de
// navegação (evita import circular). O App registra as rotas lazy aqui.
const registro = new Map()
const jaDisparado = new Set()

export function registrarPreload(caminho, componenteLazy) {
  if (componenteLazy && typeof componenteLazy.preload === 'function') {
    registro.set(caminho, componenteLazy.preload)
  }
}

// Idempotente, nunca lança e nunca bloqueia a navegação.
export function preloadRota(caminho) {
  try {
    if (!caminho || jaDisparado.has(caminho)) return
    const fn = registro.get(caminho)
    if (!fn) return
    jaDisparado.add(caminho)
    fn()
  } catch { /* ignora */ }
}

export function handlersPreload(caminho) {
  const disparar = () => preloadRota(caminho)
  return { onMouseEnter: disparar, onTouchStart: disparar, onFocus: disparar }
}

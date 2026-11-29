import './RotaFallback.css'

// Esqueleto discreto exibido na área de conteúdo enquanto o chunk de uma rota carrega.
// Altura mínima fixa (60vh) evita salto de layout ao trocar pelo conteúdo real.
export default function RotaFallback() {
  return (
    <div className="af-rota-fb" role="status" aria-live="polite" aria-busy="true">
      <span className="af-rota-fb-sr">Carregando conteúdo…</span>
      <div className="af-rota-fb-bloco af-rota-fb-titulo" aria-hidden="true" />
      <div className="af-rota-fb-bloco af-rota-fb-card-a" aria-hidden="true" />
      <div className="af-rota-fb-bloco af-rota-fb-card-b" aria-hidden="true" />
    </div>
  )
}

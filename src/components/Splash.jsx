import React, { useEffect } from 'react'

// ─── Splash screen de abertura ────────────────────────────────────────────────
// Puramente VISUAL: logo com fade+zoom suave e barra de carregamento.
// O App controla o tempo: quando `saindo` vira true, fade-out antes de remover.
export default function Splash({ saindo = false }) {
  // Remove o splash estático do index.html assim que o React monta.
  useEffect(() => {
    const estatico = document.getElementById('splash-inicial')
    if (estatico) estatico.remove()
    // Restaura o background para branco após o splash (tema claro padrão).
    document.documentElement.style.backgroundColor = ''
    document.body.style.backgroundColor = ''
  }, [])

  return (
    <div
      className={
        'fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#550119] px-6' +
        (saindo ? ' splash-fade-out' : '')
      }
    >
      {/* Logo oficial (carteira + espiga) com fade + zoom suave.
          O arredondamento é aplicado só por CSS (index.css); o arquivo é quadrado. */}
      <img
        src="/branding/almeida-finance-logo.png?v=3"
        alt="Almeida Finance"
        width="144"
        height="144"
        decoding="async"
        className="animate-splash-logo w-36 max-w-[55vw] h-auto"
      />
      {/* Barra de carregamento indeterminada */}
      <div className="mt-8 w-44 max-w-[60vw] h-1.5 rounded-full bg-white/20 overflow-hidden">
        <div className="splash-bar h-full w-2/5 rounded-full bg-white/80" />
      </div>
      <p className="mt-4 text-sm text-white/70 text-center leading-snug">
        Sabedoria para administrar.<br />Visão para prosperar.
      </p>
    </div>
  )
}

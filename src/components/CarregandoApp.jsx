import React from 'react'

// Tela de carregamento entre o login e a Home: só a logo do Almeida Finance,
// sobre o fundo do tema atual (claro, escuro ou automático, vindo do <body>).
// Sem atraso: aparece apenas enquanto sessão, perfil e ambientes carregam.
export default function CarregandoApp() {
  return (
    <div className="min-h-[100dvh] flex items-center justify-center" role="status" aria-live="polite" aria-busy="true">
      <img
        src="/branding/almeida-finance-logo.png?v=3"
        alt=""
        width="96"
        height="96"
        decoding="async"
        className="animate-splash-logo w-24 h-24 rounded-[22.5%]"
      />
      <span className="sr-only">Carregando Almeida Finance…</span>
    </div>
  )
}

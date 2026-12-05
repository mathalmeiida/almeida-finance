import React from 'react'

// ─── Logo Almeida Finance ─────────────────────────────────────────────────────
// Usa almeida-finance-logo.png — carteira branca e espiga dourada sobre bordô
// (#550119), gerada por scripts/gerar-icones-pwa.mjs a partir da imagem oficial.
// O arquivo é quadrado e opaco; o canto arredondado dentro do app vem apenas
// do CSS global em index.css. Os ícones PWA não têm arredondamento: o sistema
// operacional aplica a própria máscara.
//
// Props:
//   className     — classes extras no wrapper div (ex.: margens)
//   imgClassName  — classes da <img> para controlar tamanho (ex.: "h-16 w-auto")
//   compact       — quando true, usa tamanho menor (sidebar recolhida)
//   padding       — ignorado (mantido para compatibilidade com chamadas antigas)
export default function LogoMarca({
  className = '',
  imgClassName = 'h-16 w-auto',
  compact = false,
  padding = '',
}) {
  return (
    <div className={`inline-flex items-center justify-center ${className}`}>
      <img
        src="/branding/almeida-finance-logo.png?v=3"
        alt="Almeida Finance"
        width={compact ? 40 : 64}
        height={compact ? 40 : 64}
        decoding="async"
        // object-contain preserva proporção sem distorção.
        className={`object-contain ${compact ? 'h-10 w-10' : imgClassName}`}
        style={compact ? { minWidth: '40px' } : undefined}
      />
    </div>
  )
}

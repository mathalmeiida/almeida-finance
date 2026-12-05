import React, { useEffect } from 'react'
import { AlertCircle, CheckCircle2, LogOut } from 'lucide-react'
import { urlSalaComToken } from '../../lib/videoDaily'
import { ROTULO_OBJETIVO } from '../../lib/consultoria'

// Videochamada em tela cheia com o Daily Prebuilt (iframe). Câmera, microfone,
// compartilhamento de tela e chat são controlados dentro da própria sala.
export default function VideoConsultoria({ agendamento, sala, onSair, onConcluir, ehConsultor = false }) {
  const src = sala ? urlSalaComToken(sala.url, sala.token) : null

  useEffect(() => {
    document.body.classList.add('no-scroll')
    const esc = e => { if (e.key === 'Escape') e.stopPropagation() }
    document.addEventListener('keydown', esc, true)
    return () => { document.body.classList.remove('no-scroll'); document.removeEventListener('keydown', esc, true) }
  }, [])

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-gray-950" role="dialog" aria-modal="true" aria-label="Videochamada da consultoria">
      <header className="flex items-center justify-between gap-3 px-4 py-3 text-white" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">Almeida Consultoria</p>
          <p className="truncate text-xs text-white/70">{ehConsultor ? agendamento.nome : ROTULO_OBJETIVO[agendamento.objetivo] || 'Consultoria'}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {ehConsultor && onConcluir && (
            <button type="button" onClick={onConcluir} className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-gray-900 hover:bg-white/90">
              <CheckCircle2 size={16} /> Concluir atendimento
            </button>
          )}
          <button type="button" onClick={onSair} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700">
            <LogOut size={16} /> Sair
          </button>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        {src ? (
          <iframe title="Sala da consultoria" src={src} className="absolute inset-0 h-full w-full border-0"
            allow="camera; microphone; fullscreen; display-capture; autoplay; speaker-selection" referrerPolicy="no-referrer" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
            <AlertCircle size={36} className="text-red-400" />
            <p className="text-sm">Não foi possível abrir a sala. Volte e tente de novo.</p>
          </div>
        )}
      </div>
    </div>
  )
}

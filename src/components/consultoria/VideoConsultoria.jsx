import React, { useEffect, useRef, useState } from 'react'
import { X, Loader2, AlertCircle } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { criarSalaVideo, gerarTokenAcesso, dailyConfigurado } from '../../lib/videoDaily'

/**
 * Componente de videochamada usando Daily Prebuilt
 * 
 * IMPORTANTE: Requer Daily.co configurado e script carregado
 * npm install @daily-co/daily-js
 */

export default function VideoConsultoria({ agendamento, aberto, onFechar, onFinalizar }) {
  const { usuario, ehAdmin } = useAuth()
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [callFrame, setCallFrame] = useState(null)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!aberto || !containerRef.current) return

    async function iniciarChamada() {
      setCarregando(true)
      setErro('')

      try {
        // Verifica se Daily está configurado
        if (!dailyConfigurado()) {
          setErro('Daily não configurado. Configure VITE_DAILY_API_KEY no .env.local')
          return
        }

        // Importa Daily dinamicamente
        const DailyIframe = (await import('@daily-co/daily-js')).default

        // Cria ou usa sala existente
        let salaUrl = agendamento.sala_video_url

        if (!salaUrl) {
          const sala = await criarSalaVideo(agendamento.id, agendamento.duracao_minutos || 90)
          
          if (sala.error) {
            setErro(sala.error)
            return
          }

          salaUrl = sala.url
        }

        // Gera token de acesso
        const { token, error: tokenError } = await gerarTokenAcesso(salaUrl, usuario.id, ehAdmin)

        if (tokenError) {
          setErro(tokenError)
          return
        }

        // Cria iframe Daily Prebuilt
        const frame = DailyIframe.createFrame(containerRef.current, {
          iframeStyle: {
            position: 'absolute',
            width: '100%',
            height: '100%',
            border: 0,
          },
          showLeaveButton: true,
          showFullscreenButton: true,
        })

        // Eventos
        frame.on('left-meeting', () => {
          handleSair()
        })

        frame.on('error', (e) => {
          console.error('[Daily] Erro:', e)
          setErro('Erro na videochamada. Tente novamente.')
        })

        // Entra na sala
        await frame.join({
          url: salaUrl,
          token,
        })

        setCallFrame(frame)
      } catch (err) {
        console.error('[VideoConsultoria] Erro:', err)
        setErro(err.message || 'Erro ao iniciar videochamada')
      } finally {
        setCarregando(false)
      }
    }

    iniciarChamada()

    return () => {
      // Limpa ao desmontar
      if (callFrame) {
        callFrame.destroy()
      }
    }
  }, [aberto, agendamento, usuario, ehAdmin])

  function handleSair() {
    if (callFrame) {
      callFrame.destroy()
    }
    onFechar()
  }

  if (!aberto) return null

  return (
    <div className="fixed inset-0 z-50 bg-gray-900">
      {/* Header */}
      <div className="absolute top-0 left-0 right-0 z-10 p-4 bg-gradient-to-b from-black/50 to-transparent">
        <div className="flex items-center justify-between max-w-7xl mx-auto">
          <div className="text-white">
            <p className="text-sm font-medium">Consultoria em andamento</p>
            <p className="text-xs opacity-80">
              {agendamento.duracao_minutos || 60} minutos
            </p>
          </div>

          <button
            onClick={handleSair}
            className="p-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
            aria-label="Encerrar chamada"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Container da videochamada */}
      <div
        ref={containerRef}
        className="w-full h-full relative"
      >
        {carregando && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-900">
            <div className="text-center text-white">
              <Loader2 size={48} className="animate-spin mx-auto mb-4" />
              <p className="text-lg font-medium mb-2">Iniciando videochamada...</p>
              <p className="text-sm opacity-80">Aguarde alguns instantes</p>
            </div>
          </div>
        )}

        {erro && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-900 p-6">
            <div className="max-w-md text-center text-white">
              <AlertCircle size={48} className="text-red-400 mx-auto mb-4" />
              <p className="text-lg font-medium mb-2">Erro ao iniciar videochamada</p>
              <p className="text-sm opacity-80 mb-6">{erro}</p>
              <button
                onClick={handleSair}
                className="btn-primary"
              >
                Voltar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Botão de finalizar (admin) */}
      {ehAdmin && !carregando && !erro && (
        <div className="absolute bottom-6 right-6 z-10">
          <button
            onClick={() => {
              if (confirm('Finalizar consultoria?')) {
                onFinalizar(agendamento.id)
                handleSair()
              }
            }}
            className="px-6 py-3 bg-marca hover:bg-marca/90 text-white rounded-lg font-medium shadow-lg"
          >
            Finalizar consultoria
          </button>
        </div>
      )}
    </div>
  )
}

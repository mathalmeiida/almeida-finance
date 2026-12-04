import React, { useState, useEffect, useRef } from 'react'
import { Video, VideoOff, Mic, MicOff, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import Modal from '../Modal'

export default function SalaEspera({ agendamento, aberto, onFechar, onEntrar }) {
  const { usuario, perfil, ehAdmin } = useAuth()
  const [camera, setCamera] = useState(true)
  const [microfone, setMicrofone] = useState(true)
  const [stream, setStream] = useState(null)
  const [erro, setErro] = useState('')
  const [verificando, setVerificando] = useState(true)
  const [permissoesOk, setPermissoesOk] = useState(false)
  const videoRef = useRef(null)

  // Solicita permissões e preview ao abrir
  useEffect(() => {
    if (!aberto) return

    async function iniciarPreview() {
      setVerificando(true)
      setErro('')

      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        })

        setStream(mediaStream)
        setPermissoesOk(true)

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream
        }
      } catch (err) {
        console.error('[SalaEspera] Erro ao acessar mídia:', err)
        setErro('Não foi possível acessar câmera e microfone. Verifique as permissões do navegador.')
      } finally {
        setVerificando(false)
      }
    }

    iniciarPreview()

    return () => {
      // Limpa stream ao fechar
      if (stream) {
        stream.getTracks().forEach(track => track.stop())
      }
    }
  }, [aberto])

  // Atualiza estado do stream quando câmera/microfone mudam
  useEffect(() => {
    if (!stream) return

    stream.getVideoTracks().forEach(track => {
      track.enabled = camera
    })

    stream.getAudioTracks().forEach(track => {
      track.enabled = microfone
    })
  }, [camera, microfone, stream])

  function handleEntrar() {
    if (stream) {
      stream.getTracks().forEach(track => track.stop())
    }
    onEntrar()
  }

  if (!aberto) return null

  const nomePessoa = ehAdmin ? 'Matheus Almeida' : (perfil?.nome || 'Cliente')
  const horario = formatarHora(agendamento.horario)

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Sala de espera" tamanho="lg">
      <div className="space-y-6">
        {/* Informações */}
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 size={18} className="text-blue-600" />
            <p className="text-sm font-medium text-blue-900">
              {ehAdmin ? 'Você está prestes a iniciar a consultoria' : 'Sua consultoria está pronta'}
            </p>
          </div>
          <p className="text-sm text-blue-700">
            <strong>Horário:</strong> {horario} • <strong>Duração:</strong> {agendamento.duracao_minutos || 60} minutos
          </p>
        </div>

        {/* Preview da câmera */}
        <div className="space-y-3">
          <div className="relative bg-gray-900 rounded-lg overflow-hidden aspect-video">
            {verificando ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center text-white">
                  <Loader2 size={32} className="animate-spin mx-auto mb-2" />
                  <p className="text-sm">Verificando câmera e microfone...</p>
                </div>
              </div>
            ) : erro ? (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="text-center text-white">
                  <AlertCircle size={32} className="text-red-400 mx-auto mb-2" />
                  <p className="text-sm">{erro}</p>
                </div>
              </div>
            ) : camera && stream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center text-white">
                  <VideoOff size={48} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm">Câmera desativada</p>
                </div>
              </div>
            )}

            {/* Nome */}
            {!verificando && (
              <div className="absolute bottom-3 left-3 px-3 py-1 bg-black/70 text-white text-sm rounded-lg">
                {nomePessoa}
              </div>
            )}
          </div>

          {/* Controles */}
          {permissoesOk && (
            <div className="flex justify-center gap-3">
              <button
                onClick={() => setCamera(!camera)}
                className={`p-4 rounded-full transition-colors ${
                  camera
                    ? 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                    : 'bg-red-500 hover:bg-red-600 text-white'
                }`}
                aria-label={camera ? 'Desativar câmera' : 'Ativar câmera'}
              >
                {camera ? <Video size={20} /> : <VideoOff size={20} />}
              </button>

              <button
                onClick={() => setMicrofone(!microfone)}
                className={`p-4 rounded-full transition-colors ${
                  microfone
                    ? 'bg-gray-200 hover:bg-gray-300 text-gray-700'
                    : 'bg-red-500 hover:bg-red-600 text-white'
                }`}
                aria-label={microfone ? 'Desativar microfone' : 'Ativar microfone'}
              >
                {microfone ? <Mic size={20} /> : <MicOff size={20} />}
              </button>
            </div>
          )}
        </div>

        {/* Orientações */}
        <div className="space-y-2 text-sm text-gray-600">
          <p className="font-medium text-gray-900">Dicas para um bom atendimento:</p>
          <ul className="list-disc list-inside space-y-1 text-sm">
            <li>Esteja em um local silencioso e bem iluminado</li>
            <li>Use fones de ouvido para melhor qualidade de áudio</li>
            <li>Mantenha seus dados financeiros atualizados no app</li>
            <li>Teste sua conexão de internet antes</li>
          </ul>
        </div>

        {/* Botões */}
        <div className="flex gap-3">
          <button
            onClick={onFechar}
            className="btn-secondary flex-1"
          >
            Voltar
          </button>
          <button
            onClick={handleEntrar}
            disabled={verificando || !!erro}
            className="btn-primary flex-1 flex items-center justify-center gap-2"
          >
            <Video size={18} />
            {ehAdmin ? 'Iniciar consultoria' : 'Entrar na consultoria'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function formatarHora(hora) {
  if (!hora) return ''
  return hora.substring(0, 5)
}

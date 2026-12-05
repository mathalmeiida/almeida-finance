import React, { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react'
import Modal from '../Modal'
import { Aviso } from './ui'
import { formatarHora, formatarDataLonga } from '../../lib/consultoria'
import { obterSalaEToken } from '../../lib/videoDaily'

// Teste de câmera e microfone antes de entrar. A sala e o token vêm da Edge
// Function; se a prévia falhar (permissão negada), ainda é possível entrar e
// ajustar os dispositivos dentro da chamada.
export default function SalaEspera({ agendamento, aberto, onFechar, onEntrar, ehConsultor = false, antesDeEntrar }) {
  const [camera, setCamera] = useState(true)
  const [microfone, setMicrofone] = useState(true)
  const [verificando, setVerificando] = useState(true)
  const [erroMidia, setErroMidia] = useState('')
  const [erro, setErro] = useState('')
  const [entrando, setEntrando] = useState(false)
  const streamRef = useRef(null)
  const videoRef = useRef(null)

  function pararMidia() {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }

  useEffect(() => {
    if (!aberto) return undefined
    let cancelado = false
    setVerificando(true); setErroMidia('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setErroMidia('Este navegador não permite testar câmera e microfone. Você ainda pode entrar na sala.')
      setVerificando(false)
      return undefined
    }
    navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      .then(s => {
        if (cancelado) { s.getTracks().forEach(t => t.stop()); return }
        streamRef.current = s
        if (videoRef.current) videoRef.current.srcObject = s
      })
      .catch(() => { if (!cancelado) setErroMidia('Não conseguimos acessar câmera e microfone. Libere o acesso nas permissões do navegador ou entre mesmo assim.') })
      .finally(() => { if (!cancelado) setVerificando(false) })
    return () => { cancelado = true; pararMidia() }
  }, [aberto])

  useEffect(() => {
    const s = streamRef.current
    if (!s) return
    s.getVideoTracks().forEach(t => { t.enabled = camera })
    s.getAudioTracks().forEach(t => { t.enabled = microfone })
  }, [camera, microfone, verificando])

  useEffect(() => { if (videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current }, [verificando, camera])

  async function entrar() {
    setEntrando(true); setErro('')
    const sala = await obterSalaEToken(agendamento.id)
    if (sala.erro) { setErro(sala.erro); setEntrando(false); return }
    try { await antesDeEntrar?.() } catch { /* a sala já está liberada; o status é ajustado depois */ }
    pararMidia()
    setEntrando(false)
    onEntrar({ url: sala.url, token: sala.token })
  }

  function fechar() { pararMidia(); onFechar() }

  return (
    <Modal aberto={aberto} onFechar={fechar} titulo="Sala de espera" tamanho="lg">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          <span className="capitalize">{formatarDataLonga(agendamento.data)}</span>, às {formatarHora(agendamento.horario)} · {agendamento.duracao_minutos || 60} minutos
        </p>

        <div className="relative aspect-video overflow-hidden rounded-2xl bg-gray-900">
          {verificando ? (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white"><Loader2 size={20} className="animate-spin" /> Verificando câmera e microfone...</div>
          ) : erroMidia ? (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white/90">{erroMidia}</div>
          ) : camera ? (
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/80"><VideoOff size={36} /> Câmera desligada</div>
          )}
        </div>

        {!verificando && !erroMidia && (
          <div className="flex justify-center gap-3">
            <button type="button" onClick={() => setCamera(v => !v)} aria-pressed={!camera}
              aria-label={camera ? 'Desligar câmera' : 'Ligar câmera'}
              className={`touch-target rounded-full p-3.5 transition-colors ${camera ? 'bg-gray-100 text-gray-700 hover:bg-gray-200' : 'bg-red-600 text-white'}`}>
              {camera ? <Video size={20} /> : <VideoOff size={20} />}
            </button>
            <button type="button" onClick={() => setMicrofone(v => !v)} aria-pressed={!microfone}
              aria-label={microfone ? 'Desligar microfone' : 'Ligar microfone'}
              className={`touch-target rounded-full p-3.5 transition-colors ${microfone ? 'bg-gray-100 text-gray-700 hover:bg-gray-200' : 'bg-red-600 text-white'}`}>
              {microfone ? <Mic size={20} /> : <MicOff size={20} />}
            </button>
          </div>
        )}

        <ul className="space-y-1 text-sm text-gray-600">
          <li>• Prefira um lugar silencioso e com boa iluminação.</li>
          <li>• Fones de ouvido melhoram o áudio.</li>
          {!ehConsultor && <li>• Tenha seus dados atualizados no app para aproveitar melhor o atendimento.</li>}
        </ul>

        {erro && <Aviso tipo="alerta">{erro}</Aviso>}

        <div className="flex gap-3">
          <button type="button" className="btn-secondary flex-1" onClick={fechar}>Voltar</button>
          <button type="button" className="btn-primary flex flex-1 items-center justify-center gap-2" disabled={entrando || verificando} onClick={entrar}>
            {entrando ? <><Loader2 size={16} className="animate-spin" /> Abrindo sala...</> : <><Video size={17} /> {ehConsultor ? 'Abrir sala' : 'Entrar na consultoria'}</>}
          </button>
        </div>
      </div>
    </Modal>
  )
}

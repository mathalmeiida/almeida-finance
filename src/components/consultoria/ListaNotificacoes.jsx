import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CalendarCheck, CalendarClock, CalendarX2, CheckCircle2, Clock, Target, Video } from 'lucide-react'
import { formatarDataHora } from '../../lib/consultoria'
import { EstadoVazio } from './ui'

const ICONES = {
  solicitacao_recebida: CalendarClock, novo_agendamento: CalendarClock, confirmacao: CalendarCheck,
  reagendamento: CalendarClock, cancelamento: CalendarX2, lembrete_24h: Clock, lembrete_15min: Clock,
  sala_aberta: Video, atendimento_concluido: CheckCircle2, novo_plano: Target, tarefa_concluida: CheckCircle2,
}

// Avisos da consultoria. Tocar abre a tela relacionada e marca como lido.
export default function ListaNotificacoes({ notificacoes, onMarcarLidas, limite, onAbrir }) {
  const navigate = useNavigate()
  const lista = limite ? notificacoes.slice(0, limite) : notificacoes
  if (!lista.length) return <EstadoVazio icone={Bell} titulo="Nenhum aviso por aqui" texto="Confirmações, lembretes e novidades do seu plano aparecem nesta lista." />

  function abrir(n) {
    if (!n.lida_em) onMarcarLidas?.([n.id])
    if (onAbrir) onAbrir(n)
    else if (n.rota) navigate(n.rota)
  }

  return (
    <ul className="divide-y divide-gray-100">
      {lista.map(n => {
        const Icone = ICONES[n.tipo] || Bell
        return (
          <li key={n.id}>
            <button type="button" onClick={() => abrir(n)} className="flex w-full items-start gap-3 px-1 py-3 text-left transition-colors hover:bg-gray-50">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${n.lida_em ? 'bg-gray-100 text-gray-500' : 'bg-marca-100 text-marca'}`}><Icone size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className={`truncate text-sm ${n.lida_em ? 'font-medium text-gray-700' : 'font-bold text-gray-900'}`}>{n.titulo}</span>
                  {!n.lida_em && <span className="h-2 w-2 shrink-0 rounded-full bg-marca" aria-label="Não lido" />}
                </span>
                <span className="block text-sm text-gray-600">{n.mensagem}</span>
                <span className="block text-xs text-gray-400">{formatarDataHora(n.enviar_em)}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

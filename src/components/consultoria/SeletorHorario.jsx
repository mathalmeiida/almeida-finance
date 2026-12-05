import React, { useEffect, useState } from 'react'
import { CalendarX2, RefreshCw } from 'lucide-react'
import { buscarHorariosLivres } from '../../lib/disponibilidadeAgenda'
import { formatarDataCurta, formatarDiaSemanaCurto } from '../../lib/consultoria'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { Aviso, Carregando, EstadoVazio } from './ui'

// Escolha de data e horário a partir dos horários livres do consultor.
export default function SeletorHorario({ valor, onChange, duracao = 60 }) {
  const [grupos, setGrupos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let ativo = true
    setCarregando(true); setErro('')
    buscarHorariosLivres({ dias: 45, duracao })
      .then(g => { if (ativo) setGrupos(g) })
      .catch(e => { if (ativo) setErro(traduzirErro(e)) })
      .finally(() => { if (ativo) setCarregando(false) })
    return () => { ativo = false }
  }, [duracao, tentativa])

  const dataSel = valor?.data || ''
  const grupo = grupos.find(g => g.data === dataSel)

  if (carregando) return <Carregando texto="Buscando horários disponíveis..." />
  if (erro) return (
    <div className="space-y-3">
      <Aviso>{erro}</Aviso>
      <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setTentativa(t => t + 1)}><RefreshCw size={15} /> Tentar novamente</button>
    </div>
  )
  if (!grupos.length) return (
    <EstadoVazio icone={CalendarX2} titulo="Sem horários disponíveis no momento"
      texto="Novos horários são abertos com frequência. Tente novamente mais tarde ou fale com o consultor pelo WhatsApp." />
  )

  return (
    <div className="space-y-4">
      <div>
        <p className="label">Data</p>
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1" role="listbox" aria-label="Datas disponíveis">
          {grupos.map(g => {
            const ativo = g.data === dataSel
            return (
              <button key={g.data} type="button" role="option" aria-selected={ativo}
                onClick={() => onChange({ data: g.data, horario: '' })}
                className={`min-w-[78px] snap-start rounded-xl border-2 px-3 py-2.5 text-center transition-colors ${ativo ? 'border-marca bg-marca-100/60' : 'border-gray-200 hover:border-marca/40'}`}>
                <span className="block text-xs capitalize text-gray-500">{formatarDiaSemanaCurto(g.data)}</span>
                <span className="block text-sm font-bold text-gray-900">{formatarDataCurta(g.data).slice(0, 5)}</span>
                <span className="block text-[11px] text-gray-500">{g.horarios.length} {g.horarios.length === 1 ? 'horário' : 'horários'}</span>
              </button>
            )
          })}
        </div>
      </div>
      {grupo ? (
        <div>
          <p className="label">Horário (Brasília)</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {grupo.horarios.map(h => {
              const ativo = valor?.horario === h
              return (
                <button key={h} type="button" aria-pressed={ativo} onClick={() => onChange({ data: dataSel, horario: h })}
                  className={`rounded-xl border-2 py-2.5 text-sm font-semibold transition-colors ${ativo ? 'border-marca bg-marca-100/60 text-marca' : 'border-gray-200 text-gray-700 hover:border-marca/40'}`}>
                  {h}
                </button>
              )
            })}
          </div>
        </div>
      ) : <p className="text-sm text-gray-500">Selecione uma data para ver os horários.</p>}
    </div>
  )
}

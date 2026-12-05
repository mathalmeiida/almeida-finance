import React, { useRef, useState } from 'react'
import Modal from '../Modal'
import InputMoeda from '../InputMoeda'
import { hojeLocal } from '../../lib/empresaFinanceiro'
import { traduzirErro } from '../../lib/errosAmigaveis'

// Caixa da empresa: saldo de partida (com data) e reserva de segurança usada
// no "Pode gastar hoje". Somente titular e administrador (validado no servidor).
export default function ModalCaixaEmpresa({ config, reservaDisponivel, onFechar, onSalvarSaldo, onSalvarReserva }) {
  const [saldo, setSaldo] = useState((Number(config.saldo) || 0) / 100)
  const [negativo, setNegativo] = useState((Number(config.saldo) || 0) < 0)
  const [data, setData] = useState(config.data || hojeLocal())
  const [reserva, setReserva] = useState(config.reservaPct ?? 20)
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const trava = useRef(false)

  async function enviar(e) {
    e.preventDefault()
    if (trava.current) return
    const c = Math.round(Math.abs(Number(saldo) || 0) * 100) * (negativo ? -1 : 1)
    const pct = Math.round(Number(reserva))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) { setErro('Informe a data do saldo.'); return }
    if (reservaDisponivel && !(pct >= 0 && pct <= 100)) { setErro('A reserva precisa ficar entre 0% e 100%.'); return }
    trava.current = true; setOcupado(true); setErro('')
    try {
      if (c !== config.saldo || data !== config.data) await onSalvarSaldo(c, data)
      if (reservaDisponivel && pct !== config.reservaPct) await onSalvarReserva(pct)
      onFechar()
    } catch (err) { setErro(traduzirErro(err)) } finally { trava.current = false; setOcupado(false) }
  }

  return (
    <Modal aberto onFechar={() => !ocupado && onFechar()} titulo="Caixa da empresa">
      <form className="space-y-3" onSubmit={enviar}>
        <label className="label block">Quanto a empresa tem em caixa<InputMoeda valor={Math.abs(saldo)} onChangeValor={setSaldo} className="input mt-1" aria-label="Valor em caixa" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={negativo} onChange={e => setNegativo(e.target.checked)} /> O saldo está negativo (conta no vermelho)</label>
        <label className="label block">Em qual dia<input className="input mt-1" type="date" required value={data} onChange={e => setData(e.target.value)} /></label>
        <p className="text-xs text-gray-500">Some todas as contas bancárias e o dinheiro da empresa. Lançamentos anteriores a essa data não mudam o saldo.</p>
        {reservaDisponivel && (
          <label className="label block">Reserva de segurança: {reserva}%
            <input className="w-full mt-2 accent-[var(--cor-marca,#801D39)]" type="range" min="0" max="50" step="5" value={reserva} onChange={e => setReserva(Number(e.target.value))} aria-label="Reserva de segurança em porcentagem" />
            <span className="block text-xs text-gray-500 font-normal">Parte do caixa que o "Pode gastar hoje" deixa guardada para imprevistos.</span>
          </label>
        )}
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={ocupado} onClick={onFechar}>Cancelar</button>
          <button className="btn-primary" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  )
}

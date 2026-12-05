import React, { useRef, useState } from 'react'
import Modal from '../Modal'
import InputMoeda from '../InputMoeda'
import { emAberto, hojeLocal } from '../../lib/empresaFinanceiro'
import { traduzirErro } from '../../lib/errosAmigaveis'

// Pagar ou receber uma conta da empresa (total ou parcial), direto da Home.
// O servidor trava a conta e recusa valor acima do que está em aberto.
// Pró-labore: opção de lançar o mesmo valor como receita no Almeida Pessoal.
const reais = c => (Number(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function ModalBaixaEmpresa({ conta, onFechar, onConfirmar, permitirPessoal = false }) {
  const aberto = emAberto(conta)
  const [valor, setValor] = useState(aberto / 100)
  const [data, setData] = useState(hojeLocal())
  const [pessoal, setPessoal] = useState(false)
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const trava = useRef(false)
  const receber = conta.tipo === 'receita'
  const proLabore = permitirPessoal && conta.tipo === 'despesa' && conta.categoria === 'pro_labore'

  async function enviar(e) {
    e.preventDefault()
    if (trava.current) return
    const c = Math.round((Number(valor) || 0) * 100)
    if (!Number.isSafeInteger(c) || c < 1 || c > aberto) { setErro(`Informe um valor entre R$ 0,01 e ${reais(aberto)}.`); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) { setErro('Informe a data.'); return }
    trava.current = true; setOcupado(true); setErro('')
    try { await onConfirmar({ valorCentavos: c, data, lancarNoPessoal: proLabore && pessoal }); onFechar() }
    catch (err) { setErro(traduzirErro(err)) }
    finally { trava.current = false; setOcupado(false) }
  }

  return (
    <Modal aberto onFechar={() => !ocupado && onFechar()} titulo={receber ? 'Registrar recebimento' : 'Registrar pagamento'}>
      <form className="space-y-3" onSubmit={enviar}>
        <div className="rounded-xl bg-gray-50 p-3 text-sm">
          <p className="font-semibold text-gray-900">{conta.descricao}</p>
          {conta.contraparte && <p className="text-xs text-gray-500">{receber ? 'Cliente' : 'Fornecedor'}: {conta.contraparte}</p>}
          <p className="text-xs text-gray-500">Em aberto: {reais(aberto)}</p>
        </div>
        <label className="label block">Valor {receber ? 'recebido' : 'pago'}<InputMoeda valor={valor} onChangeValor={setValor} className="input mt-1" aria-label="Valor da baixa" /></label>
        <label className="label block">Data<input className="input mt-1" type="date" required value={data} onChange={e => setData(e.target.value)} /></label>
        <p className="text-xs text-gray-500">Pode ser parcial: o restante continua em aberto.</p>
        {proLabore && (
          <label className="flex items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm">
            <input type="checkbox" className="mt-0.5" checked={pessoal} onChange={e => setPessoal(e.target.checked)} />
            <span>Este pró-labore é meu: lançar também como receita no meu Almeida Pessoal.</span>
          </label>
        )}
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={ocupado} onClick={onFechar}>Cancelar</button>
          <button className="btn-primary" disabled={ocupado}>{ocupado ? 'Salvando…' : receber ? 'Confirmar recebimento' : 'Confirmar pagamento'}</button>
        </div>
      </form>
    </Modal>
  )
}

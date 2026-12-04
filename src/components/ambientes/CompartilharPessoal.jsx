import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { chaveOrigem, parcelasParaCompartilhar } from '../../lib/familiaCompartilhamento'
import { exibirMoeda } from '../../lib/utils'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { Vazio } from './PainelCompartilhado'

// Compartilha com o grupo, item a item, lançamentos do Almeida Pessoal do próprio
// usuário. Nada é compartilhado automaticamente; o banco confere que o item é seu.
const FONTES = {
  despesa: { rotulo: 'Despesas', tabela: 'despesas', campos: 'id,descricao,valor,data', filtro: q => q.or('recorrente.is.null,recorrente.eq.false'), ordem: 'data' },
  receita: { rotulo: 'Receitas', tabela: 'receitas', campos: 'id,descricao,valor,data', filtro: q => q.or('recorrente.is.null,recorrente.eq.false'), ordem: 'data' },
  compra_cartao: { rotulo: 'Cartão pessoal', tabela: 'compras_cartao', campos: '*', filtro: q => q, ordem: 'data_compra' },
}
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')

export default function CompartilharPessoal({ grupoId, compartilhados, onMudou }) {
  const { usuario } = useAuth()
  const [tipo, setTipo] = useState('despesa')
  const [itens, setItens] = useState(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [ocultar, setOcultar] = useState(false)
  const [cartoes, setCartoes] = useState([])
  useEffect(() => { supabase.from('cartoes').select('id,dia_fechamento,dia_vencimento').eq('usuario_id', usuario.id).then(({ data }) => setCartoes(data || [])) }, [usuario.id])

  useEffect(() => {
    let vivo = true
    setItens(null); setErro('')
    const f = FONTES[tipo]
    f.filtro(supabase.from(f.tabela).select(f.campos).eq('usuario_id', usuario.id)).order(f.ordem, { ascending: false }).limit(30).then(({ data, error }) => {
      if (!vivo) return
      if (error) { setErro(traduzirErro(error)); setItens([]); return }
      setItens((data || []).filter(x => x.credito_fatura !== true).map(x => ({ id: x.id, descricao: x.descricao, valor: Number(x.valor ?? x.valor_total) || 0, data: x.data || x.data_compra, parcelas: Number(x.numero_parcelas) || 1, bruto: x })))
    })
    return () => { vivo = false }
  }, [tipo, usuario.id])

  async function alternar(item) {
    const chave = chaveOrigem(tipo, item.id)
    setOcupado(item.id); setErro('')
    try {
      const { error } = compartilhados.has(chave)
        ? await supabase.rpc('af_familia_descompartilhar', { p_group: grupoId, p_tipo: tipo, p_origem: item.id })
        : await supabase.rpc('af_familia_compartilhar', { p_group: grupoId, p_tipo: tipo, p_origem: item.id, p_ocultar: ocultar, p_parcelas: tipo === 'compra_cartao' ? parcelasParaCompartilhar(item.bruto, cartoes.find(c => c.id === item.bruto.cartao_id)) : null })
      if (error) throw error
      await onMudou()
    } catch (e) { setErro(traduzirErro(e)) } finally { setOcupado('') }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">Escolha o que a família pode ver. Itens não marcados continuam privados. O mesmo item não entra duas vezes e você pode remover quando quiser.</p>
      <div className="flex gap-1.5" role="tablist" aria-label="Origem do compartilhamento">
        {Object.entries(FONTES).map(([id, f]) => (
          <button key={id} type="button" role="tab" aria-selected={tipo === id} onClick={() => setTipo(id)}
            className={`flex-1 rounded-xl border px-2 py-1.5 text-xs font-semibold ${tipo === id ? 'bg-marca text-white border-marca' : 'border-gray-200 text-gray-600'}`}>{f.rotulo}</button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={ocultar} onChange={e => setOcultar(e.target.checked)} /> Ocultar a descrição para a família ao compartilhar</label>
      {erro && <p role="alert" className="text-xs text-red-600">{erro}</p>}
      {itens === null ? <Vazio>Carregando…</Vazio> : !itens.length ? <Vazio>Nenhum item pessoal encontrado nesta categoria.</Vazio> : (
        <ul className="divide-y divide-gray-100">
          {itens.map(i => {
            const ja = compartilhados.has(chaveOrigem(tipo, i.id))
            return (
              <li key={i.id} className="py-2 flex items-center gap-3 text-sm">
                <div className="flex-1 min-w-0"><p className="font-medium truncate">{i.descricao}</p><p className="text-xs text-gray-500">{dataBR(i.data)} • {exibirMoeda(i.valor, false)}{i.parcelas > 1 ? ` • ${i.parcelas}x` : ''}</p></div>
                <button type="button" disabled={ocupado === i.id} onClick={() => alternar(i)}
                  className={`text-xs font-semibold rounded-lg px-3 py-1.5 border ${ja ? 'border-marca text-marca' : 'border-gray-200 text-gray-700'}`}>{ja ? 'Compartilhado ✓' : 'Compartilhar'}</button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

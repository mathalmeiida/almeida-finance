import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, LockOpen, AlertCircle, CheckCircle2 } from 'lucide-react'
import Modal from '../../Modal'
import { supabase } from '../../../lib/supabase'
import { useTabelaEmpresa } from '../../../hooks/useTabelaEmpresa'
import { resumoFechamento, mesesFechaveis } from '../../../lib/empresaGestao'
import { LinhaValor } from '../../ambientes/PainelCompartilhado'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import { Pendente, Numero, Aviso, useAcao, mesBR, dataBR } from './comum'

// Fechamento mensal: confere os números do mês, mostra pendências e trava o
// mês (lançamentos, pagamentos e estornos com data nele ficam bloqueados).
export default function FechamentoEmpresa({ empresa, painel, documentos = [], administra, titular, moeda }) {
  const navigate = useNavigate()
  const f = useTabelaEmpresa(empresa.id, 'af_empresa_fechamentos', { campos: 'mes,fechado_em,fechado_por,resumo', ordem: 'mes' })
  const a = useAcao(traduzirErro)
  const meses = mesesFechaveis(undefined, 12)
  const [mes, setMes] = useState(meses[0])
  const [reabrir, setReabrir] = useState(null)
  const r = useMemo(() => resumoFechamento({ lancamentos: painel.lancamentos, movimentos: painel.movimentos, saldoInicial: painel.config.saldo, saldoInicialData: painel.config.data, mes, documentos }), [painel.lancamentos, painel.movimentos, painel.config, mes, documentos])
  const fechado = f.linhas.find(x => String(x.mes).slice(0, 7) === mes)
  const fechadosSet = new Set(f.linhas.map(x => String(x.mes).slice(0, 7)))

  async function fechar() {
    if (r.pendencias.length && !window.confirm(`Há ${r.pendencias.length} pendência(s). Fechar ${mesBR(mes)} mesmo assim?`)) return
    const resumo = { saldo_abertura: r.saldoAbertura, saldo_fechamento: r.saldoFechamento, receita_bruta: r.dre.receitaBruta, resultado: r.dre.resultado, entradas: r.entradas, saidas: r.saidas }
    await a.rodar(async () => { const { error } = await supabase.rpc('af_empresa_fechar_mes', { p_empresa: empresa.id, p_mes: `${mes}-01`, p_resumo: resumo }); if (error) throw error; await f.recarregar() }, `${mesBR(mes)} fechado. Lançamentos com data nesse mês ficam travados.`)
  }
  async function confirmarReabertura(e) {
    e.preventDefault()
    const ok = await a.rodar(async () => { const { error } = await supabase.rpc('af_empresa_reabrir_mes', { p_empresa: empresa.id, p_mes: `${mes}-01`, p_motivo: reabrir.motivo }); if (error) throw error; await f.recarregar() }, `${mesBR(mes)} reaberto.`)
    if (ok) setReabrir(null)
  }

  return (
    <div className="space-y-3">
      {f.pendente && <Pendente>Travar o mês depende da atualização v4 do banco. O resumo abaixo já funciona.</Pendente>}
      <Aviso>{a.erro || (f.erro && traduzirErro(f.erro))}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      <section className="card space-y-3">
        <label className="label block">Mês
          <select className="input mt-1" value={mes} onChange={e => setMes(e.target.value)} aria-label="Mês do fechamento">
            {meses.map(m => <option key={m} value={m}>{mesBR(m)}{fechadosSet.has(m) ? ' — fechado' : ''}</option>)}
          </select>
        </label>
        <div className={`rounded-xl p-3 flex items-start gap-2 text-sm ${fechado ? 'bg-emerald-50 text-emerald-800' : 'bg-gray-50 text-gray-700'}`} data-testid="status-fechamento">
          {fechado ? <Lock size={18} className="shrink-0" /> : <LockOpen size={18} className="shrink-0" />}
          <span className="flex-1">{fechado ? `Fechado em ${dataBR(fechado.fechado_em)}. Para corrigir algo, o titular precisa reabrir.` : 'Mês aberto: os lançamentos ainda podem ser alterados.'}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Numero rotulo="Caixa no início" valor={moeda(r.saldoAbertura)} />
          <Numero rotulo="Caixa no fim" valor={moeda(r.saldoFechamento)} cor={r.saldoFechamento < 0 ? 'text-red-600' : ''} />
          <Numero rotulo="Entradas" valor={moeda(r.entradas)} cor="text-emerald-700" />
          <Numero rotulo="Saídas" valor={moeda(r.saidas)} cor="text-rose-700" />
        </div>
        <div>
          <LinhaValor rotulo="Faturamento" valor={moeda(r.dre.receitaBruta)} />
          <LinhaValor rotulo="Impostos" valor={moeda(r.dre.impostos)} />
          <LinhaValor rotulo="Custos" valor={moeda(r.dre.custos)} />
          <LinhaValor rotulo="Despesas operacionais" valor={moeda(r.dre.despesasOperacionais)} />
          <LinhaValor rotulo="Pró-labore" valor={moeda(r.dre.proLabore)} />
          <LinhaValor rotulo="Resultado do mês" valor={moeda(r.dre.resultado)} destaque cor={r.dre.resultado < 0 ? 'text-red-600' : 'text-emerald-700'} />
        </div>
      </section>
      <section className="card space-y-2" aria-label="Antes de fechar">
        <h2 className="text-sm font-semibold text-gray-900">Antes de fechar</h2>
        {!r.pendencias.length ? <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 size={16} /> Tudo certo para fechar.</p>
          : <ul className="space-y-1.5" data-testid="pendencias">{r.pendencias.map(p => <li key={p.id} className="text-sm flex items-start gap-1.5"><AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />{p.texto}</li>)}</ul>}
        <div className="flex flex-wrap gap-2 pt-1">
          {!f.pendente && administra && !fechado && <button type="button" className="btn-primary inline-flex items-center gap-1.5" disabled={a.ocupado || painel.carregando} onClick={fechar}><Lock size={15} /> Fechar {mesBR(mes)}</button>}
          {!f.pendente && titular && fechado && <button type="button" className="btn-secondary inline-flex items-center gap-1.5" disabled={a.ocupado} onClick={() => { a.setErro(''); setReabrir({ motivo: '' }) }}><LockOpen size={15} /> Reabrir mês</button>}
          <button type="button" className="btn-secondary" onClick={() => navigate(`/empresas?modulo=contador&mes=${mes}`)}>Exportar para o contador</button>
          <button type="button" className="btn-secondary" onClick={() => navigate('/empresas?modulo=documentos')}>Anexar documentos</button>
        </div>
        {!administra && <p className="text-xs text-gray-500">Somente o titular ou um administrador fecha o mês.</p>}
      </section>
      {reabrir && (
        <Modal aberto onFechar={() => !a.ocupado && setReabrir(null)} titulo={`Reabrir ${mesBR(mes)}`}>
          <form className="space-y-3" onSubmit={confirmarReabertura}>
            <label className="label block">Motivo<textarea className="input mt-1" required minLength={3} maxLength={200} rows={3} value={reabrir.motivo} onChange={e => setReabrir({ motivo: e.target.value })} /></label>
            <p className="text-xs text-gray-500">A reabertura fica registrada no histórico da empresa.</p>
            <Aviso>{a.erro}</Aviso>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={a.ocupado} onClick={() => setReabrir(null)}>Cancelar</button><button className="btn-primary" disabled={a.ocupado || reabrir.motivo.trim().length < 3}>Reabrir</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

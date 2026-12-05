import React, { useMemo, useState } from 'react'
import { Plus, Trash2, Copy, Send, CheckCircle2, XCircle, Repeat, Pencil, MessageCircle } from 'lucide-react'
import Modal from '../../Modal'
import InputMoeda from '../../InputMoeda'
import { supabase } from '../../../lib/supabase'
import { useTabelaEmpresa } from '../../../hooks/useTabelaEmpresa'
import { STATUS_ORCAMENTO, totalOrcamento, validarOrcamento, statusVisivel, resumoOrcamentos, textoOrcamento, linkWhatsAppMensagem } from '../../../lib/empresaGestao'
import { hojeLocal } from '../../../lib/empresaFinanceiro'
import { somarDias } from '../../../lib/empresaInteligencia'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import { Pendente, Numero, Aviso, Selo, Vazio, useAcao, dataBR } from './comum'

const CAMPOS = 'id,numero,contato_id,cliente_nome,titulo,itens,desconto_centavos,total_centavos,validade,status,observacao,convertido_em,serie_id,criado_em'
const COR = { rascunho: 'bg-gray-100 text-gray-700', enviado: 'bg-sky-100 text-sky-800', aprovado: 'bg-emerald-100 text-emerald-800', recusado: 'bg-red-100 text-red-700', convertido: 'bg-marca-100 text-marca', vencido: 'bg-amber-100 text-amber-800' }
const itemVazio = () => ({ descricao: '', quantidade: '1', valor: 0 })

// Orçamentos comerciais: itens, envio ao cliente e conversão em venda (contas a receber).
export default function OrcamentosEmpresa({ empresa, contatos = [], pode, administra, moeda, onConvertido }) {
  const t = useTabelaEmpresa(empresa.id, 'af_empresa_orcamentos', { campos: CAMPOS, ordem: 'numero' })
  const a = useAcao(traduzirErro)
  const hoje = hojeLocal()
  const [filtro, setFiltro] = useState(''), [form, setForm] = useState(null), [converter, setConverter] = useState(null)
  const resumo = useMemo(() => resumoOrcamentos(t.linhas, hoje), [t.linhas, hoje])
  const lista = t.linhas.filter(o => !filtro || statusVisivel(o, hoje) === filtro)
  if (t.pendente) return <Pendente>Os orçamentos dependem da atualização v4 do banco.</Pendente>

  const paraForm = o => ({ id: o?.id, contato_id: o?.contato_id || '', cliente_nome: o?.cliente_nome || '', titulo: o?.titulo || '', validade: o?.validade || somarDias(hoje, 15), observacao: o?.observacao || '', desconto: (o?.desconto_centavos || 0) / 100, status: o?.status || 'rascunho', itens: o?.itens?.length ? o.itens.map(i => ({ descricao: i.descricao, quantidade: String(i.quantidade), valor: i.valor_unit_centavos / 100 })) : [itemVazio()] })
  const itensDe = f => f.itens.map(i => ({ descricao: i.descricao.trim(), quantidade: Number(String(i.quantidade).replace(',', '.')), valor_unit_centavos: Math.round((Number(i.valor) || 0) * 100) }))
  const totalForm = form ? totalOrcamento(itensDe(form), Math.round((Number(form.desconto) || 0) * 100)) : null

  async function salvar(e) {
    e.preventDefault()
    const linha = { contato_id: form.contato_id || null, cliente_nome: form.cliente_nome.trim(), titulo: form.titulo.trim(), itens: itensDe(form), desconto_centavos: Math.round((Number(form.desconto) || 0) * 100), validade: form.validade || null, observacao: form.observacao.trim() || null }
    const msg = validarOrcamento({ ...linha, itens: linha.itens.map(i => ({ ...i, quantidade: String(i.quantidade) })) })
    if (msg) { a.setErro(msg); return }
    const r = await a.rodar(() => (form.id ? t.atualizar(form.id, linha) : t.inserir({ ...linha, status: 'rascunho' })), o => `Orçamento nº ${o?.numero ?? ''} salvo.`)
    if (r) setForm(null)
  }
  const mudarStatus = (o, status, msg) => a.rodar(() => t.atualizar(o.id, { status }), msg)
  async function copiar(o) {
    const texto = textoOrcamento(o, empresa.nome)
    try { await navigator.clipboard.writeText(texto); a.setAviso('Texto do orçamento copiado.') } catch { window.prompt('Copie o orçamento:', texto) }
    if (o.status === 'rascunho' && pode) await mudarStatus(o, 'enviado')
  }
  function whatsapp(o) {
    const c = contatos.find(x => x.id === o.contato_id)
    const link = linkWhatsAppMensagem(c?.telefone, textoOrcamento(o, empresa.nome))
    if (!link) { a.setErro('Cadastre o telefone do cliente para enviar pelo WhatsApp.'); return }
    window.open(link, '_blank', 'noopener')
    if (o.status === 'rascunho' && pode) mudarStatus(o, 'enviado')
  }
  async function confirmarConversao(e) {
    e.preventDefault()
    const r = await a.rodar(async () => {
      const { data, error } = await supabase.rpc('af_empresa_converter_orcamento', { p_id: converter.o.id, p_primeiro_vencimento: converter.vencimento, p_parcelas: converter.parcelas, p_categoria: converter.categoria })
      if (error) throw error
      await t.recarregar()
      return data
    }, d => `Venda registrada: ${d?.lancamentos?.length || 1} conta(s) a receber criada(s).`)
    if (r) { setConverter(null); onConvertido?.() }
  }

  return (
    <div className="space-y-3">
      <Aviso>{a.erro || (t.erro && traduzirErro(t.erro))}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      <div className="grid grid-cols-3 gap-2">
        <Numero rotulo="Em aberto" valor={moeda(resumo.abertosCentavos)} detalhe={`${resumo.abertos} orçamento(s)`} />
        <Numero rotulo="Aprovados" valor={moeda(resumo.aprovadosCentavos)} detalhe={`${resumo.aprovados} para converter`} />
        <Numero rotulo="Taxa de aprovação" valor={resumo.taxaConversao == null ? '—' : `${resumo.taxaConversao}%`} detalhe={`${resumo.convertidos} viraram venda`} />
      </div>
      <section className="card space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label className="label block">Situação<select className="input mt-1 !w-auto" value={filtro} onChange={e => setFiltro(e.target.value)}><option value="">Todas</option>{Object.entries(STATUS_ORCAMENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {pode && <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => { a.setErro(''); setForm(paraForm(null)) }}><Plus size={16} /> Novo orçamento</button>}
        </div>
        {t.carregando ? <Vazio>Carregando…</Vazio> : !lista.length ? <Vazio>{t.linhas.length ? 'Nenhum orçamento nesta situação.' : 'Nenhum orçamento criado ainda.'}</Vazio> : (
          <ul className="divide-y divide-gray-100" aria-label="Orçamentos">
            {lista.map(o => {
              const st = statusVisivel(o, hoje)
              return (
                <li key={o.id} className="py-3 space-y-2" data-orcamento={o.numero}>
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-gray-900">Nº {o.numero} • {o.titulo}</p>
                      <p className="text-xs text-gray-500">{o.cliente_nome}{o.validade ? ` • válido até ${dataBR(o.validade)}` : ''}</p>
                    </div>
                    <div className="text-right"><strong className="text-sm tabular-nums block">{moeda(o.total_centavos)}</strong><Selo cor={COR[st]}>{STATUS_ORCAMENTO[st]}</Selo></div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs inline-flex items-center gap-1" onClick={() => copiar(o)}><Copy size={13} /> Copiar</button>
                    {o.contato_id && <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs inline-flex items-center gap-1" onClick={() => whatsapp(o)}><MessageCircle size={13} /> WhatsApp</button>}
                    {pode && o.status !== 'convertido' && <>
                      {o.status === 'rascunho' && <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs inline-flex items-center gap-1" disabled={a.ocupado} onClick={() => mudarStatus(o, 'enviado', 'Marcado como enviado.')}><Send size={13} /> Enviado</button>}
                      {o.status !== 'aprovado' && <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs inline-flex items-center gap-1" disabled={a.ocupado} onClick={() => mudarStatus(o, 'aprovado', 'Orçamento aprovado.')}><CheckCircle2 size={13} /> Aprovar</button>}
                      {o.status !== 'recusado' && <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs inline-flex items-center gap-1" disabled={a.ocupado} onClick={() => mudarStatus(o, 'recusado', 'Orçamento recusado.')}><XCircle size={13} /> Recusar</button>}
                      {o.status === 'aprovado' && <button type="button" className="btn-primary !px-2.5 !py-1 text-xs inline-flex items-center gap-1" onClick={() => { a.setErro(''); setConverter({ o, vencimento: somarDias(hoje, 7), parcelas: 1, categoria: 'vendas' }) }}><Repeat size={13} /> Converter em venda</button>}
                      <button type="button" className="touch-target rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Editar orçamento ${o.numero}`} onClick={() => { a.setErro(''); setForm(paraForm(o)) }}><Pencil size={15} /></button>
                    </>}
                    {pode && <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => { a.setErro(''); setForm({ ...paraForm(o), id: undefined, status: 'rascunho', validade: somarDias(hoje, 15) }) }}>Duplicar</button>}
                    {administra && o.status !== 'convertido' && <button type="button" className="touch-target rounded-lg text-red-600 hover:bg-red-50" aria-label={`Excluir orçamento ${o.numero}`} disabled={a.ocupado} onClick={() => { if (window.confirm(`Excluir o orçamento nº ${o.numero}?`)) a.rodar(() => t.excluir(o.id), 'Orçamento excluído.') }}><Trash2 size={15} /></button>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {form && (
        <Modal aberto onFechar={() => !a.ocupado && setForm(null)} titulo={form.id ? 'Editar orçamento' : 'Novo orçamento'}>
          <form className="space-y-3" onSubmit={salvar}>
            <label className="label block">Cliente cadastrado (opcional)
              <select className="input mt-1" value={form.contato_id} onChange={e => { const c = contatos.find(x => x.id === e.target.value); setForm({ ...form, contato_id: e.target.value, cliente_nome: c ? c.nome : form.cliente_nome }) }}>
                <option value="">Nenhum</option>{contatos.filter(c => c.tipo !== 'fornecedor').map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label className="label block">Nome do cliente<input className="input mt-1" required maxLength={80} value={form.cliente_nome} onChange={e => setForm({ ...form, cliente_nome: e.target.value })} /></label>
            <label className="label block">Título<input className="input mt-1" required maxLength={120} value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} placeholder="Ex.: Reforma da cozinha" /></label>
            <fieldset className="space-y-2">
              <legend className="label">Itens</legend>
              {form.itens.map((i, k) => (
                <div key={k} className="grid grid-cols-[1fr_70px] sm:grid-cols-[1fr_70px_130px_auto] gap-2 items-end rounded-xl border border-gray-100 p-2" data-item={k}>
                  <label className="text-xs text-gray-600 col-span-2 sm:col-span-1">Descrição<input className="input mt-1" aria-label={`Descrição do item ${k + 1}`} maxLength={120} value={i.descricao} onChange={e => setForm(f => ({ ...f, itens: f.itens.map((x, j) => j === k ? { ...x, descricao: e.target.value } : x) }))} /></label>
                  <label className="text-xs text-gray-600">Qtd.<input className="input mt-1" aria-label={`Quantidade do item ${k + 1}`} inputMode="decimal" value={i.quantidade} onChange={e => setForm(f => ({ ...f, itens: f.itens.map((x, j) => j === k ? { ...x, quantidade: e.target.value.replace(/[^0-9.,]/g, '') } : x) }))} /></label>
                  <label className="text-xs text-gray-600">Valor unitário<InputMoeda className="input mt-1" aria-label={`Valor do item ${k + 1}`} valor={i.valor} onChangeValor={v => setForm(f => ({ ...f, itens: f.itens.map((x, j) => j === k ? { ...x, valor: v } : x) }))} /></label>
                  <button type="button" className="touch-target rounded-lg text-gray-400 hover:text-red-600" aria-label={`Remover item ${k + 1}`} disabled={form.itens.length === 1} onClick={() => setForm(f => ({ ...f, itens: f.itens.filter((_, j) => j !== k) }))}><Trash2 size={15} /></button>
                </div>
              ))}
              {form.itens.length < 50 && <button type="button" className="btn-secondary w-full text-sm" onClick={() => setForm(f => ({ ...f, itens: [...f.itens, itemVazio()] }))}>+ Adicionar item</button>}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label block">Desconto<InputMoeda className="input mt-1" aria-label="Desconto" valor={form.desconto} onChangeValor={v => setForm(f => ({ ...f, desconto: v }))} /></label>
              <label className="label block">Válido até<input className="input mt-1" type="date" value={form.validade} onChange={e => setForm({ ...form, validade: e.target.value })} /></label>
            </div>
            <label className="label block">Condições e observações<textarea className="input mt-1" rows={2} maxLength={500} value={form.observacao} onChange={e => setForm({ ...form, observacao: e.target.value })} placeholder="Prazo de entrega, forma de pagamento…" /></label>
            <p className="text-sm text-right" data-testid="total-orcamento">Total: <strong className="tabular-nums">{moeda(totalForm.total)}</strong>{totalForm.desconto > 0 && <span className="text-xs text-gray-500"> (bruto {moeda(totalForm.bruto)})</span>}</p>
            <Aviso>{a.erro}</Aviso>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={a.ocupado} onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" disabled={a.ocupado}>{a.ocupado ? 'Salvando…' : 'Salvar orçamento'}</button></div>
          </form>
        </Modal>
      )}

      {converter && (
        <Modal aberto onFechar={() => !a.ocupado && setConverter(null)} titulo={`Converter orçamento nº ${converter.o.numero} em venda`}>
          <form className="space-y-3" onSubmit={confirmarConversao}>
            <p className="text-sm">{converter.o.cliente_nome} • {moeda(converter.o.total_centavos)}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label block">Primeiro vencimento<input className="input mt-1" type="date" required value={converter.vencimento} onChange={e => setConverter({ ...converter, vencimento: e.target.value })} /></label>
              <label className="label block">Parcelas<select className="input mt-1" value={converter.parcelas} onChange={e => setConverter({ ...converter, parcelas: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 10, 12, 18, 24].map(n => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}</select></label>
            </div>
            <label className="label block">Categoria<select className="input mt-1" value={converter.categoria} onChange={e => setConverter({ ...converter, categoria: e.target.value })}><option value="vendas">Vendas</option><option value="servicos">Prestação de serviços</option></select></label>
            <p className="text-xs text-gray-500">{converter.parcelas > 1 ? `${converter.parcelas} contas a receber de cerca de ${moeda(Math.floor(converter.o.total_centavos / converter.parcelas))}, todo mês no mesmo dia.` : 'Uma conta a receber no vencimento escolhido.'} O orçamento fica travado depois de convertido.</p>
            <Aviso>{a.erro}</Aviso>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={a.ocupado} onClick={() => setConverter(null)}>Cancelar</button><button className="btn-primary" disabled={a.ocupado}>{a.ocupado ? 'Convertendo…' : 'Confirmar venda'}</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

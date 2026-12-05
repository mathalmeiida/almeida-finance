import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search, Pencil, Trash2, History, UserPlus } from 'lucide-react'
import Modal from '../../Modal'
import { useTabelaEmpresa } from '../../../hooks/useTabelaEmpresa'
import { TIPOS_CONTATO, validarContato, formatarDocumento, historicoContato, doContato, soDigitos } from '../../../lib/empresaGestao'
import { emAberto, statusLancamento, ROTULO_STATUS, hojeLocal } from '../../../lib/empresaFinanceiro'
import { mascararTelefone } from '../../../lib/utils'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import { Pendente, Numero, Aviso, Selo, Vazio, useAcao, dataBR } from './comum'

const CAMPOS = 'id,nome,tipo,documento,email,telefone,observacao,ativo,criado_em'
const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

// Cadastro de clientes e fornecedores com o histórico financeiro de cada um.
export default function ContatosEmpresa({ empresa, painel, pode, administra, moeda }) {
  const navigate = useNavigate()
  const t = useTabelaEmpresa(empresa.id, 'af_empresa_contatos', { campos: CAMPOS, ordem: 'nome', crescente: true })
  const a = useAcao(traduzirErro)
  const [busca, setBusca] = useState(''), [tipo, setTipo] = useState('')
  const [form, setForm] = useState(null), [historico, setHistorico] = useState(null)
  const hoje = hojeLocal()
  const resumos = useMemo(() => new Map(t.linhas.map(c => [c.id, historicoContato({ contato: c, lancamentos: painel.lancamentos, movimentos: painel.movimentos, hoje })])), [t.linhas, painel.lancamentos, painel.movimentos, hoje])
  const lista = t.linhas.filter(c => (!tipo || c.tipo === tipo || c.tipo === 'ambos') && (!busca.trim() || normalizar(`${c.nome} ${c.email || ''} ${c.documento || ''} ${c.telefone || ''}`).includes(normalizar(busca)) || soDigitos(busca) && String(c.documento || '').includes(soDigitos(busca))))
  // Nomes digitados em lançamentos que ainda não têm cadastro.
  const semCadastro = useMemo(() => {
    const nomes = new Map()
    for (const l of painel.lancamentos) if (l.contraparte && !l.contato_id && !t.linhas.some(c => doContato(l, c))) nomes.set(normalizar(l.contraparte), { nome: l.contraparte.trim(), tipo: l.tipo === 'receita' ? 'cliente' : 'fornecedor' })
    return [...nomes.values()]
  }, [painel.lancamentos, t.linhas])

  if (t.pendente) return <Pendente>O cadastro de clientes e fornecedores depende da atualização v4 do banco.</Pendente>

  async function salvar(e) {
    e.preventDefault()
    const msg = validarContato(form)
    if (msg) { a.setErro(msg); return }
    const linha = { nome: form.nome.trim(), tipo: form.tipo, documento: soDigitos(form.documento) || null, email: form.email.trim() || null, telefone: soDigitos(form.telefone) || null, observacao: form.observacao.trim() || null }
    const r = await a.rodar(() => (form.id ? t.atualizar(form.id, linha) : t.inserir(linha)), form.id ? 'Cadastro atualizado.' : 'Cadastro criado.')
    if (r) setForm(null)
  }
  function excluir(c) {
    if (!window.confirm(`Excluir ${c.nome}? Os lançamentos continuam, só perdem o vínculo com o cadastro.`)) return
    a.rodar(() => t.excluir(c.id), 'Cadastro excluído.')
  }
  async function importar() {
    a.rodar(async () => { for (const n of semCadastro) await t.inserir({ nome: n.nome.slice(0, 80), tipo: n.tipo }) ; return semCadastro.length }, n => `${n} cadastro(s) criado(s) a partir dos lançamentos.`)
  }
  const novo = () => { a.setErro(''); setForm({ nome: '', tipo: 'cliente', documento: '', email: '', telefone: '', observacao: '' }) }
  const h = historico && resumos.get(historico.id)

  return (
    <div className="space-y-3">
      <Aviso tipo="erro">{a.erro || (t.erro && traduzirErro(t.erro))}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      <section className="card space-y-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
          <label className="label block">Pesquisar
            <span className="relative block mt-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" /><input className="input !pl-9" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Nome, CPF/CNPJ, telefone ou e-mail" /></span>
          </label>
          <label className="label block">Tipo<select className="input mt-1" value={tipo} onChange={e => setTipo(e.target.value)}><option value="">Todos</option><option value="cliente">Clientes</option><option value="fornecedor">Fornecedores</option></select></label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-gray-500">{lista.length} de {t.linhas.length} cadastro(s)</p>
          {pode && <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={novo}><Plus size={16} /> Novo cadastro</button>}
        </div>
        {pode && semCadastro.length > 0 && (
          <div className="rounded-xl bg-gray-50 p-3 text-sm flex flex-wrap items-center gap-2 justify-between">
            <span>{semCadastro.length} nome(s) usado(s) nos lançamentos ainda sem cadastro.</span>
            <button type="button" className="btn-secondary inline-flex items-center gap-1.5 text-sm" disabled={a.ocupado} onClick={importar}><UserPlus size={15} /> Cadastrar todos</button>
          </div>
        )}
      </section>

      <section className="card" aria-label="Clientes e fornecedores">
        {t.carregando ? <Vazio>Carregando…</Vazio> : !lista.length ? <Vazio>{t.linhas.length ? 'Nenhum cadastro encontrado.' : 'Nenhum cliente ou fornecedor cadastrado ainda.'}</Vazio> : (
          <ul className="divide-y divide-gray-100">
            {lista.map(c => {
              const r = resumos.get(c.id)
              return (
                <li key={c.id} className="py-3 flex flex-wrap items-start gap-3" data-contato={c.nome}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900 flex flex-wrap items-center gap-1.5">{c.nome} <Selo>{TIPOS_CONTATO[c.tipo]}</Selo></p>
                    <p className="text-xs text-gray-500">{[c.documento && formatarDocumento(c.documento), c.telefone && mascararTelefone(c.telefone), c.email].filter(Boolean).join(' • ') || 'Sem dados de contato'}</p>
                    <p className="text-xs text-gray-600 mt-0.5">
                      {r.aReceber > 0 && <>A receber {moeda(r.aReceber)} </>}
                      {r.atrasado > 0 && <strong className="text-red-600">• atrasado {moeda(r.atrasado)} </strong>}
                      {r.aPagar > 0 && <>• a pagar {moeda(r.aPagar)} </>}
                      {!r.aReceber && !r.aPagar && <>Recebido {moeda(r.recebido)} • pago {moeda(r.pago)}</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" className="touch-target rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Histórico de ${c.nome}`} onClick={() => setHistorico(c)}><History size={16} /></button>
                    {pode && <button type="button" className="touch-target rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Editar ${c.nome}`} onClick={() => { a.setErro(''); setForm({ ...c, documento: c.documento ? formatarDocumento(c.documento) : '', email: c.email || '', telefone: c.telefone ? mascararTelefone(c.telefone) : '', observacao: c.observacao || '' }) }}><Pencil size={16} /></button>}
                    {administra && <button type="button" className="touch-target rounded-lg text-red-600 hover:bg-red-50" aria-label={`Excluir ${c.nome}`} disabled={a.ocupado} onClick={() => excluir(c)}><Trash2 size={16} /></button>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {form && (
        <Modal aberto onFechar={() => !a.ocupado && setForm(null)} titulo={form.id ? 'Editar cadastro' : 'Novo cliente ou fornecedor'}>
          <form className="space-y-3" onSubmit={salvar}>
            <label className="label block">Nome<input className="input mt-1" required maxLength={80} value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} /></label>
            <label className="label block">Tipo<select className="input mt-1" value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value })}>{Object.entries(TIPOS_CONTATO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label block">CPF ou CNPJ (opcional)<input className="input mt-1" inputMode="numeric" maxLength={18} value={form.documento} onChange={e => setForm({ ...form, documento: e.target.value })} /></label>
              <label className="label block">Telefone / WhatsApp<input className="input mt-1" inputMode="tel" maxLength={16} value={form.telefone} onChange={e => setForm({ ...form, telefone: mascararTelefone(e.target.value) })} placeholder="(11) 99999-9999" /></label>
            </div>
            <label className="label block">E-mail (opcional)<input className="input mt-1" type="email" maxLength={254} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
            <label className="label block">Observação<textarea className="input mt-1" rows={2} maxLength={300} value={form.observacao} onChange={e => setForm({ ...form, observacao: e.target.value })} /></label>
            <Aviso>{a.erro}</Aviso>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={a.ocupado} onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" disabled={a.ocupado}>{a.ocupado ? 'Salvando…' : 'Salvar'}</button></div>
          </form>
        </Modal>
      )}

      {historico && h && (
        <Modal aberto onFechar={() => setHistorico(null)} titulo={`Histórico: ${historico.nome}`}>
          <div className="space-y-3" data-testid="historico-contato">
            <div className="grid grid-cols-2 gap-2">
              <Numero rotulo="Recebido" valor={moeda(h.recebido)} cor="text-emerald-700" />
              <Numero rotulo="A receber" valor={moeda(h.aReceber)} detalhe={h.atrasado ? `${moeda(h.atrasado)} atrasado` : 'Nada atrasado'} />
              <Numero rotulo="Pago" valor={moeda(h.pago)} cor="text-rose-700" />
              <Numero rotulo="A pagar" valor={moeda(h.aPagar)} />
            </div>
            <p className="text-xs text-gray-500">{h.atrasoMedioDias == null ? 'Sem pagamentos de contas para medir o prazo.' : h.atrasoMedioDias > 0 ? `Em média, os pagamentos acontecem ${h.atrasoMedioDias} dia(s) depois do vencimento.` : 'Em média, os pagamentos acontecem até o vencimento.'}{h.ultimoMovimento ? ` Último movimento: ${dataBR(h.ultimoMovimento)}.` : ''}</p>
            {!h.lancamentos.length ? <Vazio>Nenhum lançamento ligado a este cadastro.</Vazio> : (
              <ul className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
                {h.lancamentos.slice(0, 50).map(l => {
                  const st = statusLancamento(l, hojeLocal())
                  return <li key={l.id} className="py-2 flex items-center gap-2 text-sm"><span className="flex-1 min-w-0 truncate">{l.descricao}<span className="block text-xs text-gray-500">{dataBR(l.vencimento || l.data)} • {ROTULO_STATUS[st]}</span></span><strong className={`tabular-nums ${l.tipo === 'receita' ? 'text-emerald-700' : 'text-rose-700'}`}>{moeda(emAberto(l) || l.valor_centavos)}</strong></li>
                })}
              </ul>
            )}
            {pode && <div className="flex flex-wrap gap-2">
              {historico.tipo !== 'fornecedor' && <button type="button" className="btn-secondary text-sm" onClick={() => navigate(`/empresas/financeiro?novo=1&tipo=receita&situacao=previsto&contraparte=${encodeURIComponent(historico.nome)}`)}>Nova conta a receber</button>}
              {historico.tipo !== 'cliente' && <button type="button" className="btn-secondary text-sm" onClick={() => navigate(`/empresas/financeiro?novo=1&tipo=despesa&situacao=previsto&contraparte=${encodeURIComponent(historico.nome)}`)}>Nova conta a pagar</button>}
            </div>}
          </div>
        </Modal>
      )}
    </div>
  )
}

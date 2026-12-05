import React, { useMemo, useState } from 'react'
import { MessageCircle, ClipboardCheck } from 'lucide-react'
import Modal from '../../Modal'
import { useTabelaEmpresa } from '../../../hooks/useTabelaEmpresa'
import { carteiraReceber, FAIXAS, mensagemCobranca, linkWhatsAppMensagem } from '../../../lib/empresaGestao'
import { hojeLocal } from '../../../lib/empresaFinanceiro'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import ModalBaixaEmpresa from '../ModalBaixaEmpresa'
import { Pendente, Numero, Aviso, Selo, Vazio, useAcao, dataBR } from './comum'

const CANAIS = { whatsapp: 'WhatsApp', telefone: 'Telefone', email: 'E-mail', presencial: 'Pessoalmente', outro: 'Outro' }

// Controle de cobranças: quem deve, há quanto tempo, últimos contatos e ações.
export default function CobrancasEmpresa({ empresa, painel, contatos = [], pode, moeda }) {
  const t = useTabelaEmpresa(empresa.id, 'af_empresa_cobrancas', { campos: 'id,lancamento_id,canal,observacao,promessa_data,criado_em', empresaNoInsert: false })
  const a = useAcao(traduzirErro)
  const hoje = hojeLocal()
  const [registro, setRegistro] = useState(null), [baixa, setBaixa] = useState(null), [soAtrasados, setSoAtrasados] = useState(true)
  const k = useMemo(() => carteiraReceber({ lancamentos: painel.lancamentos, contatos, cobrancas: t.linhas, hoje }), [painel.lancamentos, contatos, t.linhas, hoje])
  const clientes = k.clientes.filter(c => !soAtrasados || c.atrasado > 0)

  async function registrar(conta, canal, observacao = '', promessa = '') {
    if (t.pendente) return true
    return a.rodar(() => t.inserir({ lancamento_id: conta.id, canal, observacao: observacao.trim() || null, promessa_data: promessa || null }), 'Cobrança registrada.')
  }
  async function whatsapp(cli) {
    const contas = cli.contas.filter(c => !soAtrasados || c.diasAtraso > 0)
    const link = linkWhatsAppMensagem(cli.telefone, mensagemCobranca({ empresaNome: empresa.nome, clienteNome: cli.nome, contas }))
    if (!link) { a.setErro('Cadastre o telefone deste cliente em Clientes e fornecedores para cobrar pelo WhatsApp.'); return }
    window.open(link, '_blank', 'noopener')
    if (pode) for (const c of contas) await registrar(c, 'whatsapp', 'Mensagem de cobrança enviada')
  }
  async function salvarRegistro(e) {
    e.preventDefault()
    const ok = await registrar(registro.conta, registro.canal, registro.observacao, registro.promessa)
    if (ok) setRegistro(null)
  }

  return (
    <div className="space-y-3">
      {t.pendente && <Pendente>O registro do histórico de cobranças depende da atualização v4 do banco. A lista de quem deve já funciona.</Pendente>}
      <Aviso>{a.erro || (t.erro && traduzirErro(t.erro))}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Numero rotulo="Total a receber" valor={moeda(k.total)} testid="cob-total" />
        <Numero rotulo="Atrasado" valor={moeda(k.atrasado)} cor={k.atrasado ? 'text-red-600' : ''} detalhe={`${k.inadimplenciaPct.toLocaleString('pt-BR')}% do total`} testid="cob-atrasado" />
        <Numero rotulo="Clientes com atraso" valor={String(k.clientes.filter(c => c.atrasado > 0).length)} />
      </div>
      <section className="card space-y-1" aria-label="Por tempo de atraso">
        <h2 className="text-sm font-semibold text-gray-900">Por tempo de atraso</h2>
        <ul className="divide-y divide-gray-100">
          {FAIXAS.map(([id, nome]) => <li key={id} className="flex items-center justify-between py-1.5 text-sm"><span className="text-gray-600">{nome}</span><strong className={`tabular-nums ${id !== 'a_vencer' && k.faixas[id] ? 'text-red-600' : ''}`}>{moeda(k.faixas[id])}</strong></li>)}
        </ul>
      </section>
      <section className="card space-y-3" aria-label="Clientes">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900">Clientes</h2>
          <label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={soAtrasados} onChange={e => setSoAtrasados(e.target.checked)} /> Só quem está atrasado</label>
        </div>
        {painel.carregando ? <Vazio>Carregando…</Vazio> : !clientes.length ? <Vazio>{soAtrasados ? 'Nenhum cliente em atraso.' : 'Nenhuma conta a receber em aberto.'}</Vazio> : clientes.map(cli => (
          <div key={cli.chave} className="rounded-2xl border border-gray-200 p-3 space-y-2" data-cliente={cli.nome}>
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{cli.nome}</p><p className="text-xs text-gray-500">{cli.maiorAtraso ? `Maior atraso: ${cli.maiorAtraso} dia(s)` : 'Nada atrasado'}{cli.telefone ? '' : ' • sem telefone cadastrado'}</p></div>
              <div className="text-right"><strong className="tabular-nums text-sm block">{moeda(cli.aberto)}</strong>{cli.atrasado > 0 && <span className="text-xs text-red-600 tabular-nums">{moeda(cli.atrasado)} atrasado</span>}</div>
            </div>
            <ul className="space-y-1">
              {cli.contas.filter(c => !soAtrasados || c.diasAtraso > 0).map(c => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="flex-1 min-w-0 truncate">{c.descricao} • venc. {dataBR(c.vencimento)}{c.diasAtraso ? ` • ${c.diasAtraso} dia(s)` : ''}
                    {c.ultimaCobranca && <span className="block text-gray-500">Última cobrança: {dataBR(c.ultimaCobranca.criado_em)} ({CANAIS[c.ultimaCobranca.canal]}){c.ultimaCobranca.promessa_data ? ` • prometeu para ${dataBR(c.ultimaCobranca.promessa_data)}` : ''}</span>}
                  </span>
                  {c.promessaVencida && <Selo cor="bg-amber-100 text-amber-800">Promessa vencida</Selo>}
                  <strong className="tabular-nums">{moeda(c.aberto)}</strong>
                  {pode && <button type="button" className="btn-secondary !px-2 !py-0.5 text-xs" onClick={() => { a.setAviso(''); setBaixa(c) }}>Receber</button>}
                  {pode && !t.pendente && <button type="button" className="touch-target rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Registrar cobrança de ${c.descricao}`} onClick={() => { a.setErro(''); setRegistro({ conta: c, canal: 'telefone', observacao: '', promessa: '' }) }}><ClipboardCheck size={15} /></button>}
                </li>
              ))}
            </ul>
            {pode && <button type="button" className="btn-secondary w-full text-sm inline-flex items-center justify-center gap-1.5" disabled={a.ocupado} onClick={() => whatsapp(cli)}><MessageCircle size={15} /> Cobrar pelo WhatsApp</button>}
          </div>
        ))}
      </section>

      {registro && (
        <Modal aberto onFechar={() => !a.ocupado && setRegistro(null)} titulo="Registrar cobrança">
          <form className="space-y-3" onSubmit={salvarRegistro}>
            <p className="text-sm">{registro.conta.descricao} • {moeda(registro.conta.aberto)}</p>
            <label className="label block">Como foi o contato<select className="input mt-1" value={registro.canal} onChange={e => setRegistro({ ...registro, canal: e.target.value })}>{Object.entries(CANAIS).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}</select></label>
            <label className="label block">O que foi combinado<textarea className="input mt-1" rows={2} maxLength={300} value={registro.observacao} onChange={e => setRegistro({ ...registro, observacao: e.target.value })} /></label>
            <label className="label block">Prometeu pagar em (opcional)<input className="input mt-1" type="date" min={hoje} value={registro.promessa} onChange={e => setRegistro({ ...registro, promessa: e.target.value })} /></label>
            <Aviso>{a.erro}</Aviso>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={a.ocupado} onClick={() => setRegistro(null)}>Cancelar</button><button className="btn-primary" disabled={a.ocupado}>Salvar</button></div>
          </form>
        </Modal>
      )}
      {baixa && <ModalBaixaEmpresa conta={baixa} onFechar={() => setBaixa(null)} onConfirmar={async ({ valorCentavos, data }) => { await painel.registrarBaixa(baixa.id, valorCentavos, data); a.setAviso('Recebimento registrado.') }} />}
    </div>
  )
}

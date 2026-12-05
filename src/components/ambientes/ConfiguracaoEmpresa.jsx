import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Circle, ChevronDown, ChevronUp, ChevronRight, Building2, Wallet, TrendingUp, TrendingDown, CreditCard, UserRound, PiggyBank, Bell } from 'lucide-react'
import Modal from '../Modal'
import InputMoeda from '../InputMoeda'
import { usePushNotificacoes } from '../../hooks/usePushNotificacoes'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { hojeLocal } from '../../lib/empresaFinanceiro'
import { ETAPAS_EMPRESA, etapasConcluidas, progressoEmpresa } from '../../lib/configuracaoEmpresa'

// Card "Configure sua empresa" da Home do Almeida Empresas, no mesmo padrão do
// card de configuração do Individual: começa fechado, abre pela seta, mostra o
// progresso calculado a partir dos dados reais da empresa e some quando tudo
// estiver concluído. Equipe não faz parte da configuração (é opcional).
// Formulários reutilizados: lançamentos e contas abrem o formulário do
// financeiro empresarial (/empresas/financeiro?novo=...); reserva abre o
// formulário de meta da Home; saldo e dados usam as RPCs da empresa.
const ICONES = { dados: Building2, saldo: Wallet, receitas: TrendingUp, despesas: TrendingDown, cartoes: CreditCard, pro_labore: UserRound, reserva: PiggyBank, notificacoes: Bell }
const ETAPAS = ETAPAS_EMPRESA.map(e => ({ ...e, icone: ICONES[e.id] }))

export default function ConfiguracaoEmpresa({ painel, onAbrirReserva }) {
  const navigate = useNavigate()
  const push = usePushNotificacoes()
  const [aberto, setAberto] = useState(false)
  const [modal, setModal] = useState(null)
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const cfg = painel.config || {}
  const naoPossui = cfg.naoPossui || []
  const concluidas = useMemo(() => etapasConcluidas({ config: cfg, lancamentos: painel.lancamentos, metas: painel.metas, pushAtivo: push.ativado }), [cfg, painel.lancamentos, painel.metas, push.ativado])
  // Push existe no celular; no iPhone só depois de instalar o app (a etapa aparece com a orientação).
  const pushAplicavel = push.suportado || (push.ehiOS && !push.instalado)
  const progresso = progressoEmpresa({ concluidas, naoPossui, pushSuportado: pushAplicavel })

  if (painel.carregando || painel.legado || progresso.percentual === 100) return null

  async function executar(fn) {
    if (ocupado) return false
    setOcupado(true); setErro('')
    try { await fn(); return true } catch (e) { setErro(traduzirErro(e)); return false } finally { setOcupado(false) }
  }
  function acionar(e) {
    setErro('')
    if (e.id === 'dados') setModal({ tipo: 'dados', nome: cfg.nome || '', cnpj: cfg.cnpj || '', segmento: cfg.segmento || '' })
    else if (e.id === 'saldo') setModal({ tipo: 'saldo', valor: Math.abs(cfg.saldo || 0) / 100, negativo: (cfg.saldo || 0) < 0, data: cfg.data || hojeLocal() })
    else if (e.id === 'reserva') onAbrirReserva?.()
    else if (e.id === 'notificacoes') executar(() => push.ativar())
    else if (e.novo) navigate(`/empresas/financeiro?novo=${e.novo}`)
  }
  async function salvar(ev) {
    ev.preventDefault()
    const ok = modal.tipo === 'dados'
      ? await executar(() => { if (!modal.nome.trim()) throw new Error('Informe o nome da empresa.'); return painel.definirDados({ nome: modal.nome.trim(), cnpj: modal.cnpj, segmento: modal.segmento.trim() }) })
      : await executar(() => painel.definirSaldo(Math.round((Number(modal.valor) || 0) * 100) * (modal.negativo ? -1 : 1), modal.data))
    if (ok) setModal(null)
  }

  return (
    <section className="card bg-gradient-to-br from-marca/5 to-marca/10 border-2 border-marca/20" aria-label="Configure sua empresa" data-testid="config-empresa">
      <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto} aria-controls="config-empresa-etapas" className="w-full flex items-start justify-between gap-3 text-left">
        <span className="flex-1 min-w-0">
          <span className="block text-base font-bold text-gray-900">Configure sua empresa</span>
          <span className="block text-xs text-gray-600 mt-0.5">{progresso.feitas} de {progresso.total} etapas concluídas</span>
          <span className="block h-1.5 bg-gray-200 rounded-full overflow-hidden mt-1.5"><span className="block h-full bg-marca transition-all duration-500" style={{ width: `${progresso.percentual}%` }} /></span>
        </span>
        <span className="p-1 text-gray-500" aria-hidden="true">{aberto ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</span>
        <span className="sr-only">{aberto ? 'Recolher' : 'Expandir'}</span>
      </button>

      {aberto && (
        <div id="config-empresa-etapas" className="mt-3 space-y-2">
          {ETAPAS.map(e => {
            const feita = concluidas[e.id], marcada = e.naoPossui && naoPossui.includes(e.id) && !feita
            // Neste aparelho não há push (ex.: computador): a etapa aparece só como orientação, fora do progresso.
            if (e.id === 'notificacoes' && !pushAplicavel && !feita) return (
              <div key={e.id} data-etapa={e.id} className="flex items-center gap-3 p-3 rounded-lg border bg-white border-gray-200">
                <Circle size={20} className="text-gray-200 shrink-0" />
                <div className="flex-1 min-w-0"><p className="text-sm font-medium text-gray-700 flex items-center gap-2"><e.icone size={16} className="text-marca shrink-0" />{e.titulo}</p><p className="text-xs text-gray-500 mt-0.5">Ative pelo app no celular. Esta etapa não conta no progresso deste aparelho.</p></div>
              </div>
            )
            const Icone = e.icone
            return (
              <div key={e.id} data-etapa={e.id} className={`flex items-center gap-3 p-3 rounded-lg border ${feita ? 'bg-green-50 border-green-200' : marcada ? 'bg-gray-50 border-gray-200' : 'bg-white border-gray-200'}`}>
                {feita || marcada ? <CheckCircle2 size={20} className={feita ? 'text-green-600 shrink-0' : 'text-gray-400 shrink-0'} /> : <Circle size={20} className="text-gray-300 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium flex items-start gap-2 ${feita ? 'text-green-700' : 'text-gray-700'}`}>
                    <Icone size={16} className="text-marca shrink-0 mt-0.5" />
                    <span>{e.titulo}{e.essencial && !feita && <span className="ml-2 text-xs text-red-600 font-medium">essencial</span>}</span>
                  </p>
                  {marcada && <p className="text-xs text-gray-500 mt-0.5">Marcado como “Não possuo”. <button type="button" className="text-marca font-medium hover:underline" disabled={ocupado} onClick={() => executar(() => painel.marcarNaoPossui(e.id, false))}>Desfazer</button></p>}
                  {!feita && !marcada && e.naoPossui && <button type="button" className="text-xs text-gray-500 hover:text-gray-700 underline mt-0.5" disabled={ocupado} onClick={() => executar(() => painel.marcarNaoPossui(e.id, true))}>Não possuo</button>}
                  {e.id === 'notificacoes' && !feita && push.ehiOS && !push.instalado && <p className="text-xs text-gray-500 mt-0.5">No iPhone, adicione o app à tela de início para ativar.</p>}
                  {e.id === 'saldo' && !feita && <p className="text-xs text-gray-500 mt-0.5">Pode ser R$ 0,00.</p>}
                </div>
                {!feita && !marcada && (
                  <button type="button" onClick={() => acionar(e)} disabled={ocupado || (e.id === 'notificacoes' && (push.carregando || !push.suportado))} aria-label={`${e.id === 'notificacoes' ? 'Ativar' : 'Preencher'}: ${e.titulo}`}
                    className="shrink-0 inline-flex items-center gap-1 text-xs text-white bg-marca hover:bg-marca/90 font-medium px-3 py-1.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed">
                    {e.id === 'notificacoes' ? 'Ativar' : 'Preencher'}<ChevronRight size={14} />
                  </button>
                )}
              </div>
            )
          })}
          {erro && !modal && <p role="alert" className="text-sm text-red-600">{erro}</p>}
          <p className="text-xs text-gray-500">Convidar uma equipe é opcional e fica em Usuários e acessos.</p>
        </div>
      )}

      {modal && (
        <Modal aberto onFechar={() => !ocupado && setModal(null)} titulo={modal.tipo === 'dados' ? 'Dados da empresa' : 'Saldo inicial do caixa'}>
          <form className="space-y-3" onSubmit={salvar}>
            {modal.tipo === 'dados' ? (
              <>
                <label className="label block">Nome da empresa<input className="input mt-1" required maxLength={80} value={modal.nome} onChange={ev => setModal({ ...modal, nome: ev.target.value })} /></label>
                <label className="label block">CNPJ (opcional)<input className="input mt-1" inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" value={modal.cnpj} onChange={ev => setModal({ ...modal, cnpj: ev.target.value })} /></label>
                <label className="label block">Segmento (opcional)<input className="input mt-1" maxLength={60} placeholder="Ex.: comércio, serviços" value={modal.segmento} onChange={ev => setModal({ ...modal, segmento: ev.target.value })} /></label>
              </>
            ) : (
              <>
                <p className="text-sm text-gray-600">Informe o saldo em caixa da empresa na data escolhida. Se a empresa está começando agora, deixe R$ 0,00.</p>
                <label className="label block">Saldo em caixa<InputMoeda valor={modal.valor} onChangeValor={v => setModal({ ...modal, valor: v })} className="input mt-1" /></label>
                <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={modal.negativo} onChange={ev => setModal({ ...modal, negativo: ev.target.checked })} /> Saldo negativo</label>
                <label className="label block">Data de referência<input className="input mt-1" type="date" required max={hojeLocal()} value={modal.data} onChange={ev => setModal({ ...modal, data: ev.target.value })} /></label>
                <p className="text-xs text-gray-500">Movimentações anteriores a essa data não alteram o saldo disponível.</p>
              </>
            )}
            {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
            <button className="btn-primary w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
          </form>
        </Modal>
      )}
    </section>
  )
}

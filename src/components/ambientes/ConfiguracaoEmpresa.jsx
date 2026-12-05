import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Wallet, TrendingUp, TrendingDown, CreditCard, UserRound, PiggyBank } from 'lucide-react'
import Modal from '../Modal'
import InputMoeda from '../InputMoeda'
import CardProgressivo from '../CardProgressivo'
import { useAuth } from '../../contexts/AuthContext'
import { useEtapasAparelho } from '../../hooks/useEtapasAparelho'
import { traduzirErro } from '../../lib/errosAmigaveis'
import { hojeLocal } from '../../lib/empresaFinanceiro'
import { ETAPAS_EMPRESA, etapasConcluidas } from '../../lib/configuracaoEmpresa'
// Card "Configure sua empresa" da Home do Almeida Empresas, no mesmo padrão
// progressivo do Individual: uma etapa pendente por vez, calculada a partir
// dos dados reais da empresa; some quando tudo estiver resolvido. Equipe não
// faz parte da configuração (é opcional). Lançamentos e contas abrem o
// formulário do financeiro empresarial (/empresas/financeiro?novo=...);
// reserva abre o formulário de meta da Home; saldo e dados usam as RPCs da empresa.
// Notificações e instalação são do aparelho e não se repetem entre ambientes.
const ICONES = { dados: Building2, saldo: Wallet, receitas: TrendingUp, despesas: TrendingDown, cartoes: CreditCard, pro_labore: UserRound, reserva: PiggyBank }
const DESCRICOES = { dados: 'Nome, CNPJ e segmento.', saldo: 'Saldo em caixa hoje. Pode ser R$ 0,00.', receitas: 'Vendas e outras entradas.', despesas: 'Custos fixos e variáveis.', cartoes: 'Cartões usados pela empresa.', pro_labore: 'Retirada mensal dos sócios.', reserva: 'Quanto manter guardado em caixa.' }
const ETAPAS = ETAPAS_EMPRESA.filter(e => e.id !== 'notificacoes').map(e => ({ ...e, icone: ICONES[e.id], descricao: DESCRICOES[e.id] }))
export default function ConfiguracaoEmpresa({ painel, onAbrirReserva }) {
  const navigate = useNavigate()
  const { usuario } = useAuth()
  const aparelho = useEtapasAparelho(usuario?.id)
  const [modal, setModal] = useState(null)
  const [adiadas, setAdiadas] = useState({})
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const cfg = painel.config || {}
  const naoPossui = cfg.naoPossui || []
  const concluidas = useMemo(() => etapasConcluidas({ config: cfg, lancamentos: painel.lancamentos, metas: painel.metas }), [cfg, painel.lancamentos, painel.metas])
  const todas = [
    ...ETAPAS.map(e => ({ ...e, resolvida: concluidas[e.id] || (e.naoPossui && naoPossui.includes(e.id)) })),
    ...aparelho.etapas.filter(e => e.aplicavel || e.feita).map(e => ({ ...e, resolvida: e.feita || e.adiada })),
  ]
  const resolvidas = todas.filter(e => e.resolvida).length
  const atual = todas.find(e => !e.resolvida && !adiadas[e.id])
  if (painel.carregando || painel.legado || resolvidas === todas.length || (!atual && !modal)) return null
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
    else if (e.executar) executar(() => e.executar())
    else if (e.novo) navigate(`/empresas/financeiro?novo=${e.novo}`)
  }
  function maisTarde(e) {
    setErro('')
    if (e.maisTarde) aparelho.adiar(e.id)
    else setAdiadas(a => ({ ...a, [e.id]: true }))
  }
  async function salvar(ev) {
    ev.preventDefault()
    const ok = modal.tipo === 'dados'
      ? await executar(() => { if (!modal.nome.trim()) throw new Error('Informe o nome da empresa.'); return painel.definirDados({ nome: modal.nome.trim(), cnpj: modal.cnpj, segmento: modal.segmento.trim() }) })
      : await executar(() => painel.definirSaldo(Math.round((Number(modal.valor) || 0) * 100) * (modal.negativo ? -1 : 1), modal.data))
    if (ok) setModal(null)
  }
  return (
    <>
      {atual && (
        <CardProgressivo
          testId="config-empresa"
          titulo="Configure sua empresa"
          percentual={Math.round(resolvidas / todas.length * 100)}
          etapa={atual}
          ocupado={ocupado}
          erro={!modal ? (erro || (atual.id === 'notificacoes' ? aparelho.erro : '')) : ''}
          onAcao={() => acionar(atual)}
          onNaoPossuo={atual.naoPossui ? () => executar(() => painel.marcarNaoPossui(atual.id, true)) : undefined}
          onMaisTarde={() => maisTarde(atual)}
        />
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
    </>
  )
}

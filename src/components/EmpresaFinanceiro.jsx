import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Trash2, Plus, Download, Search, Wallet, History, Check } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from './Modal'
import { permissoesEfetivas } from '../lib/afAcessos'
import { categoriasDisponiveis, rotuloCategoria, realizado, emAberto, statusLancamento, ROTULO_STATUS, resumoEmpresa, fluxoCaixa, porCategoria, resumoMensal, mesAnterior, variacao, filtrarLancamentos, gerarCSV, validarLancamento, centavosDe, hojeLocal, podeExcluirLancamento } from '../lib/empresaFinanceiro.js'

// Financeiro do Almeida Empresas. Isolado por empresa (RLS por papel);
// não altera o saldo pessoal nem os grupos familiares.
const moeda = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(n) || 0) / 100)
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
const mesBR = chave => { const [a, m] = chave.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }) }
const CAMPOS = 'id,tipo,descricao,valor_centavos,data,categoria,situacao,vencimento,valor_realizado_centavos'
const ABAS = [['painel', 'Painel'], ['lancamentos', 'Lançamentos'], ['contas', 'Contas'], ['fluxo', 'Fluxo de caixa'], ['relatorios', 'Relatórios'], ['historico', 'Histórico']]
const ACOES = { criou: 'criou', editou: 'editou', excluiu: 'excluiu', pagamento: 'registrou pagamento em', estorno: 'estornou pagamento em' }

// Formulário inicial aberto por ?novo= (atalho "Registrar" e card "Configure sua empresa").
const NOVO = {
  '1': { situacao: 'realizado' },
  receita: { situacao: 'realizado', tipo: 'receita', categoria: 'vendas' },
  despesa: { situacao: 'realizado', tipo: 'despesa', categoria: 'fornecedores' },
  cartao: { situacao: 'previsto', tipo: 'despesa', categoria: 'cartao', descricao: 'Fatura do cartão empresarial' },
  'pro-labore': { situacao: 'previsto', tipo: 'despesa', categoria: 'pro_labore', descricao: 'Pró-labore' },
}

export default function EmpresaFinanceiro({ empresaId, papel, abrirNovoAoCarregar = false }) {
  // Permissões individuais validadas no servidor (RLS e RPCs); aqui só escondem o que não é permitido.
  const [permServidor, setPermServidor] = useState(null)
  const perm = permissoesEfetivas(papel, permServidor)
  const pode = perm.lancar
  const podePagar = perm.pagar
  const podeExcluir = ['titular', 'admin'].includes(papel)
  const hoje = hojeLocal()
  const [aba, setAba] = useState('painel')
  const [dados, setDados] = useState([]), [movs, setMovs] = useState([]), [cats, setCats] = useState([]), [historico, setHistorico] = useState([])
  const [config, setConfig] = useState({ saldo: 0, data: null })
  const [legado, setLegado] = useState(false), [erro, setErro] = useState(''), [aviso, setAviso] = useState(''), [carregando, setCarregando] = useState(true), [busy, setBusy] = useState(false)
  const [form, setForm] = useState(null), [pagamento, setPagamento] = useState(null), [estorno, setEstorno] = useState(null), [saldoForm, setSaldoForm] = useState(null), [novaCat, setNovaCat] = useState('')
  const [filtro, setFiltro] = useState({ busca: '', tipo: '', categoria: '', status: '', inicio: '', fim: '' })
  const [mesRel, setMesRel] = useState(() => hojeLocal().slice(0, 7))
  const trava = useRef(false)

  async function carregar() {
    setCarregando(true)
    const r = await supabase.from('af_empresa_lancamentos').select(CAMPOS).eq('empresa_id', empresaId).order('data', { ascending: false }).limit(1000)
    if (r.error && (r.error.code === '42703' || /column/i.test(r.error.message || ''))) {
      // Banco sem a migration do financeiro v2: mantém o registro simples.
      const b = await supabase.from('af_empresa_lancamentos').select('id,tipo,descricao,valor_centavos,data').eq('empresa_id', empresaId).order('data', { ascending: false }).limit(1000)
      setLegado(true)
      setDados((b.data || []).map(l => ({ ...l, situacao: 'realizado', categoria: 'outros' })))
      setErro(b.error ? b.error.message : '')
      setCarregando(false)
      return
    }
    if (r.error) { setDados([]); setErro(r.error.message); setCarregando(false); return }
    setLegado(false)
    setDados(r.data || [])
    const [m, c, cfg] = await Promise.all([
      supabase.from('af_empresa_movimentos').select('id,lancamento_id,valor_centavos,data,estornado,estornado_em,motivo_estorno').eq('empresa_id', empresaId).order('data', { ascending: false }).limit(2000),
      supabase.from('af_empresa_categorias').select('id,nome,tipo').eq('empresa_id', empresaId).order('nome'),
      supabase.rpc('af_empresa_fin_config', { p_empresa: empresaId }),
    ])
    setMovs(m.data || [])
    setCats(c.data || [])
    if (!cfg.error && cfg.data) { setConfig({ saldo: Number(cfg.data.saldo_inicial_centavos) || 0, data: cfg.data.saldo_inicial_data || null }); setPermServidor(cfg.data.permissoes || null) }
    setErro([m.error, c.error, cfg.error].filter(Boolean).map(e => e.message).join(' • '))
    setCarregando(false)
  }
  async function carregarHistorico() {
    const { data, error } = await supabase.rpc('af_empresa_historico', { p_empresa: empresaId, p_limite: 100 })
    if (error) setErro(error.message)
    else setHistorico(data || [])
  }
  useEffect(() => { carregar() }, [empresaId])
  // Atalho "Registrar" do Almeida Empresas: abre o formulário após carregar.
  const novoAberto = useRef(false)
  useEffect(() => {
    const chave = abrirNovoAoCarregar === true ? '1' : abrirNovoAoCarregar
    const preset = chave && NOVO[chave]
    if (preset && pode && !carregando && !novoAberto.current) {
      novoAberto.current = true
      if (preset.situacao === 'previsto') setAba('contas')
      // Banco sem o financeiro v2 só registra lançamentos realizados.
      abrirNovo(legado ? 'realizado' : preset.situacao, legado ? { tipo: preset.tipo, descricao: preset.descricao } : preset)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNovoAoCarregar, pode, carregando])
  useEffect(() => { if (aba === 'historico' && perm.relatorios && !legado) carregarHistorico() }, [aba, empresaId, legado, perm.relatorios])

  // Uma ação por vez: evita lançamentos ou pagamentos duplicados por toque repetido.
  async function executar(fn, msg) {
    if (trava.current) return false
    trava.current = true; setBusy(true); setErro(''); setAviso('')
    try { await fn(); if (msg) setAviso(msg); await carregar(); if (aba === 'historico') await carregarHistorico(); return true }
    catch (e) { setErro(e.message || 'Não foi possível concluir a operação.'); return false }
    finally { trava.current = false; setBusy(false) }
  }

  const resumo = useMemo(() => resumoEmpresa({ lancamentos: dados, movimentos: movs, saldoInicial: config.saldo, saldoInicialData: config.data, hoje }), [dados, movs, config, hoje])
  const fluxo = useMemo(() => fluxoCaixa({ lancamentos: dados, movimentos: movs, saldoInicial: config.saldo, saldoInicialData: config.data, hoje }), [dados, movs, config, hoje])
  const filtrados = useMemo(() => filtrarLancamentos(dados, { ...filtro, hoje }), [dados, filtro, hoje])
  const contas = useMemo(() => dados.filter(l => l.situacao === 'previsto').sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))), [dados])
  const todasCats = useMemo(() => categoriasDisponiveis('', cats), [cats])

  function abrirNovo(situacao, preset = {}) {
    setErro('')
    const tipo = preset.tipo || 'receita'
    setForm({ tipo, situacao, descricao: preset.descricao || '', categoria: preset.categoria || (tipo === 'receita' ? 'vendas' : 'fornecedores'), valor: '', data: hoje, vencimento: situacao === 'previsto' ? hoje : '', pago: 0 })
  }
  function abrirEdicao(l) { setErro(''); setForm({ id: l.id, tipo: l.tipo, situacao: l.situacao, descricao: l.descricao, categoria: l.categoria || 'outros', valor: (l.valor_centavos / 100).toFixed(2), data: l.data, vencimento: l.vencimento || '', pago: l.valor_realizado_centavos || 0 }) }
  async function salvar(e) {
    e.preventDefault()
    const msg = validarLancamento(form)
    if (msg) { setErro(msg); return }
    const linha = { tipo: form.tipo, descricao: form.descricao.trim(), valor_centavos: centavosDe(form.valor), data: form.data }
    if (!legado) Object.assign(linha, { categoria: form.categoria, situacao: form.situacao, vencimento: form.situacao === 'previsto' ? form.vencimento : null })
    const ok = await executar(async () => {
      const { error } = form.id
        ? await supabase.from('af_empresa_lancamentos').update(linha).eq('id', form.id).eq('empresa_id', empresaId)
        : await supabase.from('af_empresa_lancamentos').insert({ ...linha, empresa_id: empresaId })
      if (error) throw error
    }, form.id ? 'Lançamento atualizado.' : 'Lançamento registrado.')
    if (ok) setForm(null)
  }
  function excluir(l) {
    if (!podeExcluirLancamento(l, movs)) { setErro('Estorne os pagamentos desta conta antes de excluí-la.'); return }
    if (!window.confirm('Excluir o lançamento ' + l.descricao + '? Ele continuará no histórico da empresa.')) return
    executar(async () => { const { error } = await supabase.rpc('af_empresa_excluir_lancamento', { p_id: l.id }); if (error) throw error }, 'Lançamento excluído.')
  }
  async function registrarPagamento(e) {
    e.preventDefault()
    const c = centavosDe(pagamento.valor)
    if (!Number.isSafeInteger(c) || c < 1 || c > emAberto(pagamento.conta)) { setErro('Informe um valor entre R$ 0,01 e o saldo em aberto.'); return }
    const ok = await executar(async () => {
      const { error } = await supabase.from('af_empresa_movimentos').insert({ lancamento_id: pagamento.conta.id, valor_centavos: c, data: pagamento.data })
      if (error) throw error
    }, pagamento.conta.tipo === 'receita' ? 'Recebimento registrado.' : 'Pagamento registrado.')
    if (ok) setPagamento(null)
  }
  async function salvarSaldo(e) {
    e.preventDefault()
    const c = centavosDe(saldoForm.valor)
    if (!Number.isSafeInteger(c)) { setErro('Informe um saldo válido.'); return }
    const ok = await executar(async () => {
      const { error } = await supabase.rpc('af_empresa_definir_saldo_inicial', { p_empresa: empresaId, p_valor: c, p_data: saldoForm.data || null })
      if (error) throw error
    }, 'Saldo inicial atualizado.')
    if (ok) setSaldoForm(null)
  }
  // Estorno: somente titular e administrador; o servidor valida e registra no histórico.
  async function confirmarEstorno(e) {
    e.preventDefault()
    const motivo = estorno.motivo.trim()
    if (motivo.length < 3) { setErro('Informe o motivo do estorno.'); return }
    const ok = await executar(async () => { const { error } = await supabase.rpc('af_empresa_estornar_movimento', { p_id: estorno.mov.id, p_motivo: motivo.slice(0, 200) }); if (error) throw error }, 'Estorno registrado.')
    if (ok) setEstorno(null)
  }
  function adicionarCategoria(e) {
    e.preventDefault()
    const nome = novaCat.trim().slice(0, 40)
    if (!nome) return
    executar(async () => { const { error } = await supabase.from('af_empresa_categorias').insert({ empresa_id: empresaId, nome, tipo: 'ambos' }); if (error) throw error; setNovaCat('') }, 'Categoria criada.')
  }
  function removerCategoria(c) {
    if (!window.confirm('Remover a categoria ' + c.nome + '? Os lançamentos já registrados mantêm o nome.')) return
    executar(async () => { const { error } = await supabase.from('af_empresa_categorias').delete().eq('id', c.id); if (error) throw error }, 'Categoria removida.')
  }
  function exportar() {
    const url = URL.createObjectURL(new Blob([gerarCSV(filtrados, hoje)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = 'almeida-empresas-lancamentos.csv'; a.click()
    URL.revokeObjectURL(url)
  }
  const campo = (k, v) => setFiltro(f => ({ ...f, [k]: v }))

  const Indicador = ({ t, v, k, children }) => <div className={'af-acesso-card af-indicador af-indicador-' + k}><p>{t}</p><strong>{moeda(v)}</strong>{children}</div>
  const Status = ({ l }) => { const s = statusLancamento(l, hoje); return <span className={'af-status af-status-' + s}>{ROTULO_STATUS[s]}{s !== 'pago' && s !== 'recebido' && realizado(l) > 0 ? ' · parcial' : ''}</span> }
  const Linha = ({ l }) => (
    <div className={'af-acesso-member'}>
      <div className={'flex-1 min-w-0'}>
        <strong className={'block truncate'}>{l.descricao}</strong>
        <p className={'text-xs text-gray-500'}>{dataBR(l.situacao === 'previsto' ? l.vencimento : l.data)} • {rotuloCategoria(l.categoria)} • {l.tipo === 'receita' ? 'Receita' : 'Despesa'}</p>
        {l.situacao === 'previsto' && <p className={'text-xs text-gray-500'}>{l.tipo === 'receita' ? 'Recebido' : 'Pago'} {moeda(realizado(l))} de {moeda(l.valor_centavos)}</p>}
      </div>
      <div className={'text-right shrink-0'}>
        <strong className={l.tipo === 'receita' ? 'af-valor-receita' : 'af-valor-despesa'}>{l.tipo === 'receita' ? '+ ' : '− '}{moeda(l.valor_centavos)}</strong>
        <div className={'mt-1'}><Status l={l} /></div>
      </div>
      {!legado && (pode || podePagar) && (
        <div className={'af-acesso-actions w-full sm:w-auto justify-end'}>
          {podePagar && l.situacao === 'previsto' && emAberto(l) > 0 && <button className={'btn-secondary text-sm'} disabled={busy} onClick={() => { setErro(''); setPagamento({ conta: l, valor: (emAberto(l) / 100).toFixed(2), data: hoje }) }}>{l.tipo === 'receita' ? 'Receber' : 'Pagar'}</button>}
          {pode && <button className={'touch-target rounded-lg text-gray-500 hover:bg-gray-100'} aria-label={'Editar lançamento'} title={'Editar'} disabled={busy} onClick={() => abrirEdicao(l)}><Pencil size={16} /></button>}
          {podeExcluir && <button className={'touch-target rounded-lg text-red-600 hover:bg-red-50'} aria-label={'Excluir lançamento'} title={podeExcluirLancamento(l, movs) ? 'Excluir' : 'Estorne os pagamentos antes de excluir'} disabled={busy || !podeExcluirLancamento(l, movs)} onClick={() => excluir(l)}><Trash2 size={16} /></button>}
        </div>
      )}
    </div>
  )

  const painel = (
    <div className={'space-y-4'}>
      <div className={'grid gap-2 grid-cols-2 lg:grid-cols-3'}>
        <Indicador t={'Saldo disponível'} v={resumo.saldo} k={resumo.saldo < 0 ? 'negativo' : 'saldo'} />
        <Indicador t={'Faturamento do mês'} v={resumo.faturamento} k={'receita'} />
        <Indicador t={'Despesas do mês'} v={resumo.despesasMes} k={'despesa'} />
        <Indicador t={'Resultado do mês'} v={resumo.resultado} k={resumo.resultado < 0 ? 'negativo' : 'saldo'} />
        <Indicador t={'Contas a receber'} v={resumo.aReceber} k={'receita'} />
        <Indicador t={'Contas a pagar'} v={resumo.aPagar} k={'despesa'} />
      </div>
      {resumo.atrasados > 0 && <div className={'af-alerta af-alerta-aviso'}>{resumo.atrasados === 1 ? '1 conta atrasada.' : resumo.atrasados + ' contas atrasadas.'}</div>}
      <div>
        <h3 className={'font-bold mb-1'}>Próximos vencimentos</h3>
        {resumo.proximos.length ? resumo.proximos.map(l => <Linha key={l.id} l={l} />) : <p className={'text-sm text-gray-500'}>Nenhuma conta em aberto.</p>}
      </div>
      {!legado && <p className={'text-xs text-gray-500'}>Saldo inicial: {moeda(config.saldo)}{config.data ? ' em ' + dataBR(config.data) : ''}. {podeExcluir && <button type={'button'} className={'text-marca font-semibold'} onClick={() => setSaldoForm({ valor: (config.saldo / 100).toFixed(2), data: config.data || hoje })}>Alterar</button>}</p>}
    </div>
  )

  const lancamentos = (
    <div className={'space-y-3'}>
      <div className={'grid gap-2 sm:grid-cols-2 lg:grid-cols-3'}>
        <label className={'af-acesso-field sm:col-span-2 lg:col-span-3'}>Pesquisar
          <span className={'relative block'}><Search size={16} className={'absolute left-3 top-1/2 -translate-y-1/2 text-gray-400'} /><input className={'input !pl-9'} value={filtro.busca} onChange={e => campo('busca', e.target.value)} placeholder={'Descrição ou categoria'} /></span>
        </label>
        <label className={'af-acesso-field'}>Tipo<select className={'input'} value={filtro.tipo} onChange={e => campo('tipo', e.target.value)}><option value={''}>Todos</option><option value={'receita'}>Receitas</option><option value={'despesa'}>Despesas</option></select></label>
        <label className={'af-acesso-field'}>Categoria<select className={'input'} value={filtro.categoria} onChange={e => campo('categoria', e.target.value)}><option value={''}>Todas</option>{todasCats.map(c => <option key={c.uid || c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className={'af-acesso-field'}>Status<select className={'input'} value={filtro.status} onChange={e => campo('status', e.target.value)}><option value={''}>Todos</option>{Object.entries(ROTULO_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className={'af-acesso-field'}>De<input className={'input'} type={'date'} value={filtro.inicio} onChange={e => campo('inicio', e.target.value)} /></label>
        <label className={'af-acesso-field'}>Até<input className={'input'} type={'date'} value={filtro.fim} onChange={e => campo('fim', e.target.value)} /></label>
      </div>
      <div className={'flex flex-wrap gap-2 justify-between items-center'}>
        <p className={'text-xs text-gray-500'}>{filtrados.length} de {dados.length} lançamentos</p>
        <div className={'af-acesso-actions'}>
          {pode && <button className={'btn-primary inline-flex items-center gap-2'} disabled={busy} onClick={() => abrirNovo('realizado')}><Plus size={16} /> Novo lançamento</button>}
          {perm.relatorios && <button className={'btn-secondary inline-flex items-center gap-2'} disabled={!filtrados.length} onClick={exportar}><Download size={16} /> Exportar CSV</button>}
        </div>
      </div>
      {filtrados.length ? filtrados.map(l => <Linha key={l.id} l={l} />) : <p className={'text-sm text-gray-500'}>Nenhum lançamento encontrado.</p>}
      {!legado && (
        <div className={'pt-3 border-t border-gray-100'}>
          <h3 className={'font-bold mb-2'}>Categorias personalizadas</h3>
          {cats.length ? <div className={'flex flex-wrap gap-2'}>{cats.map(c => <span key={c.id} className={'af-acesso-role'}>{c.nome}{podeExcluir && <button type={'button'} className={'ml-1 px-1'} aria-label={'Remover categoria ' + c.nome} onClick={() => removerCategoria(c)}>×</button>}</span>)}</div> : <p className={'text-sm text-gray-500'}>Use as categorias padrão ou crie as da sua empresa.</p>}
          {pode && <form className={'af-acesso-select mt-2'} onSubmit={adicionarCategoria}><input className={'input'} maxLength={40} value={novaCat} onChange={e => setNovaCat(e.target.value)} placeholder={'Nova categoria'} /><button className={'btn-secondary'} disabled={busy || !novaCat.trim()}>Adicionar</button></form>}
        </div>
      )}
    </div>
  )

  const contasAba = legado ? <div className="af-alerta af-alerta-aviso">Contas a pagar e receber ficam disponíveis após a atualização do banco de dados.</div> : (
    <div className="space-y-3">
      <div className="grid gap-2 grid-cols-2">
        <Indicador t="A receber" v={resumo.aReceber} k="receita" />
        <Indicador t="A pagar" v={resumo.aPagar} k="despesa" />
      </div>
      {pode && <div className="af-acesso-actions"><button className="btn-primary inline-flex items-center gap-2" disabled={busy} onClick={() => abrirNovo('previsto')}><Plus size={16} /> Nova conta</button></div>}
      {contas.length ? contas.map(l => <div key={l.id}><Linha l={l} />{movs.some(m => m.lancamento_id === l.id) && <ul className="ml-3 mt-1 space-y-0.5 text-xs text-gray-500">{movs.filter(m => m.lancamento_id === l.id).map(m => <li key={m.id} className={'flex flex-wrap items-center gap-2'}><span className={m.estornado ? 'line-through' : ''}>{dataBR(m.data)} — {l.tipo === 'receita' ? 'recebido' : 'pago'} {moeda(m.valor_centavos)}</span>{m.estornado ? <span>Estornado em {dataBR(m.estornado_em)}: {m.motivo_estorno}</span> : podeExcluir && <button type={'button'} className={'text-red-600 font-semibold'} disabled={busy} onClick={() => { setErro(''); setEstorno({ mov: m, conta: l, motivo: '' }) }}>Estornar</button>}</li>)}</ul>}</div>) : <p className="text-sm text-gray-500">Nenhuma conta a pagar ou receber.</p>}
    </div>
  )

  const fluxoAba = (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="af-acesso-table">
          <thead><tr><th>Mês</th><th>Entradas realizadas</th><th>Saídas realizadas</th><th>Entradas previstas</th><th>Saídas previstas</th><th>Saldo projetado</th></tr></thead>
          <tbody>{fluxo.map(f => <tr key={f.mes}><td className="capitalize">{mesBR(f.mes)}</td><td className="af-valor-receita">{moeda(f.entradasRealizadas)}</td><td className="af-valor-despesa">{moeda(f.saidasRealizadas)}</td><td>{moeda(f.entradasPrevistas)}</td><td>{moeda(f.saidasPrevistas)}</td><td className={f.saldoProjetado < 0 ? 'af-valor-despesa' : ''}><strong>{moeda(f.saldoProjetado)}</strong></td></tr>)}</tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Saldo atual {moeda(resumo.saldo)}. Contas atrasadas entram no mês atual. A projeção considera somente as contas cadastradas.</p>
    </div>
  )

  const atual = resumoMensal({ lancamentos: dados, movimentos: movs, mes: mesRel })
  const anterior = resumoMensal({ lancamentos: dados, movimentos: movs, mes: mesAnterior(mesRel) })
  const [anoRel, numeroMesRel] = mesRel.split('-').map(Number)
  const ultimoDiaRel = new Date(anoRel, numeroMesRel, 0).getDate()
  const categoriasMes = porCategoria({ lancamentos: dados, movimentos: movs, inicio: mesRel + '-01', fim: mesRel + '-' + ultimoDiaRel })
  const Var = ({ a, b }) => { const v = variacao(a, b); return <span className="block text-xs text-gray-500 mt-1">{v == null ? 'Sem base no mês anterior' : (v > 0 ? '+' : '') + v.toLocaleString('pt-BR') + '% vs. mês anterior'}</span> }

  const relatorios = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2 justify-between">
        <label className="af-acesso-field">Mês<input className="input" type="month" value={mesRel} onChange={e => e.target.value && setMesRel(e.target.value)} /></label>
        <button className="btn-secondary inline-flex items-center gap-2" disabled={!filtrados.length} onClick={exportar}><Download size={16} /> Exportar CSV</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Indicador t="Receitas" v={atual.receitas} k="receita"><Var a={atual.receitas} b={anterior.receitas} /></Indicador>
        <Indicador t="Despesas" v={atual.despesas} k="despesa"><Var a={atual.despesas} b={anterior.despesas} /></Indicador>
        <Indicador t="Resultado" v={atual.resultado} k={atual.resultado < 0 ? 'negativo' : 'saldo'}><Var a={atual.resultado} b={anterior.resultado} /></Indicador>
      </div>
      <div>
        <h3 className="font-bold mb-1">Por categoria</h3>
        {categoriasMes.length ? categoriasMes.map(c => <div key={c.tipo + c.categoria} className="af-acesso-member"><div className="flex-1 min-w-0"><strong>{c.nome}</strong><p className="text-xs text-gray-500">{c.tipo === 'receita' ? 'Receita' : 'Despesa'}</p></div><strong className={c.tipo === 'receita' ? 'af-valor-receita' : 'af-valor-despesa'}>{moeda(c.total)}</strong></div>) : <p className="text-sm text-gray-500">Sem movimentações realizadas neste mês.</p>}
      </div>
      <p className="text-xs text-gray-500">O CSV exporta os lançamentos com os filtros da aba Lançamentos.</p>
    </div>
  )

  const historicoAba = !perm.relatorios ? <p className="text-sm text-gray-500">O histórico é visível para administradores e para quem tem a permissão de relatórios.</p>
    : legado ? <div className="af-alerta af-alerta-aviso">O histórico fica disponível após a atualização do banco de dados.</div>
    : historico.length ? <div>{historico.map(h => <div key={h.id} className="af-acesso-member"><History size={18} className="text-marca shrink-0" /><div className="flex-1 min-w-0"><p className="text-sm"><strong>{h.usuario_nome}</strong> {ACOES[h.acao] || h.acao} <strong>{h.descricao || 'lançamento'}</strong>{h.valor_centavos != null ? ' — ' + moeda(h.valor_centavos) : ''}</p><p className="text-xs text-gray-500">{new Date(h.criado_em).toLocaleString('pt-BR')}</p></div></div>)}</div>
    : <p className="text-sm text-gray-500">Nenhuma movimentação registrada.</p>

  // Fluxo, relatórios e histórico dependem da permissão de relatórios.
  const abasVisiveis = ABAS.filter(([id]) => perm.relatorios || !['fluxo', 'relatorios', 'historico'].includes(id))
  const abaAtual = abasVisiveis.some(([id]) => id === aba) ? aba : 'painel'
  const conteudo = !perm.ver_financeiro
    ? <p className="text-sm text-gray-500">Seu acesso a esta empresa não inclui a visualização financeira. Peça ao administrador para liberar, se precisar.</p>
    : { painel, lancamentos, contas: contasAba, fluxo: fluxoAba, relatorios, historico: historicoAba }[abaAtual]
  const fecharSe = fn => () => { if (!busy) fn(null) }

  return (
    <section className="af-acesso-card space-y-4 lg:col-span-2">
      <div className="af-acesso-title"><span className="af-comercial-icon"><Wallet size={24} /></span><div className="flex-1 min-w-0"><h2>Financeiro empresarial</h2><p>Registros exclusivos da empresa. Não alteram seu saldo pessoal nem os grupos familiares.</p></div></div>
      {legado && <div className="af-alerta af-alerta-aviso">Este banco ainda não recebeu a atualização do financeiro empresarial. Edição, contas, categorias e histórico ficam disponíveis após a migration.</div>}
      {erro && <div role="alert" className="af-acesso-error">{erro}</div>}
      {aviso && <div role="status" className="af-alerta af-alerta-sucesso"><Check size={16} className="shrink-0" /><span>{aviso}</span></div>}
      {perm.ver_financeiro && <div className="af-acesso-tabs" role="tablist">{abasVisiveis.map(([id, nome]) => <button type="button" role="tab" key={id} aria-selected={abaAtual === id} onClick={() => setAba(id)}>{nome}</button>)}</div>}
      {carregando && !dados.length ? <p className="text-sm text-gray-500">Carregando financeiro…</p> : conteudo}

      {form && <Modal aberto={true} onFechar={fecharSe(setForm)} titulo={form.id ? 'Editar lançamento' : form.situacao === 'previsto' ? 'Nova conta a pagar ou receber' : 'Novo lançamento'}>
        <form className="space-y-3" onSubmit={salvar}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="af-acesso-field">Tipo<select className="input" value={form.tipo} disabled={form.pago > 0} onChange={e => { const tipo = e.target.value; const serve = categoriasDisponiveis(tipo, cats).some(c => c.id === form.categoria); setForm({ ...form, tipo, categoria: serve ? form.categoria : (tipo === 'receita' ? 'vendas' : 'fornecedores') }) }}><option value="receita">Receita</option><option value="despesa">Despesa</option></select></label>
            {!legado && <label className="af-acesso-field">Situação<select className="input" value={form.situacao} disabled={form.pago > 0} onChange={e => setForm({ ...form, situacao: e.target.value, vencimento: e.target.value === 'previsto' ? (form.vencimento || hoje) : '' })}><option value="realizado">Já realizado</option><option value="previsto">{form.tipo === 'receita' ? 'Conta a receber' : 'Conta a pagar'}</option></select></label>}
            <label className="af-acesso-field sm:col-span-2">Descrição<input className="input" required maxLength={160} value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} /></label>
            {!legado && <label className="af-acesso-field">Categoria<select className="input" value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}>{categoriasDisponiveis(form.tipo, cats).map(c => <option key={c.uid || c.id} value={c.id}>{c.nome}</option>)}</select></label>}
            <label className="af-acesso-field">Valor (R$)<input className="input" type="number" inputMode="decimal" step="0.01" min="0.01" required value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></label>
            <label className="af-acesso-field">{form.situacao === 'previsto' ? 'Data de emissão' : 'Data'}<input className="input" type="date" required value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} /></label>
            {form.situacao === 'previsto' && <label className="af-acesso-field">Vencimento<input className="input" type="date" required value={form.vencimento} onChange={e => setForm({ ...form, vencimento: e.target.value })} /></label>}
          </div>
          {form.pago > 0 && <p className="text-xs text-gray-500">Já {form.tipo === 'receita' ? 'recebido' : 'pago'}: {moeda(form.pago)}. O valor não pode ficar abaixo disso; tipo e situação ficam bloqueados.</p>}
          <div className="af-acesso-actions justify-end"><button type="button" className="btn-secondary" disabled={busy} onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
        </form>
      </Modal>}

      {pagamento && <Modal aberto={true} onFechar={fecharSe(setPagamento)} titulo={pagamento.conta.tipo === 'receita' ? 'Registrar recebimento' : 'Registrar pagamento'}>
        <form className="space-y-3" onSubmit={registrarPagamento}>
          <p className="text-sm">{pagamento.conta.descricao}: em aberto {moeda(emAberto(pagamento.conta))}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="af-acesso-field">Valor (R$)<input className="input" type="number" inputMode="decimal" step="0.01" min="0.01" max={(emAberto(pagamento.conta) / 100).toFixed(2)} required value={pagamento.valor} onChange={e => setPagamento({ ...pagamento, valor: e.target.value })} /></label>
            <label className="af-acesso-field">Data<input className="input" type="date" required value={pagamento.data} onChange={e => setPagamento({ ...pagamento, data: e.target.value })} /></label>
          </div>
          <p className="text-xs text-gray-500">Pagamentos parciais ficam no histórico da conta.</p>
          <div className="af-acesso-actions justify-end"><button type="button" className="btn-secondary" disabled={busy} onClick={() => setPagamento(null)}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Confirmar'}</button></div>
        </form>
      </Modal>}

      {saldoForm && <Modal aberto={true} onFechar={fecharSe(setSaldoForm)} titulo="Saldo inicial da empresa">
        <form className="space-y-3" onSubmit={salvarSaldo}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="af-acesso-field">Saldo (R$)<input className="input" type="number" inputMode="decimal" step="0.01" required value={saldoForm.valor} onChange={e => setSaldoForm({ ...saldoForm, valor: e.target.value })} /></label>
            <label className="af-acesso-field">Data de referência<input className="input" type="date" value={saldoForm.data || ''} onChange={e => setSaldoForm({ ...saldoForm, data: e.target.value })} /></label>
          </div>
          <p className="text-xs text-gray-500">Movimentações anteriores a essa data não alteram o saldo disponível.</p>
          <div className="af-acesso-actions justify-end"><button type="button" className="btn-secondary" disabled={busy} onClick={() => setSaldoForm(null)}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
        </form>
      </Modal>}

      {estorno && <Modal aberto={true} onFechar={fecharSe(setEstorno)} titulo={estorno.conta.tipo === 'receita' ? 'Estornar recebimento' : 'Estornar pagamento'}>
        <form className={'space-y-3'} onSubmit={confirmarEstorno}>
          <p className={'text-sm'}>{estorno.conta.descricao}: {moeda(estorno.mov.valor_centavos)} em {dataBR(estorno.mov.data)}</p>
          <label className={'af-acesso-field'}>Motivo do estorno<textarea className={'input'} required minLength={3} maxLength={200} rows={3} value={estorno.motivo} onChange={e => setEstorno({ ...estorno, motivo: e.target.value })} /></label>
          <p className={'text-xs text-gray-500'}>O pagamento original e o estorno ficam no histórico. O valor volta a ficar em aberto.</p>
          <div className={'af-acesso-actions justify-end'}><button type={'button'} className={'btn-secondary'} disabled={busy} onClick={() => setEstorno(null)}>Cancelar</button><button className={'btn-primary'} disabled={busy || estorno.motivo.trim().length < 3}>{busy ? 'Estornando…' : 'Confirmar estorno'}</button></div>
        </form>
      </Modal>}
    </section>
  )
}

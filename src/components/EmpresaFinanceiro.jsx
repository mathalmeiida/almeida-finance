import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Trash2, Plus, Download, Search, Wallet, History, Check, Repeat } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from './Modal'
import InputMoeda from './InputMoeda'
import { categoriasDisponiveis, rotuloCategoria, realizado, emAberto, statusLancamento, ROTULO_STATUS, resumoEmpresa, fluxoCaixa, porCategoria, resumoMensal, mesAnterior, variacao, validarLancamento, centavosDe, hojeLocal, podeExcluirLancamento } from '../lib/empresaFinanceiro.js'
import { filtrarEmpresa, gerarCSVEmpresa, gerarSerie } from '../lib/empresaInteligencia.js'
import { lerLancamentosEmpresa } from '../hooks/useEmpresaPainel'
import { traduzirErro } from '../lib/errosAmigaveis'

// Financeiro do Almeida Empresas. Isolado por empresa (RLS por papel);
// não altera o saldo pessoal nem os grupos familiares.
const moeda = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(n) || 0) / 100)
const dataBR = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')
const mesBR = chave => { const [a, m] = chave.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }) }
const ABAS = [['painel', 'Painel'], ['lancamentos', 'Lançamentos'], ['contas', 'Contas'], ['fluxo', 'Fluxo de caixa'], ['relatorios', 'Relatórios'], ['historico', 'Histórico']]
const ACOES = { criou: 'criou', editou: 'editou', excluiu: 'excluiu', pagamento: 'registrou pagamento em', estorno: 'estornou pagamento em', fechamento: 'fechou o', reabertura: 'reabriu o', conversao: 'converteu em venda:' }
const ISO = /^\d{4}-\d{2}-\d{2}$/
const novoId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)))

// parametros (opcional, da URL): novo=1, tipo, situacao, data, categoria, aba, status.
export default function EmpresaFinanceiro({ empresaId, papel, abrirNovoAoCarregar = false, parametros = {} }) {
  const pode = ['titular', 'admin', 'gestor'].includes(papel)
  const podeExcluir = ['titular', 'admin'].includes(papel)
  const hoje = hojeLocal()
  const abaInicial = ABAS.some(([id]) => id === parametros.aba) ? parametros.aba : 'painel'
  const [aba, setAba] = useState(abaInicial)
  const [dados, setDados] = useState([]), [movs, setMovs] = useState([]), [cats, setCats] = useState([]), [historico, setHistorico] = useState([])
  const [config, setConfig] = useState({ saldo: 0, data: null })
  const [contatos, setContatos] = useState([]), [v4, setV4] = useState(false)
  const [legado, setLegado] = useState(false), [v3, setV3] = useState(false), [erro, setErro] = useState(''), [aviso, setAviso] = useState(''), [carregando, setCarregando] = useState(true), [busy, setBusy] = useState(false)
  const [form, setForm] = useState(null), [pagamento, setPagamento] = useState(null), [estorno, setEstorno] = useState(null), [saldoForm, setSaldoForm] = useState(null), [novaCat, setNovaCat] = useState(''), [exclusao, setExclusao] = useState(null)
  const [filtro, setFiltro] = useState({ busca: '', tipo: ['receita', 'despesa'].includes(parametros.tipo) && !parametros.novo ? parametros.tipo : '', categoria: '', status: Object.keys(ROTULO_STATUS).includes(parametros.status) ? parametros.status : '', inicio: '', fim: '' })
  const [mesRel, setMesRel] = useState(() => hojeLocal().slice(0, 7))
  const trava = useRef(false)

  async function carregar() {
    setCarregando(true)
    const r = await lerLancamentosEmpresa(empresaId, 1000)
    if (r.versao === 1) {
      // Banco sem a migration do financeiro v2: mantém o registro simples.
      setLegado(true); setV3(false)
      setDados(r.data || [])
      setErro(r.error ? traduzirErro(r.error) : '')
      setCarregando(false)
      return
    }
    if (r.error) { setDados([]); setErro(traduzirErro(r.error)); setCarregando(false); return }
    setLegado(false); setV3(r.versao >= 3); setV4(r.versao >= 4)
    setDados(r.data || [])
    if (r.versao >= 4) {
      const ct = await supabase.from('af_empresa_contatos').select('id,nome,tipo').eq('empresa_id', empresaId).order('nome').limit(1000)
      setContatos(ct.error ? [] : ct.data || [])
    }
    const [m, c, cfg] = await Promise.all([
      supabase.from('af_empresa_movimentos').select('id,lancamento_id,valor_centavos,data,estornado,estornado_em,motivo_estorno').eq('empresa_id', empresaId).order('data', { ascending: false }).limit(2000),
      supabase.from('af_empresa_categorias').select('id,nome,tipo').eq('empresa_id', empresaId).order('nome'),
      supabase.rpc('af_empresa_fin_config', { p_empresa: empresaId }),
    ])
    setMovs(m.data || [])
    setCats(c.data || [])
    if (!cfg.error && cfg.data) setConfig({ saldo: Number(cfg.data.saldo_inicial_centavos) || 0, data: cfg.data.saldo_inicial_data || null })
    setErro([m.error, c.error, cfg.error].filter(Boolean).map(e => e.message).join(' • '))
    setCarregando(false)
  }
  async function carregarHistorico() {
    const { data, error } = await supabase.rpc('af_empresa_historico', { p_empresa: empresaId, p_limite: 100 })
    if (error) setErro(traduzirErro(error))
    else setHistorico(data || [])
  }
  useEffect(() => { carregar() }, [empresaId])
  // Atalhos da Home e do calendário: abrem o formulário já preenchido após carregar.
  const novoAberto = useRef(false)
  const pedeNovo = abrirNovoAoCarregar || parametros.novo === '1'
  useEffect(() => {
    if (pedeNovo && pode && !carregando && !novoAberto.current) {
      novoAberto.current = true
      const situacao = parametros.situacao === 'previsto' && !legado ? 'previsto' : 'realizado'
      abrirNovo(situacao, { tipo: parametros.tipo, data: parametros.data, categoria: parametros.categoria, contraparte: parametros.contraparte })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedeNovo, pode, carregando])
  useEffect(() => { if (aba === 'historico' && pode && !legado) carregarHistorico() }, [aba, empresaId, legado])

  // Uma ação por vez: evita lançamentos ou pagamentos duplicados por toque repetido.
  async function executar(fn, msg) {
    if (trava.current) return false
    trava.current = true; setBusy(true); setErro(''); setAviso('')
    try { const r = await fn(); setAviso(typeof msg === 'function' ? msg(r) : msg || ''); await carregar(); if (aba === 'historico') await carregarHistorico(); return true }
    catch (e) { setErro(traduzirErro(e)); return false }
    finally { trava.current = false; setBusy(false) }
  }

  const resumo = useMemo(() => resumoEmpresa({ lancamentos: dados, movimentos: movs, saldoInicial: config.saldo, saldoInicialData: config.data, hoje }), [dados, movs, config, hoje])
  const fluxo = useMemo(() => fluxoCaixa({ lancamentos: dados, movimentos: movs, saldoInicial: config.saldo, saldoInicialData: config.data, hoje }), [dados, movs, config, hoje])
  const filtrados = useMemo(() => filtrarEmpresa(dados, { ...filtro, hoje }), [dados, filtro, hoje])
  const contas = useMemo(() => dados.filter(l => l.situacao === 'previsto').sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))), [dados])
  const todasCats = useMemo(() => categoriasDisponiveis('', cats), [cats])
  const contrapartes = useMemo(() => [...new Set([...contatos.map(c => c.nome), ...dados.map(l => l.contraparte).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'pt-BR')).slice(0, 200), [dados])

  function abrirNovo(situacao, pre = {}) {
    setErro('')
    const tipo = pre.tipo === 'despesa' ? 'despesa' : 'receita'
    const data = ISO.test(pre.data || '') ? pre.data : hoje
    const categoria = pre.categoria && categoriasDisponiveis(tipo, cats).some(c => c.id === pre.categoria) ? pre.categoria : (tipo === 'receita' ? 'vendas' : 'fornecedores')
    setForm({ tipo, situacao, descricao: '', categoria, valor: 0, data: situacao === 'previsto' ? hoje : data, vencimento: situacao === 'previsto' ? data : '', pago: 0, contraparte: String(pre.contraparte || '').slice(0, 80), repetir: 'nao', vezes: 12 })
  }
  function abrirEdicao(l) { setErro(''); setForm({ id: l.id, tipo: l.tipo, situacao: l.situacao, descricao: l.descricao, categoria: l.categoria || 'outros', valor: l.valor_centavos / 100, data: l.data, vencimento: l.vencimento || '', pago: l.valor_realizado_centavos || 0, contraparte: l.contraparte || '', repetir: 'nao', vezes: 12, serie: l.serie_id ? `${l.parcela}/${l.parcelas}` : '' }) }
  const serieDoForm = () => (form && !form.id && v3 && form.situacao === 'previsto' && form.repetir !== 'nao')
  async function salvar(e) {
    e.preventDefault()
    const msg = validarLancamento(form)
    if (msg) { setErro(msg); return }
    const contraparte = String(form.contraparte || '').trim().slice(0, 80) || null
    const linha = { tipo: form.tipo, descricao: form.descricao.trim(), valor_centavos: centavosDe(form.valor), data: form.data }
    if (!legado) Object.assign(linha, { categoria: form.categoria, situacao: form.situacao, vencimento: form.situacao === 'previsto' ? form.vencimento : null })
    if (v3) linha.contraparte = contraparte
    // v4: liga ao cadastro de cliente/fornecedor com o mesmo nome.
    if (v4) { const n = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); linha.contato_id = contraparte ? contatos.find(c => n(c.nome) === n(contraparte))?.id || null : null }
    let linhas = null
    if (serieDoForm()) {
      try { linhas = gerarSerie({ tipo: form.tipo, descricao: linha.descricao, valorCentavos: linha.valor_centavos, primeiroVencimento: form.vencimento, vezes: form.vezes, modo: form.repetir === 'parcelar' ? 'parcelar' : 'repetir', categoria: form.categoria, contraparte, serieId: novoId(), dataEmissao: form.data }) }
      catch (err) { setErro(err.message); return }
    }
    const ok = await executar(async () => {
      // Série: um único INSERT com todas as contas (tudo ou nada no banco).
      const { error } = form.id
        ? await supabase.from('af_empresa_lancamentos').update(linha).eq('id', form.id).eq('empresa_id', empresaId)
        : await supabase.from('af_empresa_lancamentos').insert(linhas ? linhas.map(l => ({ ...l, empresa_id: empresaId, ...(v4 ? { contato_id: linha.contato_id } : {}) })) : { ...linha, empresa_id: empresaId })
      if (error) throw error
    }, form.id ? 'Lançamento atualizado.' : linhas ? `${linhas.length} contas criadas, de ${dataBR(linhas[0].vencimento)} a ${dataBR(linhas[linhas.length - 1].vencimento)}.` : 'Lançamento registrado.')
    if (ok) setForm(null)
  }
  function excluir(l) {
    if (!podeExcluirLancamento(l, movs)) { setErro('Estorne os pagamentos desta conta antes de excluí-la.'); return }
    setErro(''); setExclusao(l)
  }
  function confirmarExclusao(serie) {
    const l = exclusao
    executar(async () => {
      if (serie) { const { data, error } = await supabase.rpc('af_empresa_excluir_serie', { p_id: l.id }); if (error) throw error; return data }
      const { error } = await supabase.rpc('af_empresa_excluir_lancamento', { p_id: l.id }); if (error) throw error
      return 1
    }, n => (serie ? `${n} ${n === 1 ? 'conta excluída' : 'contas excluídas'}. Parcelas com pagamento foram mantidas.` : 'Lançamento excluído.')).then(ok => { if (ok) setExclusao(null) })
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
    const url = URL.createObjectURL(new Blob([gerarCSVEmpresa(filtrados, hoje)], { type: 'text/csv;charset=utf-8' }))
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
        <p className={'text-xs text-gray-500'}>{dataBR(l.situacao === 'previsto' ? l.vencimento : l.data)} • {rotuloCategoria(l.categoria)} • {l.tipo === 'receita' ? 'Receita' : 'Despesa'}{l.contraparte ? ' • ' + l.contraparte : ''}{l.serie_id ? <span className={'inline-flex items-center gap-0.5 ml-1'} title={'Faz parte de uma série'}><Repeat size={11} /> {l.parcela}/{l.parcelas}</span> : null}</p>
        {l.situacao === 'previsto' && <p className={'text-xs text-gray-500'}>{l.tipo === 'receita' ? 'Recebido' : 'Pago'} {moeda(realizado(l))} de {moeda(l.valor_centavos)}</p>}
      </div>
      <div className={'text-right shrink-0'}>
        <strong className={l.tipo === 'receita' ? 'af-valor-receita' : 'af-valor-despesa'}>{l.tipo === 'receita' ? '+ ' : '− '}{moeda(l.valor_centavos)}</strong>
        <div className={'mt-1'}><Status l={l} /></div>
      </div>
      {!legado && pode && (
        <div className={'af-acesso-actions w-full sm:w-auto justify-end'}>
          {l.situacao === 'previsto' && emAberto(l) > 0 && <button className={'btn-secondary text-sm'} disabled={busy} onClick={() => { setErro(''); setPagamento({ conta: l, valor: emAberto(l) / 100, data: hoje }) }}>{l.tipo === 'receita' ? 'Receber' : 'Pagar'}</button>}
          <button className={'touch-target rounded-lg text-gray-500 hover:bg-gray-100'} aria-label={'Editar lançamento'} title={'Editar'} disabled={busy} onClick={() => abrirEdicao(l)}><Pencil size={16} /></button>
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
          <button className={'btn-secondary inline-flex items-center gap-2'} disabled={!filtrados.length} onClick={exportar}><Download size={16} /> Exportar CSV</button>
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

  const historicoAba = !pode ? <p className="text-sm text-gray-500">O histórico é visível para titular, administrador e gestor.</p>
    : legado ? <div className="af-alerta af-alerta-aviso">O histórico fica disponível após a atualização do banco de dados.</div>
    : historico.length ? <div>{historico.map(h => <div key={h.id} className="af-acesso-member"><History size={18} className="text-marca shrink-0" /><div className="flex-1 min-w-0"><p className="text-sm"><strong>{h.usuario_nome}</strong> {ACOES[h.acao] || h.acao} <strong>{h.descricao || 'lançamento'}</strong>{h.valor_centavos != null ? ' — ' + moeda(h.valor_centavos) : ''}</p><p className="text-xs text-gray-500">{new Date(h.criado_em).toLocaleString('pt-BR')}</p></div></div>)}</div>
    : <p className="text-sm text-gray-500">Nenhuma movimentação registrada.</p>

  const conteudo = { painel, lancamentos, contas: contasAba, fluxo: fluxoAba, relatorios, historico: historicoAba }[aba]
  const fecharSe = fn => () => { if (!busy) fn(null) }

  return (
    <section className="af-acesso-card space-y-4 lg:col-span-2">
      <div className="af-acesso-title"><span className="af-comercial-icon"><Wallet size={24} /></span><div className="flex-1 min-w-0"><h2>Financeiro empresarial</h2><p>Registros exclusivos da empresa. Não alteram seu saldo pessoal nem os grupos familiares.</p></div></div>
      {legado && <div className="af-alerta af-alerta-aviso">Este banco ainda não recebeu a atualização do financeiro empresarial. Edição, contas, categorias e histórico ficam disponíveis após a migration.</div>}
      {erro && <div role="alert" className="af-acesso-error">{erro}</div>}
      {aviso && <div role="status" className="af-alerta af-alerta-sucesso"><Check size={16} className="shrink-0" /><span>{aviso}</span></div>}
      <div className="af-acesso-tabs" role="tablist">{ABAS.map(([id, nome]) => <button type="button" role="tab" key={id} aria-selected={aba === id} onClick={() => setAba(id)}>{nome}</button>)}</div>
      {carregando && !dados.length ? <p className="text-sm text-gray-500">Carregando financeiro…</p> : conteudo}

      {form && <Modal aberto={true} onFechar={fecharSe(setForm)} titulo={form.id ? 'Editar lançamento' : form.situacao === 'previsto' ? 'Nova conta a pagar ou receber' : 'Novo lançamento'}>
        <form className="space-y-3" onSubmit={salvar}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="af-acesso-field">Tipo<select className="input" value={form.tipo} disabled={form.pago > 0} onChange={e => { const tipo = e.target.value; const serve = categoriasDisponiveis(tipo, cats).some(c => c.id === form.categoria); setForm({ ...form, tipo, categoria: serve ? form.categoria : (tipo === 'receita' ? 'vendas' : 'fornecedores') }) }}><option value="receita">Receita</option><option value="despesa">Despesa</option></select></label>
            {!legado && <label className="af-acesso-field">Situação<select className="input" value={form.situacao} disabled={form.pago > 0} onChange={e => setForm({ ...form, situacao: e.target.value, vencimento: e.target.value === 'previsto' ? (form.vencimento || hoje) : '' })}><option value="realizado">Já realizado</option><option value="previsto">{form.tipo === 'receita' ? 'Conta a receber' : 'Conta a pagar'}</option></select></label>}
            <label className="af-acesso-field sm:col-span-2">Descrição<input className="input" required maxLength={160} value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} /></label>
            {!legado && <label className="af-acesso-field">Categoria<select className="input" value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}>{categoriasDisponiveis(form.tipo, cats).map(c => <option key={c.uid || c.id} value={c.id}>{c.nome}</option>)}</select></label>}
            <label className="af-acesso-field">{serieDoForm() && form.repetir === 'parcelar' ? 'Valor total (R$)' : 'Valor (R$)'}<InputMoeda className="input" required valor={form.valor} onChangeValor={v => setForm(f => ({ ...f, valor: v }))} /></label>
            {v3 && <label className="af-acesso-field">{form.tipo === 'receita' ? 'Cliente (opcional)' : 'Fornecedor (opcional)'}<input className="input" maxLength={80} list="af-emp-contrapartes" value={form.contraparte} onChange={e => setForm({ ...form, contraparte: e.target.value })} placeholder={form.tipo === 'receita' ? 'Quem vai pagar' : 'Para quem vai pagar'} /></label>}
            <label className="af-acesso-field">{form.situacao === 'previsto' ? 'Data de emissão' : 'Data'}<input className="input" type="date" required value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} /></label>
            {form.situacao === 'previsto' && <label className="af-acesso-field">{serieDoForm() ? 'Primeiro vencimento' : 'Vencimento'}<input className="input" type="date" required value={form.vencimento} onChange={e => setForm({ ...form, vencimento: e.target.value })} /></label>}
            {!form.id && v3 && form.situacao === 'previsto' && <label className="af-acesso-field">Repetir<select className="input" value={form.repetir} onChange={e => setForm({ ...form, repetir: e.target.value })}><option value="nao">Não repete</option><option value="mensal">Todo mês, mesmo valor</option><option value="parcelar">Parcelar o valor</option></select></label>}
            {serieDoForm() && <label className="af-acesso-field">{form.repetir === 'parcelar' ? 'Parcelas' : 'Quantos meses'}<input className="input" type="number" inputMode="numeric" min={2} max={60} required value={form.vezes} onChange={e => setForm({ ...form, vezes: Math.max(2, Math.min(60, Math.floor(Number(e.target.value) || 2))) })} /></label>}
          </div>
          <datalist id="af-emp-contrapartes">{contrapartes.map(c => <option key={c} value={c} />)}</datalist>
          {serieDoForm() && Number(form.valor) > 0 && ISO.test(form.vencimento || '') && (() => {
            let prev = null
            try { prev = gerarSerie({ tipo: form.tipo, descricao: form.descricao || 'Conta', valorCentavos: centavosDe(form.valor), primeiroVencimento: form.vencimento, vezes: form.vezes, modo: form.repetir === 'parcelar' ? 'parcelar' : 'repetir', categoria: form.categoria, serieId: 'previa' }) } catch (err) { return <p className="text-xs text-red-600">{err.message}</p> }
            const tot = prev.reduce((s, x) => s + x.valor_centavos, 0)
            return <p className="text-xs text-gray-600 rounded-xl bg-gray-50 p-2" data-testid="previa-serie">{prev.length} contas de {moeda(prev[prev.length - 1].valor_centavos)}{prev[0].valor_centavos !== prev[prev.length - 1].valor_centavos ? ` (a 1ª de ${moeda(prev[0].valor_centavos)})` : ''}, de {dataBR(prev[0].vencimento)} a {dataBR(prev[prev.length - 1].vencimento)}. Total: {moeda(tot)}.</p>
          })()}
          {form.serie && <p className="text-xs text-gray-500">Parcela {form.serie} de uma série. A edição vale só para esta conta.</p>}
          {form.pago > 0 && <p className="text-xs text-gray-500">Já {form.tipo === 'receita' ? 'recebido' : 'pago'}: {moeda(form.pago)}. O valor não pode ficar abaixo disso; tipo e situação ficam bloqueados.</p>}
          <div className="af-acesso-actions justify-end"><button type="button" className="btn-secondary" disabled={busy} onClick={() => setForm(null)}>Cancelar</button><button className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
        </form>
      </Modal>}

      {pagamento && <Modal aberto={true} onFechar={fecharSe(setPagamento)} titulo={pagamento.conta.tipo === 'receita' ? 'Registrar recebimento' : 'Registrar pagamento'}>
        <form className="space-y-3" onSubmit={registrarPagamento}>
          <p className="text-sm">{pagamento.conta.descricao}: em aberto {moeda(emAberto(pagamento.conta))}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="af-acesso-field">Valor (R$)<InputMoeda className="input" required valor={pagamento.valor} onChangeValor={v => setPagamento(p => ({ ...p, valor: v }))} /></label>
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

      {exclusao && <Modal aberto={true} onFechar={fecharSe(setExclusao)} titulo="Excluir lançamento">
        <div className="space-y-3">
          <p className="text-sm">Excluir <strong>{exclusao.descricao}</strong>? Ele sai das telas e continua no histórico da empresa.</p>
          {exclusao.serie_id && <p className="text-xs text-gray-500">Esta conta faz parte de uma série ({exclusao.parcela}/{exclusao.parcelas}). Você pode excluir também as próximas que ainda não têm pagamento.</p>}
          <div className="af-acesso-actions justify-end flex-wrap">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setExclusao(null)}>Cancelar</button>
            <button type="button" className="btn-primary" disabled={busy} onClick={() => confirmarExclusao(false)}>{exclusao.serie_id ? 'Só esta' : 'Excluir'}</button>
            {exclusao.serie_id && <button type="button" className="btn-primary" disabled={busy} onClick={() => confirmarExclusao(true)}>Esta e as próximas</button>}
          </div>
        </div>
      </Modal>}
    </section>
  )
}

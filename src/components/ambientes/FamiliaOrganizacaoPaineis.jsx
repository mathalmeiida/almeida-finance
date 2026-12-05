import React, { useMemo, useState } from 'react'
import { AlertTriangle, Bell, Check, Trash2 } from 'lucide-react'
import InputMoeda from '../InputMoeda'
import Modal from '../Modal'
import { LinhaValor, Vazio } from './PainelCompartilhado'
import { MODELOS_FINANCEIROS, fechamentoMes, mesadaPaga, periodoMesada, contribuicaoSugerida } from '../../lib/familiaOrganizacao'
import { centavosDe, mesAnterior } from '../../lib/empresaFinanceiro'
import { traduzirErro } from '../../lib/errosAmigaveis'

// Painéis da "Organização familiar" (Home do Almeida Família): acertos, lista de compras,
// mesadas, rendas para divisão proporcional, fechamento do mês e avisos.
const PENDENTE = <Vazio>Disponível após a atualização do banco de dados.</Vazio>
const nomeMes = mes => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)) - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
const FREQ = { semanal: 'Toda semana', quinzenal: 'A cada 15 dias', mensal: 'Todo mês' }

function useAcao() {
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState('')
  async function rodar(fn) {
    if (ocupado) return false
    setOcupado(true); setErro('')
    try { await fn(); return true } catch (e) { setErro(traduzirErro(e)); return false } finally { setOcupado(false) }
  }
  return { ocupado, erro, rodar }
}
const Erro = ({ children }) => (children ? <p role="alert" className="text-sm text-red-600">{children}</p> : null)

export function ListaAvisos({ avisos = [] }) {
  const [todos, setTodos] = useState(false)
  if (!avisos.length) return null
  const visiveis = todos ? avisos : avisos.slice(0, 3)
  return (
    <section className="card space-y-2" aria-label="Avisos da família">
      <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Bell size={16} className="text-marca" />Avisos da família</h2>
      <ul className="space-y-1.5">
        {visiveis.map(a => (
          <li key={a.id} className={`text-sm flex gap-2 items-start ${a.nivel === 'alto' ? 'text-red-700' : 'text-gray-700'}`}>
            {a.nivel === 'alto' ? <AlertTriangle size={15} className="shrink-0 mt-0.5" /> : <span className="w-1.5 h-1.5 rounded-full bg-marca shrink-0 mt-2" />}
            <span>{a.texto}</span>
          </li>
        ))}
      </ul>
      {avisos.length > 3 && <button type="button" className="text-xs font-medium text-marca" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver todos (${avisos.length})`}</button>}
    </section>
  )
}

export function ModalModelo({ atual, onSalvar, onFechar }) {
  const { ocupado, erro, rodar } = useAcao()
  const [escolha, setEscolha] = useState(atual)
  return (
    <Modal aberto onFechar={() => !ocupado && onFechar()} titulo="Como a família organiza o dinheiro">
      <form className="space-y-3" onSubmit={async e => { e.preventDefault(); if (await rodar(() => onSalvar(escolha))) onFechar() }}>
        {Object.values(MODELOS_FINANCEIROS).map(m => (
          <label key={m.id} className={`flex gap-3 items-start p-3 rounded-xl border-2 cursor-pointer ${escolha === m.id ? 'border-marca bg-marca/5' : 'border-gray-200'}`}>
            <input type="radio" name="modelo" className="mt-1" checked={escolha === m.id} onChange={() => setEscolha(m.id)} />
            <span><strong className="block text-sm text-gray-900">{m.nome}</strong><span className="text-xs text-gray-600">{m.descricao}</span></span>
          </label>
        ))}
        <p className="text-xs text-gray-500">Trocar de modelo não apaga nada. O saldo da família e o histórico continuam guardados. Os saldos pessoais nunca são somados.</p>
        <Erro>{erro}</Erro>
        <button className="btn-primary w-full" disabled={ocupado || escolha === atual}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
      </form>
    </Modal>
  )
}

export function PainelAcertos({ org, acertos, uid, nomes, moeda }) {
  const { ocupado, erro, rodar } = useAcao()
  const [msg, setMsg] = useState('')
  const [parcial, setParcial] = useState(null) // { outro, valor, max }
  if (org.pendentes.acertos) return PENDENTE
  const nome = id => (id === uid ? 'Você' : nomes[id] || 'Ex-integrante')
  const meus = acertos.filter(a => a.de === uid || a.para === uid)
  const outros = acertos.filter(a => a.de !== uid && a.para !== uid)
  const outroDe = a => (a.de === uid ? a.para : a.de)
  async function quitar(a) {
    const texto = a.valor > 0 ? `${nome(a.de)} paga ${moeda(a.valor)} para ${nome(a.para)}. Confirmar que esse acerto foi feito?` : 'Os valores entre vocês se anulam. Marcar tudo como acertado?'
    if (!window.confirm(texto)) return
    setMsg('')
    if (await rodar(() => org.quitarAcerto(outroDe(a)))) setMsg('Acerto registrado.')
  }
  async function pagarParte(e) {
    e.preventDefault()
    const c = centavosDe(parcial.valor)
    if (!(c > 0) || c > parcial.max) return
    setMsg('')
    if (await rodar(() => org.pagarAcerto(parcial.outro, c))) { setMsg(c === parcial.max ? 'Acerto concluído.' : 'Pagamento parcial registrado.'); setParcial(null) }
  }
  const meusParciais = org.parciaisAbertos.filter(p => p.criado_por === uid)
  return (
    <>
      {!acertos.length ? <Vazio>Ninguém deve nada a ninguém. 🎉</Vazio> : (
        <div className="space-y-2">
          {meus.map(a => (
            <div key={a.de + a.para} className="space-y-1">
              <div className="flex items-center gap-2 text-sm">
                <p className="flex-1 min-w-0">{a.valor > 0 ? <><strong>{nome(a.de)}</strong> deve para <strong>{nome(a.para)}</strong></> : <>Você e {nome(outroDe(a))} estão quites</>}
                  <span className="block text-xs text-gray-500">{a.partes} despesa(s) dividida(s) em aberto{a.pagoParcial > 0 ? ` • já pago em parte: ${moeda(a.pagoParcial)}` : ''}</span></p>
                <strong className="tabular-nums">{moeda(a.valor)}</strong>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {a.valor > 0 && <button type="button" className="btn-secondary !py-1.5 text-xs" disabled={ocupado} onClick={() => setParcial({ outro: outroDe(a), valor: 0, max: a.valor })}>Pagar parte</button>}
                <button type="button" className={`btn-primary !py-1.5 text-xs ${a.valor > 0 ? '' : 'col-span-2'}`} disabled={ocupado} onClick={() => quitar(a)}>{a.valor > 0 ? 'Acertar tudo' : 'Marcar como acertado'}</button>
              </div>
              {parcial?.outro === outroDe(a) && (
                <form className="grid grid-cols-[1fr_auto_auto] gap-2 items-end" onSubmit={pagarParte}>
                  <label className="label">Valor pago (até {moeda(a.valor)})<InputMoeda valor={parcial.valor} onChangeValor={v => setParcial({ ...parcial, valor: v })} className="input mt-1" autoFocus /></label>
                  <button type="button" className="btn-secondary" onClick={() => setParcial(null)}>Cancelar</button>
                  <button className="btn-primary" disabled={ocupado || !(centavosDe(parcial.valor) > 0) || centavosDe(parcial.valor) > a.valor}>Salvar</button>
                </form>
              )}
            </div>
          ))}
          {outros.map(a => <LinhaValor key={a.de + a.para} rotulo={`${nome(a.de)} deve para ${nome(a.para)}`} valor={moeda(a.valor)} />)}
        </div>
      )}
      <p className="text-xs text-gray-500">O valor já desconta o que cada um deve ao outro e o que já foi pago em parte. Ao completar o valor, todas as despesas divididas entre as duas pessoas ficam pagas.</p>
      {meusParciais.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-gray-700">Pagamentos parciais que você registrou</p>
          {meusParciais.map(p => (
            <div key={p.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1 min-w-0 truncate">{nome(p.de_id)} → {nome(p.para_id)} • {new Date(p.criado_em).toLocaleDateString('pt-BR')}</span>
              <strong className="tabular-nums">{moeda(p.valor_centavos)}</strong>
              <button type="button" className="text-xs text-gray-500 underline" disabled={ocupado} onClick={() => { if (window.confirm('Desfazer este pagamento parcial?')) rodar(() => org.desfazerAcerto(p.id)) }}>Desfazer</button>
            </div>
          ))}
        </div>
      )}
      {msg && <p role="status" className="text-sm text-emerald-700">{msg}</p>}
      <Erro>{erro}</Erro>
      {org.acertos.length > 0 && (
        <div className="border-t border-gray-100 pt-2 space-y-1">
          <p className="text-xs font-semibold text-gray-700">Últimos acertos</p>
          {org.acertos.slice(0, 5).map(h => <LinhaValor key={h.id} rotulo={`${new Date(h.criado_em).toLocaleDateString('pt-BR')} • ${nome(h.de_id)} → ${nome(h.para_id)}${h.tipo === 'parcial' ? ' (parcial)' : ''}`} valor={moeda(h.valor_centavos)} />)}
        </div>
      )}
    </>
  )
}

export function PainelCompras({ org, uid, admin, nomes, moeda }) {
  const { ocupado, erro, rodar } = useAcao()
  const [item, setItem] = useState(''), [qtd, setQtd] = useState(''), [valor, setValor] = useState(0)
  if (org.pendentes.compras) return PENDENTE
  const faltam = org.compras.filter(c => !c.comprado), comprados = org.compras.filter(c => c.comprado)
  const estimado = faltam.reduce((s, c) => s + (c.valor_estimado_centavos || 0), 0)
  async function adicionar(e) {
    e.preventDefault()
    if (!item.trim()) return
    if (await rodar(() => org.adicionarCompra({ item, quantidade: qtd, valorEstimadoCentavos: valor > 0 ? centavosDe(valor) : null }))) { setItem(''); setQtd(''); setValor(0) }
  }
  const Linha = ({ c }) => (
    <li className="flex items-center gap-2 py-1.5 text-sm">
      <button type="button" aria-label={c.comprado ? `Desmarcar ${c.item}` : `Marcar ${c.item} como comprado`} disabled={ocupado}
        className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 ${c.comprado ? 'bg-marca border-marca text-white' : 'border-gray-300'}`}
        onClick={() => rodar(() => org.marcarCompra(c.id, !c.comprado))}>{c.comprado && <Check size={14} />}</button>
      <span className={`flex-1 min-w-0 truncate ${c.comprado ? 'line-through text-gray-400' : ''}`}>{c.item}{c.quantidade ? ` • ${c.quantidade}` : ''}
        {c.comprado && c.comprado_por && <span className="block text-xs text-gray-400 no-underline">por {c.comprado_por === uid ? 'você' : nomes[c.comprado_por] || 'integrante'}</span>}</span>
      {c.valor_estimado_centavos > 0 && <span className="text-xs tabular-nums text-gray-500">{moeda(c.valor_estimado_centavos)}</span>}
      {(admin || c.criado_por === uid) && <button type="button" className="touch-target text-gray-400 hover:text-red-600" aria-label={`Remover ${c.item}`} disabled={ocupado} onClick={() => rodar(() => org.removerCompra(c.id))}><Trash2 size={15} /></button>}
    </li>
  )
  return (
    <>
      <form className="grid grid-cols-[1fr_auto] gap-2" onSubmit={adicionar}>
        <input className="input" placeholder="O que falta em casa?" maxLength={80} value={item} onChange={e => setItem(e.target.value)} aria-label="Item" />
        <button className="btn-primary" disabled={ocupado || !item.trim()}>Adicionar</button>
        <input className="input" placeholder="Quantidade (opcional)" maxLength={20} value={qtd} onChange={e => setQtd(e.target.value)} aria-label="Quantidade" />
        <InputMoeda valor={valor} onChangeValor={setValor} className="input w-32" placeholder="Preço" aria-label="Preço estimado" />
      </form>
      <Erro>{erro}</Erro>
      {!org.compras.length ? <Vazio>A lista está vazia. Tudo que alguém adicionar aparece para toda a família.</Vazio> : (
        <>
          {estimado > 0 && <LinhaValor rotulo={`${faltam.length} item(ns) faltando • estimado`} valor={moeda(estimado)} destaque />}
          <ul className="divide-y divide-gray-100">{faltam.map(c => <Linha key={c.id} c={c} />)}</ul>
          {comprados.length > 0 && (
            <details className="text-sm"><summary className="cursor-pointer text-xs text-gray-500">Comprados ({comprados.length})</summary>
              <ul className="divide-y divide-gray-100">{comprados.map(c => <Linha key={c.id} c={c} />)}</ul>
              <button type="button" className="text-xs text-marca font-medium mt-1" disabled={ocupado} onClick={() => rodar(org.limparComprados)}>Limpar comprados</button>
            </details>
          )}
        </>
      )}
      <p className="text-xs text-gray-500">A lista não lança despesas. Depois da compra, registre o gasto normalmente.</p>
    </>
  )
}

export function PainelMesadas({ org, admin, hoje, moeda, temCaixa }) {
  const { ocupado, erro, rodar } = useAcao()
  const [nova, setNova] = useState(null)
  if (org.pendentes.mesadas) return PENDENTE
  const ultimoPag = id => org.pagamentosMesada.find(p => p.mesada_id === id)
  return (
    <>
      {!org.mesadas.length ? <Vazio>Nenhuma mesada cadastrada.</Vazio> : (
        <ul className="divide-y divide-gray-100">
          {org.mesadas.map(m => {
            const paga = mesadaPaga(m, org.pagamentosMesada, hoje)
            const pag = org.pagamentosMesada.find(p => p.mesada_id === m.id && p.periodo === periodoMesada(m.frequencia, hoje))
            return (
              <li key={m.id} className={`py-2 flex items-center gap-2 text-sm ${m.ativa ? '' : 'opacity-60'}`}>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{m.beneficiario}</p>
                  <p className="text-xs text-gray-500">{FREQ[m.frequencia]} • {m.ativa ? (paga ? 'paga neste período' : 'a pagar neste período') : 'pausada'}{ultimoPag(m.id) && !paga ? ` • última em ${ultimoPag(m.id).data.split('-').reverse().join('/')}` : ''}</p>
                </div>
                <strong className="tabular-nums">{moeda(m.valor_centavos)}</strong>
                {admin && m.ativa && !paga && <button type="button" className="btn-secondary !px-3 !py-1.5 text-xs" disabled={ocupado} onClick={() => rodar(() => org.pagarMesada(m.id, hoje))}>Pagar</button>}
                {admin && paga && pag && <button type="button" className="text-xs text-gray-500 underline" disabled={ocupado} onClick={() => { if (window.confirm('Desfazer o pagamento desta mesada?')) rodar(() => org.estornarMesada(pag.id)) }}>Desfazer</button>}
                {admin && <button type="button" className="text-xs text-gray-500 underline" disabled={ocupado} onClick={() => rodar(() => org.alternarMesada(m.id, !m.ativa))}>{m.ativa ? 'Pausar' : 'Retomar'}</button>}
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-gray-500">{temCaixa ? 'Pagar a mesada lança a despesa na conta da família.' : 'Em contas separadas, pagar a mesada só registra o pagamento. Nada sai de saldo nenhum.'} A mesma mesada não é paga duas vezes no mesmo período.</p>
      <Erro>{erro}</Erro>
      {admin && !nova && <button type="button" className="btn-secondary w-full" onClick={() => setNova({ beneficiario: '', valor: 0, frequencia: 'mensal' })}>+ Nova mesada</button>}
      {!admin && <p className="text-xs text-gray-500">Só o administrador do grupo cadastra e paga mesadas.</p>}
      {nova && (
        <form className="space-y-2 border-t border-gray-100 pt-2" onSubmit={async e => { e.preventDefault(); if (await rodar(() => org.criarMesada({ beneficiario: nova.beneficiario, valorCentavos: centavosDe(nova.valor), frequencia: nova.frequencia }))) setNova(null) }}>
          <label className="label block">Para quem<input className="input mt-1" required maxLength={60} value={nova.beneficiario} onChange={e => setNova({ ...nova, beneficiario: e.target.value })} placeholder="Ex.: Lia" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="label">Valor<InputMoeda valor={nova.valor} onChangeValor={v => setNova({ ...nova, valor: v })} className="input mt-1" required /></label>
            <label className="label">Frequência<select className="input mt-1" value={nova.frequencia} onChange={e => setNova({ ...nova, frequencia: e.target.value })}>{Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 gap-2"><button type="button" className="btn-secondary" onClick={() => setNova(null)}>Cancelar</button><button className="btn-primary" disabled={ocupado || !(nova.valor > 0) || !nova.beneficiario.trim()}>Salvar</button></div>
        </form>
      )}
    </>
  )
}

export function PainelRendas({ org, uid, membros, moeda }) {
  const { ocupado, erro, rodar } = useAcao()
  const minha = org.rendas.find(r => r.user_id === uid)
  const [edit, setEdit] = useState(null)
  if (org.pendentes.rendas) return PENDENTE
  const autorizadas = org.rendas.filter(r => r.autorizada)
  return (
    <>
      <p className="text-xs text-gray-500">Para dividir despesas de acordo com quanto cada um ganha. A renda só aparece para o grupo se a pessoa autorizar. Nada é lido do seu Almeida Pessoal.</p>
      {membros.map(m => {
        const r = org.rendas.find(x => x.user_id === m.user_id)
        return <LinhaValor key={m.user_id} rotulo={`${m.user_id === uid ? 'Você' : m.user?.nome_completo || 'Integrante'}${r && !r.autorizada ? ' (só você vê)' : ''}`} valor={r ? moeda(r.renda_centavos) : 'não informada'} />
      })}
      <p className="text-xs text-gray-500">{autorizadas.length >= 2 && autorizadas.length === membros.length ? 'Todos autorizaram: a divisão proporcional à renda está liberada.' : 'A divisão proporcional fica liberada quando todos os integrantes informarem e autorizarem a renda.'}</p>
      {!edit ? <button type="button" className="btn-secondary w-full" onClick={() => setEdit({ valor: (minha?.renda_centavos || 0) / 100, autorizada: minha?.autorizada ?? true })}>{minha ? 'Alterar minha renda' : 'Informar minha renda'}</button> : (
        <form className="space-y-2 border-t border-gray-100 pt-2" onSubmit={async e => { e.preventDefault(); if (await rodar(() => org.definirRenda(edit.valor > 0 ? centavosDe(edit.valor) : null, edit.autorizada))) setEdit(null) }}>
          <label className="label block">Minha renda mensal<InputMoeda valor={edit.valor} onChangeValor={v => setEdit({ ...edit, valor: v })} className="input mt-1" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.autorizada} onChange={e => setEdit({ ...edit, autorizada: e.target.checked })} />Autorizo mostrar minha renda ao grupo</label>
          <p className="text-xs text-gray-500">Deixe o valor zerado para remover.</p>
          <div className="grid grid-cols-2 gap-2"><button type="button" className="btn-secondary" onClick={() => setEdit(null)}>Cancelar</button><button className="btn-primary" disabled={ocupado}>Salvar</button></div>
        </form>
      )}
      <Erro>{erro}</Erro>
    </>
  )
}

const TIPOS_AVISO = [
  ['despesas', 'Despesas da conta da família'], ['acertos', 'Despesas divididas e acertos'],
  ['metas', 'Metas da família'], ['mesadas', 'Mesadas pagas'], ['compras', 'Lista de compras (no máximo 1 por hora)'],
]
const PREF_PADRAO = { ativo: true, despesas: true, acertos: true, compras: false, mesadas: true, metas: true, silencio_inicio: '22:00', silencio_fim: '07:00' }
// Preferências individuais dos avisos da família (valem para todos os grupos da pessoa).
export function PainelNotificacoes({ org, uid }) {
  const { ocupado, erro, rodar } = useAcao()
  const salvo = org.notifPrefs[0]
  const [p, setP] = useState(() => ({ ...PREF_PADRAO, ...(salvo || {}), silencio_inicio: String(salvo?.silencio_inicio || PREF_PADRAO.silencio_inicio).slice(0, 5), silencio_fim: String(salvo?.silencio_fim || PREF_PADRAO.silencio_fim).slice(0, 5) }))
  const [msg, setMsg] = useState('')
  if (org.pendentes.notifPrefs) return PENDENTE
  return (
    <form className="space-y-2" onSubmit={async e => { e.preventDefault(); setMsg(''); if (await rodar(() => org.salvarNotificacoes(uid, p))) setMsg('Preferências salvas.') }}>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={p.ativo} onChange={e => setP({ ...p, ativo: e.target.checked })} />Receber avisos da família no celular</label>
      <fieldset disabled={!p.ativo} className="space-y-1.5 pl-6 disabled:opacity-50">
        {TIPOS_AVISO.map(([k, rotulo]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!p[k]} onChange={e => setP({ ...p, [k]: e.target.checked })} />{rotulo}</label>)}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="label">Silêncio a partir de<input type="time" className="input mt-1" value={p.silencio_inicio} onChange={e => setP({ ...p, silencio_inicio: e.target.value })} required /></label>
          <label className="label">até<input type="time" className="input mt-1" value={p.silencio_fim} onChange={e => setP({ ...p, silencio_fim: e.target.value })} required /></label>
        </div>
      </fieldset>
      <p className="text-xs text-gray-500">Os avisos nunca mostram valores. Você não recebe aviso do que você mesmo registrou. No horário de silêncio, o aviso espera (horários iguais desligam o silêncio). O fuso é o mesmo das suas notificações do Almeida Pessoal, e o celular precisa ter as notificações ativadas nas Configurações.</p>
      {msg && <p role="status" className="text-sm text-emerald-700">{msg}</p>}
      <Erro>{erro}</Erro>
      <button className="btn-primary w-full" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar preferências'}</button>
    </form>
  )
}

export function ContribuicaoSugerida({ custoMensal, membros, rendas, uid, moeda }) {
  const r = contribuicaoSugerida(custoMensal, membros, rendas)
  if (!r.partes.length || membros.length < 2) return null
  const nome = id => (id === uid ? 'Você' : membros.find(m => m.user_id === id)?.user?.nome_completo || 'Integrante')
  return (
    <div className="border-t border-gray-100 pt-2 space-y-1">
      <p className="text-xs font-semibold text-gray-700">Quanto cada um coloca por mês na conta da família</p>
      {r.partes.map(p => <LinhaValor key={p.user_id} rotulo={nome(p.user_id)} valor={moeda(p.valor_devido)} />)}
      <p className="text-xs text-gray-500">{r.modo === 'renda' ? 'De acordo com a renda que cada um autorizou mostrar.' : 'Em partes iguais. Para dividir pela renda, todos precisam informar e autorizar a renda em "Rendas".'}</p>
    </div>
  )
}

export function PainelFechamento({ caixa, compartilhados, divisoes, membros, hoje, moeda, temCaixa }) {
  const [mes, setMes] = useState(() => mesAnterior(hoje.slice(0, 7)))
  const f = useMemo(() => fechamentoMes({ caixa, compartilhados, divisoes, mes, membros }), [caixa, compartilhados, divisoes, mes, membros])
  const opcoes = useMemo(() => { const l = [hoje.slice(0, 7)]; for (let i = 0; i < 11; i++) l.push(mesAnterior(l[l.length - 1])); return l }, [hoje])
  return (
    <>
      <label className="label block">Mês<select className="input mt-1 capitalize" value={mes} onChange={e => setMes(e.target.value)}>{opcoes.map((m, i) => <option key={m} value={m}>{nomeMes(m)}{i === 0 ? ' (em andamento)' : ''}</option>)}</select></label>
      {f.vazio ? <Vazio>Nada registrado em {nomeMes(mes)}.</Vazio> : (
        <div className="space-y-1">
          {temCaixa && <>
            <LinhaValor rotulo="Entrou na conta da família" valor={moeda(f.receitasCaixa)} cor="text-emerald-700" />
            <LinhaValor rotulo="Saiu da conta da família" valor={moeda(f.despesasCaixa)} cor="text-rose-700" />
            <LinhaValor rotulo={f.resultadoCaixa >= 0 ? 'Sobrou no mês' : 'Faltou no mês'} valor={moeda(Math.abs(f.resultadoCaixa))} destaque />
            {f.despesasAnterior > 0 && <p className="text-xs text-gray-500">Gastos da conta da família {f.variacaoDespesas > 0 ? `subiram ${moeda(f.variacaoDespesas)}` : f.variacaoDespesas < 0 ? `caíram ${moeda(-f.variacaoDespesas)}` : 'ficaram iguais'} em relação ao mês anterior.</p>}
          </>}
          <LinhaValor rotulo="Pago pelos integrantes (do próprio bolso)" valor={moeda(f.pagoPorIntegrante)} />
          <LinhaValor rotulo="Despesas divididas no mês" valor={moeda(f.totalDividido)} />
          {f.pendenteDivisoes > 0 && <LinhaValor rotulo="Ainda a acertar dessas divisões" valor={moeda(f.pendenteDivisoes)} cor="text-amber-700" />}
          {f.topCategorias.length > 0 && <div className="border-t border-gray-100 pt-2"><p className="text-xs font-semibold text-gray-700">Onde a família mais gastou</p>{f.topCategorias.map(c => <LinhaValor key={c.categoria} rotulo={c.nome} valor={moeda(c.total)} />)}</div>}
          {f.porIntegrante.length > 0 && <div className="border-t border-gray-100 pt-2"><p className="text-xs font-semibold text-gray-700">Por integrante (pagou • parte nas divisões)</p>{f.porIntegrante.map(p => <LinhaValor key={p.user_id} rotulo={p.nome} valor={`${moeda(p.pagou)} • ${moeda(p.parte)}`} />)}</div>}
        </div>
      )}
      <p className="text-xs text-gray-500">O que cada integrante pagou do próprio bolso não entra na conta da família, para nada ser contado duas vezes.</p>
    </>
  )
}

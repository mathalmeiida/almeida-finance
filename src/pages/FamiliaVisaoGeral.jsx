import React, { useState } from 'react'
import { ChevronLeft, ChevronRight, Receipt, Target, Users } from 'lucide-react'
import './FamiliaVisaoGeral.css'
const chaveData = data => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(data))
export default function FamiliaVisaoGeral({ membros, despesas, metas, dinheiro, usuario, saldos, abrir, ocupado, selecionar }) {
  const hoje = chaveData(new Date())
  const [mes, setMes] = useState(hoje.slice(0,7))
  const [dia, setDia] = useState(null)
  const [ano, numero] = mes.split('-').map(Number)
  const primeiro = new Date(ano, numero-1, 1, 12)
  const dias = new Date(ano, numero, 0, 12).getDate()
  const itens = despesas.divisoes.filter(d => d.criado_em && chaveData(d.criado_em).startsWith(mes))
  const total = itens.reduce((s,d)=>s+Number(d.valor_total||0),0)
  const saldo = saldos[usuario.id] || 0
  const pendente = despesas.divisoes.reduce((s,d)=>s+(d.family_split_participants||[]).filter(p=>!p.pago && p.participant_id!==d.paid_by).reduce((a,p)=>a+Number(p.valor_devido||0),0),0)
  const visiveis = dia ? itens.filter(d=>chaveData(d.criado_em)===dia) : itens.slice(0,5)
  function mudar(delta){ const d=new Date(ano,numero-1+delta,1,12); setMes(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); setDia(null) }
  return <section className="af-familia-visao" aria-label="Visão geral familiar">
    <div className="af-acesso-card af-familia-cal">
      <div className="af-familia-mes"><button type="button" aria-label="Mês anterior" onClick={()=>mudar(-1)}><ChevronLeft/></button><strong>{primeiro.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</strong><button type="button" aria-label="Próximo mês" onClick={()=>mudar(1)}><ChevronRight/></button></div>
      <div className="af-familia-dias">{['D','S','T','Q','Q','S','S'].map((v,i)=><span key={`s${i}`}>{v}</span>)}{Array.from({length:primeiro.getDay()},(_,i)=><span key={`v${i}`}/>)}{Array.from({length:dias},(_,i)=>{const k=`${mes}-${String(i+1).padStart(2,'0')}`; const tem=itens.some(d=>chaveData(d.criado_em)===k);return <button type="button" key={k} aria-label={`${i+1} de ${primeiro.toLocaleDateString('pt-BR',{month:'long'})}${tem?', com despesas registradas':''}`} aria-pressed={dia===k} aria-current={hoje===k?'date':undefined} onClick={()=>setDia(dia===k?null:k)}>{i+1}<span className={tem?'af-familia-ponto ativo':'af-familia-ponto'}/></button>})}</div>
      <p className="text-xs">Datas de registro das despesas compartilhadas, não vencimentos.</p>
    </div>
    <div className="af-familia-resumo"><small>Despesas registradas no mês</small><strong>{despesas.carregando||despesas.erro?'—':dinheiro(total)}</strong><div className="af-familia-resumo-linha"><div><small>Divisões pendentes (todos os meses)</small><b>{despesas.carregando||despesas.erro?'—':dinheiro(pendente)}</b></div><div><small>{saldo<0?'Seu saldo a pagar':'Seu saldo a receber'} (líquido)</small><b>{despesas.carregando||despesas.erro?'—':dinheiro(Math.abs(saldo))}</b></div></div></div>
    <div className="af-familia-atalhos"><button type="button" className="btn-secondary" onClick={()=>selecionar('membros')}><Users size={20}/> {membros.carregando?'…':membros.membros.length} membros</button><button type="button" className="btn-secondary" onClick={()=>selecionar('metas')}><Target size={20}/> {metas.carregando||metas.erro?'…':metas.metas.length} metas</button></div>
    <div className="af-acesso-card space-y-3"><div className="flex items-center justify-between gap-2 flex-wrap"><h2 className="font-bold">{dia?'Despesas do dia':'Registros recentes do mês'}</h2><button type="button" className="btn-secondary" onClick={()=>selecionar('despesas')}>Ver todas</button></div>{despesas.carregando?<p>Carregando…</p>:despesas.erro?<p>Não foi possível carregar despesas.</p>:!visiveis.length?<p>Nenhum registro neste período.</p>:visiveis.map(d=><div className="af-acesso-member" key={d.id}><Receipt size={20} className="text-marca shrink-0"/><div className="flex-1 min-w-0"><strong className="break-words">{d.descricao}</strong><p>{new Date(d.criado_em).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p></div><b>{dinheiro(d.valor_total)}</b></div>)}<button type="button" className="btn-primary w-full" disabled={ocupado||!membros.membros.length} onClick={()=>abrir('despesa')}>Registrar despesa compartilhada</button></div>
    <div className="af-acesso-card space-y-3"><h2 className="font-bold">Metas em conjunto</h2>{metas.carregando?<p>Carregando…</p>:metas.erro?<p>Não foi possível carregar metas.</p>:!metas.metas.length?<p>Nenhuma meta cadastrada.</p>:metas.metas.slice(0,3).map(m=><div key={m.id} className="space-y-2"><div className="flex justify-between gap-2"><strong>{m.nome}</strong><span>{Math.round(m.progresso)}%</span></div><div className="af-familia-progresso"><div style={{width:`${Math.min(100,Math.max(0,m.progresso))}%`}}/></div><p>{dinheiro(m.total_contribuido)} de {dinheiro(m.valor_alvo)}</p></div>)}<button type="button" className="btn-secondary w-full" onClick={()=>selecionar('metas')}>Gerenciar metas</button></div>
  </section>
}

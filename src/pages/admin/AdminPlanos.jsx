import React,{useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {useAdminUsuarios} from '../../hooks/useAdminUsuarios'
import {supabase} from '../../lib/supabase'
export default function AdminPlanos(){
 const navigate=useNavigate(),{usuarios,carregando,erro,recarregar}=useAdminUsuarios()
 const [id,setId]=useState(''),[plano,setPlano]=useState('premium'),[busy,setBusy]=useState(false),[msg,setMsg]=useState('')
 async function salvar(e){e.preventDefault();if(!id||!window.confirm('Atribuir plano manualmente, sem cobrança?'))return;setBusy(true);setMsg('');try{const {error}=await supabase.rpc('af_admin_atribuir_plano',{p_usuario:id,p_plano:plano});if(error)throw error;setMsg('Plano atribuído. O usuário deve entrar novamente.');await recarregar()}catch(e){setMsg(e.message)}finally{setBusy(false)}}
 return <main className="max-w-2xl mx-auto p-4 space-y-4"><button className="btn-secondary" onClick={()=>navigate('/admin')}>Voltar ao Admin</button><section className="card space-y-4"><h1 className="text-2xl font-bold">Gerenciar planos</h1><p>Liberação manual de testes. Nenhuma cobrança.</p>{carregando?<p>Carregando…</p>:erro?<p role="alert">{erro}</p>:<form className="space-y-4" onSubmit={salvar}><label className="block">Usuário<select className="input w-full" required value={id} onChange={e=>{setId(e.target.value);setPlano(usuarios.find(u=>u.id===e.target.value)?.subscription_plan||'free')}}><option value="">Selecione</option>{usuarios.map(u=><option key={u.id} value={u.id}>{u.nome||u.email} — {u.email} ({u.subscription_plan||'free'})</option>)}</select></label><label className="block">Plano<select className="input w-full" value={plano} onChange={e=>setPlano(e.target.value)}>{['free','premium','plus','empresas'].map(p=><option key={p} value={p}>{p}</option>)}</select></label><button className="btn-primary" disabled={busy||!id}>Salvar plano</button></form>}{msg&&<p role="status">{msg}</p>}</section></main>
}

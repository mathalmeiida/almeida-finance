import React,{useEffect,useState} from 'react'
import {useNavigate,Navigate} from 'react-router-dom'
import {UserRound,Users,Building2} from 'lucide-react'
import {useAuth} from '../contexts/AuthContext'
import {supabase} from '../lib/supabase'
import {traduzirErro} from '../lib/errosAmigaveis'
import './PlanosAcessos.css'
export default function Ambientes(){
 const {usuario,sair}=useAuth(), navigate=useNavigate()
 const [estado,setEstado]=useState(null),[erro,setErro]=useState(''),[tentativa,setTentativa]=useState(0)
 useEffect(()=>{let vivo=true;setEstado(null);setErro('');supabase.rpc('af_meus_ambientes').then(({data,error})=>{if(!vivo)return;if(error)setErro(traduzirErro(error));else setEstado({uid:usuario?.id,...data})});return()=>{vivo=false}},[usuario?.id,tentativa])
 const opcoes=[['pessoal','Almeida Pessoal','Suas finanças pessoais',UserRound,'/'],['familia','Almeida Família','Grupos e convites',Users,'/familia'],['empresas','Almeida Empresas','Equipe, receitas e despesas empresariais',Building2,'/acessos?aba=empresas']].filter(([id])=>estado?.uid===usuario?.id&&estado?.[id])
 if(estado?.uid===usuario?.id&&opcoes.length===1)return <Navigate to={opcoes[0][4]} replace/>
 return <div className="min-h-[100dvh] flex items-center justify-center p-4" style={{background:'linear-gradient(145deg,#7b1535,#240611)'}}><main className="card w-full max-w-md space-y-4"><h1 className="text-2xl font-bold">Bem-vindo de volta</h1><p>Escolha onde deseja entrar. Cada ambiente mantém seus dados separados.</p>{erro?<><p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">Não conseguimos verificar seus acessos agora. {erro} Você pode continuar nas suas finanças pessoais.</p><button className="btn-secondary" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button><button className="btn-primary" onClick={()=>navigate('/',{replace:true})}>Continuar no Almeida Pessoal</button></>:!estado?<p>Validando acessos…</p>:opcoes.map(([id,n,d,I,path])=><button key={id} className="af-acesso-card w-full text-left flex items-center gap-3" onClick={()=>navigate(path,{replace:true})}><I size={25} className="text-marca"/><span><strong>{n}</strong><span className="block text-sm">{d}</span></span></button>)}<button className="btn-secondary w-full" onClick={()=>sair()}>Sair</button></main></div>
}

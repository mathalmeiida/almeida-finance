import React,{useEffect,useState} from 'react'
import {useNavigate,Navigate} from 'react-router-dom'
import {UserRound,Users,Building2} from 'lucide-react'
import {useAuth} from '../contexts/AuthContext'
import {useAmbiente,lerAmbienteSalvo,AMBIENTES} from '../contexts/AmbienteContext'
import {supabase} from '../lib/supabase'
import {traduzirErro} from '../lib/errosAmigaveis'
import CarregandoApp from '../components/CarregandoApp'
import './PlanosAcessos.css'
export default function Ambientes(){
 const {usuario,sair}=useAuth(), navigate=useNavigate(), {definirAmbiente}=useAmbiente()
 const [estado,setEstado]=useState(null),[erro,setErro]=useState(''),[tentativa,setTentativa]=useState(0)
 useEffect(()=>{let vivo=true;setEstado(null);setErro('');supabase.rpc('af_meus_ambientes').then(({data,error})=>{if(!vivo)return;if(error)setErro(traduzirErro(error));else setEstado({uid:usuario?.id,...data})});return()=>{vivo=false}},[usuario?.id,tentativa])
 const opcoes=[['pessoal','Almeida Pessoal','Suas finanças pessoais',UserRound],['familia','Almeida Família','Finanças compartilhadas da família',Users],['empresas','Almeida Empresas','Caixa, contas e resultados da empresa',Building2]].filter(([id])=>estado?.uid===usuario?.id&&estado?.[id])
 function entrar(id){definirAmbiente(id);navigate(AMBIENTES[id].home,{replace:true})}
 // Volta direto para o último ambiente usado, se ainda estiver liberado.
 const salvo=lerAmbienteSalvo(usuario?.id), ultimo=salvo.ambiente
 if(estado?.uid===usuario?.id&&opcoes.length>1&&salvo.salvo&&opcoes.some(([id])=>id===ultimo))return <Navigate to={AMBIENTES[ultimo].home} replace/>
 if(estado?.uid===usuario?.id&&opcoes.length===1)return <Navigate to={AMBIENTES[opcoes[0][0]].home} replace/>
 // Enquanto valida os acessos, mostra só a logo (sem o card "Bem-vindo de volta").
 if(!erro&&estado?.uid!==usuario?.id)return <CarregandoApp/>
 return <div className="min-h-[100dvh] flex items-center justify-center p-4" style={{background:'linear-gradient(145deg,#7b1535,#240611)'}}><main className="card w-full max-w-md space-y-4"><h1 className="text-2xl font-bold">Bem-vindo de volta</h1><p>Escolha onde deseja entrar. Cada ambiente mantém seus dados separados.</p>{erro?<><p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl p-3">Não conseguimos verificar seus acessos agora. {erro} Você pode continuar nas suas finanças pessoais.</p><button className="btn-secondary" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button><button className="btn-primary" onClick={()=>entrar('pessoal')}>Continuar no Almeida Pessoal</button></>:!estado?<p>Validando acessos…</p>:opcoes.map(([id,n,d,I])=><button key={id} className="af-acesso-card w-full text-left flex items-center gap-3" onClick={()=>entrar(id)}><I size={25} className="text-marca"/><span><strong>{n}</strong><span className="block text-sm">{d}</span></span></button>)}<button className="btn-secondary w-full" onClick={()=>sair()}>Sair</button></main></div>
}

import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import crypto from 'node:crypto'
const raiz=process.cwd(), pacote=path.dirname(fileURLToPath(import.meta.url)), aplicar=process.argv.includes('--aplicar')
const hash=s=>crypto.createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex')
const ler=f=>fs.readFileSync(path.join(raiz,f),'utf8')
const manifesto=JSON.parse(fs.readFileSync(path.join(pacote,'manifesto.json'),'utf8'))
const pendentes=new Map(), problemas=[]
function substituir(s,re,novo,rotulo){if(!re.test(s))throw new Error(`Âncora não encontrada: ${rotulo}`);return s.replace(re,novo)}
try{
 if(!fs.existsSync(path.join(raiz,'src/App.jsx'))||!fs.existsSync(path.join(raiz,'package.json')))throw Error('Execute no diretório raiz do projeto (onde fica package.json).')
 for(const [f,original] of Object.entries(manifesto)){
  const novo=fs.readFileSync(path.join(pacote,f),'utf8'), destino=path.join(raiz,f)
  if(fs.existsSync(destino)){const atual=ler(f);if(hash(atual)===hash(novo))continue;if(!original||hash(atual)!==original){problemas.push(`${f}: versão local diferente do ZIP original`);continue}}
  else if(original){problemas.push(`${f}: arquivo original não encontrado`);continue}
  pendentes.set(f,novo)
 }
 const patches={
  'src/App.jsx':s=>{
   if(!/import\s+Acessos\s+from/.test(s))s=substituir(s,/^(import Planos from ['"]\.\/pages\/Planos['"];?)$/m,'$1\nimport Acessos from \'./pages/Acessos\'','import Planos')
   if(!/path=["']\/acessos["']/.test(s))s=substituir(s,/^(\s*)(<Route path="\/planos" element=\{<Planos \/>\} \/>)$/m,'$1$2\n$1<Route path="/acessos" element={<Acessos />} />','rota planos')
   return s
  },
  'src/components/Layout.jsx':s=>{
   s=s.replace(/^([^\n]*to: '\/familia'[^\n]*), premiumOnly: true([^\n]*)$/m,'$1$2')
   if(!/to: '\/acessos'/.test(s))s=substituir(s,/^(\s*)(\{ to: '\/mais\/perfil'[^\n]*\},)$/m,"$1$2\n$1{ to: '/acessos', label: 'Usuários e acessos', icon: Users, corIcone: 'text-marca' },\n$1{ to: '/planos', label: 'Planos e assinatura', icon: Sparkles, corIcone: 'text-marca' },",'menu desktop')
   return s
  },
  'src/pages/Mais.jsx':s=>s.includes("rota: '/acessos'")?s:substituir(s,/const ITENS = \[/,"const ITENS = [\n  { titulo: 'Usuários e acessos', detalhe: 'Ambientes pessoal, familiar e empresarial', Icone: UserRound, rota: '/acessos', bgIcon: 'bg-surface-2', corIcon: 'text-marca' },\n  { titulo: 'Planos e assinatura', detalhe: 'Conheça os planos', Icone: Settings, rota: '/planos', bgIcon: 'bg-surface-2', corIcon: 'text-marca' },",'menu Mais'),
  'src/components/MenusMobileAlmeidaFinance.jsx':s=>s.includes("rota: '/acessos'")?s:substituir(s,/const itensMais = \[/,"const itensMais = [\n    { titulo: 'Usuários e acessos', detalhe: 'Pessoal, família e empresas', Icone: UserRound, rota: '/acessos' },\n    { titulo: 'Planos e assinatura', detalhe: 'Conheça os planos', Icone: Settings, rota: '/planos' },",'menu mobile'),
  'src/pages/mais/Funcionalidades.jsx':s=>{
   s=s.replace(/^([^\n]*rota: '\/familia'[^\n]*), premiumOnly: true([^\n]*)$/m,'$1$2').replace('Gestão financeira colaborativa (Premium)','Grupos e convites familiares')
   if(!s.includes("rota: '/acessos'"))s=substituir(s,/^(\s*)(\{ rota: '\/configuracoes'[^\n]*\},)$/m,"$1$2\n$1{ rota: '/acessos', Icone: Users, titulo: 'Usuários e acessos', detalhe: 'Família e empresas', cor: '#801D39', bg: '#fce7f3' },\n$1{ rota: '/planos', Icone: Sparkles, titulo: 'Planos e assinatura', detalhe: 'Conheça as opções', cor: '#801D39', bg: '#fce7f3' },",'catálogo')
   return s
  }
 }
 for(const [f,fn] of Object.entries(patches)){const atual=ler(f),novo=fn(atual);if(atual!==novo)pendentes.set(f,novo)}
 if(problemas.length){console.error('Instalação bloqueada para preservar alterações locais:\n'+problemas.join('\n'));process.exitCode=1}
 else if(!aplicar){console.log('Verificação sem alterações. Arquivos previstos:\n'+[...pendentes.keys()].join('\n'));console.log('Para instalar: repita o comando com --aplicar.')}
 else{
  const backup=path.join(path.dirname(raiz),path.basename(raiz)+'-backup-acessos-'+new Date().toISOString().replace(/[:.]/g,'-'))
  const criados=[];fs.mkdirSync(backup,{recursive:true})
  for(const f of pendentes.keys()){const dest=path.join(raiz,f);if(fs.existsSync(dest)){const b=path.join(backup,f);fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(dest,b)}else criados.push(f)}
  fs.writeFileSync(path.join(backup,'arquivos-novos.json'),JSON.stringify(criados,null,2))
  try{for(const [f,s] of pendentes){const dest=path.join(raiz,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,s)}}catch(e){for(const f of pendentes.keys()){const b=path.join(backup,f);if(fs.existsSync(b))fs.copyFileSync(b,path.join(raiz,f));else if(criados.includes(f))fs.rmSync(path.join(raiz,f),{force:true})}throw e}
  console.log('Arquivos instalados:',pendentes.size,'\nBackup:',backup,'\nNão publique ainda. Aplique as migrations no DEV e execute npm run build.')
 }
}catch(e){console.error(e.message);process.exitCode=1}

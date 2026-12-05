import { urlBaseApp } from './dominio.js'
import { supabase } from './supabase'
export async function familiaAcao(acao, args = {}) {
  const { data, error } = await supabase.rpc('af_familia_acao', { p_acao: acao, ...args })
  if (error) throw error
  return data
}
export async function empresaAcao(acao, args = {}) {
  const { data, error } = await supabase.rpc('af_empresa_acao', { p_acao: acao, ...args })
  if (error) throw error
  return data
}
export const rotuloPapel = papel => ({ titular:'Titular', admin:'Administrador', membro:'Membro', gestor:'Gestor', colaborador:'Colaborador' })[papel] || 'Membro'

// Regras de papéis e permissões do Almeida Empresas (puras, testáveis em Node).
export { PERMISSOES_EMPRESA, permissoesPadrao, permissoesEfetivas, ehAdminEmpresa, papeisConviteEmpresa, papeisAlteracaoEmpresa } from './empresaPermissoes.js'
// Permissões individuais: o servidor valida quem pode listar e definir.
export async function empresaPermissoesAcao(acao, empresaId, membroId = null, permissoes = null) {
  const { data, error } = await supabase.rpc('af_empresa_permissoes_acao', { p_acao: acao, p_empresa: empresaId, p_membro: membroId, p_permissoes: permissoes })
  if (error) throw error
  return data
}
export const mensagemAcesso = erro => {
  if (erro?.code === 'PGRST202' || erro?.code === '42P01' || erro?.code === '42883') return 'O ambiente ainda não possui a atualização de acessos. Confirme as migrations no Supabase DEV.'
  return erro?.message || (typeof erro === 'string' ? erro : 'Não foi possível concluir a operação.')
}

export function linkConvite(tipo, id) {
  const url = new URL(tipo === 'familia' ? '/familia' : '/acessos', urlBaseApp())
  if (tipo === 'empresa') url.searchParams.set('aba', 'empresas')
  url.searchParams.set('convite', id)
  return url.href
}
export async function copiarConvite(tipo, id) {
  const link = linkConvite(tipo, id)
  try {
    await navigator.clipboard.writeText(link)
    window.alert('Link copiado!')
  } catch {
    window.prompt('Copie o link do convite:', link)
  }
}
export function whatsappConvite(tipo, id) {
  const ambiente = tipo === 'familia' ? 'Almeida Família' : 'Almeida Empresas'
  const mensagem = `Você recebeu um convite para ${ambiente}. Entre ou cadastre-se com o e-mail convidado e confirme seu e-mail. Abra o link e aceite o convite: ${linkConvite(tipo, id)}`
  return `https://wa.me/?text=${encodeURIComponent(mensagem)}`
}

export async function renovarConvite(tipo, id, ambiente) {
 const {error}=await supabase.rpc('af_renovar_convite',{p_tipo:tipo,p_id:id,p_ambiente:ambiente})
 if(error) throw error
}

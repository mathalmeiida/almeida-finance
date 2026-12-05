// Almeida Empresas: dois papéis para novos acessos (Administrador e Colaborador).
// O titular é administrador com proteção de titularidade. Gestor existe só para
// integrantes antigos. O banco valida tudo (migration 202612080001); estas
// funções apenas espelham a regra para a interface.
export const PERMISSOES_EMPRESA = [
  { id: 'ver_financeiro', nome: 'Visualizar o financeiro', descricao: 'Saldo, lançamentos, contas e calendário' },
  { id: 'lancar', nome: 'Registrar lançamentos', descricao: 'Receitas, despesas, contas, categorias e metas' },
  { id: 'pagar', nome: 'Registrar pagamentos', descricao: 'Baixas e pagamentos parciais de contas' },
  { id: 'relatorios', nome: 'Relatórios', descricao: 'DRE, fluxo de caixa, exportação e histórico' },
]
const TOTAL = { ver_financeiro: true, lancar: true, pagar: true, relatorios: true }
const NENHUMA = { ver_financeiro: false, lancar: false, pagar: false, relatorios: false }

// Padrão por papel, idêntico a af_empresa_permissoes_padrao no banco.
export function permissoesPadrao(papel) {
  if (['titular', 'admin', 'gestor'].includes(papel)) return { ...TOTAL }
  if (papel === 'colaborador') return { ...NENHUMA, ver_financeiro: true }
  return { ...NENHUMA }
}
// Permissões vindas do servidor quando existirem; senão, o padrão do papel.
export function permissoesEfetivas(papel, doServidor) {
  if (['titular', 'admin'].includes(papel)) return { ...TOTAL }
  if (!doServidor || typeof doServidor !== 'object') return permissoesPadrao(papel)
  const ver = doServidor.ver_financeiro === true
  return { ver_financeiro: ver, lancar: ver && doServidor.lancar === true, pagar: ver && doServidor.pagar === true, relatorios: ver && doServidor.relatorios === true }
}
export const ehAdminEmpresa = papel => papel === 'titular' || papel === 'admin'
// Papéis oferecidos em novos convites: somente o titular nomeia administradores.
export const papeisConviteEmpresa = meuPapel => (meuPapel === 'titular' ? ['admin', 'colaborador'] : ['colaborador'])
// Opções ao alterar o papel de alguém: mantém "Gestor" só para quem já é gestor.
export const papeisAlteracaoEmpresa = (meuPapel, papelAtual) => {
  const base = papeisConviteEmpresa(meuPapel)
  return papelAtual === 'gestor' ? [...base, 'gestor'] : base
}

// Indicadores da Gestão de usuários (dados reais do perfil; sem onboarding antigo).

const DIA = 86400000

export const ROTULO_PLANO = { free: 'Gratuito', premium: 'Premium', plus: 'Plus', empresas: 'Empresas' }

// Progresso real da configuração progressiva ("Configure seu Almeida Finance"),
// gravado pelo próprio app em preferencias.configuracao_inicial.progresso.
export function progressoConfiguracao(u) {
  const cfg = u?.preferencias?.configuracao_inicial
  if (cfg?.completado) return 100
  const p = Number(cfg?.progresso)
  return Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null
}

// Período experimental, contado pelas datas gravadas no servidor.
export function situacaoTeste(u, agora = Date.now()) {
  if (!u?.trial_fim) return { emTeste: false, dias: null, status: u?.trial_status || null }
  const fim = Date.parse(u.trial_fim)
  const ativo = u.trial_status === 'ativo' && fim > agora
  const dias = ativo ? Math.max(1, Math.ceil((fim - agora) / DIA)) : 0
  return { emTeste: ativo, dias, status: u.trial_status, fim: u.trial_fim, inicio: u.trial_inicio, vencendo: ativo && dias <= 7 }
}

export function planoEfetivo(u, agora = Date.now()) {
  const t = situacaoTeste(u, agora)
  const base = ROTULO_PLANO[u?.subscription_plan] || 'Gratuito'
  if (t.emTeste) return `${base} (teste)`
  if (u?.plano_override) return `${base} (permanente)`
  return base
}

export function indicadoresUsuarios(usuarios = [], agora = Date.now()) {
  const trintaDias = agora - 30 * DIA
  let ativos = 0, desativados = 0, novos = 0, assinantes = 0, emTeste = 0, vencendo = 0
  for (const u of usuarios) {
    if (u.ativo === false) desativados++; else ativos++
    if (Date.parse(u.criado_em || '') >= trintaDias) novos++
    const t = situacaoTeste(u, agora)
    if (t.emTeste) { emTeste++; if (t.vencendo) vencendo++ }
    else if (u.subscription_plan && u.subscription_plan !== 'free' && u.papel !== 'admin') assinantes++
  }
  return { total: usuarios.length, ativos, desativados, novos, assinantes, emTeste, vencendo }
}

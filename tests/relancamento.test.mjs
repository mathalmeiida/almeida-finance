// Relançamento: indicadores da Gestão de usuários, período experimental e
// identidade dos ambientes (regras puras; o banco é coberto por
// supabase/tests/lancamento-trial.mjs).
import { readFileSync } from 'node:fs'
import { progressoConfiguracao, situacaoTeste, planoEfetivo, indicadoresUsuarios } from '../src/lib/adminUsuarios.js'

let falhas = 0
const ok = (n, c, d = '') => { if (!c) falhas++; console.log(`${c ? 'PASS' : 'FALHA'} — ${n} ${d}`) }
const ler = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const agora = Date.parse('2027-01-10T12:00:00Z')
const dia = 86400000

console.log('# Progresso real da configuração (sem onboarding antigo)')
ok('sem registro → null', progressoConfiguracao({ onboarding_concluido: true }) === null)
ok('usa preferencias.configuracao_inicial.progresso', progressoConfiguracao({ preferencias: { configuracao_inicial: { progresso: 63 } } }) === 63)
ok('completado → 100', progressoConfiguracao({ preferencias: { configuracao_inicial: { completado: true } } }) === 100)

console.log('\n# Período experimental')
const emTeste = { subscription_plan: 'empresas', trial_status: 'ativo', trial_inicio: new Date(agora - 25 * dia).toISOString(), trial_fim: new Date(agora + 5 * dia).toISOString() }
let t = situacaoTeste(emTeste, agora)
ok('5 dias restantes e vencendo', t.emTeste && t.dias === 5 && t.vencendo)
ok('plano efetivo indica teste', planoEfetivo(emTeste, agora) === 'Empresas (teste)')
t = situacaoTeste({ ...emTeste, trial_fim: new Date(agora - dia).toISOString() }, agora)
ok('vencido não conta como teste', !t.emTeste && t.dias === 0)
ok('acesso permanente', planoEfetivo({ subscription_plan: 'empresas', plano_override: true }, agora) === 'Empresas (permanente)')
const ind = indicadoresUsuarios([
  emTeste, { subscription_plan: 'plus', criado_em: new Date(agora - 40 * dia).toISOString() }, { ativo: false, subscription_plan: 'free' },
  { papel: 'admin', subscription_plan: 'empresas' },
], agora)
ok('indicadores reais', ind.total === 4 && ind.ativos === 3 && ind.desativados === 1 && ind.emTeste === 1 && ind.vencendo === 1 && ind.assinantes === 1, JSON.stringify(ind))

console.log('\n# Integração no app')
const admin = ler('src/pages/Admin.jsx')
ok('coluna Onboarding antiga removida da tabela', !/>Onboarding<\/th>/.test(admin))
ok('tabela usa progresso real e período experimental', /<ProgressoConfig/.test(admin) && /<CelulaTeste/.test(admin))
ok('WhatsApp Financeiro oculto do menu', !/id: 'whatsapp'/.test(admin))
ok('menu na ordem pedida', (() => {
  const ids = [...admin.matchAll(/\{ id: '([a-z_]+)',\s+label/g)].map(m => m[1])
  return ids.join() === 'visao,clientes,usuarios,analytics,consultorias,agenda,planos_financeiros,feedbacks'
})(), '')
ok('cabeçalho sem botão redundante de Consultorias', !/onClick=\{\(\) => setAba\('consultorias'\)\}><BriefcaseBusiness/.test(admin))
const card = ler('src/components/CardConfiguracaoInicial.jsx')
ok('"Não possuo" gravado no perfil', /nao_possui: \{ \.\.\.\(cfg\.nao_possui/.test(card))
ok('progresso gravado no perfil', /progresso: percentualAtual/.test(card))
const home = ler('src/components/ambientes/HomeAmbiente.jsx')
ok('Família/Empresas usam imagem própria (não a foto pessoal)', /AvatarAmbiente tipo=\{amb\.tipo\}/.test(home) && /EditorImagemAmbiente/.test(home))
const editor = ler('src/components/ambientes/IdentidadeAmbiente.jsx')
ok('imagem do ambiente na pasta do ambiente e comprimida', /`\$\{tipo\}\/\$\{id\}\/imagem-/.test(editor) && /gerarBlob/.test(editor))
ok('editor não grava perfis.foto_url', !/foto_url/.test(editor))
const aviso = ler('src/components/AvisoPeriodoExperimental.jsx')
ok('aviso com os textos pedidos', aviso.includes('Você tem acesso completo ao Almeida Finance.') && aviso.includes('Experimente gratuitamente Almeida Individual, Família e Empresas durante 30 dias.'))
const mig = ler('supabase/migrations/202612090001_af_lancamento_trial_identidade_DEV.sql')
ok('migration sem cobrança e com plano existente (sem quarto plano)', /'empresas'/.test(mig) && !/INSERT INTO public\.subscription_plans/.test(mig))

console.log(falhas ? `\n${falhas} falha(s)` : '\nOK — relançamento')
process.exit(falhas ? 1 : 0)

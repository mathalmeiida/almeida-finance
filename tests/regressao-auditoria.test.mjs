// Regressão dos defeitos corrigidos na auditoria (biometria, estorno, custo de vida, extrato).
import { readFileSync } from 'fs'
import { suportaPasskey, traduzirErroPasskey, avisoAmbientePasskey, ambienteSupabase } from '../src/lib/biometria.js'
import { urlBaseApp, URL_PROD, DOMINIO_PROD as DOMINIO } from '../src/lib/dominio.js'
import { textoPDFParaTransacoes, detectarTipoDocumento } from '../src/lib/importacaoLeitura.js'
import { normalizarConfigAtalhos } from '../src/lib/atalhosHome.js'

let falhas = 0
function assert(nome, cond) { if (!cond) falhas++; console.log((cond ? 'PASS' : 'FALHA') + ' — ' + nome) }
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

console.log('# Biometria (lib)')
const win = { isSecureContext: true, PublicKeyCredential: function () {}, navigator: { credentials: { get() {} } } }
assert('suporta com WebAuthn', suportaPasskey(win))
assert('sem PublicKeyCredential não suporta', !suportaPasskey({ ...win, PublicKeyCredential: undefined }))
assert('contexto inseguro (http) não suporta', !suportaPasskey({ ...win, isSecureContext: false }))
assert('sem window não suporta', !suportaPasskey(undefined))
assert('cancelamento por nova cerimônia é silencioso', traduzirErroPasskey({ code: 'ERROR_CEREMONY_ABORTED' }) === null)
assert('usuário cancelou', /cancelada/.test(traduzirErroPasskey({ name: 'NotAllowedError' })))
assert('navegador incompatível', /não oferece biometria/.test(traduzirErroPasskey({ message: 'Browser does not support WebAuthn' })))
assert('desafio expirado', /expirou/.test(traduzirErroPasskey({ error_code: 'webauthn_challenge_expired', message: 'x' })))
assert('erro desconhecido tem saída por senha', /e-mail e senha/.test(traduzirErroPasskey(new Error('???'))))

console.log('\n# Biometria (domínio e ambiente)')
assert('RP ID inválido traduzido', /outro domínio/.test(traduzirErroPasskey({ name: 'SecurityError', message: 'The RP ID x is invalid for this domain' })))
assert('código RP_ID traduzido', /outro domínio/.test(traduzirErroPasskey({ code: 'ERROR_INVALID_RP_ID', message: 'x' })))
const PROD = 'https://ievccupeijzuzhomphwn.supabase.co', DEV = 'https://gxfcfpdwyjqcrfssxgbi.supabase.co'
assert('localhost + PROD bloqueado', /somente em https/.test(avisoAmbientePasskey({ url: PROD, hostname: 'localhost' })))
assert('localhost + DEV liberado', avisoAmbientePasskey({ url: DEV, hostname: 'localhost' }) === null)
assert('PROD no domínio oficial liberado', avisoAmbientePasskey({ url: PROD, hostname: 'almeida-finance.vercel.app' }) === null)
assert('PROD em preview da Vercel bloqueado', avisoAmbientePasskey({ url: PROD, hostname: 'almeida-finance-git-x.vercel.app' }) !== null)
assert('DEV fora do localhost bloqueado', avisoAmbientePasskey({ url: DEV, hostname: 'almeida-finance.vercel.app' }) !== null)
assert('IP bloqueado', /endereço IP/.test(avisoAmbientePasskey({ url: DEV, hostname: '127.0.0.1' })))
assert('refs reconhecidos', ambienteSupabase(DEV) === 'dev' && ambienteSupabase(PROD) === 'producao')
assert('domínio oficial correto', DOMINIO === 'almeida-finance.vercel.app' && URL_PROD === 'https://almeida-finance.vercel.app')
assert('domínio antigo bloqueado na PROD', avisoAmbientePasskey({ url: PROD, hostname: 'almeida-finance-three.vercel.app' }) !== null)
assert('links da PROD usam o domínio oficial mesmo em preview', urlBaseApp({ supabaseUrl: PROD, origem: 'https://almeida-finance-git-x.vercel.app' }) === 'https://almeida-finance.vercel.app')
assert('links do DEV usam a origem local', urlBaseApp({ supabaseUrl: DEV, origem: 'http://localhost:5173' }) === 'http://localhost:5173')
assert('DEV sem origem cai no localhost:5173', urlBaseApp({ supabaseUrl: DEV, origem: '' }) === 'http://localhost:5173')
assert('convites, cadastro e recuperação usam urlBaseApp', src('src/lib/afAcessos.js').includes('urlBaseApp())') && src('src/contexts/AuthContext.jsx').includes('urlBaseApp()}/redefinir-senha') && src('src/contexts/AuthContext.jsx').includes('urlBaseApp()}/auth/callback') && src('src/pages/auth/ConfirmarEmail.jsx').includes('urlBaseApp()}/auth/callback'))
assert('sem domínio antigo no código', !['src/lib/dominio.js','src/lib/biometria.js','src/lib/supabase.js','src/lib/afAcessos.js','src/contexts/AuthContext.jsx','src/pages/auth/ConfirmarEmail.jsx'].some(a => src(a).includes('almeida-finance-three')))
const sb = src('src/lib/supabase.js')
assert('dev bloqueia Supabase de produção', sb.includes('import.meta.env.DEV && ambienteSupabase(supabaseUrl)'))
const confB = src('src/pages/Configuracoes.jsx'), loginB = src('src/pages/auth/Login.jsx')
assert('cadastro e login verificam o domínio', confB.includes('avisoAmbientePasskey(') && loginB.includes('avisoAmbientePasskey('))
assert('erro de cadastro traduzido', confB.includes('setErro(traduzirErroPasskey(err)'))

console.log('\n# Biometria (chamadas à API instalada)')
const conf = src('src/pages/Configuracoes.jsx')
assert('registro usa registerPasskey (cerimônia completa)', conf.includes('supabase.auth.registerPasskey()') && !conf.includes('passkey.startRegistration('))
assert('exclusão envia passkeyId', conf.includes('passkey.delete({ passkeyId: id })'))
assert('lista aceita array direto', conf.includes('function listaPasskeys'))
const auth = src('src/contexts/AuthContext.jsx'), login = src('src/pages/auth/Login.jsx')
assert('login usa signInWithPasskey', auth.includes('supabase.auth.signInWithPasskey()') && login.includes('entrarComBiometria'))
assert('login convencional preservado', login.includes('type="submit"') && auth.includes('signInWithPassword'))

console.log('\n# Estorno de fatura')
const pag = src('src/hooks/usePagamentosFatura.js')
assert('motivo padrão (constraint estorno_requer_motivo)', pag.includes('motivo_estorno: (motivo && String(motivo).trim()) ||'))
assert('estorno só atinge pagamento não estornado', pag.includes(".eq('estornado', false)"))
assert('valor <= 0 bloqueado antes do RPC', pag.includes('Number(valor_pago) > 0'))

console.log('\n# Custo de Vida')
const cdv = src('src/hooks/useCustoDeVida.js')
assert('recorrentes projetadas por mês', cdv.includes('valorDespesaRecorrenteNoMes(despesa, anoCalculo, mesCalculo)'))

console.log('\n# Extrato bancário em PDF')
assert('extrato que cita fatura do cartão continua extrato', detectarTipoDocumento(['Banco Itaú', 'Extrato conta corrente', '05/10 PAGAMENTO FATURA CARTAO 900,00 100,00']) === 'extrato')
assert('fatura de cartão continua fatura', detectarTipoDocumento(['Fatura do cartão', 'Vencimento 10/11']) === 'fatura')
const r = textoPDFParaTransacoes(['Banco Itaú', 'Extrato conta corrente', 'Saldo anterior 1.000,00', '02/10/2026 SALARIO EMPRESA 4.800,00 5.800,00', '05/10/2026 PAGAMENTO FATURA CARTAO 900,00 4.900,00'], { anoPadrao: 2026 })
assert('valor é o lançamento, não o saldo', r.transacoes.some(t => /SALARIO/.test(t.descricao) && t.valor === 4800))

console.log('\n# Atalhos v4')
assert('config v4 preservada', normalizarConfigAtalhos({ versao: 4, ordem: ['metas'] }).ordem[0] === 'metas')

console.log(falhas === 0 ? '\nOK — todos os testes passaram' : '\n' + falhas + ' FALHA(S)')
process.exit(falhas === 0 ? 0 : 1)

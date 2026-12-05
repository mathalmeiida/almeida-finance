// Regressão dos defeitos corrigidos na auditoria (biometria, estorno, custo de vida, extrato).
import { readFileSync } from 'fs'
import { suportaPasskey, traduzirErroPasskey, avisoAmbientePasskey, ambienteSupabase, listaPasskeys, prepararOpcoesRegistro, registrarPasskeyPlataforma, plataformaDispositivo } from '../src/lib/biometria.js'
import { urlBaseApp, URL_PROD, DOMINIO_PROD as DOMINIO } from '../src/lib/dominio.js'
import { textoPDFParaTransacoes, detectarTipoDocumento } from '../src/lib/importacaoLeitura.js'
import { normalizarConfigAtalhos } from '../src/lib/atalhosHome.js'

let falhas = 0
function assert(nome, cond) { if (!cond) falhas++; console.log((cond ? 'PASS' : 'FALHA') + ' — ' + nome) }
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

console.log('# Biometria (lib)')
const win = { isSecureContext: true, PublicKeyCredential: function () {}, navigator: { credentials: { get() {}, create() {} } } }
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
assert('erro de cadastro traduzido', confB.includes("setErro(traduzirErroPasskey(err, { contexto: 'registro' })"))

console.log('\n# Biometria (chamadas à API instalada)')
const conf = src('src/pages/Configuracoes.jsx')
assert('cadastro usa a cerimônia de registro com autenticador do aparelho', conf.includes('registrarPasskeyPlataforma(supabase.auth'))
assert('exclusão envia passkeyId', conf.includes('passkey.delete({ passkeyId: id })'))
assert('lista aceita array direto ou objeto', listaPasskeys([{ id: 1 }]).length === 1 && listaPasskeys({ passkeys: [{ id: 2 }] })[0].id === 2 && listaPasskeys(null).length === 0)
const auth = src('src/contexts/AuthContext.jsx'), login = src('src/pages/auth/Login.jsx')
assert('login usa signInWithPasskey', auth.includes('supabase.auth.signInWithPasskey()') && login.includes('entrarComBiometria'))
assert('login convencional preservado', login.includes('type="submit"') && auth.includes('signInWithPassword'))

console.log('\n# Estorno de fatura')
const pag = src('src/hooks/usePagamentosFatura.js')
assert('motivo padrão (constraint estorno_requer_motivo)', pag.includes('motivo_estorno: (motivo && String(motivo).trim()) ||'))
assert('estorno só atinge pagamento não estornado', pag.includes(".eq('estornado', false)"))
assert('valor <= 0 bloqueado antes do RPC', pag.includes('Number(valor_pago) > 0'))

console.log('\n# Custo de Vida')
// O cálculo foi para src/lib/custoDeVida.js (testes completos em custo-de-vida.test.mjs).
const cdv = src('src/lib/custoDeVida.js')
assert('recorrentes projetadas por mês', cdv.includes('valorDespesaRecorrenteNoMes(despesa, anoCalculo, mesCalculo)'))

console.log('\n# Extrato bancário em PDF')
assert('extrato que cita fatura do cartão continua extrato', detectarTipoDocumento(['Banco Itaú', 'Extrato conta corrente', '05/10 PAGAMENTO FATURA CARTAO 900,00 100,00']) === 'extrato')
assert('fatura de cartão continua fatura', detectarTipoDocumento(['Fatura do cartão', 'Vencimento 10/11']) === 'fatura')
const r = textoPDFParaTransacoes(['Banco Itaú', 'Extrato conta corrente', 'Saldo anterior 1.000,00', '02/10/2026 SALARIO EMPRESA 4.800,00 5.800,00', '05/10/2026 PAGAMENTO FATURA CARTAO 900,00 4.900,00'], { anoPadrao: 2026 })
assert('valor é o lançamento, não o saldo', r.transacoes.some(t => /SALARIO/.test(t.descricao) && t.valor === 4800))

console.log('\n# Atalhos v5')
assert('config v5 preservada', normalizarConfigAtalhos({ versao: 5, ordem: ['receitas'] }).ordem[0] === 'receitas')

console.log('\n# Biometria (cerimônia de registro)')
const opJson = { challenge: 'AQID', rp: { id: 'almeida-finance.vercel.app', name: 'Almeida' }, user: { id: 'BAUG', name: 'a@b.c', displayName: 'A' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }], authenticatorSelection: { authenticatorAttachment: 'cross-platform', residentKey: 'discouraged', userVerification: 'discouraged' }, hints: ['hybrid'], excludeCredentials: [{ type: 'public-key', id: 'BwgJ' }] }
const prep = prepararOpcoesRegistro(opJson)
assert('prioriza o autenticador do aparelho', prep.authenticatorSelection.authenticatorAttachment === 'platform' && prep.hints.join() === 'client-device')
assert('chave descoberta e verificação obrigatórias', prep.authenticatorSelection.residentKey === 'required' && prep.authenticatorSelection.userVerification === 'required')
assert('RP ID e desafio do servidor preservados', prep.rp.id === 'almeida-finance.vercel.app' && prep.challenge === 'AQID')
assert('não altera o objeto do servidor', opJson.authenticatorSelection.authenticatorAttachment === 'cross-platform')
let chamadas
const credFake = () => ({ id: 'cred1', type: 'public-key', response: { attestationObject: new Uint8Array([1, 2]).buffer, clientDataJSON: new Uint8Array([3]).buffer }, getClientExtensionResults: () => ({}), authenticatorAttachment: 'platform' })
function mockAmbiente({ listaFinal = [{ id: 'k1' }], uv = true, criar } = {}) {
  chamadas = { create: 0, get: 0, verify: null, publicKey: null }
  const win = { isSecureContext: true, PublicKeyCredential: Object.assign(function () {}, { isUserVerifyingPlatformAuthenticatorAvailable: async () => uv }), navigator: { credentials: {
    get: async () => { chamadas.get++; return null },
    create: criar || (async ({ publicKey }) => { chamadas.create++; chamadas.publicKey = publicKey; return credFake() }) } } }
  const auth = { passkey: {
    startRegistration: async () => ({ data: { challenge_id: 'ch1', options: opJson }, error: null }),
    verifyRegistration: async v => { chamadas.verify = v; return { data: {}, error: null } },
    list: async () => ({ data: listaFinal, error: null }) } }
  return { win, auth }
}
let amb = mockAmbiente()
const listaOk = await registrarPasskeyPlataforma(amb.auth, { win: amb.win })
assert('usa credentials.create, nunca get', chamadas.create === 1 && chamadas.get === 0)
assert('create recebe platform e desafio decodificado', chamadas.publicKey.authenticatorSelection.authenticatorAttachment === 'platform' && chamadas.publicKey.challenge.byteLength === 3 && chamadas.publicKey.user.id.byteLength === 3 && chamadas.publicKey.excludeCredentials[0].id.byteLength === 3)
assert('verifica com challenge_id do servidor', chamadas.verify.challengeId === 'ch1' && chamadas.verify.credential.response.attestationObject === 'AQI' && chamadas.verify.credential.rawId === 'cred1')
assert('sucesso só com a chave listada', listaOk.length === 1)
amb = mockAmbiente({ listaFinal: [{ id: 'antiga' }] })
let erroR = null
try { await registrarPasskeyPlataforma(amb.auth, { win: amb.win, idsAntes: ['antiga'] }) } catch (e) { erroR = e }
assert('sem chave nova no servidor não informa sucesso', erroR?.name === 'NaoConfirmado' && /não confirmou/.test(traduzirErroPasskey(erroR, { contexto: 'registro' })))
amb = mockAmbiente({ uv: false })
erroR = null
try { await registrarPasskeyPlataforma(amb.auth, { win: amb.win }) } catch (e) { erroR = e }
assert('sem autenticador local não abre o QR e orienta', erroR?.name === 'SemProvedor' && chamadas.create === 0 && /Ajustes/.test(traduzirErroPasskey(erroR, { contexto: 'registro', plataforma: 'ios' })))
let liberar
amb = mockAmbiente({ criar: () => new Promise(res => { chamadas.create++; liberar = res }) })
const p1 = registrarPasskeyPlataforma(amb.auth, { win: amb.win })
let erroDuplo = null
try { await registrarPasskeyPlataforma(amb.auth, { win: amb.win }) } catch (e) { erroDuplo = e }
await new Promise(res => setTimeout(res, 10))
liberar(credFake())
await p1
assert('segunda cerimônia simultânea é bloqueada', erroDuplo?.name === 'EmAndamento' && traduzirErroPasskey(erroDuplo) === null && chamadas.create === 1)
assert('cadastro cancelado no iPhone orienta o app Senhas', /app Senhas/.test(traduzirErroPasskey({ name: 'NotAllowedError' }, { contexto: 'registro', plataforma: 'ios' })))
assert('login sem chave orienta cadastro com senha', /Meu perfil > Segurança/.test(traduzirErroPasskey({ name: 'NotAllowedError' })))
assert('chave já cadastrada neste aparelho', /já tem uma chave/.test(traduzirErroPasskey({ name: 'InvalidStateError' }, { contexto: 'registro' })))
assert('detecta iPhone, iPad e Windows', plataformaDispositivo({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }) === 'ios' && plataformaDispositivo({ userAgent: 'Macintosh', maxTouchPoints: 5 }) === 'ios' && plataformaDispositivo({ userAgent: 'Windows NT 10.0' }) === 'windows')
assert('login protegido contra chamadas simultâneas', src('src/contexts/AuthContext.jsx').includes('semConcorrencia(() => supabase.auth.signInWithPasskey())'))
assert('exclusão reconsulta o servidor', conf.includes('passkey.delete({ passkeyId: id })') && conf.includes('listaPasskeys(data)'))

console.log('\n# Empresas: estornos na interface')
const emp = src('src/components/EmpresaFinanceiro.jsx')
assert('estorno usa a RPC do servidor com motivo', emp.includes("rpc('af_empresa_estornar_movimento'") && emp.includes('p_motivo'))
assert('botão de estorno só para titular e admin', emp.includes("podeExcluir && <button type={'button'} className={'text-red-600 font-semibold'}"))
assert('exclusão bloqueada com pagamento ativo na interface', emp.includes('disabled={busy || !podeExcluirLancamento(l, movs)}') && emp.includes('if (!podeExcluirLancamento(l, movs))'))
assert('estornados exibem data e motivo', emp.includes('m.motivo_estorno') && emp.includes('estornado,estornado_em,motivo_estorno'))

console.log(falhas === 0 ? '\nOK — todos os testes passaram' : '\n' + falhas + ' FALHA(S)')
process.exit(falhas === 0 ? 0 : 1)

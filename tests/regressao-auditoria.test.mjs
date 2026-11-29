// Regressão dos defeitos corrigidos na auditoria (biometria, estorno, custo de vida, extrato).
import { readFileSync } from 'fs'
import { suportaPasskey, traduzirErroPasskey } from '../src/lib/biometria.js'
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

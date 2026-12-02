// Cria (ou reaproveita) uma conta EXCLUSIVA de teste no Supabase DEV, pelo
// cadastro público (mesmo mecanismo da tela /cadastro, chave pública).
// Recusa a produção. Grava e-mail e senha em .env.auditoria.local (ignorado
// pelo Git por ".env*") e nunca imprime a senha.
// Uso: node tests/ferramentas/criar-conta-teste-dev.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const PROD_REF = 'ievccupeijzuzhomphwn'
const env = readFileSync('.env.development.local', 'utf8')
const pegar = k => (new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]+)`, 'm').exec(env) || [])[1] || ''
const url = pegar('VITE_SUPABASE_URL'), chave = pegar('VITE_SUPABASE_ANON_KEY')
if (!url || !chave) { console.log('ERRO: VITE_SUPABASE_URL/ANON_KEY ausentes em .env.development.local'); process.exit(1) }
if (url.includes(PROD_REF)) { console.log('ERRO: o ambiente local aponta para a PRODUÇÃO. Nada foi feito.'); process.exit(1) }

const ARQ = '.env.auditoria.local'
let email, senha
if (existsSync(ARQ)) {
  const s = readFileSync(ARQ, 'utf8')
  email = (/^AF_E2E_EMAIL=(.+)$/m.exec(s) || [])[1]
  senha = (/^AF_E2E_SENHA=(.+)$/m.exec(s) || [])[1]
}
const headers = { apikey: chave, 'Content-Type': 'application/json' }

async function entrar() {
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers, body: JSON.stringify({ email, password: senha }) })
  const j = await r.json().catch(() => ({}))
  return { ok: r.ok, erro: j.error_description || j.msg || j.error || '' }
}

if (email && senha) {
  const r = await entrar()
  if (r.ok) { console.log(`OK: conta de teste já existe e entra no DEV (${email})`); process.exit(0) }
  console.log(`Conta salva não entrou (${r.erro}); criando outra.`)
}

// Contas de teste já cadastradas no projeto (.env.test.local): só login no DEV.
if (existsSync('.env.test.local')) {
  const t = readFileSync('.env.test.local', 'utf8')
  const v = k => (new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]+)`, 'm').exec(t) || [])[1]
  const pares = [['TEST_USER_EMAIL', 'TEST_USER_PASSWORD'], ['ALICE_EMAIL', 'ALICE_PASSWORD'], ['BOB_EMAIL', 'BOB_PASSWORD']]
  for (const [ke, ks] of pares) {
    email = v(ke); senha = v(ks)
    if (!email || !senha) continue
    const r = await entrar()
    console.log(`${r.ok ? 'ENTRA' : 'não entra'} no DEV: ${ke} (${email})${r.ok ? '' : ` — ${r.erro}`}`)
    if (r.ok) {
      writeFileSync(ARQ, `# Conta de teste existente que entra no Supabase DEV\nAF_E2E_EMAIL=${email}\nAF_E2E_SENHA=${senha}\n`)
      process.exit(0)
    }
  }
}

email = `auditoria.af+${Date.now()}@example.com`
senha = `Af!${randomBytes(12).toString('base64url')}9`
const r = await fetch(`${url}/auth/v1/signup`, {
  method: 'POST', headers,
  body: JSON.stringify({ email, password: senha, data: { nome: 'Auditoria E2E' } }),
})
const j = await r.json().catch(() => ({}))
if (!r.ok) { console.log(`ERRO no cadastro: HTTP ${r.status} ${j.msg || j.error_description || j.error || ''}`); process.exit(1) }

writeFileSync(ARQ, `# Conta exclusiva de testes no Supabase DEV (gerada automaticamente)\nAF_E2E_EMAIL=${email}\nAF_E2E_SENHA=${senha}\n`)
const login = await entrar()
if (login.ok) console.log(`OK: conta de teste criada e confirmada no DEV (${email})`)
else console.log(`CRIADA, MAS NÃO ENTRA: ${login.erro || 'sem detalhe'} — provável confirmação de e-mail obrigatória no DEV`)

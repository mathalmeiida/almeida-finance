// Regressão (auditoria 2026-12): nenhum segredo de servidor pode ser versionado.
// Chaves anon/publishable são públicas por definição e são permitidas.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const arquivos = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const binario = /\.(png|jpe?g|gif|webp|ico|pdf|woff2?|ttf|zip|gz|xlsx?|traineddata)$/i
const achados = []

for (const arq of arquivos) {
  if (binario.test(arq) || arq === 'package-lock.json') continue
  let txt
  try { txt = readFileSync(arq, 'utf8') } catch { continue }
  for (const m of txt.matchAll(/eyJ[A-Za-z0-9_-]{15,}\.([A-Za-z0-9_-]{15,})\.[A-Za-z0-9_-]*/g)) {
    try {
      const j = JSON.parse(Buffer.from(m[1], 'base64url').toString())
      if (j.role && j.role !== 'anon') achados.push(`${arq}: JWT com role=${j.role}`)
    } catch { /* não é JWT */ }
  }
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(txt)) achados.push(`${arq}: sb_secret_*`)
  if (/BEGIN [A-Z ]*PRIVATE KEY/.test(txt)) achados.push(`${arq}: chave privada`)
  if (/(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/.test(txt)) achados.push(`${arq}: token do GitHub`)
  if (/postgres(?:ql)?:\/\/[^:@/\s]+:(?!\[|<|SUA_|senha|SENHA|PASSWORD|usuario)[^@\s]{6,}@/.test(txt)) achados.push(`${arq}: URL de banco com senha`)
}

if (achados.length) {
  console.log('✗ Segredos versionados:\n  ' + achados.join('\n  '))
  process.exit(1)
}
console.log(`✓ ${arquivos.length} arquivos versionados verificados: nenhum segredo de servidor`)

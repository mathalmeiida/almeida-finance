// Análise ESTÁTICA (sem banco) de RLS, policies e funções SECURITY DEFINER.
// Lê schema.sql + migrations em ordem de nome e reconstrói o estado final aproximado.
// Uso: node supabase/tests/analisar-rls-estatico.mjs [--json]
//
// Limitações: é leitura de texto, não execução. SQL dinâmico dentro de DO $$ ... $$
// só é visto quando contém os comandos literais. Confirme sempre em DEV com
// supabase/tests/auditoria_2026_12_verificacao.sql e supabase/tests/auditoria_catalogo_dev.sql.
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const raiz = new URL('../', import.meta.url)
const arquivos = [
  'schema.sql',
  ...readdirSync(new URL('migrations/', raiz))
    .filter(f => f.endsWith('.sql') && !/TESTES/i.test(f))
    .sort()
    .map(f => `migrations/${f}`),
]

const semComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ')
const nomeTab = (s) => s.replace(/"/g, '').replace(/^public\./i, '').toLowerCase()

// Extrai o conteúdo entre parênteses balanceados que começa em `ini` (posição do "(").
function parenteses(txt, ini) {
  let nivel = 0
  for (let i = ini; i < txt.length; i++) {
    if (txt[i] === '(') nivel++
    else if (txt[i] === ')') { nivel--; if (nivel === 0) return txt.slice(ini + 1, i) }
  }
  return ''
}

const tabelas = new Map() // nome -> { rls, policies: Map, grantsAnon: Set, arquivo }
const funcoes = new Map() // assinatura-simplificada -> info
const aviso = []
const tab = (n) => {
  if (!tabelas.has(n)) tabelas.set(n, { rls: false, force: false, policies: new Map(), arquivo: '?', revogaAnon: false })
  return tabelas.get(n)
}

for (const arq of arquivos) {
  const txt = semComentarios(readFileSync(new URL(arq, raiz), 'utf8'))
  const eventos = []
  const re = {
    criaTab: /create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi,
    rls: /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+(enable|disable|force)\s+(?:no\s+force\s+)?row\s+level\s+security/gi,
    politica: /create\s+policy\s+("[^"]+"|\w+)\s+on\s+([\w."]+)/gi,
    dropPol: /drop\s+policy\s+(?:if\s+exists\s+)?("[^"]+"|\w+)\s+on\s+([\w."]+)/gi,
    funcao: /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\(/gi,
    altFunc: /alter\s+function\s+([\w."]+)\s*\(([^)]*)\)\s+([^;]*);/gi,
    revoga: /(revoke|grant)\s+(?:all(?:\s+privileges)?|[a-z, ]+?)\s+on\s+(?:table\s+|function\s+|all\s+tables\s+in\s+schema\s+)?([^;]*?)\s+(from|to)\s+([^;]*);/gi,
  }
  for (const m of txt.matchAll(re.criaTab)) eventos.push({ pos: m.index, t: 'tab', n: nomeTab(m[1]) })
  for (const m of txt.matchAll(re.rls)) eventos.push({ pos: m.index, t: 'rls', n: nomeTab(m[1]), acao: m[2].toLowerCase() })
  for (const m of txt.matchAll(re.politica)) {
    const fim = txt.indexOf(';', m.index)
    const trecho = txt.slice(m.index, fim < 0 ? undefined : fim)
    const cmd = (trecho.match(/\bfor\s+(all|select|insert|update|delete)\b/i) || [, 'ALL'])[1].toUpperCase()
    const para = (trecho.match(/\bto\s+([\w,\s"]+?)(?:\s+using|\s+with\s+check|$)/i) || [, 'public'])[1].trim()
    const iu = trecho.search(/\busing\s*\(/i)
    const iw = trecho.search(/\bwith\s+check\s*\(/i)
    const using = iu >= 0 ? parenteses(trecho, trecho.indexOf('(', iu)) : ''
    const check = iw >= 0 ? parenteses(trecho, trecho.indexOf('(', iw)) : ''
    eventos.push({ pos: m.index, t: 'pol', n: nomeTab(m[2]), nome: m[1].replace(/"/g, ''), cmd, para, using: using.replace(/\s+/g, ' '), check: check.replace(/\s+/g, ' ') })
  }
  for (const m of txt.matchAll(re.dropPol)) eventos.push({ pos: m.index, t: 'dpol', n: nomeTab(m[2]), nome: m[1].replace(/"/g, '') })
  for (const m of txt.matchAll(re.funcao)) {
    const ini = txt.indexOf('(', m.index + m[0].length - 1)
    const args = parenteses(txt, ini)
    // cabeçalho = até o início do corpo ($$ ou AS '), e depois do corpo as cláusulas finais
    const fimFn = (() => { const d = txt.indexOf('$', ini); if (d < 0) return txt.indexOf(';', ini)
      const tag = txt.slice(d).match(/^\$\w*\$/)[0]; const a = txt.indexOf(tag, d + tag.length); return txt.indexOf(';', a + tag.length) })()
    const inteiro = txt.slice(m.index, fimFn < 0 ? undefined : fimFn)
    eventos.push({ pos: m.index, t: 'fn', n: nomeTab(m[1]), args: args.replace(/\s+/g, ' ').trim(), inteiro })
  }
  for (const m of txt.matchAll(re.altFunc)) eventos.push({ pos: m.index, t: 'afn', n: nomeTab(m[1]), args: m[2].replace(/\s+/g, ' ').trim(), acao: m[3].toLowerCase() })
  for (const m of txt.matchAll(re.revoga)) eventos.push({ pos: m.index, t: 'priv', verbo: m[1].toLowerCase(), alvo: m[2], papeis: m[4].toLowerCase(), todo: m[0].toLowerCase() })
  for (const m of txt.matchAll(/proname\s*(?:in\s*\(([^)]*)\)|=\s*('[^']*'))/gi)) {
    const alvo = txt.slice(m.index, m.index + 1500)
    if (/revoke\s+all\s+on\s+function\s+%s\s+from\s+([^'"]*)/i.test(alvo)) {
      const papeis = alvo.match(/revoke\s+all\s+on\s+function\s+%s\s+from\s+([^'"]*)/i)[1]
      eventos.push({ pos: m.index + 1, t: 'priv', verbo: 'revoke', alvo: [...(m[1] || m[2]).matchAll(/'([^']+)'/g)].map(x => x[1]).join(','), papeis: papeis.toLowerCase(), todo: '' })
    }
  }
  // Loops dinâmicos que apagam TODAS as policies de certas tabelas.
  for (const m of txt.matchAll(/pg_(?:catalog\.)?policies[\s\S]{0,200}?tablename\s+in\s*\(([^)]*)\)/gi)) {
    if (/drop\s+policy\s+%I/i.test(txt.slice(m.index, m.index + 600)))
      for (const x of m[1].matchAll(/'([^']+)'/g)) eventos.push({ pos: m.index, t: 'dropAll', n: x[1].toLowerCase() })
  }
  // ALTER FUNCTION %s ... dentro de DO + FOR r IN SELECT ... proname IN ('a','b')
  for (const m of txt.matchAll(/proname\s*(?:in\s*\(([^)]*)\)|=\s*('[^']*'))/gi)) {
    const alvo = txt.slice(m.index, m.index + 1500)
    const alt = alvo.match(/alter\s+function\s+%s\s+([^'"]*)/i)
    if (alt) for (const x of (m[1] || m[2]).matchAll(/'([^']+)'/g)) eventos.push({ pos: m.index + 2, t: 'afn', n: x[1].toLowerCase(), args: '', acao: alt[1].toLowerCase() })
  }
  eventos.sort((a, b) => a.pos - b.pos)

  for (const e of eventos) {
    if (e.t === 'tab') { const t = tab(e.n); if (t.arquivo === '?') t.arquivo = arq }
    else if (e.t === 'rls') { const t = tab(e.n); if (e.acao === 'enable') t.rls = true; else if (e.acao === 'disable') t.rls = false; else t.force = true }
    else if (e.t === 'pol') tab(e.n).policies.set(e.nome, { cmd: e.cmd, para: e.para, using: e.using, check: e.check, arquivo: arq })
    else if (e.t === 'dropAll') tab(e.n).policies.clear()
    else if (e.t === 'dpol') tab(e.n).policies.delete(e.nome)
    else if (e.t === 'fn') {
      const chave = `${e.n}(${e.args.replace(/\b(default|=)\b.*$/i, '').trim()})`
      const definer = /security\s+definer/i.test(e.inteiro)
      const f = funcoes.get(chave) || { revogaPublico: false, concedeAnon: false, concedeAuth: null, arquivo: arq }
      Object.assign(f, {
        nome: e.n, args: e.args, definer,
        searchPath: /set\s+search_path/i.test(e.inteiro),
        // af_empresa_pode / af_empresa_minhas_permissoes (202612080001) filtram por auth.uid()
        // e servem de guarda para quem as chama.
        usaUid: /auth\.uid\s*\(|e_admin\s*\(|consultor_autorizado|af_\w*papel|af_\w*acesso|af_empresa_minhas_permissoes\s*\(|af_empresa_pode\s*\(|current_setting\(\s*'request\.jwt/i.test(e.inteiro),
        trigger: /returns\s+trigger/i.test(e.inteiro),
        arquivo: arq,
      })
      funcoes.set(chave, f)
    } else if (e.t === 'afn') {
      for (const [k, f] of funcoes) if (f.nome === e.n) {
        if (/security\s+invoker/.test(e.acao)) f.definer = false
        if (/security\s+definer/.test(e.acao)) f.definer = true
        if (/set\s+search_path/.test(e.acao)) f.searchPath = true
      }
    } else if (e.t === 'priv') {
      const eh = (r) => new RegExp(`\\b${r}\\b`).test(e.papeis)
      const nomes = e.alvo.replace(/\([^)]*\)/g, '').split(',').map(s => nomeTab(s.trim()))
      for (const nome of nomes) {
        for (const [k, f] of funcoes) if (f.nome === nome) {
          if (e.verbo === 'revoke' && (eh('public') || /public/.test(e.papeis))) f.revogaPublico = true
          if (e.verbo === 'revoke' && eh('authenticated')) f.revogaAuth = true
          if (e.verbo === 'revoke' && eh('anon')) f.revogaAnon = true
          if (e.verbo === 'revoke' && eh('anon')) f.concedeAnon = false
          if (e.verbo === 'grant' && eh('anon')) { f.concedeAnon = true; f.revogaAnon = false }
          if (e.verbo === 'grant' && eh('authenticated')) f.concedeAuth = true
        }
        if (tabelas.has(nome) && e.verbo === 'revoke' && eh('anon')) tabelas.get(nome).revogaAnon = true
      }
    }
  }
}

// ── Relatório ───────────────────────────────────────────────────────────────
const achados = []
const dado = (sev, onde, msg) => achados.push({ sev, onde, msg })

for (const [nome, t] of [...tabelas].sort()) {
  if (t.arquivo === '?') continue
  if (!t.rls) dado('ALTA', `tabela ${nome}`, `sem ROW LEVEL SECURITY ligada (criada em ${t.arquivo})`)
  else if (t.policies.size === 0) dado('INFO', `tabela ${nome}`, 'RLS ligada e nenhuma policy: só acessível por funções SECURITY DEFINER/service_role (ok se intencional)')
  for (const [pn, p] of t.policies) {
    const ampla = (x) => /^\s*true\s*$/i.test(x)
    if (ampla(p.using) && /^(ALL|UPDATE|DELETE|INSERT)$/.test(p.cmd)) dado('ALTA', `policy ${nome}.${pn}`, `${p.cmd} com USING (true)`)
    if (ampla(p.check)) dado('ALTA', `policy ${nome}.${pn}`, 'WITH CHECK (true)')
    if (ampla(p.using) && p.cmd === 'SELECT') dado('INFO', `policy ${nome}.${pn}`, `SELECT público para ${p.para} (confirmar que o conteúdo não é sensível)`)
    // Policy para PUBLIC/anon só preocupa se NÃO depender da identidade do usuário.
    const dependeDeUid = /auth\.uid\s*\(|e_admin\s*\(|auth\.jwt|current_setting|af_\w+\(|consultor_autorizado|tem_acesso/i
    const semIdentidade = !dependeDeUid.test(p.using) && !dependeDeUid.test(p.check)
    if (/\b(anon|public)\b/i.test(p.para) && semIdentidade && !ampla(p.using) && p.cmd !== 'SELECT') dado('MÉDIA', `policy ${nome}.${pn}`, `${p.cmd} permitido a ${p.para} sem depender de auth.uid()`)
    if ((p.cmd === 'INSERT' || p.cmd === 'ALL') && !p.check && p.cmd === 'INSERT') dado('MÉDIA', `policy ${nome}.${pn}`, 'INSERT sem WITH CHECK')
  }
}
// Funções usadas DENTRO de policies/triggers: o papel anon precisa poder executá-las
// (senão a consulta falha com "permission denied" em vez de devolver vazio).
const USADAS_EM_POLICIES = new Set(['e_admin', 'tem_acesso_premium'])
for (const [chave, f] of [...funcoes].sort()) {
  if (!f.definer) continue
  if (USADAS_EM_POLICIES.has(f.nome)) { dado('INFO', `função ${chave}`, 'SECURITY DEFINER usada em policies; EXECUTE para anon é intencional e a função só devolve boolean do próprio chamador'); continue }
  if (!f.searchPath) dado('ALTA', `função ${chave}`, `SECURITY DEFINER sem SET search_path (${f.arquivo})`)
  const interna = f.revogaPublico && f.revogaAuth // helper interno: ninguém do cliente executa
  if (interna) continue
  if (!f.trigger && !f.usaUid) dado('ALTA', `função ${chave}`, `SECURITY DEFINER sem checagem aparente de usuário/papel (${f.arquivo})`)
  if (!f.trigger && (!f.revogaPublico || !f.revogaAnon) && !f.concedeAnon) dado('MÉDIA', `função ${chave}`, `SECURITY DEFINER sem REVOKE de PUBLIC/anon: anon pode chamar (${f.arquivo})`)
  if (f.concedeAnon) dado('MÉDIA', `função ${chave}`, 'EXECUTE concedido a anon')
}

const ordem = { ALTA: 0, MÉDIA: 1, INFO: 2 }
achados.sort((a, b) => ordem[a.sev] - ordem[b.sev] || a.onde.localeCompare(b.onde))

if (process.argv.includes("--policies")) { for (const [n, t] of [...tabelas].sort()) for (const [pn, p] of t.policies) console.log(`${n} | ${pn} | ${p.cmd} | ${p.para} | USING ${p.using} | CHECK ${p.check}`) } else if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ tabelas: tabelas.size, funcoesDefiner: [...funcoes.values()].filter(f => f.definer).length, achados }, null, 2))
} else {
  const comRls = [...tabelas.values()].filter(t => t.arquivo !== '?' && t.rls).length
  console.log(`Tabelas analisadas: ${[...tabelas.values()].filter(t => t.arquivo !== '?').length} (com RLS: ${comRls}); funções SECURITY DEFINER: ${[...funcoes.values()].filter(f => f.definer).length}`)
  for (const a of achados) console.log(`[${a.sev}] ${a.onde}: ${a.msg}`)
  if (!achados.length) console.log('Nenhum achado.')
}
// Código de saída 1 se houver achado ALTA, para uso em CI.
process.exit(achados.some(a => a.sev === 'ALTA') ? 1 : 0)

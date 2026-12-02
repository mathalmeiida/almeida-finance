// Fluxo de onboarding no CÓDIGO REAL (App.jsx, useOnboarding.js, OnboardingNovo6Etapas.jsx).
// Reescrito na auditoria 2026-12: a versão anterior testava OnboardingSimples.jsx e uma leitura de
// localStorage dentro de useOnboarding, arquitetura que já não existe (o onboarding vigente é o
// OnboardingNovo6Etapas, controlado por App.jsx; useOnboarding usa só perfis.onboarding_concluido).
// Os testes de comportamento (rascunho, idempotência, não redirecionar) estão em
// onboarding-fluxo, onboarding-rascunho, onboarding-integracao e onboarding-nao-redireciona.
import { readFileSync, existsSync } from 'node:fs'

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const hook = readFileSync(new URL('../src/hooks/useOnboarding.js', import.meta.url), 'utf8')
const wizard = readFileSync(new URL('../src/pages/OnboardingNovo6Etapas.jsx', import.meta.url), 'utf8')

let falhas = 0
const assert = (nome, cond) => { if (!cond) falhas++; console.log(`${cond ? '✓' : '✗'} ${nome}`) }

console.log('## useOnboarding (fonte única: perfil no Supabase)')
assert('lê perfis.onboarding_concluido', /onboarding_concluido/.test(hook))
assert('não depende de localStorage para decidir', !/localStorage\.(get|set)Item/.test(hook))
assert('não reativa "verificando" depois da primeira verificação (não cobre o wizard aberto)', /jaVerificou/.test(hook))

console.log('\n## App.jsx (quem exibe o wizard)')
assert('importa o OnboardingNovo6Etapas', /import OnboardingNovo6Etapas from '\.\/pages\/OnboardingNovo6Etapas'/.test(app))
assert('renderiza o wizard enquanto "emOnboarding"', /if \(emOnboarding\) \{\s*return <OnboardingNovo6Etapas/.test(app))
assert('bloqueia o app enquanto precisa de onboarding', /const deveBloquear = useMemo\(/.test(app) && /\(precisaOnboarding \|\| refazer\)/.test(app))
assert('o wizard fica montado até concluir (não some por re-render do perfil)',
  /else if \(!precisaOnboarding && !refazer\) \{\s*setEmOnboarding\(false\)/.test(app))
assert('ao concluir, limpa as chaves temporárias de onboarding', /encerrarOnboarding[\s\S]{0,400}removeItem\(CHAVE_REFAZER\)[\s\S]{0,200}removeItem\(CHAVE_ETAPA_ONBOARDING\)/.test(app))
assert('mostra "Carregando" (não o wizard) enquanto o perfil não chegou', /if \(usuario && perfil == null && !emOnboarding\) return <Carregando \/>/.test(app))

console.log('\n## OnboardingNovo6Etapas')
assert('avisa o App ao concluir (aoConcluir)', /if \(aoConcluir\) await aoConcluir\(\)/.test(wizard))

console.log('\n## Código legado')
assert('a rota /onboarding-novo não renderiza mais a tela antiga (que gravava na tabela inexistente "usuarios")',
  /path="\/onboarding-novo" element=\{<Navigate to="\/" replace \/>\}/.test(app))
assert('nenhum código ativo grava na tabela inexistente "usuarios"', !/from\('usuarios'\)/.test([app, hook, wizard].join('\n')))
const legado = existsSync(new URL('../src/pages/OnboardingSimples.jsx', import.meta.url))
console.log(`  (informativo) OnboardingSimples.jsx ${legado ? 'ainda existe no repositório, sem uso: pode ser removido' : 'já foi removido'}`)

if (falhas) { console.log(`\n✗ ${falhas} falha(s)`); process.exit(1) }
console.log('\n✓ todos passaram')

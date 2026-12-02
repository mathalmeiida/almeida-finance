// Auditoria visual e funcional (reparo 360°).
// Separada de playwright.config.js de propósito: os testes antigos usam
// .env.test.local, que aponta para PRODUÇÃO. Esta auditoria só roda contra o
// servidor local ligado ao Supabase DEV e recusa produção.
//
// Uso (ver AUDITORIA_GERAL_ALMEIDA_FINANCE.md, seção Fase 2):
//   set AF_E2E_EMAIL=conta-de-teste@...   (conta criada no DEV)
//   set AF_E2E_SENHA=...
//   set AF_FASE=antes                     (ou depois)
//   npx playwright test -c playwright.auditoria.config.js
import { defineConfig, devices } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'

const PROD_REF = 'ievccupeijzuzhomphwn'
const baseURL = process.env.AF_BASE_URL || 'http://localhost:5173'

// Barreira 1: nunca contra o domínio publicado.
if (/vercel\.app|almeida-finance\./i.test(baseURL)) {
  throw new Error(`Auditoria recusada: AF_BASE_URL aponta para um site publicado (${baseURL}). Use o servidor local com o DEV.`)
}
// Barreira 2: o servidor local (npm run dev) lê .env.development.local.
const envDev = existsSync('.env.development.local') ? readFileSync('.env.development.local', 'utf8') : ''
if (envDev.includes(PROD_REF)) {
  throw new Error('Auditoria recusada: .env.development.local aponta para o Supabase de PRODUÇÃO. Aponte para o DEV.')
}

export default defineConfig({
  testDir: './tests/auditoria-e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 10 * 60 * 1000,
  reporter: [['list'], ['html', { outputFolder: 'auditoria-visual/playwright-report', open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120000,
  },
})

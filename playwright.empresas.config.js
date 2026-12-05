import { defineConfig, devices } from '@playwright/test'

// Testes de interface do Almeida Empresas com Supabase SIMULADO (page.route).
// Porta própria (5183) e servidor próprio: nunca reutiliza o servidor de outra
// pasta de trabalho. A chave é fictícia e toda chamada *.supabase.co é
// interceptada pelos testes; nada chega a um banco real.
// Uso: npx playwright test -c playwright.empresas.config.js
const PORTA = 5183
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /empresa-.*\.spec\.js/,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORTA}`, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --port ${PORTA} --strictPort`,
    url: `http://localhost:${PORTA}`,
    reuseExistingServer: false,
    timeout: 120000,
    env: { VITE_SUPABASE_URL: 'https://gxfcfpdwyjqcrfssxgbi.supabase.co', VITE_SUPABASE_ANON_KEY: 'chave-simulada-sem-acesso' },
  },
})

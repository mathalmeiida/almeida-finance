import { defineConfig, devices } from '@playwright/test'

// Testes de navegador da apresentação comercial. Servidor Vite próprio na porta 5190
// (não reaproveita servidores de outras worktrees) e Supabase interceptado no teste.
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /apresentacao-comercial\.spec\.js/,
  fullyParallel: true,
  // Servidor Vite de desenvolvimento: a 1ª carga otimiza dependências e é lenta.
  workers: 3,
  timeout: 60000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5190', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit-iphone', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    command: 'npx vite --port 5190 --strictPort',
    url: 'http://localhost:5190',
    reuseExistingServer: false,
    // Endereço fictício: toda chamada ao Supabase é interceptada pelo teste.
    env: { VITE_SUPABASE_URL: 'https://teste-apresentacao.supabase.co', VITE_SUPABASE_ANON_KEY: 'chave-publica-de-teste' },
    timeout: 120000,
  },
})

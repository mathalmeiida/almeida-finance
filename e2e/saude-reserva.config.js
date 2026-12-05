import { defineConfig, devices } from '@playwright/test'

// E2E isolado (Supabase simulado) do diagnóstico financeiro e da reserva.
// Requer o servidor: VITE_SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co
//   VITE_SUPABASE_ANON_KEY=chave-falsa-e2e npx vite --port 5199
export default defineConfig({
  testDir: '.',
  testMatch: /saude-reserva\.spec\.js$/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:5199',
    serviceWorkers: 'block',
    viewport: { width: 1366, height: 900 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } }],
})

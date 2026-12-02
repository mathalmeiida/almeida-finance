// Navega por TODAS as rotas do app em 8 larguras (tema claro) e em 2 larguras
// no tema escuro. Para cada tela: screenshot + medição de layout (rolagem
// horizontal, elementos fora da tela, texto cortado, botões pequenos, tela de
// erro). Só lê: não clica em botões de gravar.
// Saída: auditoria-visual/<AF_FASE>/  (screenshots e relatorio.json)
import { test, expect } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { rotasDoApp, LARGURAS, entrar, aplicarTema, medirLayout, nomeArquivo, temCredenciais, esperarSplash, esperarConteudo } from './apoio.mjs'

const FASE = process.env.AF_FASE || 'antes'
const PASTA = `auditoria-visual/${FASE}`
const { publicas, privadas } = rotasDoApp()
const resultados = []

test.beforeAll(() => mkdirSync(PASTA, { recursive: true }))
test.afterAll(() => {
  writeFileSync(`${PASTA}/relatorio.json`, JSON.stringify({ fase: FASE, geradoEm: new Date().toISOString(), resultados }, null, 2))
  const ruins = resultados.filter(r => r.quebrou || r.rolagemHorizontal || r.erroConsole?.length)
  console.log(`\n${resultados.length} telas medidas; ${ruins.length} com quebra, rolagem horizontal ou erro de console`)
})

async function visitar(page, rota, largura, tema) {
  const errosConsole = []
  const ouvir = msg => { if (msg.type() === 'error') errosConsole.push(msg.text().slice(0, 200)) }
  page.on('console', ouvir)
  await page.setViewportSize({ width: largura.width, height: largura.height })
  // networkidle não funciona com o Vite dev (websocket de HMR sempre aberto).
  await page.goto(rota, { waitUntil: 'load' })
  await esperarSplash(page)
  await esperarConteudo(page)
  await aplicarTema(page, tema)
  await page.waitForTimeout(300)
  const medida = await medirLayout(page)
  const arquivo = `${PASTA}/${nomeArquivo(rota)}__${largura.nome}__${tema}.png`
  await page.screenshot({ path: arquivo, fullPage: true })
  page.off('console', ouvir)
  resultados.push({ rota, largura: largura.nome, tema, urlFinal: new URL(page.url()).pathname, arquivo, erroConsole: errosConsole, ...medida })
  return medida
}

test('páginas públicas', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('almeida_apresentacao_publica_vista', '1') } catch { /* */ } })
  for (const rota of publicas) {
    // Públicas: todas as larguras no claro e 390/1440 no escuro.
    for (const largura of LARGURAS) {
      const m = await visitar(page, rota, largura, 'claro')
      expect.soft(m.quebrou, `${rota} @${largura.nome}: tela "Algo deu errado"`).toBe(false)
      expect.soft(m.rolagemHorizontal, `${rota} @${largura.nome}: rolagem horizontal`).toBe(false)
    }
  }
})

test('páginas autenticadas — todas as larguras (claro) e 390/1440 (escuro)', async ({ page }) => {
  test.skip(!temCredenciais(), 'Sem conta de teste no DEV: cadastro do DEV falha ao enviar e-mail de confirmação')
  await entrar(page)
  for (const rota of privadas) {
    for (const largura of LARGURAS) {
      const m = await visitar(page, rota, largura, 'claro')
      expect.soft(m.quebrou, `${rota} @${largura.nome}: tela "Algo deu errado"`).toBe(false)
      expect.soft(m.rolagemHorizontal, `${rota} @${largura.nome}: rolagem horizontal (${m.larguraDocumento}px > ${m.larguraTela}px)`).toBe(false)
    }
    for (const largura of [LARGURAS[2], LARGURAS[6]]) {
      const m = await visitar(page, rota, largura, 'escuro')
      expect.soft(m.quebrou, `${rota} @${largura.nome} escuro: tela de erro`).toBe(false)
    }
  }
})

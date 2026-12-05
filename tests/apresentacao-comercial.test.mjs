// Apresentação comercial: textos, tempos, capturas reais e logo aprovada.
import { readFileSync, existsSync, statSync } from 'fs'
import { createHash } from 'crypto'
import { fileURLToPath } from 'url'
const raiz = fileURLToPath(new URL('../', import.meta.url))
const src = readFileSync(raiz + 'src/components/Apresentacao.jsx', 'utf8')
let falhas = 0, total = 0
const ok = (nome, cond, det = '') => { total++; if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' ' + det}`) }

// Seis telas, na ordem e com os títulos aprovados.
const titulos = [...src.matchAll(/titulo: '([^']+)'/g)].map(m => m[1])
ok('seis telas com os títulos aprovados', JSON.stringify(titulos) === JSON.stringify([
  'Sua vida financeira, em um só lugar.', 'Saiba quanto pode gastar hoje.', 'Prosperem juntos.',
  'Seu negócio sob controle.', 'Um plano para o seu futuro.', 'Quem se antecipa Governa']), JSON.stringify(titulos))
ok('subtítulo final', src.includes("texto: 'Assuma o controle da sua vida financeira hoje.'"))
const duracoes = [...src.matchAll(/duracao: (\d+|null)/g)].map(m => m[1])
ok('tempos 4 s, 6 s x4 e última tela sem avanço', JSON.stringify(duracoes) === JSON.stringify(['4000', '6000', '6000', '6000', '6000', 'null']), JSON.stringify(duracoes))

// Botões e controles exigidos.
for (const t of ['Criar minha conta', 'Já tenho uma conta', 'Pular', 'Pausar apresentação', 'Reproduzir apresentação', 'Tela anterior', 'Próxima tela'])
  ok(`controle "${t}"`, src.includes(t))
ok('respeita prefers-reduced-motion', /prefers-reduced-motion: reduce/.test(src) && /@media \(prefers-reduced-motion:reduce\)/.test(src))
ok('fundo bordô #550119', /background-color:#550119/.test(src))
ok('sem biblioteca de gráficos', !/recharts|chart\.js|apexcharts|conic-gradient/.test(src))

// Capturas reais presentes e leves.
for (const img of [...src.matchAll(/imagem: '([^']+)'/g)].map(m => m[1])) {
  const p = raiz + 'public/branding/apresentacao/' + img
  ok(`captura ${img} existe`, existsSync(p))
  if (existsSync(p)) ok(`captura ${img} abaixo de 200 KB`, statSync(p).size < 200 * 1024, String(statSync(p).size))
}
ok('nenhuma ilustração antiga referenciada', !/limite\.webp|compra\.webp|patrimonio\.webp|Interface ilustrativa/.test(src))
ok('sem rótulo repetido sob as capturas', !/Tela real do app|figcaption/.test(src))
ok('"Governa" destacada na última tela', src.includes("destaque: 'Governa'") && src.includes('af-ap-destaque'))

// Logo aprovada: idêntica ao blob do commit 85b5be9 (feature/identidade-visual).
const logo = readFileSync(raiz + 'public/branding/almeida-finance-logo.png')
const blob = createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${logo.length}\0`), logo])).digest('hex')
ok('logo idêntica à aprovada (85b5be9)', blob === '2fb247c2a293ef7b1df336da1c0b0cea51bf2486', blob)
ok('apresentação usa a logo aprovada', src.includes("'/branding/almeida-finance-logo.png?v=3'"))

// Nenhuma rota com apresentação antiga.
const nova = readFileSync(raiz + 'src/pages/ApresentacaoNova.jsx', 'utf8')
ok('/apresentacao-inicial usa o mesmo componente', /import Apresentacao from '..\/components\/Apresentacao'/.test(nova) && !/SLIDES/.test(nova))

console.log(falhas ? `\n${falhas} FALHA(S) de ${total}` : `\nOK — ${total} verificações da apresentação comercial`)
process.exit(falhas ? 1 : 0)

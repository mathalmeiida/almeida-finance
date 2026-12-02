// Regressão (auditoria 2026-12): a exportação consultava colunas/tabelas inexistentes (sempre falhava) e o CSV
// permitia injeção de fórmula e quebrava com quebras de linha.
import { readFileSync } from 'node:fs'
import { paraCSV, protegerCelula, filtroPeriodoOr, CONSULTAS_EXPORTACAO } from '../src/lib/exportarDados.js'

let falhas = 0
const igual = (nome, obtido, esperado) => {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado)
  if (!ok) falhas++
  console.log(`${ok ? '✓' : '✗'} ${nome}${ok ? '' : ` -> obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`)
}

// Injeção de fórmula
igual('=SOMA vira texto', protegerCelula('=1+1'), "'=1+1")
igual('+cmd vira texto', protegerCelula('+55 11 99999'), "'+55 11 99999")
igual('-texto vira texto', protegerCelula('-abc'), "'-abc")
igual('@ vira texto', protegerCelula('@SUM(A1)'), "'@SUM(A1)")
igual('texto normal fica igual', protegerCelula('Mercado'), 'Mercado')
igual('número negativo não é alterado', protegerCelula(-10.5), -10.5)

// CSV
const csv = paraCSV([
  { descricao: 'Mercado, bairro', valor: 150.5, nota: 'linha 1\nlinha 2', ativo: true, x: null },
  { descricao: '=HYPERLINK("http://mal.example")', valor: -20, nota: 'ok "citado"', ativo: false, x: 'a' },
])
const linhas = csv.replace('\uFEFF', '').split('\r\n')
igual('começa com BOM para o Excel', csv.charCodeAt(0), 0xFEFF)
igual('cabeçalho', linhas[0], 'descricao,valor,nota,ativo,x')
igual('vírgula e quebra de linha ficam entre aspas', linhas[1].startsWith('"Mercado, bairro",150.5,"linha 1'), true)
igual('fórmula neutralizada na célula', csv.includes(`"'=HYPERLINK(""http://mal.example"")"`), true)
igual('aspas internas duplicadas', csv.includes('"ok ""citado"""'), true)
igual('nulo vira célula vazia e booleano vira texto', csv.includes(',true,') && csv.includes(',false,a'), true)
igual('valor negativo numérico preservado', csv.includes(',-20,'), true)
igual('relacionamento embutido usa o nome', paraCSV([{ id: 1, categorias: { nome: 'Moradia', icone: 'x' } }]).includes('Moradia'), true)
igual('lista vazia gera texto vazio', paraCSV([]), '')
igual('colunas diferentes entre linhas são unidas', paraCSV([{ a: 1 }, { b: 2 }]).replace('\uFEFF', ''), 'a,b\r\n1,\r\n,2')

igual('filtro de período inclui recorrentes', filtroPeriodoOr('data', '2026-12-01', '2026-12-31'), 'and(data.gte.2026-12-01,data.lte.2026-12-31),recorrente.eq.true')

// Consultas só usam colunas/tabelas que existem nas migrations
const todo = [
  'schema.sql', 'migrations/2026-10_investimentos.sql', 'migrations/2026-10_beneficios.sql', 'migrations/2026-10_parcelamentos_tipo.sql',
  'migrations/2026-10_faturas_cartao_total.sql', 'migrations/2026-10_receitas_recorrencia.sql', 'migrations/2026-10_compras_cartao_subcategoria.sql',
].map(f => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8')).join('\n').toLowerCase()
for (const [nome, c] of Object.entries(CONSULTAS_EXPORTACAO)) {
  igual(`tabela "${c.tabela}" existe nas migrations`, new RegExp(`create table (if not exists )?(public\\.)?${c.tabela}\\b`).test(todo), true)
}
for (const col of ['data_recebimento', 'data_vencimento']) {
  igual(`consultas não usam a coluna inexistente "${col}"`, JSON.stringify(CONSULTAS_EXPORTACAO).includes(col), false)
}
igual('tabela inexistente "contas" não é consultada', 'contas' in CONSULTAS_EXPORTACAO, false)
const pagina = readFileSync(new URL('../src/pages/ExportarDados.jsx', import.meta.url), 'utf8')
for (const proibido of ['data_recebimento', 'data_vencimento', "from('contas')"]) igual(`página não usa "${proibido}"`, pagina.includes(proibido), false)

if (falhas) { console.log(`✗ ${falhas} falha(s)`); process.exit(1) }
console.log('✓ todos passaram')

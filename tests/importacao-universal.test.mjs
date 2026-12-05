// Importador genérico de faturas e investimentos em PDF.
// Documentos SINTÉTICOS (dados fictícios) que reproduzem layouts típicos de
// cada instituição. Cobre a lib pura e o caminho real do PDF (pdfjs em Node):
// geração de um PDF com texto, extração, agrupamento de linhas e leitura.
import { textoPDFParaTransacoes, detectarInstituicao, extrairPosicoesInvestimento } from '../src/lib/importacaoLeitura.js'
import { prepararItens, montarRegistros, chavesDosItens } from '../src/lib/importacaoRegras.js'
import { planejarConciliacao, validarLinha, montarAlteracoes, investimentosRepetidos } from '../src/lib/conciliacaoPosicoes.js'
import { agruparLinhasPDF, juntarPartes } from '../src/lib/importacaoArquivos.js'

let falhas = 0
let total = 0
const matriz = []
function assert(nome, c, det = '') { total++; if (!c) falhas++; console.log(`${c ? 'PASS' : 'FALHA'} — ${nome} ${det}`) }
const por = (r, t) => r.transacoes.find(x => x.descricao.includes(t))
const soma = (xs) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100
const registrarMatriz = (inst, formato, ok) => matriz.push({ inst, formato, ok })

// ── Faturas ────────────────────────────────────────────────────────────────
console.log('# Itaú — fatura em duas colunas (lançamentos lado a lado)')
let r = textoPDFParaTransacoes([
  'Banco Itaú', 'Fatura do cartão de crédito', 'Vencimento: 15/04/2027', 'Total desta fatura R$ 380,00',
  '10/03 SUPERMERCADO ABC 150,00 12/03 FARMACIA XYZ 80,00',
  '15/03 LOJA DE ROUPAS 03/05 100,00 18/03 POSTO GAS 50,00',
], { anoPadrao: 2027 })
assert('instituição Itaú', r.instituicao === 'Itaú')
assert('4 compras separadas das colunas', r.transacoes.length === 4, `(${r.transacoes.length})`)
assert('valores corretos por coluna', por(r, 'FARMACIA')?.valor === 80 && por(r, 'POSTO')?.valor === 50)
assert('parcela 3/5 identificada', por(r, 'ROUPAS')?.parcelaAtual === 3 && por(r, 'ROUPAS')?.parcelaTotal === 5)
assert('soma confere com o total (diferença zero)', r.metadados?.totalFatura === 380 && r.metadados?.conciliado === true, `dif=${r.metadados?.diferenca}`)
registrarMatriz('Itaú', 'Fatura (texto, 2 colunas)', r.transacoes.length === 4)

console.log('\n# Santander — descrição quebrada em duas linhas')
r = textoPDFParaTransacoes([
  'Santander', 'Fatura Santander Free', 'Vencimento 20/04/2027',
  '05/03 RESTAURANTE SABOR', 'DA CASA 45,90',
  '07/03 CINEMA CENTRO 32,00',
], { anoPadrao: 2027 })
assert('instituição Santander', r.instituicao === 'Santander')
assert('linha de continuação unida', por(r, 'RESTAURANTE')?.descricao === 'RESTAURANTE SABOR DA CASA' && por(r, 'RESTAURANTE')?.valor === 45.9)
assert('2 lançamentos', r.transacoes.length === 2)
registrarMatriz('Santander', 'Fatura (texto, multilinha)', r.transacoes.length === 2)

console.log('\n# C6 Bank — documento sem a palavra "fatura" (tipo escolhido pelo usuário)')
const c6 = ['C6 Bank', 'Resumo do cartão', '02 MAR UBER TRIP 23,50', '04 MAR PADARIA PAO BOM 18,00', '06 MAR Pagamento recebido -500,00']
r = textoPDFParaTransacoes(c6, { anoPadrao: 2027 })
assert('sem contexto: não é tratado como fatura', r.tipoDocumento !== 'fatura')
r = textoPDFParaTransacoes(c6, { anoPadrao: 2027, contexto: 'fatura' })
assert('com contexto fatura: tipo fatura', r.tipoDocumento === 'fatura' && r.instituicao === 'C6 Bank')
assert('valor único por linha e sem sinal incerto', r.transacoes.every(t => !t.sinalIncerto) && por(r, 'UBER')?.valor === 23.5)
assert('pagamento identificado (não é compra)', por(r, 'Pagamento')?.ehPagamentoFatura === true)
let itens = prepararItens(r.transacoes, { contexto: 'fatura', origem: 'cartao:c6:2027-03', cartaoId: 'c6' })
assert('2 compras gravadas, pagamento fora', montarRegistros(itens).compras_cartao.length === 2, `(${montarRegistros(itens).compras_cartao.length})`)
registrarMatriz('C6 Bank', 'Fatura (texto, mês por extenso)', montarRegistros(itens).compras_cartao.length === 2)

console.log('\n# Inter — compra internacional, IOF e estorno')
r = textoPDFParaTransacoes([
  'Banco Inter', 'Fatura do cartão', 'Vencimento 10/04/2027',
  '08/03 AMAZON US USD 20,00 104,20', '08/03 IOF COMPRA INTERNACIONAL 3,65', '09/03 ESTORNO LOJA X -30,00',
], { anoPadrao: 2027 })
assert('valor em reais (última coluna), não em dólar', por(r, 'AMAZON')?.valor === 104.2)
assert('IOF classificado', por(r, 'IOF')?.naturezaLancamento === 'iof')
assert('estorno identificado', por(r, 'ESTORNO')?.ehEstorno === true)
itens = prepararItens(r.transacoes, { contexto: 'fatura', origem: 'cartao:inter:2027-03', cartaoId: 'i1' })
assert('estorno não vira compra', !montarRegistros(itens).compras_cartao.some(c => /ESTORNO/.test(c.descricao)))
registrarMatriz('Inter', 'Fatura (internacional/estorno)', por(r, 'AMAZON')?.valor === 104.2)

console.log('\n# Banco do Brasil (Ourocard) e Caixa — tarifas e saldo anterior')
r = textoPDFParaTransacoes([
  'Ourocard Banco do Brasil', 'Fatura', 'Vencimento 12/04/2027', 'Saldo anterior 1.200,00',
  '01/03 ANUIDADE DIFERENCIADA 12,00', '03/03 MERCADO CENTRAL 220,00', 'Total da fatura 232,00',
], { anoPadrao: 2027 })
assert('instituição BB', r.instituicao === 'Banco do Brasil')
assert('saldo anterior e total não viram lançamento', r.transacoes.length === 2)
assert('anuidade classificada como tarifa', por(r, 'ANUIDADE')?.naturezaLancamento === 'tarifa')
registrarMatriz('Banco do Brasil', 'Fatura (tarifas)', r.transacoes.length === 2)
r = textoPDFParaTransacoes(['CAIXA Econômica Federal', 'Fatura do cartão', 'Vencimento 05/04/2027', '02/03 FARMACIA POPULAR 45,00'], { anoPadrao: 2027 })
assert('instituição Caixa', r.instituicao === 'Caixa' && r.transacoes.length === 1)
registrarMatriz('Caixa', 'Fatura (texto simples)', r.transacoes.length === 1)

console.log('\n# Identificação de instituições (rótulo; a leitura independe da lista)')
const nomes = {
  'Nubank': 'Nu Pagamentos S.A.', 'PicPay': 'PicPay Card', 'Mercado Pago': 'Mercado Pago cartão', 'PagBank': 'PagBank PagSeguro',
  'Sicredi': 'Sicredi cartões', 'Sicoob': 'Sicoob Cartões', 'Banco PAN': 'Banco PAN', 'Banco Daycoval': 'Daycoval', 'Banco BMG': 'BMG Card',
  'BTG Pactual': 'BTG Pactual', 'Banco Safra': 'Safra', 'Rico': 'Rico Investimentos', 'Clear': 'Clear Corretora',
  'Ágora Investimentos': 'Ágora Investimentos', 'Genial Investimentos': 'Genial Investimentos', 'XP Investimentos': 'XP Investimentos',
}
for (const [esperado, texto] of Object.entries(nomes)) assert(`identifica ${esperado}`, detectarInstituicao([texto, 'Rodapé: pague em qualquer banco, inclusive Banco do Brasil']) === esperado)
r = textoPDFParaTransacoes(['Cooperativa Fictícia de Crédito', 'Fatura do cartão', 'Vencimento 10/04/2027', '03/03 LIVRARIA 59,90'], { anoPadrao: 2027 })
assert('instituição desconhecida lida pelo interpretador genérico', r.instituicao === null && r.transacoes.length === 1)
registrarMatriz('Instituição desconhecida', 'Fatura (genérico)', r.transacoes.length === 1)

console.log('\n# Reimportação do mesmo documento não duplica')
r = textoPDFParaTransacoes(['Nubank', 'Fatura do cartão', 'Vencimento 10/04/2027', '02 MAR MERCADO 10,00', '02 MAR MERCADO 10,00'], { anoPadrao: 2027 })
const origem = 'cartao:nu:2027-03'
const primeira = prepararItens(r.transacoes, { contexto: 'fatura', origem, cartaoId: 'n1' })
assert('compras iguais no mesmo documento são mantidas (legítimas)', primeira.filter(i => i.incluir).length === 2)
const ja = new Set(chavesDosItens(r.transacoes, origem).map(c => c.chave))
const segunda = prepararItens(r.transacoes, { contexto: 'fatura', origem, cartaoId: 'n1', chavesImportadas: ja })
assert('segunda importação: tudo marcado como já importado', segunda.every(i => i.status === 'ja_importado' && !i.incluir))

// ── Investimentos ──────────────────────────────────────────────────────────
console.log('\n# XP — posição consolidada (renda fixa, ações, FII, Tesouro)')
const xp = [
  'XP Investimentos', 'Posição consolidada', 'Data de referência 31/03/2027',
  'CDB BANCO ABC 110% CDI 10.000,00 11.250,30 15/06/2028',
  'PETR4 100 38,50 3.850,00',
  'Fundo imobiliario MXRF11 50 10,20 510,00',
  'Tesouro IPCA+ 2035 5.000,00 5.420,10',
  'Total 21.030,40',
]
r = textoPDFParaTransacoes(xp, { anoPadrao: 2027 })
assert('tipo investimentos', r.tipoDocumento === 'investimentos' && r.instituicao === 'XP Investimentos')
assert('4 posições, total ignorado', r.posicoes.length === 4, `(${r.posicoes.length})`)
assert('posição não vira movimentação', r.transacoes.length === 0 && r.erro === null)
const cdb = r.posicoes.find(p => p.tipoAtivo === 'cdb')
assert('CDB: aplicado, atual, taxa, indexador e vencimento', cdb?.valorAplicado === 10000 && cdb?.valorAtual === 11250.3 && /110% CDI/i.test(cdb?.taxa || '') && cdb?.indexador === 'CDI' && cdb?.vencimento === '2028-06-15')
const petr = r.posicoes.find(p => p.ticker === 'PETR4')
assert('ação: ticker, quantidade e valor atual', petr?.tipoAtivo === 'acoes' && petr?.quantidade === 100 && petr?.valorAtual === 3850)
assert('FII identificado', r.posicoes.find(p => p.ticker === 'MXRF11')?.categoria === 'fii')
assert('Tesouro identificado', r.posicoes.find(p => p.tipoAtivo === 'tesouro')?.valorAtual === 5420.1)
registrarMatriz('XP Investimentos', 'Posição consolidada', r.posicoes.length === 4)

console.log('\n# Reconciliação de posições com a carteira existente')
const carteira = [
  { id: 'a', nome: 'CDB Banco ABC', categoria: 'cdb', valor_atual: 11000, reserva_valor: 5000 },
  { id: 'b', nome: 'PETR4', categoria: 'acoes', valor_atual: 3500, reserva_valor: 0 },
]
const plano = planejarConciliacao(r.posicoes, carteira)
assert('CDB e PETR4 sugeridos para atualizar', plano.find(l => l.posicao.tipoAtivo === 'cdb')?.investimentoId === 'a' && plano.find(l => l.posicao.ticker === 'PETR4')?.investimentoId === 'b')
assert('sem correspondência: ignorado por padrão (não cria sozinho)', plano.filter(l => !l.investimentoId).every(l => l.acao === 'ignorar' && !l.incluir))
const alt = montarAlteracoes(plano)
assert('só valor_atual é alterado (sem movimentação)', alt.atualizar.every(u => Object.keys(u.dados).join() === 'valor_atual') && alt.criar.length === 0)
assert('valor abaixo da reserva vinculada é bloqueado', validarLinha({ incluir: true, acao: 'atualizar', investimentoId: 'a', valorAtual: 4000 }, carteira) !== null)
assert('novo investimento exige valor aplicado', validarLinha({ incluir: true, acao: 'novo', nome: 'X', valorAtual: 10, valorAplicado: null }, carteira) !== null)
assert('mesmo investimento em duas posições é sinalizado', investimentosRepetidos([{ incluir: true, acao: 'atualizar', investimentoId: 'a' }, { incluir: true, acao: 'atualizar', investimentoId: 'a' }]).length === 1)

console.log('\n# BTG — nota de corretagem (movimentação, não posição)')
r = textoPDFParaTransacoes(['BTG Pactual', 'Nota de corretagem', '12/03/2027 COMPRA PETR4 100 38,50 3.850,00'], { anoPadrao: 2027 })
assert('compra datada não é posição', r.posicoes.length === 0 && r.transacoes.length === 1)
registrarMatriz('BTG Pactual', 'Nota de corretagem', r.posicoes.length === 0 && r.transacoes.length === 1)

console.log('\n# Renda fixa sem rótulo de valor aplicado (nada inventado)')
const p2 = extrairPosicoesInvestimento(['LCI BANCO FICTICIO 95% CDI 8.300,00'])
assert('LCI: só valor atual, aplicado nulo com aviso', p2[0]?.valorAtual === 8300 && p2[0]?.valorAplicado === null && p2[0]?.avisos.some(a => /aplicado/.test(a)))
const p3 = extrairPosicoesInvestimento(['Debenture XYZ IPCA + 6,5% 2.000,00', 'Poupanca 1.500,00', 'VGBL Previdencia 9.000,00'])
assert('debênture, poupança e previdência identificadas', p3.map(p => p.tipoAtivo).join() === 'debenture,poupanca,previdencia')
assert('debênture, poupança e previdência em categorias próprias', p3.map(p => p.categoria).join() === 'debenture,poupanca,previdencia')
const p4 = extrairPosicoesInvestimento(['RDB Banco Digital 102% CDI 1.000,00', 'CRI Imobiliario X IPCA + 6% 3.000,00', 'CRA Agro Y 4.000,00', 'BDR AAPL34 10 52,00 520,00'])
assert('RDB, CRI, CRA e BDR classificados', p4.map(p => p.categoria).join() === 'rdb,cri,cra,bdr', p4.map(p => p.categoria).join())

console.log('\n# Instituições adicionais (documentos sintéticos)')
const casos = [
  ['Nubank', 'fatura', ['Nu Pagamentos S.A.', 'Fatura do cartão', 'Vencimento 15/04/2027', '05 MAR IFOOD 42,90', '07 MAR LOJA ONLINE - Parcela 2/3 18,30', 'Total a pagar R$ 61,20']],
  ['Banco Safra', 'fatura', ['Banco Safra', 'Fatura do cartão de crédito', 'Vencimento 20/04/2027', '02/03 RESTAURANTE BOM 120,00', '04/03 POSTO ALFA 200,00']],
  ['Rico', 'investimentos', ['Rico Investimentos', 'Posição consolidada', 'Tesouro Selic 2029 2.500,00 2.610,40', 'BOVA11 20 120,00 2.400,00']],
  ['Clear', 'investimentos', ['Clear Corretora', 'Resumo da carteira', 'ITSA4 300 10,20 3.060,00', 'MXRF11 100 10,50 1.050,00']],
  ['Ágora Investimentos', 'investimentos', ['Ágora Investimentos', 'Extrato de investimentos', 'LCA Banco Z 97% CDI 5.000,00 5.180,00 10/10/2028']],
  ['XP Investimentos', 'investimentos', ['XP Investimentos', 'Relatório de carteira', 'CDB Banco W 120% CDI 1.000,00 1.090,00 01/02/2029']],
  ['BTG Pactual', 'investimentos', ['BTG Pactual', 'Posição consolidada', 'Debenture ABC IPCA + 7% 10.000,00 10.420,00']],
]
for (const [inst, tipo, linhas] of casos) {
  const res = textoPDFParaTransacoes(linhas, { anoPadrao: 2027 })
  const ok = res.instituicao === inst && res.tipoDocumento === tipo && (tipo === 'fatura' ? res.transacoes.length >= 2 : res.posicoes.length >= 1)
  assert(`${inst}: ${tipo} lido`, ok, `(${res.instituicao}/${res.tipoDocumento}/${res.transacoes.length}/${res.posicoes?.length})`)
  registrarMatriz(inst, tipo === 'fatura' ? 'Fatura (sintética)' : 'Posição (sintética)', ok)
}
r = textoPDFParaTransacoes(casos[0][2], { anoPadrao: 2027 })
assert('Nubank: total a pagar conciliado', r.metadados?.conciliado === true, `dif=${r.metadados?.diferenca}`)

console.log('\n# Documento misto (posições + movimentações)')
r = textoPDFParaTransacoes(['XP Investimentos', 'Extrato de investimentos', '01/03/2027 Aplicação CDB Banco Q 1.000,00', 'CDB Banco Q 110% CDI 1.000,00 1.012,00 01/03/2029'], { anoPadrao: 2027 })
assert('movimentação e posição separadas', r.transacoes.length === 1 && r.posicoes.length === 1, `(${r.transacoes.length}/${r.posicoes.length})`)
assert('linha de posição não vira movimentação', !r.transacoes.some(t => t.linha === r.posicoes[0].linha))

console.log('\n# Reimportação da mesma posição')
const jaAtual = planejarConciliacao([{ ...r.posicoes[0], nome: 'CDB Banco Q' }], [{ id: 'q', nome: 'CDB Banco Q', categoria: 'cdb', valor_atual: 1012, reserva_valor: 0 }])
assert('valor já igual: não marcado para gravar', jaAtual[0].incluir === false && jaAtual[0].semMudanca === true)

// ── Caminho real do PDF (pdfjs em Node) ────────────────────────────────────
console.log('\n# PDF real: geração, extração de texto e leitura')
function gerarPDF(linhas) {
  // PDF 1.4 mínimo, fonte Helvetica, cada item [x, y, texto].
  const conteudo = linhas.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${t.replace(/[()\\]/g, '\\$&')}) Tj ET`).join('\n')
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(conteudo, 'latin1')} >>\nstream\n${conteudo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offs = []
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(pdf, 'latin1')); pdf += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Uint8Array(Buffer.from(pdf, 'latin1'))
}
try {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const bytes = gerarPDF([
    [40, 800, 'Banco Itau'], [40, 785, 'Fatura do cartao de credito'], [40, 770, 'Vencimento: 15/04/2027'],
    [40, 755, 'Total desta fatura R$ 230,00'],
    [40, 700, '10/03'], [80, 700, 'SUPERMERCADO ABC'], [250, 700, '150,00'],
    [310, 700, '12/03'], [350, 700, 'FARMACIA XYZ'], [520, 700, '80,00'],
  ])
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true }).promise
  const page = await doc.getPage(1)
  const { items } = await page.getTextContent()
  const linhas = agruparLinhasPDF(items).map(g => juntarPartes(g.partes)).filter(Boolean)
  await doc.destroy()
  r = textoPDFParaTransacoes(linhas, { anoPadrao: 2027 })
  assert('texto extraído do PDF agrupado por linha', linhas.some(l => /SUPERMERCADO ABC 150,00 12\/03 FARMACIA/.test(l)), JSON.stringify(linhas.slice(-1)))
  assert('PDF: 2 compras lidas e total conciliado', r.transacoes.length === 2 && r.metadados?.conciliado === true, `(${r.transacoes.length}, dif=${r.metadados?.diferenca})`)
  registrarMatriz('PDF gerado (pdfjs)', 'Extração real de texto', r.transacoes.length === 2)
} catch (e) {
  assert('pdfjs disponível em Node', false, e?.message)
}

console.log('\n# Matriz (documentos sintéticos)')
for (const m of matriz) console.log(`${m.ok ? 'CONFIRMADO' : 'FALHOU   '} | ${m.inst} | ${m.formato}`)
console.log(`\n${total - falhas} passaram, ${falhas} falharam`)
if (falhas) process.exit(1)

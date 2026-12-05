// Almeida Empresas v4 — banco ISOLADO (PGlite em memória, dados fictícios).
// Clientes/fornecedores, orçamentos e conversão, cobranças, fechamento mensal,
// documentos (storage), pró-labore → Pessoal sem duplicar, notificações
// empresariais, idempotência e rollback. Uso: node supabase/tests/empresas-v4.mjs
import { criarBanco, sessao, placar, ler, lerRollback, U } from './_empresas-base.mjs'

const T = U('b1'), A = U('b2'), G = U('b3'), C = U('b4'), X = U('b5'), T2 = U('b6')
const E = U('e1'), E2 = U('e2')
const { ok, falhas } = placar()
const db = await criarBanco([[T, 't@x.invalid', 'Tânia Titular'], [A, 'a@x.invalid', 'Alice Admin'], [G, 'g@x.invalid', 'Gabriel Gestor'], [C, 'c@x.invalid', 'Carla'], [X, 'x@x.invalid', 'Xavier'], [T2, 't2@x.invalid', 'Outra']])
await db.exec(`
  INSERT INTO public.af_empresas (id, nome, titular_id) VALUES ('${E}', 'Loja da Tânia', '${T}'), ('${E2}', 'Empresa B', '${T2}');
  INSERT INTO public.af_empresa_membros (empresa_id, usuario_id, papel) VALUES ('${E}','${T}','titular'), ('${E}','${A}','admin'), ('${E}','${G}','gestor'), ('${E}','${C}','colaborador'), ('${E2}','${T2}','titular');
`)
const { como, um, inserir } = sessao(db)
const V4 = ler('202612070002_af_empresa_v4.sql')
console.log('# Migration v4')
try { await db.exec(V4); ok('aplica v4', true) } catch (e) { ok('aplica v4', false, e.message) }
try { await db.exec(V4); ok('reaplica v4 (idempotente)', true) } catch (e) { ok('reaplica v4 (idempotente)', false, e.message) }

const lanc = (uid, extra = {}) => inserir(uid, 'af_empresa_lancamentos', { empresa_id: E, tipo: 'receita', descricao: 'Venda', valor_centavos: 10000, data: '2026-12-01', categoria: 'vendas', situacao: 'realizado', ...extra })
const pagar = (uid, id, v, data) => inserir(uid, 'af_empresa_movimentos', { lancamento_id: id, valor_centavos: v, data })

console.log('\n# Clientes e fornecedores')
const c1 = await inserir(G, 'af_empresa_contatos', { empresa_id: E, nome: '  Padaria Sol ', tipo: 'cliente', documento: '12.345.678/0001-90', telefone: '(11) 98888-7777', email: 'Compras@Padaria.com.br' }, 'id, nome, documento, telefone, email')
ok('gestor cadastra cliente com dados normalizados', c1.rows[0]?.nome === 'Padaria Sol' && c1.rows[0]?.documento === '12345678000190' && c1.rows[0]?.telefone === '11988887777' && c1.rows[0]?.email === 'compras@padaria.com.br', JSON.stringify(c1))
const CLI = c1.rows[0]?.id
ok('nome repetido (maiúsculas/espaços) recusado', !!(await inserir(G, 'af_empresa_contatos', { empresa_id: E, nome: 'PADARIA SOL' })).erro)
ok('documento repetido recusado', !!(await inserir(G, 'af_empresa_contatos', { empresa_id: E, nome: 'Outra', documento: '12345678000190' })).erro)
ok('CPF/CNPJ com tamanho errado recusado', !!(await inserir(G, 'af_empresa_contatos', { empresa_id: E, nome: 'Y', documento: '123' })).erro)
ok('e-mail inválido recusado', !!(await inserir(G, 'af_empresa_contatos', { empresa_id: E, nome: 'Z', email: 'semarroba' })).erro)
ok('colaborador NÃO cadastra', !!(await inserir(C, 'af_empresa_contatos', { empresa_id: E, nome: 'K' })).erro)
ok('outra empresa NÃO lê', (await como(T2, `SELECT id FROM public.af_empresa_contatos`)).rows.length === 0)
ok('mesmo nome em outra empresa é permitido', !(await inserir(T2, 'af_empresa_contatos', { empresa_id: E2, nome: 'Padaria Sol' })).erro)
const fornec = (await inserir(G, 'af_empresa_contatos', { empresa_id: E, nome: 'Distribuidora', tipo: 'fornecedor' })).rows[0]?.id
const cliE2 = (await como(T2, `SELECT id FROM public.af_empresa_contatos`)).rows[0]?.id
ok('lançamento com contato de OUTRA empresa recusado', !!(await lanc(G, { contato_id: cliE2 })).erro)
ok('lançamento com contato da empresa aceito', !(await lanc(G, { contato_id: CLI, contraparte: 'Padaria Sol' })).erro)
ok('gestor edita o contato', (await como(G, `UPDATE public.af_empresa_contatos SET observacao='Paga em dia' WHERE id='${CLI}' RETURNING id`)).rows.length === 1)
ok('NÃO move contato para outra empresa', !!(await como(G, `UPDATE public.af_empresa_contatos SET empresa_id='${E2}' WHERE id='${CLI}'`)).erro)
ok('gestor NÃO exclui contato', (await como(G, `DELETE FROM public.af_empresa_contatos WHERE id='${fornec}' RETURNING id`)).rows.length === 0)
ok('admin exclui contato', (await como(A, `DELETE FROM public.af_empresa_contatos WHERE id='${fornec}' RETURNING id`)).rows.length === 1)

console.log('\n# Orçamentos e conversão em venda')
const itens = [{ descricao: 'Bolo', quantidade: 2, valor_unit_centavos: 15050 }, { descricao: 'Salgado (cento)', quantidade: 1.5, valor_unit_centavos: 1000 }]
const o1 = await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, contato_id: CLI, cliente_nome: 'Padaria Sol', titulo: 'Festa', itens, desconto_centavos: 100 }, 'id, numero, total_centavos, status')
ok('gestor cria orçamento; total calculado no servidor', o1.rows[0]?.total_centavos == 31500 && o1.rows[0]?.numero === 1 && o1.rows[0]?.status === 'rascunho', JSON.stringify(o1))
const ORC = o1.rows[0]?.id
const o2 = await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'Avulso', titulo: 'Kit', itens: [{ descricao: 'Item', quantidade: 3, valor_unit_centavos: 3333 }] }, 'id, numero, total_centavos')
ok('numeração sequencial por empresa', o2.rows[0]?.numero === 2 && o2.rows[0]?.total_centavos == 9999)
ok('outra empresa começa do nº 1', (await inserir(T2, 'af_empresa_orcamentos', { empresa_id: E2, cliente_nome: 'X', titulo: 'Y', itens: [{ descricao: 'a', quantidade: 1, valor_unit_centavos: 1 }] }, 'numero')).rows[0]?.numero === 1)
ok('cliente NÃO envia o total', !!(await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'X', titulo: 'Y', itens, total_centavos: 1 })).erro)
ok('sem itens recusado', !!(await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'X', titulo: 'Y', itens: [] })).erro)
ok('quantidade negativa recusada', !!(await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'X', titulo: 'Y', itens: [{ descricao: 'a', quantidade: -1, valor_unit_centavos: 100 }] })).erro)
ok('valor com centavos fracionados recusado', !!(await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'X', titulo: 'Y', itens: [{ descricao: 'a', quantidade: 1, valor_unit_centavos: 10.5 }] })).erro)
ok('desconto maior que o total recusado', !!(await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'X', titulo: 'Y', itens, desconto_centavos: 999999 })).erro)
ok('cliente contato de outra empresa recusado', !!(await inserir(G, 'af_empresa_orcamentos', { empresa_id: E, contato_id: cliE2, cliente_nome: 'X', titulo: 'Y', itens })).erro)
ok('colaborador NÃO cria orçamento', !!(await inserir(C, 'af_empresa_orcamentos', { empresa_id: E, cliente_nome: 'X', titulo: 'Y', itens })).erro)
ok('cliente NÃO marca como convertido', !!(await como(G, `UPDATE public.af_empresa_orcamentos SET status='convertido' WHERE id='${ORC}'`)).erro)
const conv = `SELECT public.af_empresa_converter_orcamento('${ORC}', '2027-01-31', 3, 'vendas')`
ok('rascunho NÃO converte', !!(await como(G, conv)).erro)
ok('edição recalcula o total', (await um(G, `UPDATE public.af_empresa_orcamentos SET status='aprovado', desconto_centavos=0 WHERE id='${ORC}' RETURNING total_centavos`)).v == 31600)
ok('colaborador NÃO converte', !!(await como(C, conv)).erro)
ok('outra empresa NÃO converte', !!(await como(T2, conv)).erro)
const cv = await um(G, conv)
ok('gestor converte aprovado em 3 contas a receber', cv.v?.lancamentos?.length === 3 && !!cv.v?.serie_id, JSON.stringify(cv))
const contas = (await como(T, `SELECT valor_centavos, vencimento::text v, contato_id, situacao, tipo, parcela, contraparte FROM public.af_empresa_lancamentos WHERE serie_id='${cv.v?.serie_id}' ORDER BY parcela`)).rows
ok('parcelas somam o total sem perder centavos (10534+10533+10533)', contas.map(c => c.valor_centavos).join() === '10534,10533,10533', contas.map(c => c.valor_centavos).join())
ok('vencimentos ajustados em fevereiro', contas.map(c => c.v).join() === '2027-01-31,2027-02-28,2027-03-31', contas.map(c => c.v).join())
ok('contas ligadas ao cliente', contas.every(c => c.contato_id === CLI && c.contraparte === 'Padaria Sol' && c.situacao === 'previsto' && c.tipo === 'receita'))
ok('segunda conversão recusada (sem duplicar)', !!(await como(G, conv)).erro)
ok('continua com 3 contas', (await um(T, `SELECT count(*)::int FROM public.af_empresa_lancamentos WHERE serie_id='${cv.v?.serie_id}'`)).v === 3)
ok('orçamento convertido NÃO é editado', !!(await como(T, `UPDATE public.af_empresa_orcamentos SET titulo='x' WHERE id='${ORC}'`)).erro)
ok('orçamento convertido NÃO é excluído', (await como(T, `DELETE FROM public.af_empresa_orcamentos WHERE id='${ORC}' RETURNING id`)).rows.length === 0)
ok('conversão fica no histórico', (await um(G, `SELECT count(*)::int FROM public.af_empresa_historico('${E}', 200) WHERE acao='conversao'`)).v === 1)
await como(G, `UPDATE public.af_empresa_orcamentos SET status='aprovado' WHERE id='${o2.rows[0]?.id}'`)
ok('à vista: 1 conta sem série', (await um(G, `SELECT public.af_empresa_converter_orcamento('${o2.rows[0]?.id}', '2027-01-10', 1)`)).v?.serie_id === null)
ok('parcelas acima de 24 recusadas', !!(await como(G, `SELECT public.af_empresa_converter_orcamento('${ORC}', '2027-01-10', 25)`)).erro)

console.log('\n# Cobranças')
const receber = contas.length ? (await como(T, `SELECT id FROM public.af_empresa_lancamentos WHERE serie_id='${cv.v?.serie_id}' AND parcela=1`)).rows[0].id : null
const cob = await inserir(G, 'af_empresa_cobrancas', { lancamento_id: receber, canal: 'whatsapp', observacao: 'Prometeu pagar sexta', promessa_data: '2027-02-05' }, 'empresa_id, criado_por')
ok('gestor registra cobrança', cob.rows[0]?.empresa_id === E && cob.rows[0]?.criado_por === G, JSON.stringify(cob))
const desp = (await lanc(G, { tipo: 'despesa', situacao: 'previsto', vencimento: '2027-01-10', categoria: 'fornecedores', descricao: 'Conta luz' })).rows[0]?.id
ok('cobrança em conta a pagar recusada', !!(await inserir(G, 'af_empresa_cobrancas', { lancamento_id: desp, canal: 'email' })).erro)
ok('colaborador NÃO registra cobrança', !!(await inserir(C, 'af_empresa_cobrancas', { lancamento_id: receber, canal: 'email' })).erro)
ok('outra empresa NÃO registra cobrança', !!(await inserir(T2, 'af_empresa_cobrancas', { lancamento_id: receber, canal: 'email' })).erro)
ok('canal inválido recusado', !!(await inserir(G, 'af_empresa_cobrancas', { lancamento_id: receber, canal: 'pombo' })).erro)
ok('colaborador lê cobranças', (await como(C, `SELECT id FROM public.af_empresa_cobrancas`)).rows.length === 1)
ok('outra empresa NÃO lê cobranças', (await como(T2, `SELECT id FROM public.af_empresa_cobrancas`)).rows.length === 0)

console.log('\n# Fechamento mensal')
const realJun = (await lanc(G, { data: '2025-06-10', descricao: 'Venda junho' })).rows[0]?.id
const contaJun = (await lanc(G, { tipo: 'despesa', situacao: 'previsto', data: '2025-06-01', vencimento: '2025-07-10', categoria: 'aluguel', valor_centavos: 50000, descricao: 'Aluguel' })).rows[0]?.id
const pagJun = (await pagar(G, contaJun, 10000, '2025-06-20')).rows[0]?.id
ok('gestor NÃO fecha o mês', !!(await como(G, `SELECT public.af_empresa_fechar_mes('${E}', '2025-06-01', '{}')`)).erro)
ok('mês atual NÃO pode ser fechado', !!(await como(A, `SELECT public.af_empresa_fechar_mes('${E}', current_date, '{}')`)).erro)
ok('admin fecha junho/2025', !(await como(A, `SELECT public.af_empresa_fechar_mes('${E}', '2025-06-15', '{"resultado": 1}')`)).erro)
ok('fechar de novo recusado', !!(await como(A, `SELECT public.af_empresa_fechar_mes('${E}', '2025-06-01', '{}')`)).erro)
ok('colaborador vê o fechamento', (await como(C, `SELECT mes::text FROM public.af_empresa_fechamentos`)).rows[0]?.mes === '2025-06-01')
ok('lançamento realizado em mês fechado recusado', !!(await lanc(G, { data: '2025-06-28' })).erro)
ok('edição de lançamento do mês fechado recusada', !!(await como(T, `UPDATE public.af_empresa_lancamentos SET valor_centavos=1 WHERE id='${realJun}'`)).erro)
ok('mover lançamento PARA mês fechado recusado', !!(await como(T, `UPDATE public.af_empresa_lancamentos SET data='2025-06-05' WHERE contato_id='${CLI}' AND situacao='realizado'`)).erro)
ok('exclusão de lançamento do mês fechado recusada', !!(await como(A, `SELECT public.af_empresa_excluir_lancamento('${realJun}')`)).erro)
ok('pagamento com data no mês fechado recusado', !!(await pagar(G, contaJun, 100, '2025-06-30')).erro)
ok('estorno de pagamento do mês fechado recusado', !!(await como(A, `SELECT public.af_empresa_estornar_movimento('${pagJun}', 'erro de lançamento')`)).erro)
ok('pagamento em mês aberto da conta emitida no mês fechado é aceito', !(await pagar(G, contaJun, 100, '2025-07-02')).erro)
ok('conta a pagar emitida no mês fechado pode ser cadastrada', !(await lanc(G, { tipo: 'despesa', situacao: 'previsto', data: '2025-06-03', vencimento: '2025-08-01', categoria: 'fornecedores' })).erro)
ok('admin NÃO reabre', !!(await como(A, `SELECT public.af_empresa_reabrir_mes('${E}', '2025-06-01', 'ajuste do contador')`)).erro)
ok('titular reabre só com motivo', !!(await como(T, `SELECT public.af_empresa_reabrir_mes('${E}', '2025-06-01', '')`)).erro)
ok('titular reabre com motivo', !(await como(T, `SELECT public.af_empresa_reabrir_mes('${E}', '2025-06-01', 'ajuste do contador')`)).erro)
ok('após reabrir, edição volta a funcionar', (await como(T, `UPDATE public.af_empresa_lancamentos SET valor_centavos=12000 WHERE id='${realJun}' RETURNING id`)).rows.length === 1)
const hAcoes = (await como(T, `SELECT acao FROM public.af_empresa_historico('${E}', 500)`)).rows.map(r => r.acao)
ok('fechamento e reabertura no histórico', hAcoes.includes('fechamento') && hAcoes.includes('reabertura'))

console.log('\n# Central de documentos')
const subir = (uid, nome) => como(uid, `INSERT INTO storage.objects (bucket_id, name) VALUES ('af-empresa-documentos', $1) RETURNING id`, [nome])
ok('bucket privado criado', (await db.query(`SELECT public FROM storage.buckets WHERE id='af-empresa-documentos'`)).rows[0]?.public === false)
ok('gestor envia arquivo na pasta da empresa', !(await subir(G, `${E}/2026-12/nota.pdf`)).erro)
ok('colaborador NÃO envia', !!(await subir(C, `${E}/2026-12/x.pdf`)).erro)
ok('NÃO envia para pasta de outra empresa', !!(await subir(G, `${E2}/x.pdf`)).erro)
ok('caminho sem empresa recusado', !!(await subir(G, `qualquer/x.pdf`)).erro)
ok('outra empresa NÃO vê o arquivo', (await como(T2, `SELECT id FROM storage.objects`)).rows.length === 0)
ok('colaborador vê o arquivo', (await como(C, `SELECT id FROM storage.objects`)).rows.length === 1)
const doc = { empresa_id: E, nome: 'NF 123', categoria: 'nota_fiscal', competencia: '2026-12-01', caminho: `${E}/2026-12/nota.pdf`, tamanho_bytes: 2048, tipo_mime: 'application/pdf' }
ok('gestor registra o documento', !(await inserir(G, 'af_empresa_documentos', doc)).erro)
ok('caminho repetido recusado', !!(await inserir(G, 'af_empresa_documentos', doc)).erro)
ok('metadado apontando para outra empresa recusado', !!(await inserir(G, 'af_empresa_documentos', { ...doc, caminho: `${E2}/a.pdf` })).erro)
ok('caminho com ".." recusado', !!(await inserir(G, 'af_empresa_documentos', { ...doc, caminho: `${E}/../${E2}/a.pdf` })).erro)
ok('tipo de arquivo não permitido recusado', !!(await inserir(G, 'af_empresa_documentos', { ...doc, caminho: `${E}/a.exe`, tipo_mime: 'application/x-msdownload' })).erro)
ok('arquivo acima de 10 MB recusado', !!(await inserir(G, 'af_empresa_documentos', { ...doc, caminho: `${E}/b.pdf`, tamanho_bytes: 10485761 })).erro)
ok('gestor NÃO exclui arquivo', (await como(G, `DELETE FROM storage.objects RETURNING id`)).rows.length === 0)
ok('admin exclui documento', (await como(A, `DELETE FROM public.af_empresa_documentos RETURNING id`)).rows.length === 1)

console.log('\n# Pró-labore → Almeida Pessoal (sem duplicar)')
const pl = (await lanc(G, { tipo: 'despesa', situacao: 'previsto', vencimento: '2026-12-05', categoria: 'pro_labore', valor_centavos: 350050, descricao: 'Pró-labore Gabriel' })).rows[0]?.id
const mPl = (await pagar(G, pl, 350050, '2026-12-05')).rows[0]?.id
const r1 = await um(G, `SELECT public.af_empresa_prolabore_para_pessoal('${mPl}')`)
ok('gestor lança o próprio pró-labore no Pessoal', !!r1.v, r1.erro)
const r2 = await um(G, `SELECT public.af_empresa_prolabore_para_pessoal('${mPl}')`)
ok('segunda chamada devolve a mesma receita', r2.v === r1.v)
const minhas = (await como(G, `SELECT valor::text, categoria, data::text, descricao FROM public.receitas`)).rows
ok('uma única receita pessoal com valor e data do pagamento', minhas.length === 1 && minhas[0].valor === '3500.50' && minhas[0].data === '2026-12-05' && minhas[0].categoria === 'Salário' && minhas[0].descricao === 'Pró-labore • Loja da Tânia', JSON.stringify(minhas))
ok('outra pessoa NÃO lança o mesmo pagamento', !!(await como(T, `SELECT public.af_empresa_prolabore_para_pessoal('${mPl}')`)).erro)
ok('titular não vê a receita do gestor', (await como(T, `SELECT id FROM public.receitas`)).rows.length === 0)
ok('colaborador NÃO usa a integração', !!(await como(C, `SELECT public.af_empresa_prolabore_para_pessoal('${mPl}')`)).erro)
ok('de fora NÃO usa a integração', !!(await como(X, `SELECT public.af_empresa_prolabore_para_pessoal('${mPl}')`)).erro)
const mOutro = (await pagar(G, desp, 100, '2026-12-05')).rows[0]?.id
ok('pagamento que não é pró-labore recusado', !!(await como(G, `SELECT public.af_empresa_prolabore_para_pessoal('${mOutro}')`)).erro)
ok('estorno do pró-labore pelo admin', !(await como(A, `SELECT public.af_empresa_estornar_movimento('${mPl}', 'valor errado')`)).erro)
ok('estorno remove a receita pessoal', (await db.query(`SELECT count(*)::int n FROM public.receitas`)).rows[0].n === 0)
ok('pagamento estornado NÃO vai para o Pessoal', !!(await como(G, `SELECT public.af_empresa_prolabore_para_pessoal('${mPl}')`)).erro)

console.log('\n# Notificações empresariais')
const pref = (uid, emp, extra = {}) => inserir(uid, 'af_empresa_notif_pref', { usuario_id: uid, empresa_id: emp, ...extra }, 'usuario_id')
ok('membro salva preferência da empresa', !(await pref(T, E)).erro)
ok('NÃO salva preferência para empresa de que não participa', !!(await pref(X, E)).erro)
ok('NÃO salva preferência em nome de outro', !!(await inserir(G, 'af_empresa_notif_pref', { usuario_id: T, empresa_id: E })).erro)
ok('horário fora da faixa recusado', !!(await pref(G, E, { horario: '23:00' })).erro)
ok('fuso inválido recusado', !!(await pref(G, E, { fuso: 'Lua/Base' })).erro)
ok('ninguém lê a preferência de outro', (await como(G, `SELECT * FROM public.af_empresa_notif_pref`)).rows.length === 0)
ok('authenticated NÃO executa a reserva', !!(await como(T, `SELECT * FROM public.af_push_empresa_reservar()`)).erro)
const fuso = (await db.query(`SELECT name FROM pg_timezone_names WHERE name ~ '^Etc/GMT[+-][0-9]+$' AND extract(hour FROM now() AT TIME ZONE name) BETWEEN 6 AND 9 ORDER BY name LIMIT 1`)).rows[0].name
const hojeLocal = (await db.query(`SELECT (now() AT TIME ZONE '${fuso}')::date::text d`)).rows[0].d
await db.exec(`INSERT INTO public.push_subscriptions (usuario_id, subscription, endpoint, plataforma) VALUES ('${T}', '{"endpoint":"https://fcm.googleapis.com/t"}', 'https://fcm.googleapis.com/t', 'android'), ('${T2}', '{"endpoint":"https://fcm.googleapis.com/t2"}', 'https://fcm.googleapis.com/t2', 'android')`)
await db.exec(`UPDATE public.af_empresa_notif_pref SET fuso='${fuso}', horario=date_trunc('minute', (now() AT TIME ZONE '${fuso}')::time), antecedencia_dias=0`)
await db.exec(`INSERT INTO public.af_empresa_notif_pref (usuario_id, empresa_id, fuso, horario) VALUES ('${T2}', '${E2}', '${fuso}', date_trunc('minute', (now() AT TIME ZONE '${fuso}')::time))`)
await db.query(`INSERT INTO public.af_empresa_lancamentos (empresa_id, tipo, descricao, valor_centavos, data, categoria, situacao, vencimento) VALUES ($1, 'despesa', 'Boleto hoje', 12345, $2, 'fornecedores', 'previsto', $2)`, [E, hojeLocal])
const reservar = async () => { await db.exec('SET ROLE service_role'); const r = (await db.query('SELECT * FROM public.af_push_empresa_reservar()')).rows; await db.exec('RESET ROLE'); return r }
const res1 = await reservar(), res2 = await reservar()
ok('reserva o titular com contas da empresa', res1.length === 1 && res1[0].uid === T && res1[0].empresa_id === E && res1[0].primeiro_nome === 'Tânia', JSON.stringify(res1.map(r => [r.uid, r.empresa_id])))
ok('resumo calculado no banco (vence hoje + atrasadas)', res1[0]?.resumo?.pagar_qtd >= 1 && Number(res1[0]?.resumo?.pagar_centavos) >= 12345 && res1[0]?.resumo?.atrasadas_pagar_qtd >= 1, JSON.stringify(res1[0]?.resumo))
ok('empresa sem contas não gera notificação', !res1.some(r => r.empresa_id === E2))
ok('sem duplicar na segunda execução', res2.length === 0)
await db.exec(`UPDATE public.af_empresa_membros SET ativo=false WHERE usuario_id='${T}'`)
await db.exec(`DELETE FROM public.af_push_empresa_log`)
ok('membro desligado não recebe', (await reservar()).length === 0)
await db.exec(`UPDATE public.af_empresa_membros SET ativo=true WHERE usuario_id='${T}'`)

console.log('\n# Agendamento do push empresarial (pg_cron, pg_net e Vault simulados)')
await db.exec(`
  CREATE SCHEMA IF NOT EXISTS cron; CREATE SCHEMA IF NOT EXISTS net; CREATE SCHEMA IF NOT EXISTS vault; CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE TABLE cron.job (jobid serial PRIMARY KEY, jobname text, schedule text, command text);
  CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid $$;
  CREATE FUNCTION cron.unschedule(j bigint) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobid = j RETURNING true $$;
  CREATE TABLE net.chamadas (id serial PRIMARY KEY, url text, headers jsonb);
  CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.chamadas (url, headers) VALUES (url, headers) RETURNING id $$;
  CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
  INSERT INTO cron.job (jobname, schedule, command) VALUES ('af-push-notificacoes', '*/15 * * * *', 'SELECT public.af_push_disparar()');
`)
const AG = ler('202612070003_af_push_empresas_agendamento.sql').replace(/CREATE EXTENSION[^;]*;/g, '')
try { await db.exec(AG); await db.exec(AG); ok('agendamento aplica e reaplica', true) } catch (e) { ok('agendamento aplica e reaplica', false, e.message) }
const jobs = (await db.query(`SELECT jobname, schedule FROM cron.job ORDER BY jobname`)).rows
ok('um job empresarial a cada 15 min, sem mexer no pessoal', jobs.length === 2 && jobs.some(j => j.jobname === 'af-push-empresas' && j.schedule === '*/15 * * * *') && jobs.some(j => j.jobname === 'af-push-notificacoes'), JSON.stringify(jobs))
ok('sem segredos não chama nada', (await db.query(`SELECT public.af_push_empresas_disparar() id`)).rows[0].id === null)
await db.exec(`INSERT INTO vault.decrypted_secrets VALUES ('af_push_empresas_url', 'https://evil.example.com/push-empresas'), ('af_push_cron_secret', repeat('k', 40))`)
ok('URL fora do Supabase recusada', (await db.query(`SELECT public.af_push_empresas_disparar() id`)).rows[0].id === null)
await db.exec(`UPDATE vault.decrypted_secrets SET decrypted_secret = 'https://gxfcfpdwyjqcrfssxgbi.supabase.co/functions/v1/push-empresas' WHERE name = 'af_push_empresas_url'`)
ok('dispara push-empresas com o segredo no cabeçalho', (await db.query(`SELECT public.af_push_empresas_disparar() id`)).rows[0].id != null && (await db.query(`SELECT headers->>'x-af-cron' s, url FROM net.chamadas ORDER BY id DESC LIMIT 1`)).rows[0].s === 'k'.repeat(40))
ok('usuário comum NÃO dispara', !!(await como(T, `SELECT public.af_push_empresas_disparar()`)).erro)

console.log('\n# Rollback da v4 (sem perda de dados)')
const contar = async t => Number((await db.query(`SELECT count(*) n FROM public.${t}`)).rows[0].n)
const antes = { l: await contar('af_empresa_lancamentos'), c: await contar('af_empresa_contatos'), o: await contar('af_empresa_orcamentos') }
const RB = lerRollback('202612070002_rollback_af_empresa_v4.sql')
try { await db.exec(RB); await db.exec(RB); ok('rollback aplica e reaplica', true) } catch (e) { ok('rollback aplica e reaplica', false, e.message) }
ok('rollback preserva lançamentos, contatos e orçamentos', (await contar('af_empresa_lancamentos')) === antes.l && (await contar('af_empresa_contatos')) === antes.c && (await contar('af_empresa_orcamentos')) === antes.o)
ok('após rollback, lançamento simples continua', !(await lanc(G, { descricao: 'Pós-rollback' })).erro)
ok('após rollback, sem acesso às tabelas novas', !!(await como(G, `SELECT id FROM public.af_empresa_contatos`)).erro)
try { await db.exec(V4); ok('v4 reaplica após rollback', true) } catch (e) { ok('v4 reaplica após rollback', false, e.message) }
const contatosE = Number((await db.query(`SELECT count(*) n FROM public.af_empresa_contatos WHERE empresa_id='${E}'`)).rows[0].n)
ok('dados voltam visíveis após reaplicar (só os da empresa)', contatosE > 0 && (await como(C, `SELECT id FROM public.af_empresa_contatos`)).rows.length === contatosE)

console.log(falhas() ? `\n${falhas()} FALHA(S)` : '\nOK — Almeida Empresas v4 aprovado no banco isolado')
process.exit(falhas() ? 1 : 0)

// Simulação isolada (PGlite, em memória) da Almeida Consultoria:
// 2026-10_consultoria_e_agenda + 2026-10_consultoria_acessos (estado atual) e
// 202612070101/0102 (novas). Dados FICTÍCIOS. Nada se conecta ao Supabase.
// Uso: node supabase/tests/consultoria-central.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'fs'

const dir = new URL('../migrations/', import.meta.url)
const BASE = ['2026-10_consultoria_e_agenda.sql', '2026-10_consultoria_acessos.sql']
const NOVAS = ['202612070101_af_consultoria_central.sql', '202612070102_af_consultoria_push.sql']
const ADM = '00000000-0000-4000-8000-0000000000ad'
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
let falhas = 0
// Saída também em test-results/ (o terminal do Windows às vezes não repassa o stdout).
const LOG = new URL('../../test-results/consultoria-central.txt', import.meta.url)
mkdirSync(new URL('./', LOG), { recursive: true }); writeFileSync(LOG, '')
const _log = console.log
console.log = (...a) => { _log(...a); appendFileSync(LOG, a.join(' ') + '\n') }
const ok = (nome, cond, det = '') => { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome}${cond ? '' : ' ' + det}`) }

// Datas futuras no fuso de Brasília (3 e 4 dias à frente).
const diaBR = n => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
const D1 = diaBR(3), D2 = diaBR(4), D3 = diaBR(5), D4 = diaBR(6)

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  CREATE TABLE public.perfis (id uuid PRIMARY KEY REFERENCES auth.users(id), nome text, papel text DEFAULT 'usuario', ativo boolean DEFAULT true);
  ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "dono" ON public.perfis FOR SELECT USING (id = auth.uid());
  CREATE FUNCTION public.e_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND papel = 'admin') $$;
  INSERT INTO auth.users VALUES ('${ADM}','adm@x.invalid'),('${A}','ana@x.invalid'),('${B}','bruno@x.invalid');
  INSERT INTO public.perfis (id, nome, papel) VALUES ('${ADM}','Consultor','admin'),('${A}','Ana Souza','usuario'),('${B}','Bruno','usuario');
`)
for (const m of [...BASE, ...NOVAS]) {
  try { await db.exec(readFileSync(new URL(m, dir), 'utf8')); ok(`aplica ${m}`, true) } catch (e) { ok(`aplica ${m}`, false, e.message) }
}
for (const m of NOVAS) {
  try { await db.exec(readFileSync(new URL(m, dir), 'utf8')); ok(`reaplica ${m} (idempotente)`, true) } catch (e) { ok(`reaplica ${m} (idempotente)`, false, e.message) }
}

async function como(uid, sql, params = [], papel) {
  await db.exec('BEGIN')
  try {
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || ''])
    await db.exec(`SET LOCAL ROLE ${papel || (uid ? 'authenticated' : 'anon')}`)
    const r = await db.query(sql, params)
    await db.exec('COMMIT')
    return { rows: r.rows, erro: null, n: r.affectedRows }
  } catch (e) { await db.exec('ROLLBACK'); return { rows: [], erro: e.message } }
}
const notifs = async uid => (await db.query(`SELECT tipo, enviar_em > now() AS futura FROM public.consultoria_notificacoes WHERE usuario_id = $1 ORDER BY criado_em, tipo`, [uid])).rows

console.log('\n# Disponibilidade')
const disp = await como(ADM, `INSERT INTO public.consultoria_disponibilidade (dia_semana, hora_inicio, hora_fim)
  SELECT d, '09:00', '12:00' FROM generate_series(0,6) d RETURNING id`)
ok('admin configura disponibilidade', !disp.erro && disp.rows.length === 7, disp.erro)
ok('cliente NÃO lê a tabela de disponibilidade', (await como(A, `SELECT * FROM public.consultoria_disponibilidade`)).rows.length === 0)
ok('cliente NÃO grava disponibilidade', !!(await como(A, `INSERT INTO public.consultoria_disponibilidade (dia_semana,hora_inicio,hora_fim) VALUES (1,'08:00','09:00')`)).erro)
ok('anônimo NÃO consulta horários', !!(await como(null, `SELECT * FROM public.af_cons_horarios_livres($1,$1)`, [D1])).erro)
const livres = await como(A, `SELECT horario::text h FROM public.af_cons_horarios_livres($1,$1)`, [D1])
ok('cliente vê 3 horários livres no dia', livres.rows.map(r => r.h).join(',') === '09:00:00,10:00:00,11:00:00', JSON.stringify(livres))
ok('período acima de 62 dias recusado', !!(await como(A, `SELECT * FROM public.af_cons_horarios_livres($1, ($1::date + 90))`, [D1])).erro)

console.log('\n# Agendamento pelo cliente')
const ag = await como(A, `SELECT public.af_cons_agendar('sair_dividas', $1, '10:00', 'Quero sair do cheque especial') AS id`, [D1])
const idA = ag.rows[0]?.id
ok('cliente agenda horário livre', !ag.erro && !!idA, ag.erro)
const linha = (await db.query(`SELECT status, nome, cliente_id FROM public.agendamentos WHERE id=$1`, [idA])).rows[0]
ok('agendamento nasce pendente, com nome do perfil', linha?.status === 'pendente' && linha?.nome === 'Ana Souza' && linha?.cliente_id === A, JSON.stringify(linha))
ok('cliente recebe "pedido recebido"', (await notifs(A)).some(n => n.tipo === 'solicitacao_recebida'))
ok('consultor recebe "novo agendamento"', (await notifs(ADM)).some(n => n.tipo === 'novo_agendamento'))
ok('horário reservado some da lista', !(await como(B, `SELECT horario::text h FROM public.af_cons_horarios_livres($1,$1)`, [D1])).rows.some(r => r.h === '10:00:00'))
ok('outro cliente NÃO agenda o mesmo horário', !!(await como(B, `SELECT public.af_cons_agendar('outros', $1, '10:00')`, [D1])).erro)
ok('objetivo inválido recusado', !!(await como(B, `SELECT public.af_cons_agendar('qualquer', $1, '09:00')`, [D1])).erro)
ok('horário fora da disponibilidade recusado', !!(await como(B, `SELECT public.af_cons_agendar('outros', $1, '15:00')`, [D1])).erro)
ok('data passada recusada', !!(await como(B, `SELECT public.af_cons_agendar('outros', (now()::date - 2), '10:00')`)).erro)
ok('outro cliente NÃO vê o agendamento', (await como(B, `SELECT * FROM public.agendamentos`)).rows.length === 0)
ok('cliente vê o próprio agendamento', (await como(A, `SELECT * FROM public.agendamentos`)).rows.length === 1)
ok('cliente NÃO altera agendamento direto', (await como(A, `UPDATE public.agendamentos SET status='confirmado' WHERE id=$1 RETURNING id`, [idA])).rows.length === 0)
ok('cliente NÃO insere agendamento direto', !!(await como(A, `INSERT INTO public.agendamentos (cliente_id,nome,data,horario,status) VALUES ($1,'x',$2,'11:00','confirmado')`, [A, D1])).erro)
ok('cliente NÃO apaga agendamento', (await como(A, `DELETE FROM public.agendamentos WHERE id=$1 RETURNING id`, [idA])).rows.length === 0)
ok('admin NÃO sobrepõe horário ocupado', !!(await como(ADM, `INSERT INTO public.agendamentos (cliente_id,nome,data,horario,duracao_minutos,status) VALUES ($1,'Bruno',$2,'09:30',60,'confirmado')`, [B, D1])).erro)

console.log('\n# Confirmação e lembretes')
const conf = await como(ADM, `UPDATE public.agendamentos SET status='confirmado', confirmado_em=now() WHERE id=$1 RETURNING id`, [idA])
ok('admin confirma', conf.rows.length === 1, conf.erro)
const nA = await notifs(A)
ok('cliente recebe confirmação', nA.some(n => n.tipo === 'confirmacao'))
ok('lembretes de 24h e 15min criados para o futuro', nA.filter(n => n.tipo.startsWith('lembrete') && n.futura).length === 2, JSON.stringify(nA))
const visiveis = await como(A, `SELECT tipo FROM public.consultoria_notificacoes`)
ok('lembretes futuros ainda não aparecem ao cliente', !visiveis.rows.some(r => r.tipo.startsWith('lembrete')), JSON.stringify(visiveis))
ok('cliente NÃO vê notificações de outros', (await como(B, `SELECT * FROM public.consultoria_notificacoes`)).rows.length === 0)
ok('cliente NÃO cria notificação', !!(await como(A, `INSERT INTO public.consultoria_notificacoes (usuario_id,tipo,titulo,mensagem) VALUES ($1,'confirmacao','x','y')`, [A])).erro)
ok('cliente NÃO altera notificação direto', !!(await como(A, `UPDATE public.consultoria_notificacoes SET titulo='x'`)).erro)
const lidas = await como(A, `SELECT public.af_cons_notificacoes_marcar_lidas(NULL) AS n`)
ok('cliente marca as próprias como lidas', lidas.rows[0]?.n >= 2, JSON.stringify(lidas))
ok('marcar lidas não afeta outro usuário', (await db.query(`SELECT count(*)::int c FROM public.consultoria_notificacoes WHERE usuario_id=$1 AND lida_em IS NOT NULL`, [ADM])).rows[0].c === 0)

console.log('\n# Reagendamento e cancelamento')
ok('outro cliente NÃO reagenda', !!(await como(B, `SELECT public.af_cons_reagendar($1, $2, '09:00')`, [idA, D2])).erro)
const re = await como(A, `SELECT public.af_cons_reagendar($1, $2, '09:00') AS id`, [idA, D2])
const idA2 = re.rows[0]?.id
ok('cliente reagenda', !re.erro && !!idA2, re.erro)
ok('original fica "reagendado"', (await db.query(`SELECT status FROM public.agendamentos WHERE id=$1`, [idA])).rows[0]?.status === 'reagendado')
ok('novo volta a pendente apontando o original', (await db.query(`SELECT status, reagendado_de FROM public.agendamentos WHERE id=$1`, [idA2])).rows[0]?.reagendado_de === idA)
ok('lembretes do horário antigo removidos', (await db.query(`SELECT count(*)::int c FROM public.consultoria_notificacoes WHERE agendamento_id=$1 AND tipo LIKE 'lembrete%'`, [idA])).rows[0].c === 0)
ok('horário antigo volta a ficar livre', (await como(B, `SELECT horario::text h FROM public.af_cons_horarios_livres($1,$1)`, [D1])).rows.some(r => r.h === '10:00:00'))
ok('cancelar sem motivo recusado', !!(await como(A, `SELECT public.af_cons_cancelar($1, '  ')`, [idA2])).erro)
ok('outro cliente NÃO cancela', !!(await como(B, `SELECT public.af_cons_cancelar($1, 'x')`, [idA2])).erro)
const canc = await como(A, `SELECT public.af_cons_cancelar($1, 'Imprevisto no trabalho')`, [idA2])
ok('cliente cancela com motivo', !canc.erro, canc.erro)
ok('consultor é avisado do cancelamento', (await notifs(ADM)).some(n => n.tipo === 'cancelamento'))
ok('cancelado não pode ser reagendado', !!(await como(A, `SELECT public.af_cons_reagendar($1, $2, '10:00')`, [idA2, D2])).erro)

console.log('\n# Limites e bloqueios')
ok('1º agendamento ativo', !(await como(A, `SELECT public.af_cons_agendar('outros', $1, '09:00')`, [D3])).erro)
ok('2º agendamento ativo', !(await como(A, `SELECT public.af_cons_agendar('outros', $1, '10:00')`, [D3])).erro)
ok('3º agendamento ativo recusado', !!(await como(A, `SELECT public.af_cons_agendar('outros', $1, '11:00')`, [D3])).erro)
const bl = await como(ADM, `INSERT INTO public.consultoria_bloqueios (data_inicio, data_fim, motivo) VALUES ($1,$1,'Feriado') RETURNING id`, [D4])
ok('admin bloqueia o dia', !bl.erro, bl.erro)
ok('dia bloqueado sem horários', (await como(B, `SELECT * FROM public.af_cons_horarios_livres($1,$1)`, [D4])).rows.length === 0)
ok('admin NÃO agenda em dia bloqueado', !!(await como(ADM, `INSERT INTO public.agendamentos (cliente_id,nome,data,horario,status) VALUES ($1,'Bruno',$2,'09:00','confirmado')`, [B, D4])).erro)
ok('cliente NÃO lê bloqueios', (await como(B, `SELECT * FROM public.consultoria_bloqueios`)).rows.length === 0)

console.log('\n# Atendimento e histórico')
const agB = (await como(B, `SELECT public.af_cons_agendar('organizacao_financeira', $1, '11:00') AS id`, [D1])).rows[0]?.id
await como(ADM, `UPDATE public.agendamentos SET status='confirmado' WHERE id=$1`, [agB])
const ini = await como(ADM, `UPDATE public.agendamentos SET status='em_andamento', iniciado_em=now() WHERE id=$1 RETURNING id`, [agB])
ok('admin inicia atendimento', ini.rows.length === 1, ini.erro)
ok('cliente é avisado que a sala abriu', (await notifs(B)).some(n => n.tipo === 'sala_aberta'))
const fim = await como(ADM, `UPDATE public.agendamentos SET status='concluido', finalizado_em=now(), resumo_cliente='Organizar gastos fixos', proximos_passos='Cadastrar despesas' WHERE id=$1 RETURNING id`, [agB])
ok('admin conclui com resumo', fim.rows.length === 1, fim.erro)
ok('cliente recebe atendimento concluído', (await notifs(B)).some(n => n.tipo === 'atendimento_concluido'))
ok('lembretes pendentes removidos ao concluir', (await db.query(`SELECT count(*)::int c FROM public.consultoria_notificacoes WHERE agendamento_id=$1 AND tipo LIKE 'lembrete%' AND enviar_em > now()`, [agB])).rows[0].c === 0)
ok('cliente lê o resumo no histórico', (await como(B, `SELECT resumo_cliente FROM public.agendamentos WHERE id=$1`, [agB])).rows[0]?.resumo_cliente === 'Organizar gastos fixos')
const nota = await como(ADM, `INSERT INTO public.consultoria_notas (cliente_id, agendamento_id, texto) VALUES ($1,$2,'Perfil conservador') RETURNING id`, [B, agB])
ok('admin registra nota interna', !nota.erro, nota.erro)
ok('cliente NÃO lê notas internas', (await como(B, `SELECT * FROM public.consultoria_notas`)).rows.length === 0)
ok('cliente NÃO grava nota interna', !!(await como(B, `INSERT INTO public.consultoria_notas (cliente_id, texto) VALUES ($1,'x')`, [B])).erro)

console.log('\n# Plano financeiro')
const p1 = (await como(ADM, `INSERT INTO public.planos_financeiros (cliente_id, titulo, diagnostico) VALUES ($1,'Plano 2027','Gastos acima da renda') RETURNING id`, [B])).rows[0]?.id
ok('admin cria plano em rascunho', !!p1)
ok('publicar sem objetivos recusado', !!(await como(ADM, `SELECT public.af_cons_publicar_plano($1)`, [p1])).erro)
ok('objetivo automático sem valor recusado', !!(await como(ADM, `INSERT INTO public.plano_objetivos (plano_id,titulo,tipo) VALUES ($1,'Gastar menos','gastos_mes')`, [p1])).erro)
ok('meta sem vínculo recusada', !!(await como(ADM, `INSERT INTO public.plano_objetivos (plano_id,titulo,tipo) VALUES ($1,'Meta','meta')`, [p1])).erro)
const t1 = (await como(ADM, `INSERT INTO public.plano_objetivos (plano_id,titulo,tipo,ordem) VALUES ($1,'Listar dívidas','tarefa',1) RETURNING id`, [p1])).rows[0]?.id
const t2 = (await como(ADM, `INSERT INTO public.plano_objetivos (plano_id,titulo,tipo,valor_alvo,ordem) VALUES ($1,'Gastos do mês até R$ 3.000','gastos_mes',3000,2) RETURNING id`, [p1])).rows[0]?.id
ok('admin adiciona objetivos', !!t1 && !!t2)
ok('cliente NÃO vê rascunho', (await como(B, `SELECT * FROM public.planos_financeiros`)).rows.length === 0)
ok('cliente NÃO vê objetivos de rascunho', (await como(B, `SELECT * FROM public.plano_objetivos`)).rows.length === 0)
ok('cliente NÃO publica plano', !!(await como(B, `SELECT public.af_cons_publicar_plano($1)`, [p1])).erro)
const pub = await como(ADM, `SELECT public.af_cons_publicar_plano($1)`, [p1])
ok('admin publica', !pub.erro, pub.erro)
ok('cliente vê o plano publicado e os objetivos', (await como(B, `SELECT * FROM public.plano_objetivos`)).rows.length === 2)
ok('cliente é avisado do novo plano', (await notifs(B)).some(n => n.tipo === 'novo_plano'))
ok('outro cliente NÃO vê o plano', (await como(A, `SELECT * FROM public.planos_financeiros`)).rows.length === 0)
ok('cliente NÃO altera o plano direto', (await como(B, `UPDATE public.planos_financeiros SET titulo='x' RETURNING id`)).rows.length === 0)
ok('cliente NÃO altera objetivo direto', (await como(B, `UPDATE public.plano_objetivos SET valor_alvo=1 RETURNING id`)).rows.length === 0)
ok('outro cliente NÃO conclui a tarefa', !!(await como(A, `SELECT public.af_cons_objetivo_atualizar($1, true, 'x')`, [t1])).erro)
const concl = await como(B, `SELECT public.af_cons_objetivo_atualizar($1, true, 'Listei 3 dívidas')`, [t1])
ok('cliente conclui a tarefa com observação', !concl.erro, concl.erro)
const tarefa = (await db.query(`SELECT concluido_em, observacoes_cliente FROM public.plano_objetivos WHERE id=$1`, [t1])).rows[0]
ok('tarefa registrada como concluída', !!tarefa?.concluido_em && tarefa.observacoes_cliente === 'Listei 3 dívidas')
ok('consultor é avisado da tarefa', (await notifs(ADM)).some(n => n.tipo === 'tarefa_concluida'))
await como(B, `SELECT public.af_cons_objetivo_atualizar($1, true, 'obs')`, [t2])
ok('objetivo automático não é concluído manualmente', (await db.query(`SELECT concluido_em FROM public.plano_objetivos WHERE id=$1`, [t2])).rows[0]?.concluido_em === null)
const reab = await como(B, `SELECT public.af_cons_objetivo_atualizar($1, false, NULL)`, [t1])
ok('cliente reabre a tarefa', !reab.erro && (await db.query(`SELECT concluido_em FROM public.plano_objetivos WHERE id=$1`, [t1])).rows[0]?.concluido_em === null)
const p2 = (await como(ADM, `INSERT INTO public.planos_financeiros (cliente_id, titulo) VALUES ($1,'Plano revisado') RETURNING id`, [B])).rows[0]?.id
await como(ADM, `INSERT INTO public.plano_objetivos (plano_id,titulo,tipo) VALUES ($1,'Rever orçamento','tarefa')`, [p2])
ok('segundo plano publicado', !(await como(ADM, `SELECT public.af_cons_publicar_plano($1)`, [p2])).erro)
ok('plano anterior arquivado (um ativo por cliente)', (await db.query(`SELECT status FROM public.planos_financeiros WHERE id=$1`, [p1])).rows[0]?.status === 'arquivado')
ok('admin NÃO ativa dois planos ao mesmo tempo', !!(await como(ADM, `UPDATE public.planos_financeiros SET status='ativo' WHERE id=$1`, [p1])).erro)
ok('tarefa de plano arquivado não é alterada', !!(await como(B, `SELECT public.af_cons_objetivo_atualizar($1, true, NULL)`, [t1])).erro)

console.log('\n# Push')
ok('cliente NÃO usa a fila de push', !!(await como(A, `SELECT * FROM public.af_cons_push_reservar(10)`)).erro)
ok('cliente NÃO dispara o push', !!(await como(A, `SELECT public.af_cons_push_disparar()`)).erro)
const fila = await como(null, `SELECT * FROM public.af_cons_push_reservar(500)`, [], 'service_role')
ok('service_role reserva as liberadas', !fila.erro && fila.rows.length > 0, fila.erro)
ok('lembrete futuro não entra na fila', !fila.rows.some(r => r.tipo.startsWith('lembrete')))
ok('não reserva duas vezes', (await como(null, `SELECT * FROM public.af_cons_push_reservar(500)`, [], 'service_role')).rows.length === 0)
ok('sem Vault o disparo não faz nada', (await db.query(`SELECT public.af_cons_push_disparar() AS r`)).rows[0].r === null)

console.log('\n# Legado')
await db.exec(`ALTER TABLE public.agendamentos DROP CONSTRAINT agendamentos_status_check`)
await db.exec(`INSERT INTO public.agendamentos (nome, data, horario, status) VALUES ('Legado', '${diaBR(20)}', '10:00', 'agendado')`)
try { await db.exec(readFileSync(new URL(NOVAS[0], dir), 'utf8')); ok('reaplica convertendo status legado', true) } catch (e) { ok('reaplica convertendo status legado', false, e.message) }
ok('"agendado" virou "confirmado"', (await db.query(`SELECT status FROM public.agendamentos WHERE nome='Legado'`)).rows[0]?.status === 'confirmado')

console.log('\n# Rollback que preserva dados (staging/produção)')
const SEGURO = new URL('../rollback/202612070100_rollback_af_consultoria_preserva_dados.sql', import.meta.url)
const contar = async t => (await db.query(`SELECT count(*)::int c FROM public.${t}`)).rows[0].c
const TABELAS = ['agendamentos', 'planos_financeiros', 'plano_objetivos', 'consultoria_notas', 'consultoria_notificacoes', 'consultoria_disponibilidade', 'consultoria_bloqueios']
const antes = {}
for (const t of TABELAS) antes[t] = await contar(t)
try { await db.exec(readFileSync(SEGURO, 'utf8')); ok('rollback seguro aplica', true) } catch (e) { ok('rollback seguro aplica', false, e.message) }
try { await db.exec(readFileSync(SEGURO, 'utf8')); ok('rollback seguro reaplica (idempotente)', true) } catch (e) { ok('rollback seguro reaplica (idempotente)', false, e.message) }
let iguais = true
for (const t of TABELAS) if ((await contar(t)) !== antes[t]) iguais = false
ok('nenhum registro removido', iguais, JSON.stringify(antes))
ok('status dos agendamentos preservados', (await db.query(`SELECT count(*)::int c FROM public.agendamentos WHERE status IN ('confirmado','concluido','cancelado','reagendado','pendente','em_andamento')`)).rows[0].c === antes.agendamentos)
ok('cliente não agenda com a Consultoria suspensa', !!(await como(B, `SELECT public.af_cons_agendar('outros', $1, '10:00')`, [D2])).erro)
ok('cliente não conclui tarefa com a Consultoria suspensa', !!(await como(B, `SELECT public.af_cons_objetivo_atualizar(id, true, NULL) FROM public.plano_objetivos LIMIT 1`)).erro)
ok('cliente ainda lê o histórico', (await como(B, `SELECT * FROM public.agendamentos`)).rows.length > 0)
ok('cliente ainda lê o plano publicado', (await como(B, `SELECT * FROM public.planos_financeiros`)).rows.length > 0)
ok('fila de push bloqueada', !!(await como(null, `SELECT * FROM public.af_cons_push_reservar(10)`, [], 'service_role')).erro)
const nAntes = await contar('consultoria_notificacoes')
const agAdm = await como(ADM, `INSERT INTO public.agendamentos (cliente_id,nome,data,horario,status) VALUES ($1,'Bruno',$2,'11:00','confirmado') RETURNING id`, [B, D2])
ok('consultor continua agendando', !agAdm.erro, agAdm.erro)
ok('nenhuma notificação nova gerada', (await contar('consultoria_notificacoes')) === nAntes)
ok('conflito de horário continua bloqueado', !!(await como(ADM, `INSERT INTO public.agendamentos (cliente_id,nome,data,horario,status) VALUES ($1,'Ana',$2,'11:30','confirmado')`, [A, D2])).erro)
for (const m of NOVAS) {
  try { await db.exec(readFileSync(new URL(m, dir), 'utf8')); ok(`reativa: reaplica ${m}`, true) } catch (e) { ok(`reativa: reaplica ${m}`, false, e.message) }
}
ok('reativado: cliente volta a consultar horários', !(await como(B, `SELECT * FROM public.af_cons_horarios_livres($1,$1)`, [D3])).erro)
ok('reativado: fila de push volta ao service_role', !(await como(null, `SELECT * FROM public.af_cons_push_reservar(10)`, [], 'service_role')).erro)

console.log('\n# Rollback destrutivo (somente DEV)')
const ROLLBACK = new URL('../rollback/202612070101_rollback_af_consultoria_DESTRUTIVO_DEV.sql', import.meta.url)
try { await db.exec(readFileSync(ROLLBACK, 'utf8')); ok('rollback aplica', true) } catch (e) { ok('rollback aplica', false, e.message) }
ok('tabelas novas removidas', (await db.query(`SELECT to_regclass('public.planos_financeiros') t`)).rows[0].t === null)
ok('agenda volta ao modelo antigo', (await db.query(`SELECT count(*)::int c FROM public.agendamentos WHERE status NOT IN ('agendado','concluido','cancelado')`)).rows[0].c === 0)
ok('cliente volta a não ver agendamentos', (await como(A, `SELECT * FROM public.agendamentos`)).rows.length === 0)
try { await db.exec(readFileSync(ROLLBACK, 'utf8')); ok('rollback reaplica (idempotente)', true) } catch (e) { ok('rollback reaplica (idempotente)', false, e.message) }
for (const m of NOVAS) {
  try { await db.exec(readFileSync(new URL(m, dir), 'utf8')); ok(`reaplica ${m} após rollback`, true) } catch (e) { ok(`reaplica ${m} após rollback`, false, e.message) }
}
ok('dados de agenda preservados após ida e volta', (await db.query(`SELECT count(*)::int c FROM public.agendamentos`)).rows[0].c > 0)

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — Consultoria validada')
// exitCode (e não process.exit) para não cortar a saída quando o stdout é um pipe.
process.exitCode = falhas ? 1 : 0

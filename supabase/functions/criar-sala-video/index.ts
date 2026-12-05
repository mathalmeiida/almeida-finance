// Edge Function: sala e token de vídeo (Daily) de uma consultoria.
// Deploy: supabase functions deploy criar-sala-video
// Segredos: DAILY_API_KEY (obrigatório) e AF_APP_ORIGINS (opcional, origens
// permitidas separadas por vírgula). A chave do Daily nunca sai do servidor.
//
// Segurança: o usuário vem do JWT (Authorization), nunca do corpo. Só o
// consultor (admin) cria a sala; o cliente do agendamento recebe token apenas
// dentro da janela do atendimento e com a sala já aberta.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const DAILY = 'https://api.daily.co/v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ANTES_ADMIN_MIN = 30   // consultor abre a sala até 30 min antes
const ANTES_CLIENTE_MIN = 15 // cliente entra até 15 min antes
const DEPOIS_MIN = 60        // sala vale até 60 min após o fim previsto

function cors(req: Request) {
  const permitidas = (Deno.env.get('AF_APP_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean)
  const origem = req.headers.get('origin') || ''
  const permitida = !permitidas.length ? '*' : (permitidas.includes(origem) ? origem : permitidas[0])
  return {
    'Access-Control-Allow-Origin': permitida,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function resposta(req: Request, corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })
}

// Início da consultoria (data/horário gravados no horário de Brasília, UTC-3).
function inicioEmMs(data: string, horario: string) {
  return Date.parse(`${data}T${horario.slice(0, 8).padEnd(8, ':00')}-03:00`)
}

async function daily(caminho: string, init: RequestInit = {}) {
  const chave = Deno.env.get('DAILY_API_KEY')
  if (!chave) throw new Error('video_nao_configurado')
  return fetch(`${DAILY}${caminho}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}`, ...(init.headers || {}) },
  })
}

async function garantirSala(nome: string, nbf: number, exp: number) {
  const criar = await daily('/rooms', {
    method: 'POST',
    body: JSON.stringify({
      name: nome,
      privacy: 'private',
      properties: {
        nbf, exp, eject_at_room_exp: true, max_participants: 2,
        enable_prejoin_ui: true, enable_knocking: false, enable_screenshare: true,
        enable_chat: true, enable_recording: false, lang: 'pt',
      },
    }),
  })
  if (criar.ok) return (await criar.json()).url as string
  // Já existe (ex.: segunda tentativa do consultor): reaproveita.
  const existente = await daily(`/rooms/${encodeURIComponent(nome)}`)
  if (existente.ok) return (await existente.json()).url as string
  throw new Error('falha_sala')
}

async function gerarToken(sala: string, usuarioId: string, nome: string, dono: boolean, exp: number) {
  const r = await daily('/meeting-tokens', {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        room_name: sala, user_id: usuarioId, user_name: nome.slice(0, 60), is_owner: dono,
        exp, eject_at_token_exp: true, enable_recording: false, start_cloud_recording: false,
      },
    }),
  })
  if (!r.ok) throw new Error('falha_token')
  return (await r.json()).token as string
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return resposta(req, { error: 'Método não permitido' }, 405)

  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!jwt) return resposta(req, { error: 'Não autenticado' }, 401)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    const { data: auth, error: authErro } = await db.auth.getUser(jwt)
    if (authErro || !auth?.user) return resposta(req, { error: 'Sessão inválida' }, 401)
    const usuarioId = auth.user.id

    const corpo = await req.json().catch(() => ({}))
    const agendamentoId = String(corpo?.agendamentoId || '')
    if (!UUID.test(agendamentoId)) return resposta(req, { error: 'Agendamento inválido' }, 400)

    const [{ data: ag }, { data: perfil }] = await Promise.all([
      db.from('agendamentos').select('id, cliente_id, nome, data, horario, duracao_minutos, status, sala_video_url').eq('id', agendamentoId).maybeSingle(),
      db.from('perfis').select('papel, nome, ativo').eq('id', usuarioId).maybeSingle(),
    ])
    if (!ag) return resposta(req, { error: 'Agendamento não encontrado' }, 404)
    if (perfil?.ativo === false) return resposta(req, { error: 'Conta indisponível' }, 403)

    const ehAdmin = perfil?.papel === 'admin'
    const ehCliente = ag.cliente_id === usuarioId
    if (!ehAdmin && !ehCliente) return resposta(req, { error: 'Agendamento não encontrado' }, 404)
    if (!['confirmado', 'em_andamento'].includes(ag.status)) {
      return resposta(req, { error: 'A sala só abre para consultorias confirmadas', codigo: 'status' }, 409)
    }

    const inicio = inicioEmMs(ag.data, ag.horario)
    const fim = inicio + (ag.duracao_minutos || 60) * 60000
    const agora = Date.now()
    const antes = (ehAdmin ? ANTES_ADMIN_MIN : ANTES_CLIENTE_MIN) * 60000
    if (agora < inicio - antes) return resposta(req, { error: 'A sala ainda não está aberta', codigo: 'cedo', abreEm: new Date(inicio - antes).toISOString() }, 409)
    if (agora > fim + DEPOIS_MIN * 60000) return resposta(req, { error: 'O horário desta consultoria já terminou', codigo: 'encerrada' }, 409)

    const exp = Math.floor((fim + DEPOIS_MIN * 60000) / 1000)
    const nomeSala = `consultoria-${ag.id}`
    let url = ag.sala_video_url as string | null

    if (!url) {
      if (!ehAdmin) return resposta(req, { error: 'Aguarde o consultor abrir a sala', codigo: 'aguardando' }, 409)
      url = await garantirSala(nomeSala, Math.floor((inicio - ANTES_ADMIN_MIN * 60000) / 1000), exp)
      await db.from('agendamentos').update({ sala_video_url: url, sala_criada_em: new Date().toISOString() }).eq('id', ag.id)
    }

    const nome = ehAdmin ? (perfil?.nome || 'Consultor') : (ag.nome || perfil?.nome || 'Cliente')
    const token = await gerarToken(nomeSala, usuarioId, nome, ehAdmin, exp)
    return resposta(req, { url, token })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'video_nao_configurado') return resposta(req, { error: 'Videochamada ainda não configurada', codigo: 'nao_configurado' }, 503)
    return resposta(req, { error: 'Não foi possível preparar a sala agora. Tente novamente.' }, 502)
  }
})

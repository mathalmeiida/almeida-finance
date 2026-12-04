// Supabase Edge Function para criar sala e token Daily
// Deploy: supabase functions deploy criar-sala-video --no-verify-jwt
// Env: supabase secrets set DAILY_API_KEY=your_key

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DAILY_API_KEY = Deno.env.get('DAILY_API_KEY')

serve(async (req) => {
  // CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { agendamentoId, usuarioId } = await req.json()

    if (!agendamentoId || !usuarioId) {
      return new Response(
        JSON.stringify({ error: 'agendamentoId e usuarioId são obrigatórios' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Inicializa Supabase com service_role para validações
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Valida agendamento e permissões
    const { data: agendamento, error: agendError } = await supabase
      .from('agendamentos')
      .select('*, cliente_id')
      .eq('id', agendamentoId)
      .single()

    if (agendError || !agendamento) {
      return new Response(
        JSON.stringify({ error: 'Agendamento não encontrado' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Valida que usuário é admin ou cliente do agendamento
    const { data: perfil } = await supabase
      .from('perfis')
      .select('papel')
      .eq('id', usuarioId)
      .single()

    const ehAdmin = perfil?.papel === 'admin'
    const ehCliente = agendamento.cliente_id === usuarioId

    if (!ehAdmin && !ehCliente) {
      return new Response(
        JSON.stringify({ error: 'Acesso negado' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verifica se já existe sala
    if (agendamento.sala_video_url) {
      // Gera apenas token
      const token = await gerarToken(agendamento.sala_video_url, usuarioId, ehAdmin)
      
      return new Response(
        JSON.stringify({ 
          url: agendamento.sala_video_url,
          token,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cria nova sala (somente admin)
    if (!ehAdmin) {
      return new Response(
        JSON.stringify({ error: 'Apenas admin pode criar sala' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const sala = await criarSala(agendamentoId, agendamento.duracao_minutos || 90)
    
    if (!sala.url) {
      return new Response(
        JSON.stringify({ error: 'Erro ao criar sala' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Salva URL da sala no agendamento
    await supabase
      .from('agendamentos')
      .update({ 
        sala_video_url: sala.url,
        sala_criada_em: new Date().toISOString(),
      })
      .eq('id', agendamentoId)

    // Gera token
    const token = await gerarToken(sala.url, usuarioId, ehAdmin)

    return new Response(
      JSON.stringify({ 
        url: sala.url,
        token,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Erro:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

async function criarSala(agendamentoId: string, duracaoMinutos: number) {
  if (!DAILY_API_KEY) {
    throw new Error('DAILY_API_KEY não configurada')
  }

  const response = await fetch('https://api.daily.co/v1/rooms', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${DAILY_API_KEY}`,
    },
    body: JSON.stringify({
      name: `consultoria-${agendamentoId}`,
      privacy: 'private',
      properties: {
        enable_screenshare: true,
        enable_chat: false,
        enable_knocking: false,
        enable_prejoin_ui: false,
        exp: Math.floor(Date.now() / 1000) + (duracaoMinutos * 60),
        max_participants: 2,
      },
    }),
  })

  if (!response.ok) {
    throw new Error('Erro ao criar sala Daily')
  }

  const data = await response.json()
  return { url: data.url }
}

async function gerarToken(salaUrl: string, usuarioId: string, ehAdmin: boolean) {
  if (!DAILY_API_KEY) {
    throw new Error('DAILY_API_KEY não configurada')
  }

  const nomeSala = salaUrl.split('/').pop()

  const response = await fetch('https://api.daily.co/v1/meeting-tokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${DAILY_API_KEY}`,
    },
    body: JSON.stringify({
      properties: {
        room_name: nomeSala,
        user_id: usuarioId,
        user_name: ehAdmin ? 'Matheus Almeida' : 'Cliente',
        is_owner: ehAdmin,
        enable_screenshare: true,
        enable_recording: false,
      },
    }),
  })

  if (!response.ok) {
    throw new Error('Erro ao gerar token')
  }

  const data = await response.json()
  return data.token
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

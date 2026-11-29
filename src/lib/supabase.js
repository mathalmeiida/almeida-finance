import { ambienteSupabase } from './dominio.js'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Variáveis de ambiente do Supabase não encontradas. ' +
    'Verifique se o arquivo .env.local contém VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.'
  )
}

// O servidor de desenvolvimento (npm run dev) nunca se conecta ao banco de produção.
if (import.meta.env.DEV && ambienteSupabase(supabaseUrl) === 'producao') {
  throw new Error('npm run dev está apontando para o Supabase de PRODUÇÃO. Configure .env.development.local com o Supabase DEV (gxfcfpdwyjqcrfssxgbi).')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Persiste a sessão no localStorage para que o login continue após fechar o navegador
    persistSession: true,
    // Renova o token automaticamente antes de expirar
    autoRefreshToken: true,
    // Detecta a sessão na URL (necessário para confirmação de e-mail, se ativada)
    detectSessionInUrl: true,
  },
})

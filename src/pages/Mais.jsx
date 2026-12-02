import React from 'react'
import { useNavigate } from 'react-router-dom'
import {
  UserRound, Settings, Grid2X2, CircleHelp, Info,
  LogOut, ChevronRight, Users, Sparkles,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import FotoPerfil from '../components/FotoPerfil'

// ─── Mais ─────────────────────────────────────────────────────────────────────
// Versão desktop/página da navegação "Mais".
// Exibe as mesmas 5 opções do menu mobile com destinos corretos.
// Em mobile esta rota não é usada diretamente (o sheet substitui),
// mas fica disponível como página normal no desktop.

// Um ícone diferente por opção e a mesma cor da marca em todas (antes havia
// ícones repetidos e cores avulsas amarelo/ciano fora da identidade vinho).
const ITENS = [
  { titulo: 'Meu perfil', detalhe: 'Seu nome, foto e senha', Icone: UserRound, rota: '/mais/perfil' },
  { titulo: 'Configurações', detalhe: 'Tema, avisos e preferências', Icone: Settings, rota: '/configuracoes' },
  { titulo: 'Todas as funcionalidades', detalhe: 'Veja tudo o que o app faz', Icone: Grid2X2, rota: '/mais/funcionalidades' },
  { titulo: 'Usuários e acessos', detalhe: 'Pessoal, família e empresa', Icone: Users, rota: '/acessos' },
  { titulo: 'Planos e assinatura', detalhe: 'Conheça os planos', Icone: Sparkles, rota: '/planos' },
  { titulo: 'Ajuda e sugestões', detalhe: 'Tire dúvidas ou fale com a gente', Icone: CircleHelp, rota: '/mais/ajuda' },
  { titulo: 'Sobre o Almeida Finance', detalhe: 'Versão e informações do app', Icone: Info, rota: '/mais/sobre' },
]

export default function Mais() {
  const navigate = useNavigate()
  const { sair, perfil, usuario } = useAuth()

  const nome    = perfil?.nome || usuario?.email?.split('@')[0] || 'Usuário'
  const email   = usuario?.email || ''

  async function handleSair() {
    try { await sair(); navigate('/login', { replace: true }) }
    catch (e) { console.error('Erro ao sair:', e) }
  }

  return (
    // O espaço do menu inferior já é reservado pelo Layout (<main>).
    <div className="space-y-6">
      {/* Cabeçalho com perfil - horizontal no desktop, compacto no mobile */}
      <div className="card">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6">
          <FotoPerfil perfil={perfil} usuario={usuario} tamanho="lg" />
          <div className="flex-1 text-center sm:text-left">
            <h1 className="text-2xl font-bold text-gray-900 mb-1">{nome}</h1>
            <p className="text-sm text-gray-500 mb-3">{email}</p>
            <button
              type="button"
              onClick={handleSair}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 transition-colors"
            >
              <LogOut size={16} /> Sair da conta
            </button>
          </div>
        </div>
      </div>

      {/* Grid de opções - 2 colunas no tablet, 3 no desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {ITENS.map(item => (
          <button
            key={item.rota}
            type="button"
            onClick={() => navigate(item.rota)}
            className="card !p-4 sm:!p-5 text-left flex items-center gap-4 transition-shadow hover:shadow-lg group"
          >
            <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 bg-marca-100">
              <item.Icone size={22} className="text-marca" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-base font-semibold text-gray-900">{item.titulo}</span>
              <span className="block text-sm text-gray-500">{item.detalhe}</span>
            </span>
            <ChevronRight size={18} className="text-gray-400 group-hover:text-marca transition-colors shrink-0" />
          </button>
        ))}
      </div>
    </div>
  )
}

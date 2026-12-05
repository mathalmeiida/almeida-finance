import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarPlus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import PainelPlano from '../components/plano/PainelPlano'

// Meu Plano Financeiro: o plano publicado pelo consultor, com o progresso
// calculado pelos dados reais do app.
export default function MeuPlanoFinanceiro() {
  const { somenteLeitura } = useAuth()
  return (
    <div className="w-full min-w-0 space-y-5 pb-mobilenav text-gray-900 md:pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/consultoria/agendar" className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-100">
          <ArrowLeft size={17} /> Central do Cliente
        </Link>
        {!somenteLeitura && (
          <Link to="/consultoria/agendar?aba=agenda" className="btn-secondary inline-flex items-center gap-2"><CalendarPlus size={16} /> Agendar retorno</Link>
        )}
      </div>
      <PainelPlano />
    </div>
  )
}

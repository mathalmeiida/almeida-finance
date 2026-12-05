import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { handlersPreload } from '../lib/preloadRotas'
import './NavegacaoInferior.css'
import { Home, CalendarDays, Wallet, MessageSquare, MoreHorizontal, Users, Activity } from 'lucide-react'

// Itens do menu inferior por ambiente (Pessoal, Família, Empresas).
export function itensNavegacao(ambiente = 'pessoal', familiaId = null) {
  if (ambiente === 'familia') return [
    { to: '/familia/inicio', icon: Home, label: 'Início', end: true },
    { to: '/familia/inicio?secao=calendario', icon: CalendarDays, label: 'Calendário' },
    { to: '/familia/inicio?secao=registrar', icon: Wallet, label: 'Registrar', destaque: true },
    { to: familiaId ? `/familia/${familiaId}?aba=membros` : '/familia', icon: Users, label: 'Família' },
    { to: '/mais', icon: MoreHorizontal, label: 'Mais' },
  ]
  if (ambiente === 'empresas') return [
    { to: '/empresas', icon: Home, label: 'Início', end: true },
    { to: '/empresas?secao=fluxo', icon: Activity, label: 'Fluxo' },
    { to: '/empresas/financeiro?novo=1', icon: Wallet, label: 'Registrar', destaque: true },
    { to: '/acessos?aba=empresas', icon: Users, label: 'Equipe' },
    { to: '/mais', icon: MoreHorizontal, label: 'Mais' },
  ]
  return [
    { to: '/', icon: Home, label: 'Início', end: true },
    { to: '/calendario', icon: CalendarDays, label: 'Calendário' },
    { to: '/registrar', icon: Wallet, label: 'Registrar', destaque: true },
    { to: '/consultoria', icon: MessageSquare, label: 'Consultoria', ouro: true },
    { to: '/mais', icon: MoreHorizontal, label: 'Mais' },
  ]
}

function NavegacaoInferior({ navRef, ambiente = 'pessoal', familiaId = null }) {
  const location = useLocation()
  const atual = `${location.pathname}${location.search}`
  // NavLink compara só o caminho: com ?query, o estado ativo é calculado aqui.
  const itens = itensNavegacao(ambiente, familiaId).map(i => i.to.includes('?')
    ? { ...i, ativo: atual === i.to }
    : { ...i, ativo: ambiente !== 'pessoal' && i.end && location.search ? false : undefined })

  return (
    // Só no celular: no desktop (md+) a navegação é a barra lateral. Sem o
    // md:hidden, esta barra ficava fixa sobre o rodapé das páginas no
    // computador e interceptava cliques (o Layout reserva espaço só no mobile).
    <nav ref={navRef} aria-label="Navegação principal" className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 af-bottom-nav z-40">
      <div className="flex items-center justify-around max-w-screen-xl mx-auto">
        {itens.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            {...handlersPreload(item.to)}
            className={({ isActive: a }) => { const isActive = item.ativo ?? a; return (
              // Destaque: o rótulo fica sempre na cor da marca (antes, ativo virava
              // branco sobre a barra branca e o texto "Registrar" sumia).
              `flex flex-col items-center justify-center gap-1 py-2 px-1 min-w-0 flex-1 transition-colors ${
                item.ouro ? 'af-nav-ouro' : item.destaque || isActive ? 'text-marca' : 'text-gray-500'
              }`
            ) }}
          >
            {({ isActive: a }) => { const isActive = item.ativo ?? a; return (
              <>
                <div
                  className={`p-2 rounded-xl transition-colors ${
                    item.destaque
                      ? 'bg-marca text-white'
                      : isActive
                      ? 'bg-marca/10'
                      : ''
                  }`}
                >
                  <item.icon size={20} />
                </div>
                <span className={`text-[11px] truncate max-w-full ${isActive || item.ouro ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </>
            ) }}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export default React.memo(NavegacaoInferior)

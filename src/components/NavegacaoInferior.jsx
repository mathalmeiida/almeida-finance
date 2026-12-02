import React from 'react'
import { NavLink } from 'react-router-dom'
import { handlersPreload } from '../lib/preloadRotas'
import { Home, CalendarDays, Wallet, MessageSquare, MoreHorizontal } from 'lucide-react'

function NavegacaoInferior({ navRef }) {
  const itens = [
    { to: '/', icon: Home, label: 'Início', end: true },
    { to: '/calendario', icon: CalendarDays, label: 'Calendário' },
    { to: '/registrar', icon: Wallet, label: 'Registrar', destaque: true },
    { to: '/consultoria', icon: MessageSquare, label: 'Consultoria' },
    { to: '/mais', icon: MoreHorizontal, label: 'Mais' },
  ]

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
            className={({ isActive }) =>
              // Destaque: o rótulo fica sempre na cor da marca (antes, ativo virava
              // branco sobre a barra branca e o texto "Registrar" sumia).
              `flex flex-col items-center justify-center gap-1 py-2 px-1 min-w-0 flex-1 transition-colors ${
                item.destaque || isActive ? 'text-marca' : 'text-gray-500'
              }`
            }
          >
            {({ isActive }) => (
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
                <span className={`text-[11px] truncate max-w-full ${isActive ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export default React.memo(NavegacaoInferior)

import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import LogoMarca from '../components/LogoMarca'

// Textos curtos e sem nomes internos de telas: quem ainda não usou o app
// precisa entender o que ganha, não como as telas se chamam.
const SLIDES = [
  {
    titulo: 'Veja todo o seu dinheiro',
    descricao: 'Anote o que entra e o que sai, seus cartões e seus vales. O calendário mostra cada conta no dia certo.',
    imagem: '📊',
  },
  {
    titulo: 'Decida antes de gastar',
    descricao: 'Descubra se uma compra cabe no seu bolso e quanto você pode gastar por dia sem apertar o mês.',
    imagem: '🎯',
  },
  {
    titulo: 'Guarde para o que importa',
    descricao: 'Crie metas, acompanhe seus investimentos e monte uma reserva para imprevistos.',
    imagem: '📈',
  },
]

export default function ApresentacaoNova() {
  const navigate = useNavigate()
  const [slide, setSlide] = useState(0)
  const ultimo = slide === SLIDES.length - 1

  function proximo() {
    if (!ultimo) setSlide(slide + 1)
    else navigate('/cadastro')
  }

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-marca/5 to-white flex flex-col">
      <div className="flex-1 flex flex-col items-center justify-center p-6 pb-44">
        <div className="w-full max-w-md">
          <div className="flex items-center justify-center mb-12">
            <LogoMarca tamanho={48} />
            <h1 className="text-2xl font-bold text-gray-900 ml-3">Almeida Finance</h1>
          </div>

          <div className="text-center mb-10" aria-live="polite">
            <div className="text-8xl mb-6" aria-hidden="true">{SLIDES[slide].imagem}</div>
            <h2 className="text-2xl font-bold text-gray-900 mb-3">{SLIDES[slide].titulo}</h2>
            <p className="text-gray-600 leading-relaxed">{SLIDES[slide].descricao}</p>
          </div>

          <div className="flex justify-center gap-1" aria-label="Progresso da apresentação">
            {SLIDES.map((s, i) => (
              <button
                key={s.titulo}
                type="button"
                onClick={() => setSlide(i)}
                aria-label={`Ir para a tela ${i + 1} de ${SLIDES.length}`}
                aria-current={i === slide ? 'step' : undefined}
                className="h-11 px-1 flex items-center"
              >
                <span className={`block h-2 rounded-full transition-all ${i === slide ? 'w-8 bg-marca' : 'w-2 bg-gray-300'}`} />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 bg-white border-t p-4 safe-bottom">
        <div className="max-w-md mx-auto flex flex-col gap-2">
          <div className="flex gap-2">
            {slide > 0 ? (
              <button type="button" onClick={() => setSlide(slide - 1)} aria-label="Tela anterior"
                className="btn-secondary w-12 shrink-0 flex items-center justify-center">
                <ChevronLeft size={20} />
              </button>
            ) : (
              <button type="button" onClick={() => navigate('/cadastro')} className="btn-secondary flex-1">
                Pular
              </button>
            )}
            <button type="button" onClick={proximo} className="btn-primary flex-1 py-3">
              {ultimo ? 'Criar minha conta' : 'Continuar'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="min-h-[44px] text-sm text-gray-600 hover:text-gray-900 text-center"
          >
            Já tenho conta. <span className="font-semibold text-marca">Entrar</span>
          </button>
        </div>
      </div>
    </div>
  )
}

import React, { useState } from 'react'
import { CheckCircle2, Circle, ChevronDown, ChevronUp, ChevronRight } from 'lucide-react'
import { configuracaoEmpresa } from '../../lib/empresaInteligencia'

// Primeiros passos da empresa: só aparece enquanto faltar algo e só para quem
// pode registrar. Substitui, no Almeida Empresas, o card de configuração do
// Almeida Pessoal (que verificava receitas e saldo PESSOAIS).
export default function PrimeirosPassosEmpresa({ empresaId, usuarioId, config, lancamentos, podeDefinirCaixa, onEtapa }) {
  const chave = `almeida_emp_passos_${usuarioId || 'anon'}_${empresaId}`
  const [recolhido, setRecolhido] = useState(() => { try { return localStorage.getItem(chave) === '1' } catch { return false } })
  const prog = configuracaoEmpresa({ config, lancamentos })
  if (prog.completo) return null
  const alternar = () => { const v = !recolhido; setRecolhido(v); try { localStorage.setItem(chave, v ? '1' : '0') } catch { /* ignora */ } }
  return (
    <section className="card border-2 border-marca/20 space-y-3" aria-label="Primeiros passos da empresa" data-testid="primeiros-passos">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-gray-900">Comece por aqui</h2>
          <p className="text-sm text-gray-600">{prog.concluidas} de {prog.total} passos. Com eles, saldo, calendário e avisos ficam certos.</p>
        </div>
        <button type="button" onClick={alternar} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg" aria-label={recolhido ? 'Mostrar passos' : 'Recolher passos'}>{recolhido ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</button>
      </div>
      {!recolhido && (
        <ul className="space-y-2">
          {prog.etapas.map(e => {
            const bloqueada = e.admin && !podeDefinirCaixa
            return (
              <li key={e.id}>
                <button type="button" disabled={e.feito || bloqueada} onClick={() => onEtapa(e.id)}
                  className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left text-sm ${e.feito ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-gray-200 bg-white hover:border-marca/40 text-gray-800'}`}>
                  {e.feito ? <CheckCircle2 size={20} className="text-emerald-600 shrink-0" /> : <Circle size={20} className="text-gray-300 shrink-0" />}
                  <span className="flex-1 min-w-0">{e.titulo}{bloqueada && !e.feito && <span className="block text-xs text-gray-500">Peça ao titular ou administrador.</span>}</span>
                  {!e.feito && !bloqueada && <ChevronRight size={18} className="text-marca shrink-0" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

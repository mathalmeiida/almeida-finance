import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, CheckCircle2, ChevronDown, ChevronUp, ClipboardList, FileText, Target } from 'lucide-react'
import { usePlanosFinanceiros } from '../../hooks/usePlanosFinanceiros'
import { useProgressoPlano } from '../../hooks/useProgressoPlano'
import { useAuth } from '../../contexts/AuthContext'
import ObjetivosPlano from '../consultoria/ObjetivosPlano'
import { Aviso, Carregando, EstadoVazio, TituloSecao, painel, bloco } from '../consultoria/ui'
import { formatarDataCurta } from '../../lib/consultoria'

const STATUS_PLANO = { ativo: 'Em andamento', concluido: 'Concluído', arquivado: 'Substituído por um plano mais novo' }

function Numero({ rotulo, valor, destaque }) {
  return (
    <div className="min-w-0 rounded-xl border border-gray-100 bg-white p-3">
      <p className="text-xs text-gray-500">{rotulo}</p>
      <p className={`mt-0.5 text-lg font-extrabold ${destaque || 'text-gray-900'}`}>{valor}</p>
    </div>
  )
}

// Plano financeiro completo: diagnóstico do consultor, números do plano,
// objetivos com progresso real e planos anteriores. Sem gráficos.
export default function PainelPlano() {
  const { somenteLeitura } = useAuth()
  const { planoAtivo, anteriores, carregando, erro, atualizarObjetivo, carregarPlanos } = usePlanosFinanceiros()
  const { resumo, carregando: carregandoDados } = useProgressoPlano(planoAtivo?.plano_objetivos)
  const [verAnteriores, setVerAnteriores] = useState(false)

  if (carregando) return <section className={`${painel} p-5`}><Carregando texto="Carregando seu plano..." /></section>
  if (erro) return <Aviso>Não foi possível carregar o plano. {erro} <button type="button" className="font-semibold underline" onClick={carregarPlanos}>Tentar de novo</button></Aviso>

  if (!planoAtivo) {
    return (
      <section className={`${painel} p-5`}>
        <EstadoVazio icone={Target} titulo="Seu plano financeiro aparece aqui"
          texto="Depois da consultoria, o consultor monta um plano com objetivos ligados aos seus dados do app. O progresso é atualizado sozinho."
          acao={!somenteLeitura && <Link to="/consultoria/agendar?aba=agenda" className="btn-primary inline-flex">Agendar consultoria</Link>} />
        {anteriores.length > 0 && <p className="text-center text-xs text-gray-500">Você tem {anteriores.length} plano(s) concluído(s) ou substituído(s).</p>}
      </section>
    )
  }

  return (
    <div className="space-y-5">
      <section className={`${painel} space-y-5 p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-marca">Meu Plano Financeiro</p>
            <h2 className="mt-1 text-xl font-extrabold tracking-tight text-gray-900 sm:text-2xl">{planoAtivo.titulo}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
              <CalendarDays size={13} /> Desde {formatarDataCurta(planoAtivo.data_inicio)}{planoAtivo.data_fim ? ` até ${formatarDataCurta(planoAtivo.data_fim)}` : ''}
            </p>
          </div>
        </div>
        {planoAtivo.descricao && <p className="whitespace-pre-line text-sm text-gray-700">{planoAtivo.descricao}</p>}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Numero rotulo="Objetivos" valor={resumo.total} />
          <Numero rotulo="Cumpridos" valor={`${resumo.cumpridos} (${resumo.percentual}%)`} destaque="text-emerald-700" />
          <Numero rotulo="Pedem atenção" valor={resumo.atencao} destaque={resumo.atencao ? 'text-amber-700' : undefined} />
          <Numero rotulo="Tarefas a fazer" valor={resumo.tarefasPendentes} />
        </div>

        {planoAtivo.diagnostico && (
          <div className={`${bloco} p-4`}>
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><FileText size={16} className="text-marca" /> Diagnóstico do consultor</p>
            <p className="mt-1.5 whitespace-pre-line text-sm text-gray-700">{planoAtivo.diagnostico}</p>
          </div>
        )}
      </section>

      <section className={`${painel} space-y-4 p-5 sm:p-6`}>
        <TituloSecao icone={ClipboardList} titulo="Objetivos do plano"
          descricao={carregandoDados ? 'Atualizando com seus dados...' : 'O progresso usa os valores registrados no app: reserva, metas, investimentos, renda e gastos do mês.'} />
        {resumo.itens.length
          ? <ObjetivosPlano itens={resumo.itens} onAtualizar={atualizarObjetivo} somenteLeitura={somenteLeitura} />
          : <EstadoVazio icone={CheckCircle2} titulo="Sem objetivos neste plano" />}
      </section>

      {anteriores.length > 0 && (
        <section className={`${painel} p-5 sm:p-6`}>
          <button type="button" className="flex w-full items-center justify-between text-left" aria-expanded={verAnteriores} onClick={() => setVerAnteriores(v => !v)}>
            <span className="text-sm font-semibold text-gray-900">Planos anteriores ({anteriores.length})</span>
            {verAnteriores ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
          </button>
          {verAnteriores && (
            <ul className="mt-3 divide-y divide-gray-100">
              {anteriores.map(p => (
                <li key={p.id} className="py-3">
                  <p className="text-sm font-semibold text-gray-900">{p.titulo}</p>
                  <p className="text-xs text-gray-500">{STATUS_PLANO[p.status] || p.status} · publicado em {formatarDataCurta(p.publicado_em)} · {(p.plano_objetivos || []).length} objetivos</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

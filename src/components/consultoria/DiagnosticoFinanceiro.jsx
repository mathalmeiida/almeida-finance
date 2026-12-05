import React from 'react'
import { Link } from 'react-router-dom'
import { Activity, AlertTriangle, CheckCircle2, ChevronRight, Lightbulb } from 'lucide-react'
import { useSaudeFinanceira } from '../../hooks/useSaudeFinanceira'
import { useCustoDeVida } from '../../hooks/useCustoDeVida'
import { useAuth } from '../../contexts/AuthContext'
import { formatCurrency } from '../../lib/utils'
import { Carregando, Chip, EstadoVazio, TituloSecao, painel, bloco } from './ui'

const COR_STATUS = {
  excelente: 'bg-emerald-50 text-emerald-700', bom: 'bg-emerald-50 text-emerald-700',
  atencao: 'bg-amber-50 text-amber-700', critico: 'bg-red-50 text-red-700', neutro: 'bg-gray-100 text-gray-600',
}
const ROTULO_STATUS = { excelente: 'Ótimo', bom: 'Bom', atencao: 'Atenção', critico: 'Crítico', neutro: 'Sem dados' }

// Diagnóstico financeiro com os dados reais do app (mesmo cálculo da Saúde
// financeira e do Custo de vida). Sem gráficos: números e textos.
// `diagnosticoConsultor`: texto escrito pelo consultor no plano ativo.
export default function DiagnosticoFinanceiro({ diagnosticoConsultor, compacto = false }) {
  const { perfil } = useAuth()
  const { saudeFinanceira: s, carregando } = useSaudeFinanceira()
  const { custoMesAtual } = useCustoDeVida()

  if (carregando || !s) return <section className={`${painel} p-5`}><Carregando texto="Calculando seu diagnóstico..." /></section>

  if (!s.temDados) {
    return (
      <section className={`${painel} p-5`}>
        <EstadoVazio icone={Activity} titulo="Diagnóstico ainda sem dados"
          texto="Cadastre receitas e despesas para ver seu diagnóstico e chegar ao atendimento com tudo pronto."
          acao={<Link to="/receitas" className="btn-primary inline-flex">Cadastrar receitas</Link>} />
      </section>
    )
  }

  const numeros = [
    { rotulo: 'Renda do mês', valor: formatCurrency(custoMesAtual?.renda || 0) },
    { rotulo: 'Custo do mês', valor: formatCurrency(custoMesAtual?.total || 0) },
    { rotulo: 'Renda comprometida', valor: `${s.metricas?.pctComprometido ?? 0}%` },
    { rotulo: 'Reserva guardada', valor: formatCurrency(Number(perfil?.reserva_atual) || 0) },
  ]

  return (
    <section className={`${painel} space-y-5 p-5 sm:p-6`}>
      <TituloSecao icone={Activity} titulo="Diagnóstico financeiro" descricao="Calculado com os dados que você registrou no app neste mês."
        acao={!compacto && <Link to="/custo-de-vida#saude-financeira" className="inline-flex items-center gap-1 text-sm font-semibold text-marca">Detalhes <ChevronRight size={15} /></Link>} />

      <div className={`${bloco} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <p className="text-xs text-gray-600">Pontuação de saúde financeira</p>
          <p className="text-3xl font-extrabold text-gray-900">{s.pontuacao}<span className="text-base font-semibold text-gray-500"> de 100</span></p>
        </div>
        <Chip classe={COR_STATUS[s.nivel === 'boa' ? 'bom' : s.nivel === 'regular' ? 'atencao' : s.nivel] || COR_STATUS.neutro}>{s.nivelTexto}</Chip>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {numeros.map(n => (
          <div key={n.rotulo} className="rounded-xl border border-gray-100 p-3">
            <p className="text-xs text-gray-500">{n.rotulo}</p>
            <p className="mt-0.5 text-base font-bold text-gray-900">{n.valor}</p>
          </div>
        ))}
      </div>

      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
        {s.indicadores.map(i => (
          <li key={i.categoria} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900">{i.categoria}</p>
              <p className="text-xs text-gray-600">{i.descricao}</p>
            </div>
            <Chip classe={COR_STATUS[i.status] || COR_STATUS.neutro}>{ROTULO_STATUS[i.status] || i.status}</Chip>
          </li>
        ))}
      </ul>

      {!compacto && s.alertas.length > 0 && (
        <div className="space-y-2">
          {s.alertas.map(a => <p key={a} className="flex items-start gap-2 text-sm text-amber-800"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{a}</p>)}
        </div>
      )}

      {!compacto && s.recomendacoes.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-900">Recomendações</p>
          <ul className="space-y-1.5">
            {s.recomendacoes.map(r => <li key={r} className="flex items-start gap-2 text-sm text-gray-700"><Lightbulb size={16} className="mt-0.5 shrink-0 text-marca" />{r}</li>)}
          </ul>
        </div>
      )}

      {diagnosticoConsultor && (
        <div className="rounded-xl border border-marca/15 bg-marca-100/40 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><CheckCircle2 size={16} className="text-marca" /> Análise do consultor</p>
          <p className="mt-1.5 whitespace-pre-line text-sm text-gray-700">{diagnosticoConsultor}</p>
        </div>
      )}
    </section>
  )
}

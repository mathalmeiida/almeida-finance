import React from 'react'
import { Link } from 'react-router-dom'
import { Activity, CheckCircle2, ChevronRight } from 'lucide-react'
import { useSaudeFinanceira } from '../../hooks/useSaudeFinanceira'
import { formatCurrency } from '../../lib/utils'
import { Carregando, Chip, TituloSecao, painel, bloco } from './ui'
import {
  ListaIndicadores, ListaPendencias, ListaRecomendacoes, ComoCalculamos,
} from '../DiagnosticoIndicadores'

const COR_NIVEL = {
  excelente: 'bg-emerald-50 text-emerald-700', boa: 'bg-emerald-50 text-emerald-700',
  regular: 'bg-amber-50 text-amber-700', atencao: 'bg-red-50 text-red-700', insuficiente: 'bg-gray-100 text-gray-600',
}

// Diagnóstico financeiro com os dados reais do app: o MESMO cálculo e as mesmas
// listas exibidos no Custo de vida (useSaudeFinanceira + DiagnosticoIndicadores).
// Sem gráficos: números e textos. `diagnosticoConsultor`: texto do plano ativo.
export default function DiagnosticoFinanceiro({ diagnosticoConsultor, compacto = false }) {
  const { saudeFinanceira: s, carregando } = useSaudeFinanceira()

  if (carregando || !s) return <section className={`${painel} p-5`}><Carregando texto="Calculando seu diagnóstico..." /></section>

  const m = s.metricas
  const numeros = [
    { rotulo: 'Renda do mês', valor: m.renda > 0 ? formatCurrency(m.renda) : 'Não cadastrada' },
    { rotulo: 'Custo do mês', valor: m.custo > 0 ? formatCurrency(m.custo) : 'Não cadastrado' },
    { rotulo: 'Renda comprometida', valor: m.pctComprometido == null ? 'A calcular' : `${m.pctComprometido}%` },
    { rotulo: 'Meses de proteção', valor: m.mesesReserva == null ? 'A calcular' : m.mesesReserva.toLocaleString('pt-BR') },
  ]

  return (
    <section className={`${painel} space-y-4 p-5 sm:p-6`}>
      <TituloSecao icone={Activity} titulo="Diagnóstico financeiro" descricao="Calculado com os dados registrados no app neste mês."
        acao={!compacto && <Link to="/custo-de-vida#diagnostico" className="inline-flex items-center gap-1 text-sm font-semibold text-marca">Custo de vida <ChevronRight size={15} /></Link>} />

      <div className={`${bloco} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <p className="text-xs text-gray-600">Pontuação de saúde financeira</p>
          {s.temDados
            ? <p className="text-3xl font-extrabold text-gray-900">{s.pontuacao}<span className="text-base font-semibold text-gray-500"> de 100</span></p>
            : <p className="text-base font-bold text-gray-900">Dados insuficientes</p>}
          {s.temDados && s.parcial && <p className="text-xs text-gray-500">Nota parcial: {s.avaliados} de {s.indicadores.length} indicadores avaliados</p>}
        </div>
        <Chip classe={COR_NIVEL[s.nivel] || COR_NIVEL.insuficiente}>{s.nivelTexto}</Chip>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {numeros.map(n => (
          <div key={n.rotulo} className="rounded-xl border border-gray-100 p-3">
            <p className="text-xs text-gray-500">{n.rotulo}</p>
            <p className="mt-0.5 text-base font-bold text-gray-900">{n.valor}</p>
          </div>
        ))}
      </div>

      <ListaIndicadores indicadores={s.indicadores} mostrarAcoes={!compacto} />
      <ListaPendencias pendencias={s.pendencias} mostrarAcoes={!compacto} />
      {!compacto && <ListaRecomendacoes recomendacoes={s.recomendacoes} />}
      {!compacto && <ComoCalculamos />}

      {diagnosticoConsultor && (
        <div className="rounded-xl border border-marca/15 bg-marca-100/40 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-gray-900"><CheckCircle2 size={16} className="text-marca" /> Análise do consultor</p>
          <p className="mt-1.5 whitespace-pre-line text-sm text-gray-700">{diagnosticoConsultor}</p>
        </div>
      )}
    </section>
  )
}

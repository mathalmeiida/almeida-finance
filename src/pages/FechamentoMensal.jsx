import React, { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, TrendingUp, TrendingDown, PieChart, Info, ChevronDown, ChevronUp } from 'lucide-react'
import { useCustoDeVida } from '../hooks/useCustoDeVida'
import { useInvestimentos } from '../hooks/useInvestimentos'
import { formatCurrency, partesHojeBrasil } from '../lib/utils'
import { listarMeses, mesAnteriorDe, montarResumoFechamento } from '../lib/fechamentoMensal'

export default function FechamentoMensal() {
  const hoje = partesHojeBrasil()
  const [mesSelecionado, setMesSelecionado] = useState(hoje.mes)
  const [anoSelecionado, setAnoSelecionado] = useState(hoje.ano)

  // Mesmo motor da tela "Custo de vida": receitas e despesas nunca divergem entre as duas telas.
  const { calcularCustoMes, carregando } = useCustoDeVida(anoSelecionado, mesSelecionado)
  const { aportesNoMes } = useInvestimentos()

  // Últimos 12 meses, do mais recente ao mais antigo.
  const mesesDisponiveis = useMemo(
    () => listarMeses(hoje.ano, hoje.mes, 12).map(m => ({
      ...m,
      label: new Date(m.ano, m.mes - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
    })),
    [hoje.ano, hoje.mes]
  )

  const dadosMes = useMemo(() => {
    const anterior = mesAnteriorDe(anoSelecionado, mesSelecionado)
    return montarResumoFechamento(
      calcularCustoMes(anoSelecionado, mesSelecionado),
      calcularCustoMes(anterior.ano, anterior.mes),
      aportesNoMes(anoSelecionado, mesSelecionado)
    )
  }, [calcularCustoMes, aportesNoMes, anoSelecionado, mesSelecionado])

  const variacaoReceitas = dadosMes.variacaoReceitas ?? 0
  const variacaoDespesas = dadosMes.variacaoDespesas ?? 0

  const [expandirCategorias, setExpandirCategorias] = useState(false)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link to="/" aria-label="Voltar para o início" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft size={20} />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Fechamento Mensal</h1>
          <p className="text-sm text-gray-500 mt-1">Resumo financeiro consolidado</p>
        </div>
      </div>

      {/* Seletor de mês */}
      <div className="card">
        <label className="block text-sm font-medium text-gray-700 mb-2">Período</label>
        <select
          value={`${anoSelecionado}-${mesSelecionado}`}
          onChange={(e) => {
            const [ano, mes] = e.target.value.split('-')
            setAnoSelecionado(Number(ano))
            setMesSelecionado(Number(mes))
          }}
          className="input w-full"
        >
          {mesesDisponiveis.map((m) => (
            <option key={`${m.ano}-${m.mes}`} value={`${m.ano}-${m.mes}`}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {carregando && (
        <div className="card text-center text-sm text-gray-500">Carregando o resumo do mês...</div>
      )}
      {!carregando && !dadosMes.temDados && (
        <div className="card text-center text-sm text-gray-600">
          Ainda não há receitas nem despesas neste mês. Quando você registrar, o resumo aparece aqui.
        </div>
      )}

      {/* Card resumo principal */}
      <div className="card bg-gradient-to-br from-marca/10 to-marca/5 border-marca/20">
        <div className="text-center mb-6">
          <h2 className="text-sm font-medium text-gray-600 mb-2">Resultado do mês</h2>
          <p className={`text-4xl font-bold mb-1 ${dadosMes.saldo >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {formatCurrency(dadosMes.saldo)}
          </p>
          <p className="text-xs text-gray-500">
            {dadosMes.saldo >= 0 ? 'Sobrou' : 'Faltou'} no final do mês
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <TrendingUp size={14} className="text-green-600" />
              <span className="text-xs text-gray-500">Receitas</span>
            </div>
            <p className="text-lg font-bold text-gray-900">{formatCurrency(dadosMes.totalReceitas)}</p>
            {variacaoReceitas !== 0 && (
              <p className={`text-xs mt-1 ${variacaoReceitas > 0 ? 'text-green-600' : 'text-red-600'}`}>
                {variacaoReceitas > 0 ? '+' : ''}{variacaoReceitas.toFixed(1)}% vs mês anterior
              </p>
            )}
          </div>
          <div className="text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <TrendingDown size={14} className="text-red-600" />
              <span className="text-xs text-gray-500">Despesas</span>
            </div>
            <p className="text-lg font-bold text-gray-900">{formatCurrency(dadosMes.totalDespesas)}</p>
            {variacaoDespesas !== 0 && (
              <p className={`text-xs mt-1 ${variacaoDespesas > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {variacaoDespesas > 0 ? '+' : ''}{variacaoDespesas.toFixed(1)}% vs mês anterior
              </p>
            )}
          </div>
          <div className="text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <PieChart size={14} className="text-blue-600" />
              <span className="text-xs text-gray-500">Economia</span>
            </div>
            <p className="text-lg font-bold text-gray-900">{formatCurrency(dadosMes.economia)}</p>
            <p className="text-xs text-blue-600 mt-1">
              {dadosMes.taxaEconomia.toFixed(1)}% da renda
            </p>
          </div>
        </div>
      </div>

      {/* Despesas por categoria */}
      {dadosMes.categorias.length > 0 && (
        <div className="card">
          <div
            className="flex items-center justify-between cursor-pointer"
            onClick={() => setExpandirCategorias(!expandirCategorias)}
          >
            <h3 className="text-sm font-semibold text-gray-900">
              Despesas por categoria ({dadosMes.categorias.length})
            </h3>
            {expandirCategorias ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
          </div>

          {expandirCategorias && (
            <div className="mt-4 space-y-3">
              {dadosMes.categorias.map((cat, i) => (
                <div key={i}>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-700">{cat.nome}</span>
                    <span className="text-sm font-semibold text-gray-900">
                      {formatCurrency(cat.total)} ({cat.percentual.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-marca transition-all"
                      style={{ width: `${cat.percentual}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    {cat.quantidade} despesa{cat.quantidade > 1 ? 's' : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Métricas adicionais */}
      <div className="grid grid-cols-2 gap-3">
        <div className="card text-center">
          <p className="text-xs text-gray-500 mb-1">Gastos registrados</p>
          <p className="text-xl font-bold text-gray-900">{dadosMes.quantidadeDespesas}</p>
        </div>
        <div className="card text-center">
          <p className="text-xs text-gray-500 mb-1">Onde mais gastou</p>
          <p className="text-xl font-bold text-gray-900 truncate">{dadosMes.categorias[0]?.nome || '—'}</p>
        </div>
      </div>

      {/* Disclaimer */}
      <div className="card bg-gray-50 border-gray-200">
        <div className="flex items-start gap-2">
          <Info size={16} className="text-gray-500 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-gray-600 leading-relaxed">
            O fechamento usa os mesmos valores da tela Custo de vida (receitas e despesas do mês, incluindo
            faturas de cartão e parcelas). Economia = dinheiro que você colocou em investimentos neste mês.
            As comparações são feitas com o mês anterior.
          </p>
        </div>
      </div>
    </div>
  )
}

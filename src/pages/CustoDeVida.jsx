import React, { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { 
  TrendingUp, TrendingDown, Calendar, ChevronLeft, ChevronRight, 
  Loader2, AlertCircle, BarChart2, Info,
  Home, Building2, Lightbulb, UtensilsCrossed, Car, HeartPulse, Smartphone, Tv,
  GraduationCap, ShieldCheck, CreditCard, Gamepad2, Package,
} from 'lucide-react'
import { useCustoDeVida } from '../hooks/useCustoDeVida'
import { formatCurrency, partesHojeBrasil } from '../lib/utils'
import CardDiagnosticoFinanceiro from '../components/CardDiagnosticoFinanceiro'

const { ano: anoAtual, mes: mesAtual } = partesHojeBrasil()

// Ícones padronizados (lucide) por categoria do custo de vida, no lugar de emojis.
const ICONE_CATEGORIA = {
  moradia: Home, condominio: Building2, utilidades: Lightbulb, alimentacao: UtensilsCrossed,
  transporte: Car, saude: HeartPulse, internet: Smartphone, assinaturas: Tv, educacao: GraduationCap,
  seguros: ShieldCheck, dividas: CreditCard, lazer: Gamepad2, outros: Package,
}
function IconeCategoria({ id, size = 20 }) {
  const Icone = ICONE_CATEGORIA[id] || Package
  return <Icone size={size} className="text-marca" aria-hidden="true" />
}

// Cores para o gráfico de pizza
const CORES_CATEGORIAS = [
  '#6366f1', // índigo
  '#ec4899', // pink
  '#f59e0b', // amber
  '#10b981', // emerald
  '#3b82f6', // blue
  '#8b5cf6', // violet
]

// ──────────────────────────────────────────────────────────────
// Componente: Card de Categoria
// ──────────────────────────────────────────────────────────────
function CardCategoria({ categoria, onClick }) {
  if (categoria.total === 0) return null

  return (
    <button
      type="button"
      onClick={onClick}
      className="card text-left hover:ring-2 hover:ring-marca/30 transition-all"
    >
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-marca-100 flex items-center justify-center flex-shrink-0">
          <IconeCategoria id={categoria.id} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900 truncate">
            {categoria.nome}
          </p>
          <p className="text-xs text-gray-500 mt-0.5">
            {categoria.itens.length} {categoria.itens.length === 1 ? 'item' : 'itens'}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-lg font-bold text-gray-900">
          {formatCurrency(categoria.total)}
        </span>
        <span className="text-xs font-medium text-marca">
          {categoria.percentual}%
        </span>
      </div>
      {/* Barra de percentual */}
      <div className="w-full bg-gray-100 rounded-full h-1.5 mt-2">
        <div 
          className="h-1.5 rounded-full bg-marca transition-all" 
          style={{ width: `${categoria.percentual}%` }}
        />
      </div>
    </button>
  )
}

// ──────────────────────────────────────────────────────────────
// Componente: Modal de Detalhes da Categoria
// ──────────────────────────────────────────────────────────────
function ModalDetalhesCategoria({ categoria, onFechar }) {
  if (!categoria) return null

  return (
    <div 
      className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4"
      onClick={onFechar}
    >
      <div 
        className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[80vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-center gap-3 mb-2">
            <IconeCategoria id={categoria.id} size={26} />
            <h2 className="text-xl font-bold text-gray-900">{categoria.nome}</h2>
          </div>
          <div className="flex items-center justify-between gap-3 mt-3">
            <span className="text-2xl font-bold text-marca">
              {formatCurrency(categoria.total)}
            </span>
            <span className="text-sm text-gray-500">
              {categoria.itens.length} {categoria.itens.length === 1 ? 'lançamento' : 'lançamentos'}
            </span>
          </div>
        </div>

        {/* Lista de itens */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="space-y-3">
            {categoria.itens.map((item, idx) => (
              <div key={`${item.id}-${idx}`} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900">
                      {item.descricao}
                    </p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-gray-500">
                      <span className="flex items-center gap-1">
                        <Calendar size={11} />
                        {new Date(item.data + 'T12:00:00').toLocaleDateString('pt-BR')}
                      </span>
                      {item.tipo === 'cartao' && (
                        <>
                          <span>•</span>
                          <span>{item.cartao}</span>
                          {item.totalParcelas > 1 && (
                            <>
                              <span>•</span>
                              <span className="text-marca font-medium">
                                {item.parcela}/{item.totalParcelas}
                              </span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      {item.categoriaOriginal}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-gray-900 flex-shrink-0">
                    {formatCurrency(item.valor)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-gray-100">
          <button
            type="button"
            onClick={onFechar}
            className="btn-secondary w-full"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────
// Componente Principal: Custo de Vida
// ──────────────────────────────────────────────────────────────
export default function CustoDeVida() {
  const [anoSelecionado, setAnoSelecionado] = useState(anoAtual)
  const [mesSelecionado, setMesSelecionado] = useState(mesAtual)
  const [categoriaAberta, setCategoriaAberta] = useState(null)
  const [periodoComparacao, setPeriodoComparacao] = useState(3) // 3, 6 ou 12 meses

  // Links antigos (/saude-financeira) chegam com #diagnostico: abre e rola até o card.
  const { hash } = useLocation()
  const abrirDiagnostico = hash === '#diagnostico'
  useEffect(() => {
    if (!abrirDiagnostico) return
    const t = setTimeout(() => document.getElementById('diagnostico')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
    return () => clearTimeout(t)
  }, [abrirDiagnostico])

  const {
    custoMesAtual,
    porCategoria,
    historicoMeses,
    carregando,
    erro,
    calcularMediaPeriodo,
    temDados
  } = useCustoDeVida(anoSelecionado, mesSelecionado)

  // Navegação de mês
  function mesAnterior() {
    if (mesSelecionado === 1) {
      setMesSelecionado(12)
      setAnoSelecionado(prev => prev - 1)
    } else {
      setMesSelecionado(prev => prev - 1)
    }
  }

  function proximoMes() {
    if (mesSelecionado === 12) {
      setMesSelecionado(1)
      setAnoSelecionado(prev => prev + 1)
    } else {
      setMesSelecionado(prev => prev + 1)
    }
  }

  // Comparação com média histórica
  const mediaHistorica = calcularMediaPeriodo(periodoComparacao)
  const diferencaMedia = mediaHistorica 
    ? custoMesAtual?.total - mediaHistorica.media 
    : null
  const percentualDiferenca = mediaHistorica && mediaHistorica.media > 0
    ? ((diferencaMedia / mediaHistorica.media) * 100).toFixed(1)
    : null

  // Dados para o gráfico de pizza
  const dadosPizza = porCategoria
    .filter(cat => cat.total > 0)
    .map(cat => ({
      name: cat.nome,
      value: cat.total,
      percentual: cat.percentual
    }))

  // Dados para o gráfico de linha (histórico)
  const dadosLinha = historicoMeses.map(h => ({
    mes: h.label,
    valor: h.total,
    temDados: h.temDados
  }))

  const nomeMes = new Date(anoSelecionado, mesSelecionado - 1)
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

  const ehMesAtual = anoSelecionado === anoAtual && mesSelecionado === mesAtual

  return (
    <div className="space-y-4 pb-20">
      {/* Header (o "Voltar" fica no Layout; sem botão duplicado aqui) */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Custo de Vida</h1>
        <p className="text-sm text-gray-500 mt-1">
          Quanto custa a sua vida por mês, com tudo o que você já cadastrou
        </p>
      </div>

      {/* Diagnóstico financeiro (antiga tela Saúde financeira), sempre do mês atual */}
      <CardDiagnosticoFinanceiro abertoInicial={abrirDiagnostico} />

      {/* Navegação de mês */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={mesAnterior}
          className="btn-secondary p-2"
          aria-label="Mês anterior"
        >
          <ChevronLeft size={20} />
        </button>
        
        <div className="text-center">
          <p className="text-lg font-bold text-gray-900 capitalize">{nomeMes}</p>
          {ehMesAtual && (
            <span className="text-xs text-marca font-medium">Mês atual</span>
          )}
        </div>

        <button
          type="button"
          onClick={proximoMes}
          className="btn-secondary p-2"
          aria-label="Próximo mês"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Falha ao carregar alguma fonte: avisa em vez de mostrar valores incompletos sem explicação */}
      {erro && !carregando && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-500/10 text-red-600 p-3 text-sm">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          <span>Não foi possível carregar todos os seus dados. Os valores abaixo podem estar incompletos. {erro}</span>
        </div>
      )}

      {/* Loading */}
      {carregando && (
        <div className="flex items-center justify-center py-12">
          <Loader2 size={32} className="animate-spin text-marca" />
        </div>
      )}

      {/* Sem dados */}
      {!carregando && !temDados && (
        <div className="card text-center py-12">
          <AlertCircle size={48} className="text-gray-200 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            Dados insuficientes
          </h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto">
            Não há despesas ou compras registradas para este mês. 
            Comece a lançar suas despesas para acompanhar seu custo de vida.
          </p>
          <Link to="/despesas" className="btn-primary mt-4 inline-flex items-center gap-2">
            Registrar despesa
          </Link>
        </div>
      )}

      {/* Conteúdo principal */}
      {!carregando && temDados && (
        <>
          {/* Card resumo principal */}
          <div className="card bg-gradient-to-br from-marca to-marca-hover text-white">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-sm opacity-90">Custo de vida total</p>
                <p className="text-3xl font-bold mt-1">
                  {formatCurrency(custoMesAtual.total)}
                </p>
              </div>
              <div className="w-14 h-14 rounded-full bg-white/20 flex items-center justify-center">
                <BarChart2 size={28} />
              </div>
            </div>

            {/* Comparação com média histórica */}
            {mediaHistorica && mediaHistorica.mesesComDados >= 2 && (
              <div className="flex items-center gap-2 pt-4 border-t border-white/20">
                <div className="flex items-center gap-1.5">
                  {diferencaMedia > 0 ? (
                    <TrendingUp size={16} className="text-red-200" />
                  ) : diferencaMedia < 0 ? (
                    <TrendingDown size={16} className="text-emerald-200" />
                  ) : null}
                  <span className="text-sm opacity-90">
                    {diferencaMedia > 0 ? '+' : ''}
                    {formatCurrency(Math.abs(diferencaMedia))}
                  </span>
                  <span className="text-xs opacity-75">
                    ({percentualDiferenca}%)
                  </span>
                </div>
                <span className="text-xs opacity-75">
                  vs média de {periodoComparacao} meses
                </span>
              </div>
            )}
          </div>

          {/* Indicadores do mês (mesma competência de Home e projeção) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { rotulo: 'Essenciais', valor: custoMesAtual.essenciais },
              { rotulo: 'Não essenciais', valor: custoMesAtual.naoEssenciais },
              { rotulo: 'Já pago', valor: custoMesAtual.pago },
              { rotulo: 'Falta pagar', valor: custoMesAtual.pendente },
              { rotulo: 'Renda do mês', valor: custoMesAtual.renda },
              {
                rotulo: 'Sobra depois das despesas',
                valor: custoMesAtual.saldoAposCusto,
                negativo: custoMesAtual.saldoAposCusto < 0
              },
              {
                rotulo: 'Parte da renda já comprometida',
                texto: custoMesAtual.percentualRenda == null
                  ? '—'
                  : `${custoMesAtual.percentualRenda.toLocaleString('pt-BR')}%`,
                negativo: custoMesAtual.percentualRenda > 100
              },
            ].map(i => (
              <div key={i.rotulo} className="card !p-3 min-w-0">
                <p className="text-xs text-gray-500">{i.rotulo}</p>
                <p className={`text-base font-bold mt-1 break-words ${i.negativo ? 'text-red-600' : 'text-gray-900'}`}>
                  {i.texto ?? formatCurrency(i.valor)}
                </p>
              </div>
            ))}
          </div>

          {/* Seletor de período de comparação */}
          {mediaHistorica && (
            <div className="flex gap-2">
              {[3, 6, 12].map(meses => (
                <button
                  key={meses}
                  type="button"
                  onClick={() => setPeriodoComparacao(meses)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    periodoComparacao === meses
                      ? 'bg-marca text-white'
                      : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Últimos {meses} meses
                </button>
              ))}
            </div>
          )}

          {/* Grid de categorias */}
          <div>
            <h2 className="text-base font-semibold text-gray-900 mb-3">
              Por categoria
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {porCategoria
                .filter(cat => cat.total > 0)
                .map(cat => (
                  <CardCategoria
                    key={cat.id}
                    categoria={cat}
                    onClick={() => setCategoriaAberta(cat)}
                  />
                ))}
            </div>
          </div>

          {/* Distribuição por categoria: números e percentuais (sem gráficos) */}
          {dadosPizza.length > 0 && (
            <div className="card">
              <h3 className="text-base font-semibold text-gray-900 mb-3">Distribuição por categoria</h3>
              <ul className="divide-y divide-gray-100">
                {dadosPizza.map(item => (
                  <li key={item.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-gray-700">{item.name}</span>
                    <span className="shrink-0 text-right"><strong className="tabular-nums text-gray-900">{formatCurrency(item.value)}</strong><span className="ml-2 text-xs text-gray-500 tabular-nums">{item.percentual}%</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Evolução: valor de cada mês e variação em relação ao mês anterior */}
          {dadosLinha.length > 0 && (
            <div className="card">
              <h3 className="text-base font-semibold text-gray-900 mb-3">Evolução (últimos 12 meses)</h3>
              <ul className="divide-y divide-gray-100">
                {dadosLinha.map((item, i) => {
                  const anterior = i > 0 ? Number(dadosLinha[i - 1].valor) || 0 : null
                  const variacao = anterior ? Math.round(((Number(item.valor) - anterior) / anterior) * 1000) / 10 : null
                  return (
                    <li key={`${item.mes}-${i}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="text-gray-700 capitalize">{item.mes}</span>
                      <span className="shrink-0 text-right"><strong className="tabular-nums text-gray-900">{formatCurrency(item.valor)}</strong>
                        {variacao != null && <span className={`ml-2 text-xs tabular-nums ${variacao > 0 ? 'text-rose-600' : variacao < 0 ? 'text-emerald-600' : 'text-gray-500'}`}>{variacao > 0 ? '+' : ''}{variacao.toLocaleString('pt-BR')}%</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {/* Aviso sobre dados reais */}
          <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl p-3">
            <Info size={16} className="text-blue-600 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-blue-700">
              O custo de vida usa <strong>apenas dados reais</strong> já cadastrados: despesas
              (inclusive recorrentes), faturas e parcelas de cartão, financiamentos e empréstimos.
              Pagamentos de fatura, transferências e aportes não contam como despesa. Meses futuros
              mostram compromissos já cadastrados.
            </p>
          </div>
        </>
      )}

      {/* Modal de detalhes da categoria */}
      {categoriaAberta && (
        <ModalDetalhesCategoria
          categoria={categoriaAberta}
          onFechar={() => setCategoriaAberta(null)}
        />
      )}
    </div>
  )
}

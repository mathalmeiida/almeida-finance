import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Shield, Target, Info, Loader2 } from 'lucide-react'
import { useProjecao } from '../hooks/useProjecao'
import { useCustoDeVida } from '../hooks/useCustoDeVida'
import { useMetas } from '../hooks/useMetas'
import { useAuth } from '../contexts/AuthContext'
import { formatCurrency } from '../lib/utils'
import { situacaoReserva } from '../lib/regrasFinanceiras'
import { useRolarParaAncora } from '../hooks/useRolarParaAncora'

export default function ReservaEmergenciaPage() {
  const { metas } = useMetas()
  return <ReservaEmergencia metas={metas} />
}

// Conteúdo da reserva de emergência. `embutido`: seção da página Metas (sem
// cabeçalho próprio); `onCriarMeta` abre o formulário de meta da própria página.
// A reserva protegida do "Quanto posso gastar hoje" é calculada na Home e não muda aqui.
export function ReservaEmergencia({ metas = [], embutido = false, onCriarMeta }) {
  const { perfil } = useAuth()
  const { resumoMes, carregando: carregandoProjecao } = useProjecao()
  const { custoMesAtual, carregando: carregandoCusto } = useCustoDeVida()
  useRolarParaAncora('reserva-emergencia', embutido && !carregandoProjecao && !carregandoCusto)

  if (carregandoProjecao || carregandoCusto) {
    return (
      <div className={`flex items-center justify-center ${embutido ? 'py-8' : 'min-h-[60vh]'}`}>
        <Loader2 size={32} className="animate-spin text-marca" />
      </div>
    )
  }

  // Mesmas fontes das outras telas (antes cada valor lia um campo inexistente
  // e a página sempre dizia "Sem reserva de emergência"):
  //  - custo de vida do mês: tela Custo de Vida (e Saúde Financeira);
  //  - reserva guardada: o valor informado na Home (perfis.reserva_atual);
  //  - sobra do mês: receita do mês − compromissos (mesma da Home).
  const situacao = situacaoReserva({
    reservaAtual: perfil?.reserva_atual,
    custoMensal: custoMesAtual?.total,
    sobraMensal: resumoMes.sobraPrevista,
  })
  const {
    reservaAtual, custoMensal: custoVidaMensal, sobraMensal, mesesCobertos,
    metaMinima: metaReservaMinima, metaIdeal: metaReservaIdeal, percentualIdeal: pctProgresso,
    faltaMinimo: faltaParaMinimo, faltaIdeal: faltaParaIdeal, mesesParaMinimo, mesesParaIdeal,
  } = situacao

  // Meta de reserva já criada e ainda não atingida (colunas reais da tabela metas).
  const metaReservaExistente = metas.find(m => {
    const nome = (m.nome || '').toLowerCase()
    const ehReserva = nome.includes('reserva') || nome.includes('emergência') || nome.includes('emergencia')
    return ehReserva && (Number(m.valor_atual) || 0) < (Number(m.valor_desejado) || 0)
  })

  // ═══════════════════════════════════════════════════════
  // 8. STATUS E RECOMENDAÇÕES
  // ═══════════════════════════════════════════════════════
  let status, cor, icone, mensagem, recomendacoes

  if (!(custoVidaMensal > 0)) {
    // Sem custo de vida não há como medir quantos meses a reserva cobre.
    status = 'sem_dados'
    cor = '#6b7280'
    icone = 'ℹ️'
    mensagem = 'Cadastre suas despesas'
    recomendacoes = [
      'Para saber quantos meses sua reserva cobre, cadastre suas despesas do mês',
      reservaAtual > 0 ? `Você já tem ${formatCurrency(reservaAtual)} guardados` : 'Depois, informe na Home quanto já tem guardado',
    ]
  } else if (mesesCobertos >= 6) {
    status = 'excelente'
    cor = '#10b981'
    icone = '✅'
    mensagem = 'Reserva excelente!'
    recomendacoes = [
      'Sua reserva está no nível ideal',
      'Continue mantendo este valor de segurança',
      'Considere investir o excedente em ativos de maior retorno'
    ]
  } else if (mesesCobertos >= 3) {
    status = 'bom'
    cor = '#3b82f6'
    icone = '👍'
    mensagem = 'Reserva adequada'
    recomendacoes = [
      `Você está a ${formatCurrency(faltaParaIdeal)} da meta ideal (6 meses)`,
      sobraMensal > 0 && mesesParaIdeal
        ? `Continue guardando: faltam aproximadamente ${mesesParaIdeal} meses`
        : 'Busque aumentar sua capacidade de economizar',
      'Mantenha este valor em investimentos líquidos e seguros'
    ].filter(Boolean)
  } else if (mesesCobertos >= 1) {
    status = 'atencao'
    cor = '#f59e0b'
    icone = '⚠️'
    mensagem = 'Reserva insuficiente'
    recomendacoes = [
      `Priorize construir reserva de 3-6 meses (falta ${formatCurrency(faltaParaMinimo)})`,
      sobraMensal > 0 && mesesParaMinimo
        ? `Guardando ${formatCurrency(sobraMensal)}/mês, levará ${mesesParaMinimo} meses`
        : 'Revise seus gastos para aumentar a capacidade de economizar',
      'Evite fazer novas dívidas ou grandes compras'
    ].filter(Boolean)
  } else if (reservaAtual > 0) {
    status = 'critico'
    cor = '#ef4444'
    icone = '🚨'
    mensagem = 'Reserva crítica'
    recomendacoes = [
      'Sua reserva ainda não cobre 1 mês de despesas',
      'Guardar um pouco todo mês já faz diferença',
      sobraMensal > 0
        ? `Comece guardando ${formatCurrency(sobraMensal)}/mês`
        : 'Corte gastos não essenciais para liberar recursos'
    ].filter(Boolean)
  } else {
    status = 'critico'
    cor = '#ef4444'
    icone = '❌'
    mensagem = 'Sem reserva de emergência'
    recomendacoes = [
      'Você ainda não tem dinheiro guardado para imprevistos',
      'Informe na Home quanto já tem guardado, ou comece a guardar um pouco por mês',
      'Meta inicial: 1 mês de despesas (' + formatCurrency(custoVidaMensal) + ')'
    ]
  }

  const conteudo = (
    <>
      {/* Header */}
      {embutido ? (
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Reserva de emergência</h2>
          <p className="text-sm text-gray-500 mt-1">Proteja-se contra imprevistos</p>
        </div>
      ) : (
      <div className="flex items-center gap-3">
        <Link to="/" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reserva de Emergência</h1>
          <p className="text-sm text-gray-500 mt-1">Proteja-se contra imprevistos</p>
        </div>
      </div>
      )}

      {/* Card status */}
      <div
        className="card text-center"
        style={{
          background: `linear-gradient(135deg, ${cor}15 0%, ${cor}05 100%)`,
          borderColor: `${cor}40`
        }}
      >
        <div className="text-6xl mb-4">{icone}</div>
        <h2 className="text-2xl font-bold mb-2" style={{ color: cor }}>
          {mensagem}
        </h2>
        <p className="text-sm text-gray-600 mb-4">
          Você tem {mesesCobertos.toFixed(1)} mês(es) de reserva
        </p>
        <div className="max-w-xs mx-auto">
          <div className="w-full h-3 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full transition-all duration-500"
              style={{
                width: `${Math.min(100, pctProgresso)}%`,
                backgroundColor: cor
              }}
            />
          </div>
          <p className="text-xs text-gray-500 mt-2">
            {Math.round(pctProgresso)}% da meta ideal (6 meses)
          </p>
        </div>
      </div>

      {/* Métricas */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Sua situação</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Reserva atual</p>
            <p className="text-lg font-bold text-gray-900">{formatCurrency(reservaAtual)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Custo de vida/mês</p>
            <p className="text-lg font-bold text-gray-900">{formatCurrency(custoVidaMensal)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Meses cobertos</p>
            <p className="text-lg font-bold text-gray-900">{mesesCobertos.toFixed(1)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Meta mínima (3 meses)</p>
            <p className="text-sm font-bold text-amber-600">{formatCurrency(metaReservaMinima)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Meta ideal (6 meses)</p>
            <p className="text-sm font-bold text-green-600">{formatCurrency(metaReservaIdeal)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Sobra mensal</p>
            <p className={`text-sm font-bold ${sobraMensal > 0 ? 'text-green-600' : 'text-red-600'}`}>
              {formatCurrency(sobraMensal)}
            </p>
          </div>
        </div>
      </div>

      {/* Recomendações */}
      <div className="card bg-blue-50 border-blue-200">
        <div className="flex items-start gap-3">
          <Shield size={20} className="text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-blue-900 mb-3">Plano de ação</h3>
            <ul className="space-y-2">
              {recomendacoes.map((rec, i) => (
                <li key={i} className="text-sm text-blue-700 flex items-start gap-2">
                  <span className="text-blue-500 flex-shrink-0">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Meta existente */}
      {metaReservaExistente && (
        <div className="card bg-green-50 border-green-200">
          <div className="flex items-start gap-3">
            <Target size={20} className="text-green-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-green-900 mb-1">
                Meta ativa: {metaReservaExistente.nome}
              </h3>
              <p className="text-sm text-green-700 mb-3">
                Progresso: {formatCurrency(Number(metaReservaExistente.valor_atual) || 0)} de{' '}
                {formatCurrency(Number(metaReservaExistente.valor_desejado) || 0)}
              </p>
              {!embutido && (
                <Link to="/metas" className="text-xs font-medium text-green-600 hover:underline">
                  Ver meta →
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Criar meta (se não existir) */}
      {!metaReservaExistente && faltaParaMinimo > 0 && (
        <div className="card bg-amber-50 border-amber-200">
          <div className="flex items-start gap-3">
            <Target size={20} className="text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-amber-900 mb-2">Sugestão: Crie uma meta</h3>
              <p className="text-sm text-amber-700 mb-3">
                Meta sugerida: {formatCurrency(metaReservaMinima)} em{' '}
                {mesesParaMinimo ? `${mesesParaMinimo} meses` : 'prazo flexível'}
              </p>
              {onCriarMeta ? (
                <button type="button" onClick={onCriarMeta} className="btn-primary text-sm">
                  Criar meta de reserva
                </button>
              ) : (
                <Link to="/metas" className="btn-primary text-sm">
                  Criar meta de reserva
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Disclaimer */}
      <div className="card bg-gray-50 border-gray-200">
        <div className="flex items-start gap-2">
          <Info size={16} className="text-gray-500 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-gray-600 leading-relaxed">
            A reserva de emergência deve cobrir de 3 a 6 meses de despesas essenciais. Mantenha esse
            valor em investimentos líquidos e de baixo risco (poupança, CDB, Tesouro Selic).
          </p>
        </div>
      </div>
    </>
  )

  return embutido
    ? <section id="reserva-emergencia" className="space-y-6 scroll-mt-20" aria-label="Reserva de emergência">{conteudo}</section>
    : <div className="space-y-6">{conteudo}</div>
}

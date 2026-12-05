import React, { useEffect } from 'react'
import { Sparkles } from 'lucide-react'
import { usePeriodoExperimental } from '../hooks/usePeriodoExperimental'

const dataBR = iso => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—')

// Aviso compacto do acesso completo de lançamento (Home) ou detalhado
// (Configurações). Os dias vêm do servidor; nada depende do relógio do aparelho.
export default function AvisoPeriodoExperimental({ detalhado = false }) {
  const t = usePeriodoExperimental()

  // Lembrete de 7, 3 e 1 dia: registrado no servidor para não repetir.
  useEffect(() => { if (t.avisoPendente) t.registrarAviso() }, [t.avisoPendente]) // eslint-disable-line react-hooks/exhaustive-deps

  if (detalhado) {
    if (!t.status?.status) return null
    const rotulo = { ativo: 'Em período experimental', expirado: 'Período experimental encerrado', encerrado: 'Período experimental encerrado', convertido: 'Plano ativo' }[t.status.status]
    return (
      <div className="space-y-1 text-sm" data-testid="plano-periodo-experimental">
        <p className="font-medium text-gray-900">{rotulo}</p>
        <p className="text-gray-500">Início: {dataBR(t.status.inicio)} · Vencimento: {dataBR(t.status.fim)}</p>
        {t.ativo && <p className="text-gray-500">{t.diasRestantes} dia(s) restante(s) de acesso completo ao Individual, Família e Empresas. Sem cobrança automática.</p>}
        {!t.ativo && t.status.status !== 'convertido' && <p className="text-gray-500">Seus dados continuam guardados. Recursos pagos voltam ao contratar um plano.</p>}
      </div>
    )
  }

  if (!t.ativo) return null
  const destaque = t.marco != null
  return (
    <div className="flex items-start gap-3 rounded-2xl border px-3.5 py-2.5 af-aviso-teste" data-testid="aviso-periodo-experimental" role="status">
      <Sparkles size={18} className="mt-0.5 shrink-0 af-aviso-teste-icone" aria-hidden="true" />
      <div className="min-w-0 text-sm leading-5">
        <p className="font-semibold text-gray-900">Você tem acesso completo ao Almeida Finance.</p>
        <p className="text-gray-500">Experimente gratuitamente Almeida Individual, Família e Empresas durante 30 dias.</p>
        <p className={`mt-0.5 text-xs ${destaque ? 'font-semibold af-aviso-teste-icone' : 'text-gray-400'}`}>
          {t.diasRestantes === 1 ? 'Último dia de acesso completo' : `${t.diasRestantes} dias restantes`}
        </p>
      </div>
    </div>
  )
}

import React, { useMemo } from 'react'
import { ArrowLeft, CalendarPlus, CalendarDays, ShieldCheck, ShieldOff, Video, UserRound } from 'lucide-react'
import { useAgendamentos } from '../../hooks/useAgendamentos'
import { formatarDataCurta, formatarHora, STATUS_AGENDAMENTO, separarAgendamentos } from '../../lib/consultoria'
import { planoEfetivo, progressoConfiguracao } from '../../lib/adminUsuarios'
import FichaCliente from './FichaCliente'
import { AbaPlanos } from './AdminAgenda'

// Perfil individual do cliente na Central Administrativa. Dados cadastrais,
// consultoria, agendamentos e planos ficam sempre visíveis ao consultor; a
// parte financeira (FichaCliente) só carrega com autorização válida do
// cliente, verificada novamente no banco (af_pro_ficha_cliente).
const dataBR = iso => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—')
const ROTULO_INTERESSE = { novo: 'Novo interessado', contatado: 'Contatado', agendado: 'Agendado', concluido: 'Concluído', cancelado: 'Cancelado' }

function Linha({ rotulo, valor }) {
  return <div className="flex justify-between gap-4 py-1.5 text-sm"><span className="text-gray-500">{rotulo}</span><span className="text-right text-gray-900">{valor}</span></div>
}

export default function PerfilCliente({ cliente, acesso, interesses = [], voltar, visualizar, agendar, solicitarAcesso, abrirAgenda }) {
  const ag = useAgendamentos({ todos: true })
  const autorizado = acesso?.status === 'autorizado'
  const doCliente = useMemo(() => (ag.agendamentos || []).filter(a => a.cliente_id === cliente.id), [ag.agendamentos, cliente.id])
  const { ativos, historico } = separarAgendamentos(doCliente)
  const interesse = interesses[0] || null

  return (
    <div className="space-y-4" data-testid="perfil-cliente">
      <div className="flex flex-wrap gap-2">
        {voltar && <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={voltar}><ArrowLeft size={17} /> Voltar</button>}
        <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={agendar}><CalendarPlus size={16} /> Agendar atendimento</button>
        <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={abrirAgenda}><CalendarDays size={16} /> Agenda, reagendar e videochamada</button>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="card xl:col-span-1">
          <div className="flex items-center gap-3 mb-3">
            <span className="af-admin-avatar"><UserRound size={18} /></span>
            <div className="min-w-0"><h2 className="font-bold text-gray-900 truncate">{cliente.nome || 'Cliente'}</h2><p className="text-xs text-gray-500 break-all">{cliente.email}</p></div>
          </div>
          <Linha rotulo="Cadastro" valor={dataBR(cliente.criado_em)} />
          <Linha rotulo="Último acesso" valor={dataBR(cliente.ultimo_acesso)} />
          <Linha rotulo="Plano" valor={planoEfetivo(cliente)} />
          <Linha rotulo="Configuração financeira" valor={progressoConfiguracao(cliente) == null ? '—' : `${progressoConfiguracao(cliente)}%`} />
          <Linha rotulo="Conta" valor={cliente.ativo === false ? 'Desativada' : 'Ativa'} />
        </section>

        <section className="card">
          <h2 className="font-bold text-gray-900 mb-2">Consultoria</h2>
          <Linha rotulo="Status" valor={interesse ? ROTULO_INTERESSE[interesse.status] || interesse.status : 'Sem solicitação'} />
          <Linha rotulo="Solicitação" valor={dataBR(interesse?.criado_em)} />
          <Linha rotulo="Último contato" valor={dataBR(interesse?.ultimo_contato_em)} />
          <Linha rotulo="Próximo contato" valor={interesse?.proximo_contato ? formatarDataCurta(interesse.proximo_contato) : '—'} />
          <Linha rotulo="Atendimentos realizados" valor={historico.filter(a => a.status === 'concluido').length} />
        </section>

        <section className="card">
          <h2 className="font-bold text-gray-900 mb-2">Permissão de acesso financeiro</h2>
          {autorizado
            ? <p className="flex items-center gap-2 text-sm text-emerald-700"><ShieldCheck size={16} /> Autorizado pelo cliente (somente leitura).</p>
            : <p className="flex items-center gap-2 text-sm text-gray-600"><ShieldOff size={16} /> {acesso?.status === 'pendente' ? 'Solicitação aguardando o cliente.' : 'Sem autorização. As finanças não são exibidas.'}</p>}
          {!autorizado && <button type="button" className="btn-secondary mt-3" onClick={solicitarAcesso}>{acesso?.status === 'pendente' ? 'Cancelar solicitação' : 'Solicitar autorização ao cliente'}</button>}
        </section>
      </div>

      <section className="card">
        <h2 className="font-bold text-gray-900 mb-3">Agendamentos</h2>
        {ag.carregando ? <p className="text-sm text-gray-500">Carregando…</p> : !doCliente.length ? <p className="text-sm text-gray-500">Nenhum agendamento.</p> : (
          <ul className="divide-y divide-gray-100">
            {[...ativos, ...historico].slice(0, 12).map(a => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="w-28 shrink-0 font-medium text-gray-900">{formatarDataCurta(a.data)} {formatarHora(a.horario)}</span>
                <span className="flex-1 text-gray-600">{STATUS_AGENDAMENTO[a.status]?.label || a.status}{a.resumo_cliente ? ` · ${a.resumo_cliente.slice(0, 80)}` : ''}</span>
                {ativos.includes(a) && a.sala_video_url && <button type="button" onClick={abrirAgenda} className="inline-flex items-center gap-1 text-xs font-semibold text-marca"><Video size={14} /> Sala</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="font-bold text-gray-900 mb-3">Plano financeiro, objetivos e próxima revisão</h2>
        <AbaPlanos clienteId={cliente.id} />
      </section>

      <section>
        <h2 className="font-bold text-gray-900 mb-3 px-1">Finanças e anotações privadas</h2>
        {autorizado
          ? <FichaCliente cliente={cliente} voltar={null} visualizar={visualizar} />
          : <p className="card text-sm text-gray-600">Disponível somente com autorização válida do cliente. As anotações privadas também ficam protegidas por essa autorização no banco.</p>}
      </section>
    </div>
  )
}

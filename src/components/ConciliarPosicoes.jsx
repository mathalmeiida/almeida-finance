import React, { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Landmark, Loader2, RotateCcw } from 'lucide-react'
import { useInvestimentos } from '../hooks/useInvestimentos'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { formatCurrency } from '../lib/utils'
import { planejarConciliacao, validarLinha, investimentosRepetidos, montarAlteracoes } from '../lib/conciliacaoPosicoes'
import InputMoeda from './InputMoeda'

// Conferência de uma posição consolidada / carteira lida de PDF.
// Atualiza apenas o valor atual dos investimentos escolhidos (ou cadastra
// novos). Não cria movimentações, receitas nem altera o saldo disponível.
export default function ConciliarPosicoes({ leitura, investimentos = [], somenteLeitura, onConcluir, onCancelar }) {
  const { usuario } = useAuth()
  const { atualizar, criar, remover, recarregar, investimentos: investimentosAtuais = [] } = useInvestimentos()
  const [linhas, setLinhas] = useState(() => planejarConciliacao(leitura.posicoes, investimentos))
  const [gravando, setGravando] = useState(false)
  const [erro, setErro] = useState('')
  const [resultado, setResultado] = useState(null)

  const repetidos = useMemo(() => investimentosRepetidos(linhas), [linhas])
  const erros = linhas.map(l => validarLinha(l, investimentos))
  const selecionadas = linhas.filter(l => l.incluir && l.acao !== 'ignorar')
  const podeConfirmar = selecionadas.length > 0 && !erros.some(Boolean) && !repetidos.length && !somenteLeitura

  const alterar = (chave, campos) => setLinhas(ls => ls.map(l => (l.chave === chave ? { ...l, ...campos } : l)))

  async function confirmar() {
    if (!podeConfirmar || gravando) return
    if (!window.confirm(`Atualizar ${selecionadas.length} investimento(s) com os valores desta posição? Nenhuma movimentação será criada.`)) return
    setGravando(true)
    setErro('')
    const { atualizar: ups, criar: novos } = montarAlteracoes(linhas, { instituicao: leitura.instituicao })
    const desfazer = []
    const falhas = []
    for (const u of ups) {
      const antes = investimentos.find(i => i.id === u.id)
      try {
        await atualizar(u.id, u.dados)
        desfazer.push({ tipo: 'atualizado', id: u.id, nome: antes?.nome, anterior: Number(antes?.valor_atual) || 0, novo: u.dados.valor_atual })
      } catch (e) { falhas.push(`${antes?.nome || 'Investimento'}: ${e?.message || 'falha ao atualizar'}`) }
    }
    for (const dados of novos) {
      try {
        const criado = await criar(dados)
        desfazer.push({ tipo: 'criado', id: criado.id, nome: criado.nome, novo: dados.valor_atual })
      } catch (e) { falhas.push(`${dados.nome}: ${e?.message || 'falha ao cadastrar'}`) }
    }
    const historicoId = desfazer.length ? await registrarHistorico(desfazer) : null
    setResultado({ desfazer, falhas, historicoId })
    setGravando(false)
  }

  // Histórico persistente (importacoes + af_importacao_posicoes, migration
  // 202612090001). Sem a migration, a importação segue sem histórico.
  async function registrarHistorico(itens) {
    if (!usuario?.id) return null
    try {
      const { data: imp, error } = await supabase.from('importacoes').insert([{
        usuario_id: usuario.id, contexto: 'investimentos', formato: 'pdf',
        origem: `Posição consolidada${leitura.instituicao ? ` · ${leitura.instituicao}` : ''}`.slice(0, 120),
        qtd_lidas: leitura.posicoes.length, qtd_importadas: itens.length, qtd_ignoradas: leitura.posicoes.length - itens.length,
        status: itens.length < leitura.posicoes.length ? 'parcial' : 'concluida',
      }]).select('id').single()
      if (error) return null
      const { error: e2 } = await supabase.from('af_importacao_posicoes').insert(itens.map(d => ({
        importacao_id: imp.id, usuario_id: usuario.id, investimento_id: d.id,
        acao: d.tipo, valor_anterior: d.tipo === 'atualizado' ? d.anterior : null, valor_novo: d.novo,
      })))
      if (e2) { await supabase.from('importacoes').delete().eq('id', imp.id); return null }
      return imp.id
    } catch { return null }
  }

  // Reversão segura: só restaura o valor se ele ainda for o importado e só
  // remove investimentos criados agora (sem movimentações posteriores).
  // Com histórico, a regra roda no banco (af_importacao_posicoes_desfazer).
  async function desfazerTudo() {
    if (!resultado || gravando) return
    if (!window.confirm('Desfazer esta atualização de investimentos?')) return
    setGravando(true)
    const pendentes = []
    if (resultado.historicoId) {
      const { data, error } = await supabase.rpc('af_importacao_posicoes_desfazer', { p_importacao: resultado.historicoId })
      if (error) pendentes.push(error.message || 'Não foi possível desfazer.')
      else (data?.conflitos || []).forEach(c => pendentes.push(`${c.nome || 'Investimento'}: ${c.motivo}`))
      await recarregar?.().catch(() => {})
    } else {
      for (const d of resultado.desfazer) {
        const atualAgora = investimentosAtuais.find(i => i.id === d.id)
        if (atualAgora && Number(atualAgora.valor_atual) !== Number(d.novo)) { pendentes.push(`${d.nome}: valor alterado depois da importação`); continue }
        try {
          if (d.tipo === 'atualizado') await atualizar(d.id, { valor_atual: d.anterior })
          else await remover(d.id)
        } catch (e) { pendentes.push(`${d.nome}: ${e?.message || 'não foi possível desfazer'}`) }
      }
    }
    setGravando(false)
    setResultado({ desfazer: [], falhas: pendentes, desfeito: true })
  }

  if (resultado) {
    return (
      <section className="card space-y-3" data-testid="posicoes-resultado">
        <div className="flex items-center gap-2">
          <CheckCircle2 size={20} className="text-emerald-600" />
          <h3 className="font-semibold text-gray-900">{resultado.desfeito ? 'Atualização desfeita' : 'Carteira atualizada'}</h3>
        </div>
        {resultado.desfazer.map(d => (
          <p key={d.id} className="text-sm text-gray-600">
            {d.nome}: {d.tipo === 'criado' ? `cadastrado com ${formatCurrency(d.novo)}` : `${formatCurrency(d.anterior)} → ${formatCurrency(d.novo)}`}
          </p>
        ))}
        {resultado.falhas.map(f => <p key={f} role="alert" className="text-sm text-red-600">{f}</p>)}
        <p className="text-xs text-gray-500">O saldo disponível não foi alterado e nenhuma movimentação foi criada.</p>
        <div className="flex flex-wrap gap-2">
          {!!resultado.desfazer.length && (
            <button type="button" onClick={desfazerTudo} disabled={gravando} className="btn-secondary inline-flex items-center gap-2">
              <RotateCcw size={15} /> Desfazer
            </button>
          )}
          <button type="button" onClick={onConcluir} className="btn-primary">Concluir</button>
        </div>
      </section>
    )
  }

  return (
    <section className="card space-y-4" data-testid="posicoes-conferencia">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-marca/10 text-marca"><Landmark size={20} /></span>
        <div className="min-w-0">
          <h3 className="font-semibold text-gray-900">Posição de investimentos</h3>
          <p className="text-sm text-gray-500">
            {leitura.instituicao ? `${leitura.instituicao} · ` : ''}{leitura.posicoes.length} ativo(s) identificado(s) em {leitura.nome}. Confira antes de atualizar.
          </p>
        </div>
      </div>

      <ul className="divide-y divide-gray-100">
        {linhas.map((l, i) => (
          <li key={l.chave} className="py-3 space-y-2">
            <div className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" checked={l.incluir} disabled={l.acao === 'ignorar'}
                onChange={e => alterar(l.chave, { incluir: e.target.checked })} aria-label={`Incluir ${l.nome}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-900">{l.posicao.nome}</p>
                <p className="text-xs text-gray-500">
                  {[l.posicao.tipoAtivoRotulo, l.posicao.ticker, l.posicao.quantidade != null ? `${l.posicao.quantidade} cotas` : null, l.posicao.taxa].filter(Boolean).join(' · ')}
                </p>
                {l.semMudanca && <p className="text-xs text-emerald-700">Já atualizado com este valor. Nada a gravar.</p>}
                {l.posicao.avisos.map(a => <p key={a} className="text-xs text-amber-800">{a}</p>)}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 pl-7 sm:grid-cols-3">
              <select className="input" value={l.acao} aria-label="Ação"
                onChange={e => alterar(l.chave, { acao: e.target.value, incluir: e.target.value !== 'ignorar' })}>
                <option value="atualizar">Atualizar existente</option>
                <option value="novo">Cadastrar novo</option>
                <option value="ignorar">Ignorar</option>
              </select>
              {l.acao === 'atualizar' && (
                <select className="input" value={l.investimentoId} aria-label="Investimento"
                  onChange={e => alterar(l.chave, { investimentoId: e.target.value })}>
                  <option value="">Escolha o investimento</option>
                  {investimentos.map(inv => <option key={inv.id} value={inv.id}>{inv.nome} ({formatCurrency(inv.valor_atual)})</option>)}
                </select>
              )}
              {l.acao === 'novo' && (
                <input className="input" value={l.nome} maxLength={120} aria-label="Nome"
                  onChange={e => alterar(l.chave, { nome: e.target.value })} />
              )}
              {l.acao !== 'ignorar' && (
                <InputMoeda valor={l.valorAtual ?? 0} onChangeValor={v => alterar(l.chave, { valorAtual: v })} aria-label="Valor atual" title="Valor atual" />
              )}
              {l.acao === 'novo' && (
                <InputMoeda valor={l.valorAplicado ?? 0} onChangeValor={v => alterar(l.chave, { valorAplicado: v })} placeholder="Valor aplicado" prefixo="" aria-label="Valor aplicado" title="Valor aplicado" />
              )}
            </div>
            {erros[i] && <p className="pl-7 text-xs text-red-600">{erros[i]}</p>}
          </li>
        ))}
      </ul>

      {!!repetidos.length && (
        <p className="flex items-start gap-2 text-sm text-amber-800"><AlertTriangle size={16} className="mt-0.5 shrink-0" /> O mesmo investimento foi escolhido para mais de uma posição.</p>
      )}
      {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
      <p className="text-xs text-gray-500">Posição consolidada não é aplicação: o valor atual é substituído, sem gerar movimentação, receita ou alteração do saldo disponível. Reservas e metas vinculadas são preservadas.</p>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancelar} disabled={gravando} className="btn-secondary">Cancelar</button>
        <button type="button" onClick={confirmar} disabled={!podeConfirmar || gravando} className="btn-primary inline-flex items-center gap-2">
          {gravando ? <><Loader2 size={16} className="animate-spin" /> Salvando…</> : `Confirmar (${selecionadas.length})`}
        </button>
      </div>
    </section>
  )
}

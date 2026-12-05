import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { empresaAcao, mensagemAcesso } from '../lib/afAcessos'
import { ehMigrationPendente } from './useFamiliaFinanceiro'
import { RESERVA_PADRAO, receitaProLabore } from '../lib/empresaInteligencia'
import { invalidarPorTabela } from '../lib/cacheDados'
import { avisarDadosAlterados } from '../lib/eventosDados'

// Dados da Home do Almeida Empresas: empresas da conta (af_empresa_acao) e o
// financeiro da empresa selecionada (mesmas tabelas da tela de lançamentos).
// Lê a versão mais nova do banco disponível: v3 (cliente/fornecedor e séries),
// v2 (contas e categorias) ou o registro simples.
export const CAMPOS_V2 = 'id,tipo,descricao,valor_centavos,data,categoria,situacao,vencimento,valor_realizado_centavos'
export const CAMPOS_V3 = CAMPOS_V2 + ',contraparte,serie_id,parcela,parcelas'
export const CAMPOS_V4 = CAMPOS_V3 + ',contato_id'
const colunaAusente = e => !!e && (e.code === '42703' || e.code === 'PGRST204' || /column/i.test(e.message || ''))
// Tabela ou função de uma migration ainda não aplicada neste banco.
export const recursoAusente = e => !!e && (['42P01', 'PGRST205', 'PGRST202', '42883', 'PGRST204'].includes(e.code) || /does not exist|could not find|schema cache/i.test(e.message || ''))

// Lê os lançamentos tentando v4 → v3 → v2 → registro simples.
export async function lerLancamentosEmpresa(empresaId, limite = 2000) {
  const q = campos => supabase.from('af_empresa_lancamentos').select(campos).eq('empresa_id', empresaId).order('data', { ascending: false }).limit(limite)
  const r4 = await q(CAMPOS_V4)
  if (!colunaAusente(r4.error)) return { versao: 4, ...r4 }
  const r3 = await q(CAMPOS_V3)
  if (!colunaAusente(r3.error)) return { versao: 3, ...r3 }
  const r2 = await q(CAMPOS_V2)
  if (!colunaAusente(r2.error)) return { versao: 2, ...r2 }
  const r1 = await q('id,tipo,descricao,valor_centavos,data')
  return { versao: 1, error: r1.error, data: (r1.data || []).map(l => ({ ...l, situacao: 'realizado', categoria: 'outros' })) }
}

export function useEmpresas(uid) {
  const [estado, setEstado] = useState({ empresas: [], carregando: !!uid, erro: '' })
  useEffect(() => {
    let vivo = true
    if (!uid) { setEstado({ empresas: [], carregando: false, erro: '' }); return undefined }
    setEstado(s => ({ ...s, carregando: true, erro: '' }))
    empresaAcao('listar').then(l => { if (vivo) setEstado({ empresas: l?.empresas || [], carregando: false, erro: '' }) },
      e => { if (vivo) setEstado({ empresas: [], carregando: false, erro: mensagemAcesso(e) }) })
    return () => { vivo = false }
  }, [uid])
  return estado
}

const VAZIO = { lancamentos: [], movimentos: [], config: { saldo: 0, data: null, reservaPct: RESERVA_PADRAO, reservaDisponivel: false }, metas: [], metasPendente: false, legado: false, versao: 0 }

export function useEmpresaPainel(empresaId) {
  const [estado, setEstado] = useState({ chave: null, ...VAZIO, carregando: !!empresaId, erro: '' })
  const versao = useRef(0)
  const carregar = useCallback(async () => {
    const n = ++versao.current
    if (!empresaId) { setEstado({ chave: null, ...VAZIO, carregando: false, erro: '' }); return }
    setEstado(s => ({ ...s, chave: empresaId, carregando: true, erro: '' }))
    const r = await lerLancamentosEmpresa(empresaId)
    if (n !== versao.current) return
    if (r.versao === 1) {
      // Banco sem o financeiro v2: a Home mostra só o que o registro simples permite.
      setEstado({ chave: empresaId, ...VAZIO, legado: true, versao: 1, lancamentos: r.data || [], carregando: false, erro: r.error ? r.error.message : '' })
      return
    }
    if (r.error) { setEstado({ chave: empresaId, ...VAZIO, carregando: false, erro: r.error.message }); return }
    const [m, cfg, mt] = await Promise.all([
      supabase.from('af_empresa_movimentos').select('id,lancamento_id,valor_centavos,data,estornado,estornado_em,motivo_estorno').eq('empresa_id', empresaId).limit(5000),
      supabase.rpc('af_empresa_fin_config', { p_empresa: empresaId }),
      supabase.from('af_empresa_metas').select('id,nome,tipo,valor_alvo_centavos,valor_atual_centavos,prazo').eq('empresa_id', empresaId).order('criado_em', { ascending: false }),
    ])
    if (n !== versao.current) return
    const c = !cfg.error && cfg.data ? cfg.data : {}
    setEstado({
      chave: empresaId, legado: false, versao: r.versao,
      lancamentos: r.data || [], movimentos: m.data || [],
      config: { saldo: Number(c.saldo_inicial_centavos) || 0, data: c.saldo_inicial_data || null, reservaPct: Number.isFinite(Number(c.reserva_pct)) && c.reserva_pct != null ? Number(c.reserva_pct) : RESERVA_PADRAO, reservaDisponivel: c.reserva_pct != null },
      metas: mt.error ? [] : (mt.data || []), metasPendente: ehMigrationPendente(mt.error),
      carregando: false,
      erro: [m.error, cfg.error, mt.error && !ehMigrationPendente(mt.error) ? mt.error : null].filter(Boolean).map(e => e.message).join(' • '),
    })
  }, [empresaId])
  useEffect(() => { carregar(); return () => { versao.current++ } }, [carregar])
  const visivel = estado.chave === empresaId ? estado : { ...VAZIO, carregando: !!empresaId, erro: '' }
  async function exec(p) { const { error } = await p; if (error) throw error; await carregar() }
  return {
    ...visivel, recarregar: carregar,
    criarMeta: m => exec(supabase.from('af_empresa_metas').insert({ ...m, empresa_id: empresaId })),
    atualizarMeta: (id, m) => exec(supabase.from('af_empresa_metas').update(m).eq('id', id).eq('empresa_id', empresaId)),
    excluirMeta: id => exec(supabase.from('af_empresa_metas').delete().eq('id', id).eq('empresa_id', empresaId)),
    // Pagamento ou recebimento (total ou parcial). O servidor trava a conta e
    // recusa valor acima do aberto. Devolve o id do pagamento criado.
    registrarBaixa: async (lancamentoId, valorCentavos, data) => {
      const { data: linha, error } = await supabase.from('af_empresa_movimentos').insert({ lancamento_id: lancamentoId, valor_centavos: valorCentavos, data }).select('id').single()
      if (error) throw error
      await carregar()
      return linha?.id || null
    },
    definirSaldoInicial: (valorCentavos, data) => exec(supabase.rpc('af_empresa_definir_saldo_inicial', { p_empresa: empresaId, p_valor: valorCentavos, p_data: data || null })),
    definirReserva: pct => exec(supabase.rpc('af_empresa_definir_reserva', { p_empresa: empresaId, p_pct: pct })),
  }
}

// Integração com o Almeida Pessoal: o pró-labore pago pela empresa entra como
// receita da própria pessoa. Com a v4, o servidor cria a receita uma única vez
// por pagamento (repetir não duplica) e a remove se o pagamento for estornado.
// Sem a v4, grava direto na tabela receitas (RLS: só o próprio usuário).
export async function lancarProLaboreNoPessoal({ usuarioId, movimentoId, empresaNome, valorCentavos, data }) {
  if (!usuarioId) throw new Error('Sessão inválida. Entre novamente.')
  let feito = false
  if (movimentoId) {
    const { error } = await supabase.rpc('af_empresa_prolabore_para_pessoal', { p_movimento: movimentoId })
    if (error && !recursoAusente(error)) throw error
    feito = !error
  }
  if (!feito) {
    const { error } = await supabase.from('receitas').insert([{ ...receitaProLabore({ empresaNome, valorCentavos, data }), usuario_id: usuarioId }])
    if (error) throw error
  }
  invalidarPorTabela(usuarioId, 'receitas')
  avisarDadosAlterados('receitas')
}

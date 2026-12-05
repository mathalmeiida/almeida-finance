import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { ehMigrationPendente } from './useFamiliaFinanceiro'

// Rendas autorizadas, histórico de acertos, lista de compras e mesadas de um grupo do
// Almeida Família (migrations 202612050002, 202612060001 e 202612060002).
// Cada parte é independente: se uma migration ainda não foi aplicada, só ela fica `pendente`.
const VAZIO = { rendas: [], acertos: [], parciaisAbertos: [], compras: [], mesadas: [], pagamentosMesada: [], notifPrefs: [] }
const CAMPOS_ACERTO = 'id,de_id,para_id,valor_centavos,partes,tipo,consolidado,criado_por,criado_em'

export function useFamiliaOrganizacao(groupId) {
  const [estado, setEstado] = useState({ chave: null, ...VAZIO, pendentes: {}, carregando: !!groupId, erro: null })
  const versao = useRef(0)

  const carregar = useCallback(async () => {
    const n = ++versao.current
    if (!groupId) { setEstado({ chave: null, ...VAZIO, pendentes: {}, carregando: false, erro: null }); return }
    setEstado(s => ({ ...s, chave: groupId, carregando: true, erro: null }))
    const [rendas, acertos, parciais, compras, mesadas, pagamentos, notif] = await Promise.all([
      supabase.rpc('af_familia_rendas_listar', { p_group: groupId }),
      supabase.from('af_familia_acertos').select(CAMPOS_ACERTO).eq('group_id', groupId).order('criado_em', { ascending: false }).limit(20),
      // Todos os parciais em aberto entram no saldo, mesmo fora do histórico recente.
      supabase.from('af_familia_acertos').select(CAMPOS_ACERTO).eq('group_id', groupId).eq('consolidado', false),
      supabase.from('af_familia_compras').select('id,item,quantidade,valor_estimado_centavos,comprado,comprado_por,comprado_em,criado_por,criado_em').eq('group_id', groupId).order('comprado').order('criado_em', { ascending: false }).limit(200),
      supabase.from('af_familia_mesadas').select('id,beneficiario,valor_centavos,frequencia,ativa,criado_em').eq('group_id', groupId).order('criado_em'),
      supabase.from('af_familia_mesadas_pagamentos').select('id,mesada_id,periodo,valor_centavos,data,lancamento_id').eq('group_id', groupId).order('data', { ascending: false }).limit(100),
      // RLS devolve só a linha do próprio usuário.
      supabase.from('af_familia_notif_preferencias').select('ativo,despesas,acertos,compras,mesadas,metas,silencio_inicio,silencio_fim').limit(1),
    ])
    if (n !== versao.current) return
    const partes = { rendas, acertos, parciaisAbertos: parciais, compras, mesadas, pagamentosMesada: pagamentos, notifPrefs: notif }
    const pendentes = {}, dados = {}
    let erro = null
    for (const [k, r] of Object.entries(partes)) {
      if (r.error) { if (ehMigrationPendente(r.error)) pendentes[k] = true; else erro = erro || r.error.message || 'Falha ao carregar'; dados[k] = [] }
      else dados[k] = Array.isArray(r.data) ? r.data : []
    }
    setEstado({ chave: groupId, ...dados, pendentes, carregando: false, erro })
  }, [groupId])

  useEffect(() => { carregar(); return () => { versao.current++ } }, [carregar])

  async function exec(p) { const { data, error } = await p; if (error) throw error; await carregar(); return data }
  const visivel = estado.chave === groupId ? estado : { ...VAZIO, pendentes: {}, carregando: !!groupId, erro: null }
  return {
    ...visivel,
    recarregar: carregar,
    definirRenda: (rendaCentavos, autorizada) => exec(supabase.rpc('af_familia_renda_definir', { p_group: groupId, p_renda_centavos: rendaCentavos, p_autorizada: autorizada })),
    quitarAcerto: outroId => exec(supabase.rpc('af_familia_quitar_acerto', { p_group: groupId, p_outro: outroId })),
    pagarAcerto: (outroId, valorCentavos) => exec(supabase.rpc('af_familia_pagar_acerto', { p_group: groupId, p_outro: outroId, p_valor_centavos: valorCentavos })),
    desfazerAcerto: id => exec(supabase.rpc('af_familia_acerto_desfazer', { p_group: groupId, p_acerto: id })),
    salvarNotificacoes: async (uid, prefs) => exec(supabase.from('af_familia_notif_preferencias').upsert({ usuario_id: uid, ...prefs }, { onConflict: 'usuario_id' })),
    adicionarCompra: ({ item, quantidade, valorEstimadoCentavos }) => exec(supabase.from('af_familia_compras').insert({ group_id: groupId, item: item.trim(), quantidade: quantidade?.trim() || null, valor_estimado_centavos: valorEstimadoCentavos || null })),
    marcarCompra: (id, comprado) => exec(supabase.from('af_familia_compras').update({ comprado }).eq('id', id).eq('group_id', groupId)),
    removerCompra: id => exec(supabase.from('af_familia_compras').delete().eq('id', id).eq('group_id', groupId)),
    limparComprados: () => exec(supabase.from('af_familia_compras').delete().eq('group_id', groupId).eq('comprado', true)),
    criarMesada: ({ beneficiario, valorCentavos, frequencia }) => exec(supabase.from('af_familia_mesadas').insert({ group_id: groupId, beneficiario: beneficiario.trim(), valor_centavos: valorCentavos, frequencia })),
    alternarMesada: (id, ativa) => exec(supabase.from('af_familia_mesadas').update({ ativa }).eq('id', id).eq('group_id', groupId)),
    removerMesada: id => exec(supabase.from('af_familia_mesadas').delete().eq('id', id).eq('group_id', groupId)),
    pagarMesada: (id, data) => exec(supabase.rpc('af_familia_mesada_pagar', { p_group: groupId, p_mesada: id, p_data: data })),
    estornarMesada: pagamentoId => exec(supabase.rpc('af_familia_mesada_estornar', { p_group: groupId, p_pagamento: pagamentoId })),
  }
}

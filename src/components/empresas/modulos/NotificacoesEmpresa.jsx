import React, { useEffect, useState } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { usePushNotificacoes } from '../../../hooks/usePushNotificacoes'
import { recursoAusente } from '../../../hooks/useEmpresaPainel'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import { Pendente, Aviso, Vazio, useAcao } from './comum'

const PADRAO = { ativo: true, horario: '08:30', antecedencia_dias: 1, avisar_pagar: true, avisar_receber: true, avisar_atrasos: true }
const fusoLocal = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo' } catch { return 'America/Sao_Paulo' } }

// Preferências da notificação diária da empresa (por pessoa e por empresa).
// O aviso só sai quando há contas a pagar, a receber ou atrasadas.
export default function NotificacoesEmpresa({ empresa, usuarioId }) {
  const push = usePushNotificacoes()
  const a = useAcao(traduzirErro)
  const [pref, setPref] = useState(null), [pendente, setPendente] = useState(false), [carregando, setCarregando] = useState(true)
  useEffect(() => {
    let vivo = true
    supabase.from('af_empresa_notif_pref').select('ativo,horario,antecedencia_dias,avisar_pagar,avisar_receber,avisar_atrasos').eq('empresa_id', empresa.id).eq('usuario_id', usuarioId).maybeSingle()
      .then(({ data, error }) => {
        if (!vivo) return
        if (error && recursoAusente(error)) setPendente(true)
        else if (error) a.setErro(traduzirErro(error))
        setPref(data ? { ...PADRAO, ...data, horario: String(data.horario).slice(0, 5), salvo: true } : { ...PADRAO, salvo: false })
        setCarregando(false)
      })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa.id, usuarioId])
  if (pendente) return <Pendente>As notificações da empresa dependem da atualização v4 do banco.</Pendente>
  if (carregando || !pref) return <section className="card"><Vazio>Carregando…</Vazio></section>

  async function salvar(e) {
    e.preventDefault()
    if (pref.horario < '05:00' || pref.horario > '11:00') { a.setErro('Escolha um horário entre 05:00 e 11:00.'); return }
    const linha = { usuario_id: usuarioId, empresa_id: empresa.id, ativo: pref.ativo, horario: pref.horario, antecedencia_dias: pref.antecedencia_dias, avisar_pagar: pref.avisar_pagar, avisar_receber: pref.avisar_receber, avisar_atrasos: pref.avisar_atrasos, fuso: fusoLocal() }
    await a.rodar(async () => {
      const { error } = await supabase.from('af_empresa_notif_pref').upsert(linha, { onConflict: 'usuario_id,empresa_id' })
      if (error) throw error
      setPref(p => ({ ...p, salvo: true }))
    }, 'Preferências salvas.')
  }
  const marcar = k => e => setPref(p => ({ ...p, [k]: e.target.checked }))

  return (
    <div className="space-y-3">
      <Aviso>{a.erro}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      <section className="card space-y-2" aria-label="Este aparelho">
        <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">{push.ativado ? <Bell size={16} className="text-marca" /> : <BellOff size={16} className="text-gray-400" />} Notificações neste aparelho</h2>
        {push.verificando ? <Vazio>Verificando…</Vazio> : push.ativado ? <p className="text-sm text-emerald-700">Ativadas. Os avisos da empresa chegam aqui.</p>
          : !push.suportado ? <p className="text-sm text-gray-600">{push.ehiOS && !push.instalado ? 'No iPhone, adicione o app à tela de início para receber notificações.' : 'Este navegador não recebe notificações. Use o app no celular.'}</p>
          : <><p className="text-sm text-gray-600">Ative para receber os avisos no celular.</p><button type="button" className="btn-secondary" disabled={push.carregando} onClick={() => push.ativar().catch(() => {})}>{push.carregando ? 'Ativando…' : 'Ativar notificações'}</button></>}
        {push.erro && <p className="text-sm text-red-600" role="alert">{push.erro}</p>}
      </section>
      <form className="card space-y-3" onSubmit={salvar} aria-label="Preferências da empresa">
        <h2 className="text-sm font-semibold text-gray-900">Aviso diário de {empresa.nome}</h2>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pref.ativo} onChange={marcar('ativo')} /> Receber o aviso diário desta empresa</label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="label block">Horário<input className="input mt-1" type="time" min="05:00" max="11:00" step="900" value={pref.horario} onChange={e => setPref({ ...pref, horario: e.target.value })} /></label>
          <label className="label block">Avisar contas que vencem<select className="input mt-1" value={pref.antecedencia_dias} onChange={e => setPref({ ...pref, antecedencia_dias: Number(e.target.value) })}><option value={0}>No dia</option><option value={1}>Até o dia seguinte</option><option value={3}>Nos próximos 3 dias</option><option value={7}>Nos próximos 7 dias</option></select></label>
        </div>
        <fieldset className="space-y-1.5 text-sm">
          <legend className="label">O que avisar</legend>
          <label className="flex items-center gap-2"><input type="checkbox" checked={pref.avisar_pagar} onChange={marcar('avisar_pagar')} /> Contas a pagar</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={pref.avisar_receber} onChange={marcar('avisar_receber')} /> Contas a receber</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={pref.avisar_atrasos} onChange={marcar('avisar_atrasos')} /> Contas atrasadas</label>
        </fieldset>
        <p className="text-xs text-gray-500">Sem nada a avisar, nenhuma notificação é enviada. Fuso usado: {fusoLocal()}.</p>
        <button className="btn-primary" disabled={a.ocupado}>{a.ocupado ? 'Salvando…' : 'Salvar preferências'}</button>
      </form>
    </div>
  )
}

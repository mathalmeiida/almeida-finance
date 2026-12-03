// Publica o "Quanto posso gastar hoje" calculado pela Home para a notificação
// da manhã usar o MESMO valor. Só grava quando o cálculo está completo; a
// Edge Function só usa o valor se ele for da data de hoje.
export function estadoLimite({ limite, previsaoNegativa }) {
  if (previsaoNegativa) return 'negativo'
  return Number(limite) > 0 ? 'positivo' : 'zerado'
}

let ultimo = ''
export async function registrarLimiteDoDia(supabase, { uid, dia, limite, previsaoNegativa }) {
  if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(String(dia)) || !Number.isFinite(Number(limite))) return false
  const limite_centavos = Math.max(0, Math.round(Number(limite) * 100))
  const estado = estadoLimite({ limite: limite_centavos, previsaoNegativa })
  const chave = `${uid}|${dia}|${limite_centavos}|${estado}`
  if (chave === ultimo) return false
  ultimo = chave
  const { error } = await supabase.from('af_push_limite_diario').upsert({ usuario_id: uid, dia, limite_centavos, estado }, { onConflict: 'usuario_id' })
  // Tabela ausente (migration pendente) ou falha de rede: não quebra a Home e
  // não repete a gravação até o valor mudar.
  return !error
}

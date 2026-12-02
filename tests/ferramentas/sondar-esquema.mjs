// Sondagem SOMENTE LEITURA do esquema de um projeto Supabase real.
// Usa a chave pública do arquivo .env informado e faz consultas "limit 0":
// não lê nenhuma linha e não grava nada. Só descobre se tabela/coluna existe.
// Nunca imprime chaves.
// Uso: node tests/ferramentas/sondar-esquema.mjs .env.development.local
import { readFileSync } from 'fs'

const arquivo = process.argv[2]
if (!arquivo) { console.log('Informe o arquivo .env'); process.exit(2) }
const env = Object.fromEntries(readFileSync(arquivo, 'utf8').split(/\r?\n/)
  .map(l => /^([A-Z_]+)=(.*)$/.exec(l.trim())).filter(Boolean)
  .map(([, k, v]) => [k, v.replace(/^"|"$/g, '')]))
const url = env.VITE_SUPABASE_URL, chave = env.VITE_SUPABASE_ANON_KEY
if (!url || !chave) { console.log('VITE_SUPABASE_URL/ANON_KEY ausentes'); process.exit(2) }
console.log(`Projeto: ${new URL(url).hostname.split('.')[0]} (somente leitura, limit 0)\n`)

// [tabela, colunas, migration que cria/corrige]
const ALVOS = [
  ['perfis', 'id,preferencias', '20250128000000_perfis_preferencias.sql'],
  ['perfis', 'id,subscription_plan,plano_override', '20261119000001_familia_whatsapp_base.sql'],
  ['metas_investimentos', 'id', '2026-10_metas_investimentos.sql (corrigida neste reparo)'],
  ['pagamentos_fatura', 'id', '2026-10_sistema_pagamentos_final.sql'],
  ['pagamentos_fatura', 'id,despesa_id', '202612030001_pagamentos_fatura_despesa_id.sql (nova)'],
  ['faturas_cartao', 'id,valor_pago_acumulado,limite_liberado,pago,pago_em', '2026-10_sistema_pagamentos_final.sql'],
  ['subscription_plans', 'id', '20261119000001_familia_whatsapp_base.sql'],
  ['whatsapp_usage', 'id', '20261119000001_familia_whatsapp_base.sql'],
  ['receitas', 'id,frequencia,recorrencia_meses,ocorrencias,data_fim,dias_do_mes', '2026-10_receitas_recorrencia.sql'],
  ['despesas', 'id,frequencia,recorrencia_meses,pago_em,cartao_id,tipo_despesa', 'várias (2026-10)'],
  ['compras_cartao', 'id,competencia_fatura,credito_fatura', '202611270001_competencia_importacao_fatura.sql'],
  ['parcelamentos', 'id,tipo,valor_prestacao,saldo_data,prazo_restante', '2026-10_parcelamentos_tipo.sql / amortizacoes'],
  ['investimentos', 'id,reserva_valor', '2026-10_investimentos.sql'],
  ['metas', 'id,valor_desejado,valor_atual', 'schema.sql'],
]

let problemas = 0
for (const [tabela, colunas, origem] of ALVOS) {
  const r = await fetch(`${url}/rest/v1/${tabela}?select=${colunas}&limit=0`, {
    headers: { apikey: chave, Authorization: `Bearer ${chave}` },
  })
  let corpo = {}
  try { corpo = await r.json() } catch { /* sem corpo */ }
  const codigo = corpo?.code || ''
  let estado
  if (r.ok) estado = 'EXISTE'
  else if (codigo === 'PGRST205' || codigo === '42P01') estado = 'TABELA AUSENTE'
  else if (codigo === '42703' || codigo === 'PGRST204') estado = 'COLUNA AUSENTE'
  else if (codigo === '42501' || r.status === 401 || r.status === 403) estado = 'SEM PERMISSÃO PARA SONDAR (anon)'
  else estado = `HTTP ${r.status} ${codigo}`
  if (/AUSENTE/.test(estado)) problemas++
  const detalhe = /AUSENTE/.test(estado) ? ` — ${String(corpo?.message || '').slice(0, 120)}` : ''
  console.log(`${estado.padEnd(34)} ${tabela}(${colunas})  ← ${origem}${detalhe}`)
}
console.log(`\n${problemas} item(ns) ausente(s)`)

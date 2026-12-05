import React, { useRef, useState } from 'react'
import { Upload, FileText, Trash2, ExternalLink } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import { hojeLocal } from '../../../lib/empresaFinanceiro'
import { Pendente, Aviso, Selo, Vazio, useAcao, dataBR, mesBR } from './comum'

export const BUCKET_DOCS = 'af-empresa-documentos'
export const CATEGORIAS_DOC = { nota_fiscal: 'Nota fiscal', boleto: 'Boleto', recibo: 'Recibo', contrato: 'Contrato', extrato: 'Extrato bancário', imposto: 'Guia de imposto', outro: 'Outro' }
export const TIPOS_DOC = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/xml', 'text/xml', 'text/csv']
const LIMITE = 10 * 1024 * 1024
const novoId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))
export function nomeSeguro(nome) {
  const base = String(nome || 'arquivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/\.{2,}/g, '.').replace(/^[-.]+/, '')
  return (base || 'arquivo').slice(-80)
}
const tamanho = b => (b >= 1048576 ? `${(b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

// Central de documentos: notas, boletos, recibos e contratos em pasta privada
// da empresa (só quem participa dela acessa). Links de abertura valem 60 s.
export default function DocumentosEmpresa({ empresa, docs, lancamentos = [], pode, administra }) {
  const a = useAcao(traduzirErro)
  const entrada = useRef(null)
  const [arquivo, setArquivo] = useState(null)
  const [meta, setMeta] = useState({ nome: '', categoria: 'nota_fiscal', competencia: hojeLocal().slice(0, 7), lancamento_id: '' })
  const [filtro, setFiltro] = useState('')
  if (docs.pendente) return <Pendente>A central de documentos depende da atualização v4 do banco.</Pendente>

  function escolher(e) {
    const f = e.target.files?.[0] || null
    a.setErro('')
    if (f && !TIPOS_DOC.includes(f.type)) { a.setErro('Envie PDF, imagem (JPG, PNG, WEBP), XML ou CSV.'); e.target.value = ''; return }
    if (f && f.size > LIMITE) { a.setErro('O arquivo passa de 10 MB.'); e.target.value = ''; return }
    setArquivo(f)
    if (f && !meta.nome) setMeta(m => ({ ...m, nome: f.name.replace(/\.[^.]+$/, '').slice(0, 120) }))
  }
  async function enviar(e) {
    e.preventDefault()
    if (!arquivo) { a.setErro('Escolha um arquivo.'); return }
    if (!meta.nome.trim()) { a.setErro('Dê um nome ao documento.'); return }
    const caminho = `${empresa.id}/${meta.competencia || 'geral'}/${novoId()}-${nomeSeguro(arquivo.name)}`
    const ok = await a.rodar(async () => {
      const up = await supabase.storage.from(BUCKET_DOCS).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false })
      if (up.error) throw up.error
      try {
        await docs.inserir({ nome: meta.nome.trim().slice(0, 120), categoria: meta.categoria, competencia: meta.competencia ? `${meta.competencia}-01` : null, lancamento_id: meta.lancamento_id || null, caminho, tamanho_bytes: arquivo.size, tipo_mime: arquivo.type })
      } catch (err) {
        await supabase.storage.from(BUCKET_DOCS).remove([caminho]) // não deixa arquivo órfão
        throw err
      }
    }, 'Documento enviado.')
    if (ok) { setArquivo(null); setMeta(m => ({ ...m, nome: '', lancamento_id: '' })); if (entrada.current) entrada.current.value = '' }
  }
  async function abrir(d) {
    const { data, error } = await supabase.storage.from(BUCKET_DOCS).createSignedUrl(d.caminho, 60)
    if (error || !data?.signedUrl) { a.setErro(traduzirErro(error || new Error('Não foi possível abrir o arquivo.'))); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  function excluir(d) {
    if (!window.confirm(`Excluir o documento "${d.nome}"?`)) return
    a.rodar(async () => {
      const { error } = await supabase.storage.from(BUCKET_DOCS).remove([d.caminho])
      if (error) throw error
      await docs.excluir(d.id)
    }, 'Documento excluído.')
  }
  const lista = docs.linhas.filter(d => !filtro || d.categoria === filtro)
  const grupos = new Map()
  for (const d of lista) { const k = d.competencia ? String(d.competencia).slice(0, 7) : 'sem'; grupos.set(k, [...(grupos.get(k) || []), d]) }
  const recentes = lancamentos.slice(0, 100)

  return (
    <div className="space-y-3">
      <Aviso>{a.erro || (docs.erro && traduzirErro(docs.erro))}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      {pode && (
        <form className="card space-y-3" onSubmit={enviar} aria-label="Enviar documento">
          <h2 className="text-sm font-semibold text-gray-900">Enviar documento</h2>
          <label className="label block">Arquivo (PDF, imagem, XML ou CSV até 10 MB)<input ref={entrada} className="input mt-1" type="file" accept={TIPOS_DOC.join(',')} onChange={escolher} aria-label="Arquivo do documento" /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="label block">Nome<input className="input mt-1" maxLength={120} value={meta.nome} onChange={e => setMeta({ ...meta, nome: e.target.value })} /></label>
            <label className="label block">Tipo<select className="input mt-1" value={meta.categoria} onChange={e => setMeta({ ...meta, categoria: e.target.value })}>{Object.entries(CATEGORIAS_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="label block">Mês de referência<input className="input mt-1" type="month" value={meta.competencia} onChange={e => setMeta({ ...meta, competencia: e.target.value })} /></label>
            <label className="label block">Lançamento (opcional)<select className="input mt-1" value={meta.lancamento_id} onChange={e => setMeta({ ...meta, lancamento_id: e.target.value })}><option value="">Nenhum</option>{recentes.map(l => <option key={l.id} value={l.id}>{dataBR(l.vencimento || l.data)} • {l.descricao.slice(0, 50)}</option>)}</select></label>
          </div>
          <button className="btn-primary inline-flex items-center gap-2" disabled={a.ocupado || !arquivo}><Upload size={16} /> {a.ocupado ? 'Enviando…' : 'Enviar'}</button>
        </form>
      )}
      <section className="card space-y-3" aria-label="Documentos">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900">Documentos ({docs.linhas.length})</h2>
          <select className="input !w-auto !py-1.5 text-sm" aria-label="Filtrar por tipo" value={filtro} onChange={e => setFiltro(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(CATEGORIAS_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        {docs.carregando ? <Vazio>Carregando…</Vazio> : !lista.length ? <Vazio>Nenhum documento enviado.</Vazio> : [...grupos.entries()].sort((x, y) => y[0].localeCompare(x[0])).map(([k, itens]) => (
          <div key={k}>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide capitalize">{k === 'sem' ? 'Sem mês' : mesBR(k)}</p>
            <ul className="divide-y divide-gray-100">
              {itens.map(d => (
                <li key={d.id} className="py-2 flex items-center gap-2" data-documento={d.nome}>
                  <FileText size={18} className="text-marca shrink-0" />
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{d.nome}</p><p className="text-xs text-gray-500">{tamanho(d.tamanho_bytes)} • enviado em {dataBR(d.criado_em)}{d.lancamento_id ? ' • ligado a um lançamento' : ''}</p></div>
                  <Selo>{CATEGORIAS_DOC[d.categoria] || d.categoria}</Selo>
                  <button type="button" className="touch-target rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Abrir ${d.nome}`} onClick={() => abrir(d)}><ExternalLink size={16} /></button>
                  {administra && <button type="button" className="touch-target rounded-lg text-red-600 hover:bg-red-50" aria-label={`Excluir ${d.nome}`} disabled={a.ocupado} onClick={() => excluir(d)}><Trash2 size={16} /></button>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  )
}

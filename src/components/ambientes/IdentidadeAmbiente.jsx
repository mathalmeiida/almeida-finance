import React, { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Users, Building2, Camera, Loader2, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useUrlFoto, invalidarUrlFoto } from '../../hooks/useUrlFoto'
import { useIdentidadeAmbiente, atualizarIdentidadeCache } from '../../hooks/useIdentidadeAmbiente'
import { validarArquivoFoto, ehHeic, mensagemErroFoto } from '../../lib/fotoPerfil'
import RecorteFoto from '../RecorteFoto'
import Modal from '../Modal'

// tipo: 'familia' | 'empresa'. Pasta própria no bucket privado 'avatares'
// (familia/<id>/, empresa/<id>/): nunca toca na foto pessoal.
const ICONE = { familia: Users, empresa: Building2 }
const TAM = { sm: 'w-5 h-5', md: 'w-14 h-14' }

export function AvatarAmbiente({ tipo, id, tamanho = 'md', className = '' }) {
  const { identidade } = useIdentidadeAmbiente(tipo, id)
  const url = useUrlFoto(identidade?.foto || null)
  const Icone = ICONE[tipo] || Users
  const base = `${TAM[tamanho] || TAM.md} rounded-full overflow-hidden flex items-center justify-center shrink-0 ${className}`
  if (url) return <img src={url} alt={identidade?.nome ? `Imagem de ${identidade.nome}` : ''} className={`${base} object-cover`} />
  return <span className={`${base} bg-marca-100 text-marca`} aria-hidden="true"><Icone size={tamanho === 'sm' ? 12 : 24} /></span>
}

export function nomeArquivoAmbiente(tipo, id, agora = Date.now()) {
  return `${tipo}/${id}/imagem-${agora}.jpg`
}

function carregarImagem(arquivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo)
    const img = new Image()
    img.onload = () => resolve({ img, url })
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(ehHeic(arquivo) ? 'Este aparelho não abre fotos HEIC. Use JPG, PNG ou WebP.' : 'Não foi possível abrir a imagem.')) }
    img.src = url
  })
}

export function EditorImagemAmbiente({ tipo, id, nome, onFechar }) {
  const { identidade } = useIdentidadeAmbiente(tipo, id)
  const [imagem, setImagem] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const recorte = useRef(null)
  const entrada = useRef(null)
  const rotulo = tipo === 'empresa' ? 'logo da empresa' : 'foto da família'

  async function escolher(e) {
    const arq = e.target.files?.[0]
    e.target.value = ''
    setErro('')
    const invalido = validarArquivoFoto(arq)
    if (invalido) return setErro(invalido)
    try { setImagem(await carregarImagem(arq)) } catch (err) { setErro(err.message) }
  }

  async function aplicar(caminhoNovo) {
    const { data: anterior, error } = await supabase.rpc('af_ambiente_definir_foto', { p_tipo: tipo, p_id: id, p_caminho: caminhoNovo })
    if (error) throw error
    if (anterior && anterior !== caminhoNovo) {
      invalidarUrlFoto(anterior)
      await supabase.storage.from('avatares').remove([anterior]).catch(() => {})
    }
    atualizarIdentidadeCache(tipo, id, { foto: caminhoNovo })
  }

  async function salvar() {
    if (!imagem || ocupado) return
    setOcupado(true); setErro('')
    let caminho = null
    try {
      const blob = await recorte.current.gerarBlob() // JPEG 512 px (comprimido)
      caminho = nomeArquivoAmbiente(tipo, id)
      const { error } = await supabase.storage.from('avatares').upload(caminho, blob, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false })
      if (error) throw error
      await aplicar(caminho)
      URL.revokeObjectURL(imagem.url)
      onFechar()
    } catch (err) {
      if (caminho) await supabase.storage.from('avatares').remove([caminho]).catch(() => {})
      setErro(/administrador/i.test(err?.message || '') ? err.message : mensagemErroFoto(err))
    } finally { setOcupado(false) }
  }

  async function remover() {
    if (ocupado || !window.confirm(`Remover a ${rotulo}?`)) return
    setOcupado(true); setErro('')
    try { await aplicar(null); onFechar() } catch (err) { setErro(mensagemErroFoto(err)) } finally { setOcupado(false) }
  }

  return createPortal(
    <Modal aberto onFechar={() => !ocupado && onFechar()} titulo={tipo === 'empresa' ? 'Logo da empresa' : 'Foto da família'}>
      <div className="space-y-4">
        <p className="text-sm text-gray-500">A imagem aparece no cabeçalho e no seletor de ambientes de {nome || 'todos os integrantes'}. Sua foto pessoal não muda.</p>
        {imagem ? <RecorteFoto ref={recorte} imagem={imagem.img} /> : (
          <div className="flex justify-center"><AvatarAmbiente tipo={tipo} id={id} /></div>
        )}
        <input ref={entrada} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden" onChange={escolher} />
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        <div className="flex flex-wrap gap-2 justify-end">
          {identidade?.foto && !imagem && (
            <button type="button" disabled={ocupado} onClick={remover} className="btn-secondary inline-flex items-center gap-2"><Trash2 size={15} /> Remover</button>
          )}
          <button type="button" disabled={ocupado} onClick={() => entrada.current?.click()} className="btn-secondary inline-flex items-center gap-2"><Camera size={15} /> {identidade?.foto || imagem ? 'Escolher outra' : 'Adicionar imagem'}</button>
          {imagem && (
            <button type="button" disabled={ocupado} onClick={salvar} className="btn-primary inline-flex items-center gap-2">
              {ocupado ? <><Loader2 size={15} className="animate-spin" /> Salvando…</> : 'Salvar'}
            </button>
          )}
        </div>
      </div>
    </Modal>,
    document.body
  )
}

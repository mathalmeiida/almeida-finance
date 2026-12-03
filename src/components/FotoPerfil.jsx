/**
 * FotoPerfil - Componente reutilizável para exibir foto/avatar/iniciais do usuário
 * 
 * Prioridade:
 * 1. Foto enviada (perfil.foto_url)
 * 2. Avatar predefinido (perfil.avatar_id)
 * 3. Iniciais do nome (fallback)
 */

import React, { useEffect, useState } from 'react'
import { obterAvatar, obterIniciais } from '../lib/avatares'
import { useUrlFoto, invalidarUrlFoto } from '../hooks/useUrlFoto'

export default function FotoPerfil({ 
  perfil, 
  usuario, 
  tamanho = 'md',  // 'sm' | 'md' | 'lg' | 'xl'
  onClick,
  className = '',
  showEditIcon = false
}) {
  // Bucket privado: a foto é exibida por URL assinada. Enquanto carrega ou se
  // falhar (sem permissão, arquivo removido), mostra avatar/iniciais.
  // Se a imagem não abrir (assinatura vencida, rede instável ao voltar de outro
  // ambiente ou do segundo plano), pede uma URL nova antes de cair nas iniciais.
  const [versao, setVersao] = useState(0)
  const fotoUrl = useUrlFoto(perfil?.foto_url, versao)
  const [falhou, setFalhou] = useState(false)
  useEffect(() => { setFalhou(false) }, [fotoUrl])
  useEffect(() => { setVersao(0) }, [perfil?.foto_url])
  function aoFalharImagem() {
    if (versao < 2) { invalidarUrlFoto(perfil?.foto_url); setVersao(v => v + 1) }
    else setFalhou(true)
  }
  const avatarId = perfil?.avatar_id
  const nome = perfil?.nome
  const email = usuario?.email

  // Tamanhos predefinidos
  const tamanhos = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-16 h-16 text-xl',
    lg: 'w-24 h-24 text-3xl',
    xl: 'w-32 h-32 text-4xl'
  }

  const classesTamanho = tamanhos[tamanho] || tamanhos.md

  // 1. Se tiver foto, exibir a imagem
  if (fotoUrl && !falhou) {
    return (
      <div 
        className={`${classesTamanho} rounded-full overflow-hidden flex-shrink-0 relative ${onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''} ${className}`}
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
      >
        <img 
          src={fotoUrl}
          alt="Foto de perfil"
          width={{ sm: 36, md: 64, lg: 96, xl: 128 }[tamanho] || 64}
          height={{ sm: 36, md: 64, lg: 96, xl: 128 }[tamanho] || 64}
          decoding="async"
          className="w-full h-full object-cover"
          onError={aoFalharImagem}
          data-testid="foto-perfil-img"
        />
        {showEditIcon && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
            <span className="text-white text-xs font-semibold">Editar</span>
          </div>
        )}
      </div>
    )
  }

  // 2. Se tiver avatar, exibir o emoji
  if (avatarId) {
    const avatar = obterAvatar(avatarId)
    if (avatar) {
      return (
        <div 
          className={`${classesTamanho} rounded-full flex items-center justify-center flex-shrink-0 relative ${onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''} ${className}`}
          style={{ background: avatar.cor + '20' }}
          onClick={onClick}
          role={onClick ? 'button' : undefined}
          tabIndex={onClick ? 0 : undefined}
        >
          <span className="text-3xl">{avatar.emoji}</span>
          {showEditIcon && (
            <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
              <span className="text-white text-xs font-semibold">Editar</span>
            </div>
          )}
        </div>
      )
    }
  }

  // 3. Fallback: iniciais
  const iniciais = obterIniciais(nome, email)
  return (
    <div 
      className={`${classesTamanho} rounded-full flex items-center justify-center font-bold text-white flex-shrink-0 relative ${onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''} ${className}`}
      style={{ background: 'linear-gradient(135deg,#801D39,#420D1D)' }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {iniciais}
      {showEditIcon && (
        <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
          <span className="text-white text-xs font-semibold">Editar</span>
        </div>
      )}
    </div>
  )
}

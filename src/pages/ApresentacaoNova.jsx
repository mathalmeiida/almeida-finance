import React from 'react'
import { useNavigate } from 'react-router-dom'
import Apresentacao from '../components/Apresentacao'

// Rota pública /apresentacao-inicial. Mostra a MESMA apresentação comercial do login,
// para nenhuma rota exibir uma versão antiga. Os destinos são os mesmos de antes:
// "Criar minha conta" → /cadastro e "Já tenho uma conta" / "Pular" → /login.
const CHAVE_APRES_PUBLICA = 'almeida_apresentacao_publica_vista'
const marcarVista = () => { try { localStorage.setItem(CHAVE_APRES_PUBLICA, '1') } catch { /* ignora */ } }

export default function ApresentacaoNova() {
  const navigate = useNavigate()
  return <Apresentacao
    onComecar={() => { marcarVista(); navigate('/cadastro') }}
    onEntrar={() => { marcarVista(); navigate('/login') }}
  />
}

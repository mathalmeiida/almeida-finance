// Hook para gerenciar data de nascimento e notificações de aniversário
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'

export function useAniversario() {
  const { usuario, perfil } = useAuth()
  const [ehAniversarioHoje, setEhAniversarioHoje] = useState(false)
  const [jaNotificadoEsteAno, setJaNotificadoEsteAno] = useState(false)
  
  useEffect(() => {
    if (!perfil?.data_nascimento) {
      setEhAniversarioHoje(false)
      setJaNotificadoEsteAno(false)
      return
    }
    
    verificarAniversario()
  }, [perfil?.data_nascimento])
  
  async function verificarAniversario() {
    try {
      const dataNasc = perfil.data_nascimento
      if (!dataNasc) return
      
      const hoje = new Date()
      const anoAtual = hoje.getFullYear()
      const mesAtual = hoje.getMonth() + 1
      const diaAtual = hoje.getDate()
      
      const [anoNasc, mesNasc, diaNasc] = dataNasc.split('-').map(Number)
      
      // Verifica se é aniversário hoje
      const ehHoje = mesNasc === mesAtual && diaNasc === diaAtual
      setEhAniversarioHoje(ehHoje)
      
      // Verifica se já foi notificado este ano
      const { data: notificacao } = await supabase
        .from('aniversarios_notificados')
        .select('id')
        .eq('usuario_id', usuario.id)
        .eq('ano', anoAtual)
        .single()
      
      setJaNotificadoEsteAno(!!notificacao)
      
      // Se é aniversário hoje e ainda não notificou, registra
      if (ehHoje && !notificacao) {
        await registrarNotificacao(anoAtual)
      }
    } catch (err) {
      console.error('Erro ao verificar aniversário:', err)
    }
  }
  
  async function registrarNotificacao(ano) {
    try {
      await supabase
        .from('aniversarios_notificados')
        .insert([{
          usuario_id: usuario.id,
          ano: ano
        }])
      
      setJaNotificadoEsteAno(true)
    } catch (err) {
      // Ignora erro de duplicação (constraint unique)
      if (!err.message?.includes('duplicate')) {
        console.error('Erro ao registrar notificação de aniversário:', err)
      }
    }
  }
  
  function calcularIdade() {
    if (!perfil?.data_nascimento) return null
    
    const [anoNasc, mesNasc, diaNasc] = perfil.data_nascimento.split('-').map(Number)
    const hoje = new Date()
    let idade = hoje.getFullYear() - anoNasc
    
    // Ajusta se ainda não fez aniversário este ano
    if (hoje.getMonth() + 1 < mesNasc || 
        (hoje.getMonth() + 1 === mesNasc && hoje.getDate() < diaNasc)) {
      idade--
    }
    
    return idade
  }
  
  return {
    ehAniversarioHoje,
    jaNotificadoEsteAno,
    idade: calcularIdade(),
    verificarAniversario
  }
}

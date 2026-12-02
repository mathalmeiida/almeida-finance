
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { bloquearSeConsultoria } from '../lib/consultoriaGuard'
import { hojeISO } from '../lib/utils'
import { obterOuBuscar } from '../lib/queryCache'
import { AMBIENTE_CACHE, invalidarDados } from '../lib/cacheDados'
import { avisarDadosAlterados } from '../lib/eventosDados.js'
import {
  frequenciaDaDespesa,
  valorDespesaRecorrenteNoMes,
  despesaRecorrenteAtivaNoMes,
} from '../lib/recorrenciaDespesa.js'

import { traduzirErro } from '../lib/errosAmigaveis'

export {
  frequenciaDaDespesa,
  valorDespesaRecorrenteNoMes,
  despesaRecorrenteAtivaNoMes,
}

const CAMPOS = '*, categorias (id, nome, icone, cor)'

export function useDespesas(mes, ano) {
  const { usuario, idEfetivo, modoConsultoria } = useAuth()

  const [despesas, setDespesas] = useState([])
  const [recorrentes, setRecorrentes] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)

  const buscar = useCallback(async (forcar = false) => {
    if (!idEfetivo) {
      setDespesas([])
      setCarregando(false)
      return []
    }

    setCarregando(true)
    setErro(null)

    try {
      // Recarga explícita (forcar) descarta o cache antes de ler.
      if (forcar === true) invalidarDados(idEfetivo, 'despesas')

      const data = await obterOuBuscar(
        AMBIENTE_CACHE, idEfetivo, 'despesas',
        { mes: mes ?? null, ano: ano ?? null },
        async () => {
          let query = supabase
            .from('despesas')
            .select(CAMPOS)
            .eq('usuario_id', idEfetivo)
            .order('data', { ascending: false })

          if (mes != null && ano != null) {
            const inicio =
              `${ano}-${String(mes).padStart(2, '0')}-01`

            const ultimoDia =
              new Date(ano, mes, 0).getDate()

            const fim =
              `${ano}-${String(mes).padStart(2, '0')}-` +
              String(ultimoDia).padStart(2, '0')

            query = query
              .gte('data', inicio)
              .lte('data', fim)
          }

          const { data: linhas, error } = await query
          if (error) throw error
          return linhas || []
        }
      )

      setDespesas([...data])
      return data
    } catch (err) {
      console.error('[Despesas] Erro ao carregar:', err)
      setErro(traduzirErro(err))
      throw err
    } finally {
      setCarregando(false)
    }
  }, [idEfetivo, mes, ano])

  const buscarRecorrentes = useCallback(async () => {
    if (!idEfetivo) {
      setRecorrentes([])
      return []
    }

    try {
      const data = await obterOuBuscar(
        AMBIENTE_CACHE, idEfetivo, 'despesas-recorrentes', {},
        async () => {
          const { data: linhas, error } = await supabase
            .from('despesas')
            .select(CAMPOS)
            .eq('usuario_id', idEfetivo)
            .eq('recorrente', true)
          if (error) throw error
          return linhas || []
        }
      )

      setRecorrentes([...data])
      return data
    } catch (err) {
      console.error(
        '[Despesas] Erro ao carregar recorrentes:',
        err
      )
      setErro(traduzirErro(err))
      throw err
    }
  }, [idEfetivo])

  useEffect(() => {
    let ativo = true

    if (!idEfetivo) {
      setDespesas([])
      setRecorrentes([])
      setCarregando(false)
      return
    }

    async function carregarTudo() {
      const resultados = await Promise.allSettled([
        buscar(),
        buscarRecorrentes()
      ])

      if (!ativo) return

      resultados.forEach(resultado => {
        if (resultado.status === 'rejected') {
          console.error(
            '[Despesas] Falha no carregamento:',
            resultado.reason
          )
        }
      })
    }

    carregarTudo()

    return () => {
      ativo = false
    }
  }, [idEfetivo, buscar, buscarRecorrentes])

  async function sincronizar() {
    // Chamada sempre após uma escrita bem-sucedida: descarta o cache de despesas.
    invalidarDados(usuario?.id || idEfetivo, 'despesas')
    avisarDadosAlterados('despesas')

    const resultados = await Promise.allSettled([
      buscar(),
      buscarRecorrentes()
    ])

    const falha = resultados.find(
      resultado => resultado.status === 'rejected'
    )

    if (falha) {
      console.error(
        '[Despesas] Falha na sincronização:',
        falha.reason
      )
      setErro('Dados salvos, mas houve erro ao atualizar a tela.')
    }
  }

  function validarEscrita() {
    bloquearSeConsultoria(modoConsultoria)

    if (!usuario?.id) {
      throw new Error(
        'Sessão não encontrada. Entre novamente na sua conta.'
      )
    }
  }

  async function criar(dados) {
    validarEscrita()

    if (!dados || typeof dados !== 'object') {
      throw new Error('Dados da despesa inválidos.')
    }

    const payload = {
      ...dados,
      usuario_id: usuario.id
    }

    const { data, error } = await supabase
      .from('despesas')
      .insert([payload])
      .select(CAMPOS)
      .single()

    if (error) {
      console.error('[Despesas] Erro ao criar:', {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
        payload
      })
      throw error
    }

    await sincronizar()
    return data
  }

  async function atualizar(id, dados) {
    validarEscrita()

    if (!id) throw new Error('Despesa não identificada.')

    const { data, error } = await supabase
      .from('despesas')
      .update(dados)
      .eq('id', id)
      .eq('usuario_id', usuario.id)
      .select(CAMPOS)
      .single()

    if (error) {
      console.error('[Despesas] Erro ao atualizar:', {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
        dados
      })
      throw error
    }

    await sincronizar()
    return data
  }

  async function remover(id) {
    validarEscrita()

    const { error } = await supabase
      .from('despesas')
      .delete()
      .eq('id', id)
      .eq('usuario_id', usuario.id)

    if (error) {
      console.error('[Despesas] Erro ao remover:', error)
      throw error
    }

    await sincronizar()
  }

  async function alterarTipo(id, tipo) {
    return atualizar(id, { tipo_despesa: tipo })
  }

  async function anteciparPagamento(
    id, { pago_em, forma_pagamento } = {}
  ) {
    const campos = {
      pago_em: pago_em || hojeISO()
    }

    if (forma_pagamento) {
      campos.forma_pagamento = forma_pagamento
    }

    return atualizar(id, campos)
  }

  async function desfazerAntecipacao(id) {
    return atualizar(id, { pago_em: null })
  }

  const total = despesas.reduce(
    (acc, d) => acc + (Number(d.valor) || 0),
    0
  )

  return {
    despesas,
    recorrentes,
    total,
    carregando,
    erro,
    criar,
    atualizar,
    remover,
    alterarTipo,
    anteciparPagamento,
    desfazerAntecipacao,
    recarregar: () => buscar(true)
  }
}

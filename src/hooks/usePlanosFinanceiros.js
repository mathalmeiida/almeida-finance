import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { notificarCliente } from '../lib/notificacoesAgendamento';

export function usePlanosFinanceiros(usuarioId = null) {
  const [planos, setPlanos] = useState([]);
  const [planoAtivo, setPlanoAtivo] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  // Carregar planos
  useEffect(() => {
    if (usuarioId) {
      carregarPlanos();
    } else {
      setCarregando(false);
    }
  }, [usuarioId]);

  const carregarPlanos = async () => {
    try {
      setCarregando(true);
      setErro(null);

      const { data, error } = await supabase
        .from('planos_financeiros')
        .select(`
          *,
          plano_objetivos (
            *
          )
        `)
        .eq('usuario_id', usuarioId)
        .order('criado_em', { ascending: false });

      if (error) throw error;

      setPlanos(data || []);
      
      // Identificar plano ativo
      const ativo = data?.find(p => p.status === 'ativo');
      setPlanoAtivo(ativo || null);
    } catch (err) {
      console.error('Erro ao carregar planos:', err);
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  };

  // Buscar plano por ID
  const buscarPlano = async (planoId) => {
    try {
      const { data, error } = await supabase
        .from('planos_financeiros')
        .select(`
          *,
          plano_objetivos (
            *
          )
        `)
        .eq('id', planoId)
        .single();

      if (error) throw error;
      return data;
    } catch (err) {
      console.error('Erro ao buscar plano:', err);
      throw err;
    }
  };

  // Criar plano (admin)
  const criarPlano = async (dadosPlano) => {
    try {
      const { data: plano, error: erroPlano } = await supabase
        .from('planos_financeiros')
        .insert({
          usuario_id: dadosPlano.usuario_id,
          titulo: dadosPlano.titulo,
          descricao: dadosPlano.descricao,
          status: dadosPlano.status || 'rascunho',
          data_inicio: dadosPlano.data_inicio,
          data_fim: dadosPlano.data_fim,
          observacoes_admin: dadosPlano.observacoes_admin
        })
        .select()
        .single();

      if (erroPlano) throw erroPlano;

      // Adicionar objetivos se fornecidos
      if (dadosPlano.objetivos && dadosPlano.objetivos.length > 0) {
        const objetivosComPlanoId = dadosPlano.objetivos.map(obj => ({
          ...obj,
          plano_id: plano.id
        }));

        const { error: erroObjetivos } = await supabase
          .from('plano_objetivos')
          .insert(objetivosComPlanoId);

        if (erroObjetivos) throw erroObjetivos;
      }

      // Se publicado, notificar cliente
      if (dadosPlano.status === 'ativo') {
        await notificarCliente(dadosPlano.usuario_id, 'novo_plano', {
          titulo: dadosPlano.titulo,
          plano_id: plano.id
        });
      }

      return plano;
    } catch (err) {
      console.error('Erro ao criar plano:', err);
      throw err;
    }
  };

  // Atualizar plano (admin)
  const atualizarPlano = async (planoId, dadosAtualizacao) => {
    try {
      const { data, error } = await supabase
        .from('planos_financeiros')
        .update({
          titulo: dadosAtualizacao.titulo,
          descricao: dadosAtualizacao.descricao,
          status: dadosAtualizacao.status,
          data_inicio: dadosAtualizacao.data_inicio,
          data_fim: dadosAtualizacao.data_fim,
          observacoes_admin: dadosAtualizacao.observacoes_admin,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', planoId)
        .select()
        .single();

      if (error) throw error;

      // Se mudou para ativo, notificar
      if (dadosAtualizacao.status === 'ativo') {
        const planoCompleto = await buscarPlano(planoId);
        await notificarCliente(planoCompleto.usuario_id, 'novo_plano', {
          titulo: dadosAtualizacao.titulo,
          plano_id: planoId
        });
      }

      return data;
    } catch (err) {
      console.error('Erro ao atualizar plano:', err);
      throw err;
    }
  };

  // Deletar plano (admin)
  const deletarPlano = async (planoId) => {
    try {
      // Deletar objetivos primeiro
      await supabase
        .from('plano_objetivos')
        .delete()
        .eq('plano_id', planoId);

      // Deletar plano
      const { error } = await supabase
        .from('planos_financeiros')
        .delete()
        .eq('id', planoId);

      if (error) throw error;
    } catch (err) {
      console.error('Erro ao deletar plano:', err);
      throw err;
    }
  };

  // Adicionar objetivo
  const adicionarObjetivo = async (objetivo) => {
    try {
      const { data, error } = await supabase
        .from('plano_objetivos')
        .insert(objetivo)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (err) {
      console.error('Erro ao adicionar objetivo:', err);
      throw err;
    }
  };

  // Atualizar objetivo
  const atualizarObjetivo = async (objetivoId, dadosAtualizacao) => {
    try {
      const { data, error } = await supabase
        .from('plano_objetivos')
        .update(dadosAtualizacao)
        .eq('id', objetivoId)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (err) {
      console.error('Erro ao atualizar objetivo:', err);
      throw err;
    }
  };

  // Cliente marca tarefa manual como concluída
  const concluirTarefaManual = async (objetivoId, observacao = null) => {
    try {
      const { data, error } = await supabase
        .from('plano_objetivos')
        .update({
          concluido_manualmente: true,
          observacoes_cliente: observacao,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', objetivoId)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (err) {
      console.error('Erro ao concluir tarefa:', err);
      throw err;
    }
  };

  // Remover objetivo
  const removerObjetivo = async (objetivoId) => {
    try {
      const { error } = await supabase
        .from('plano_objetivos')
        .delete()
        .eq('id', objetivoId);

      if (error) throw error;
    } catch (err) {
      console.error('Erro ao remover objetivo:', err);
      throw err;
    }
  };

  // Buscar todos os planos (admin)
  const buscarTodosPlanos = async (filtros = {}) => {
    try {
      let query = supabase
        .from('planos_financeiros')
        .select(`
          *,
          plano_objetivos (
            *
          )
        `);

      if (filtros.status) {
        query = query.eq('status', filtros.status);
      }

      if (filtros.usuarioId) {
        query = query.eq('usuario_id', filtros.usuarioId);
      }

      query = query.order('criado_em', { ascending: false });

      const { data, error } = await query;
      if (error) throw error;

      return data || [];
    } catch (err) {
      console.error('Erro ao buscar todos os planos:', err);
      throw err;
    }
  };

  return {
    planos,
    planoAtivo,
    carregando,
    erro,
    carregarPlanos,
    buscarPlano,
    criarPlano,
    atualizarPlano,
    deletarPlano,
    adicionarObjetivo,
    atualizarObjetivo,
    concluirTarefaManual,
    removerObjetivo,
    buscarTodosPlanos
  };
}

// Tipos de objetivos disponíveis
export const TIPOS_OBJETIVOS = {
  economia: { 
    label: 'Meta de Economia', 
    icon: '💰',
    vinculavel: true,
    tipo_vinculo: 'objetivo_economia'
  },
  investimento: { 
    label: 'Meta de Investimento', 
    icon: '📈',
    vinculavel: true,
    tipo_vinculo: 'investimento'
  },
  divida: { 
    label: 'Redução de Dívidas', 
    icon: '📉',
    vinculavel: true,
    tipo_vinculo: 'divida'
  },
  despesa: { 
    label: 'Controle de Despesas', 
    icon: '🛒',
    vinculavel: true,
    tipo_vinculo: 'categoria_despesa'
  },
  cartao: { 
    label: 'Gestão de Cartão', 
    icon: '💳',
    vinculavel: true,
    tipo_vinculo: 'cartao'
  },
  beneficio: { 
    label: 'Otimização de Benefício', 
    icon: '🎁',
    vinculavel: true,
    tipo_vinculo: 'beneficio'
  },
  receita: { 
    label: 'Aumento de Receita', 
    icon: '💵',
    vinculavel: true,
    tipo_vinculo: 'receita'
  },
  habito: { 
    label: 'Hábito Financeiro', 
    icon: '✅',
    vinculavel: false,
    tipo_vinculo: null
  },
  tarefa: { 
    label: 'Tarefa Personalizada', 
    icon: '📋',
    vinculavel: false,
    tipo_vinculo: null
  }
};

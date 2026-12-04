import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { usePlanosFinanceiros, TIPOS_OBJETIVOS } from '../../hooks/usePlanosFinanceiros';
import { supabase } from '../../lib/supabase';
import { Save, Plus, Trash2, ArrowLeft, Eye } from 'lucide-react';

export default function AdminCriarPlanoFinanceiro() {
  const navigate = useNavigate();
  const { id: planoId } = useParams();
  const { criarPlano, atualizarPlano, buscarPlano, adicionarObjetivo, removerObjetivo } = usePlanosFinanceiros();

  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [clientes, setClientes] = useState([]);
  const [itensVinculaveis, setItensVinculaveis] = useState({});

  const [plano, setPlano] = useState({
    usuario_id: '',
    titulo: '',
    descricao: '',
    status: 'rascunho',
    data_inicio: new Date().toISOString().split('T')[0],
    data_fim: '',
    observacoes_admin: '',
    objetivos: []
  });

  const [novoObjetivo, setNovoObjetivo] = useState({
    tipo: 'habito',
    titulo: '',
    descricao: '',
    item_vinculado_tipo: null,
    item_vinculado_id: null,
    valor_meta: null,
    prazo_dias: null,
    tarefas_manuais: false
  });

  const [mostrarFormObjetivo, setMostrarFormObjetivo] = useState(false);

  // Carregar clientes
  useEffect(() => {
    carregarClientes();
  }, []);

  // Carregar plano para edição
  useEffect(() => {
    if (planoId) {
      carregarPlanoParaEdicao();
    }
  }, [planoId]);

  // Carregar itens vinculáveis quando usuário selecionado
  useEffect(() => {
    if (plano.usuario_id) {
      carregarItensVinculaveis(plano.usuario_id);
    }
  }, [plano.usuario_id]);

  const carregarClientes = async () => {
    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('id, nome, email')
        .eq('tipo', 'cliente')
        .order('nome');

      if (error) throw error;
      setClientes(data || []);
    } catch (err) {
      console.error('Erro ao carregar clientes:', err);
    }
  };

  const carregarPlanoParaEdicao = async () => {
    try {
      setCarregando(true);
      const dados = await buscarPlano(planoId);
      setPlano({
        usuario_id: dados.usuario_id,
        titulo: dados.titulo,
        descricao: dados.descricao,
        status: dados.status,
        data_inicio: dados.data_inicio,
        data_fim: dados.data_fim || '',
        observacoes_admin: dados.observacoes_admin || '',
        objetivos: dados.plano_objetivos || []
      });
    } catch (err) {
      console.error('Erro ao carregar plano:', err);
    } finally {
      setCarregando(false);
    }
  };

  const carregarItensVinculaveis = async (usuarioId) => {
    try {
      const itens = {};

      // Objetivos de economia
      const { data: objetivos } = await supabase
        .from('objetivos_economia')
        .select('id, nome, valor_meta')
        .eq('usuario_id', usuarioId);
      itens.objetivo_economia = objetivos || [];

      // Investimentos
      const { data: investimentos } = await supabase
        .from('investimentos')
        .select('id, nome, valor_atual')
        .eq('usuario_id', usuarioId);
      itens.investimento = investimentos || [];

      // Dívidas
      const { data: dividas } = await supabase
        .from('dividas')
        .select('id, nome, valor_total')
        .eq('usuario_id', usuarioId);
      itens.divida = dividas || [];

      // Categorias de despesas
      const { data: categorias } = await supabase
        .from('categorias_despesas')
        .select('id, nome')
        .eq('usuario_id', usuarioId);
      itens.categoria_despesa = categorias || [];

      // Cartões
      const { data: cartoes } = await supabase
        .from('cartoes')
        .select('id, nome, limite')
        .eq('usuario_id', usuarioId);
      itens.cartao = cartoes || [];

      // Benefícios
      const { data: beneficios } = await supabase
        .from('beneficios')
        .select('id, nome, valor')
        .eq('usuario_id', usuarioId);
      itens.beneficio = beneficios || [];

      // Receitas recorrentes
      const { data: receitas } = await supabase
        .from('receitas')
        .select('id, descricao, valor')
        .eq('usuario_id', usuarioId)
        .eq('recorrente', true);
      itens.receita = receitas || [];

      setItensVinculaveis(itens);
    } catch (err) {
      console.error('Erro ao carregar itens vinculáveis:', err);
    }
  };

  const handleAdicionarObjetivo = () => {
    if (!novoObjetivo.titulo.trim()) {
      alert('Informe o título do objetivo');
      return;
    }

    const objetivo = {
      ...novoObjetivo,
      id: planoId ? null : `temp-${Date.now()}` // ID temporário para novos planos
    };

    setPlano(prev => ({
      ...prev,
      objetivos: [...prev.objetivos, objetivo]
    }));

    // Reset
    setNovoObjetivo({
      tipo: 'habito',
      titulo: '',
      descricao: '',
      item_vinculado_tipo: null,
      item_vinculado_id: null,
      valor_meta: null,
      prazo_dias: null,
      tarefas_manuais: false
    });
    setMostrarFormObjetivo(false);
  };

  const handleRemoverObjetivo = async (index, objetivoId) => {
    if (objetivoId && !objetivoId.toString().startsWith('temp-')) {
      // Objetivo já salvo no banco
      if (confirm('Remover este objetivo?')) {
        try {
          await removerObjetivo(objetivoId);
          setPlano(prev => ({
            ...prev,
            objetivos: prev.objetivos.filter((_, i) => i !== index)
          }));
        } catch (err) {
          alert('Erro ao remover objetivo: ' + err.message);
        }
      }
    } else {
      // Objetivo temporário
      setPlano(prev => ({
        ...prev,
        objetivos: prev.objetivos.filter((_, i) => i !== index)
      }));
    }
  };

  const handleSalvar = async (publicar = false) => {
    if (!plano.usuario_id || !plano.titulo.trim()) {
      alert('Preencha cliente e título');
      return;
    }

    try {
      setSalvando(true);
      const status = publicar ? 'ativo' : plano.status;

      if (planoId) {
        // Atualizar plano existente
        await atualizarPlano(planoId, { ...plano, status });

        // Adicionar novos objetivos
        const objetivosNovos = plano.objetivos.filter(obj => 
          !obj.id || obj.id.toString().startsWith('temp-')
        );

        for (const obj of objetivosNovos) {
          const { id, ...dadosObj } = obj;
          await adicionarObjetivo({ ...dadosObj, plano_id: planoId });
        }

        alert(publicar ? 'Plano publicado!' : 'Plano atualizado!');
      } else {
        // Criar novo plano
        await criarPlano({ ...plano, status });
        alert(publicar ? 'Plano criado e publicado!' : 'Plano salvo como rascunho!');
      }

      navigate('/admin/agenda');
    } catch (err) {
      console.error('Erro ao salvar plano:', err);
      alert('Erro ao salvar plano: ' + err.message);
    } finally {
      setSalvando(false);
    }
  };

  const tipoObjetivoInfo = TIPOS_OBJETIVOS[novoObjetivo.tipo];
  const itensDisponiveis = tipoObjetivoInfo?.vinculavel 
    ? itensVinculaveis[tipoObjetivoInfo.tipo_vinculo] || []
    : [];

  if (carregando) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6 flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Carregando...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/admin/agenda')}
              className="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                {planoId ? 'Editar Plano Financeiro' : 'Criar Plano Financeiro'}
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Personalize objetivos e metas para seu cliente
              </p>
            </div>
          </div>
        </div>

        {/* Formulário Principal */}
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-lg mb-6">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
            Informações Básicas
          </h2>

          <div className="space-y-4">
            {/* Cliente */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Cliente *
              </label>
              <select
                value={plano.usuario_id}
                onChange={(e) => setPlano(prev => ({ ...prev, usuario_id: e.target.value }))}
                disabled={!!planoId}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white disabled:opacity-50"
              >
                <option value="">Selecione um cliente</option>
                {clientes.map(c => (
                  <option key={c.id} value={c.id}>{c.nome} ({c.email})</option>
                ))}
              </select>
            </div>

            {/* Título */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Título do Plano *
              </label>
              <input
                type="text"
                value={plano.titulo}
                onChange={(e) => setPlano(prev => ({ ...prev, titulo: e.target.value }))}
                placeholder="Ex: Plano de Quitação de Dívidas 2024"
                className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              />
            </div>

            {/* Descrição */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Descrição
              </label>
              <textarea
                value={plano.descricao}
                onChange={(e) => setPlano(prev => ({ ...prev, descricao: e.target.value }))}
                placeholder="Descreva o objetivo geral deste plano..."
                rows={3}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white resize-none"
              />
            </div>

            {/* Datas */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Data de Início
                </label>
                <input
                  type="date"
                  value={plano.data_inicio}
                  onChange={(e) => setPlano(prev => ({ ...prev, data_inicio: e.target.value }))}
                  className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Data de Término (opcional)
                </label>
                <input
                  type="date"
                  value={plano.data_fim}
                  onChange={(e) => setPlano(prev => ({ ...prev, data_fim: e.target.value }))}
                  className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>
            </div>

            {/* Observações Admin */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Observações Internas (não visível para o cliente)
              </label>
              <textarea
                value={plano.observacoes_admin}
                onChange={(e) => setPlano(prev => ({ ...prev, observacoes_admin: e.target.value }))}
                placeholder="Notas internas sobre o plano..."
                rows={2}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white resize-none"
              />
            </div>
          </div>
        </div>

        {/* Objetivos */}
        <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-lg mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
              Objetivos do Plano ({plano.objetivos.length})
            </h2>
            <button
              onClick={() => setMostrarFormObjetivo(!mostrarFormObjetivo)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              Adicionar Objetivo
            </button>
          </div>

          {/* Form Novo Objetivo */}
          {mostrarFormObjetivo && (
            <div className="mb-6 p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600">
              <div className="space-y-4">
                {/* Tipo */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    Tipo de Objetivo
                  </label>
                  <select
                    value={novoObjetivo.tipo}
                    onChange={(e) => setNovoObjetivo(prev => ({ 
                      ...prev, 
                      tipo: e.target.value,
                      item_vinculado_tipo: null,
                      item_vinculado_id: null
                    }))}
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    {Object.entries(TIPOS_OBJETIVOS).map(([key, info]) => (
                      <option key={key} value={key}>
                        {info.icon} {info.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Vincular Item */}
                {tipoObjetivoInfo?.vinculavel && itensDisponiveis.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Vincular a Item Existente (opcional)
                    </label>
                    <select
                      value={novoObjetivo.item_vinculado_id || ''}
                      onChange={(e) => setNovoObjetivo(prev => ({
                        ...prev,
                        item_vinculado_tipo: e.target.value ? tipoObjetivoInfo.tipo_vinculo : null,
                        item_vinculado_id: e.target.value || null
                      }))}
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    >
                      <option value="">Nenhum</option>
                      {itensDisponiveis.map(item => (
                        <option key={item.id} value={item.id}>
                          {item.nome || item.descricao}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Título */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    Título *
                  </label>
                  <input
                    type="text"
                    value={novoObjetivo.titulo}
                    onChange={(e) => setNovoObjetivo(prev => ({ ...prev, titulo: e.target.value }))}
                    placeholder="Ex: Economizar R$ 10.000 para emergências"
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>

                {/* Descrição */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    Descrição
                  </label>
                  <textarea
                    value={novoObjetivo.descricao}
                    onChange={(e) => setNovoObjetivo(prev => ({ ...prev, descricao: e.target.value }))}
                    placeholder="Detalhe o objetivo e os passos necessários..."
                    rows={2}
                    className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Valor Meta */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Valor Meta (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={novoObjetivo.valor_meta || ''}
                      onChange={(e) => setNovoObjetivo(prev => ({ 
                        ...prev, 
                        valor_meta: e.target.value ? parseFloat(e.target.value) : null 
                      }))}
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                  </div>

                  {/* Prazo */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Prazo (dias)
                    </label>
                    <input
                      type="number"
                      value={novoObjetivo.prazo_dias || ''}
                      onChange={(e) => setNovoObjetivo(prev => ({ 
                        ...prev, 
                        prazo_dias: e.target.value ? parseInt(e.target.value) : null 
                      }))}
                      className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Tarefa Manual */}
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="tarefas_manuais"
                    checked={novoObjetivo.tarefas_manuais}
                    onChange={(e) => setNovoObjetivo(prev => ({ ...prev, tarefas_manuais: e.target.checked }))}
                    className="w-4 h-4"
                  />
                  <label htmlFor="tarefas_manuais" className="text-sm text-gray-700 dark:text-gray-300">
                    Requer confirmação manual do cliente
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={handleAdicionarObjetivo}
                    className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors"
                  >
                    Adicionar
                  </button>
                  <button
                    onClick={() => setMostrarFormObjetivo(false)}
                    className="px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg transition-colors"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Lista de Objetivos */}
          {plano.objetivos.length === 0 ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              Nenhum objetivo adicionado. Clique em "Adicionar Objetivo" para começar.
            </div>
          ) : (
            <div className="space-y-3">
              {plano.objetivos.map((obj, index) => (
                <div
                  key={obj.id || index}
                  className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-lg">{TIPOS_OBJETIVOS[obj.tipo]?.icon}</span>
                        <span className="font-medium text-gray-900 dark:text-white">
                          {obj.titulo}
                        </span>
                        {obj.tarefas_manuais && (
                          <span className="text-xs px-2 py-1 bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 rounded">
                            Manual
                          </span>
                        )}
                      </div>
                      {obj.descricao && (
                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                          {obj.descricao}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-3 text-xs text-gray-500 dark:text-gray-400">
                        {obj.valor_meta && (
                          <span>Meta: R$ {obj.valor_meta.toFixed(2)}</span>
                        )}
                        {obj.prazo_dias && (
                          <span>Prazo: {obj.prazo_dias} dias</span>
                        )}
                        {obj.item_vinculado_id && (
                          <span className="text-blue-600 dark:text-blue-400">
                            Vinculado
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleRemoverObjetivo(index, obj.id)}
                      className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ações */}
        <div className="flex gap-3">
          <button
            onClick={() => handleSalvar(false)}
            disabled={salvando}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-gray-600 hover:bg-gray-700 text-white rounded-lg transition-colors disabled:opacity-50"
          >
            <Save className="w-5 h-5" />
            {salvando ? 'Salvando...' : 'Salvar Rascunho'}
          </button>
          <button
            onClick={() => handleSalvar(true)}
            disabled={salvando || plano.objetivos.length === 0}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors disabled:opacity-50"
          >
            <Eye className="w-5 h-5" />
            {salvando ? 'Publicando...' : 'Publicar Plano'}
          </button>
        </div>
      </div>
    </div>
  );
}

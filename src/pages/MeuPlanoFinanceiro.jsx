import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlanosFinanceiros, TIPOS_OBJETIVOS } from '../hooks/usePlanosFinanceiros';
import { useAuth } from '../contexts/AuthContext';
import { 
  FiArrowLeft, 
  FiTarget, 
  FiCheckCircle, 
  FiCircle, 
  FiClock,
  FiTrendingUp,
  FiEdit3,
  FiCalendar
} from 'react-icons/fi';

export default function MeuPlanoFinanceiro() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const { planoAtivo, carregando, concluirTarefaManual, carregarPlanos } = usePlanosFinanceiros(usuario?.id);

  const [objetivoSelecionado, setObjetivoSelecionado] = useState(null);
  const [observacao, setObservacao] = useState('');
  const [salvandoTarefa, setSalvandoTarefa] = useState(false);

  useEffect(() => {
    if (usuario?.id) {
      carregarPlanos();
    }
  }, [usuario?.id]);

  if (carregando) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6 flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Carregando plano...</div>
      </div>
    );
  }

  if (!planoAtivo) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => navigate('/dashboard')}
            className="mb-6 p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors inline-flex items-center gap-2"
          >
            <FiArrowLeft className="w-5 h-5" />
            Voltar
          </button>

          <div className="bg-white dark:bg-gray-800 rounded-xl p-12 text-center">
            <div className="w-20 h-20 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
              <FiTarget className="w-10 h-10 text-gray-400" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
              Nenhum Plano Ativo
            </h2>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              Você ainda não possui um plano financeiro personalizado. Entre em contato com seu consultor para criar um.
            </p>
            <button
              onClick={() => navigate('/consultoria/agendar')}
              className="px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
            >
              Agendar Consultoria
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Calcular estatísticas
  const totalObjetivos = planoAtivo.plano_objetivos?.length || 0;
  const objetivosConcluidos = planoAtivo.plano_objetivos?.filter(obj => 
    obj.progresso_percentual === 100
  ).length || 0;
  const progressoGeral = totalObjetivos > 0 
    ? Math.round((objetivosConcluidos / totalObjetivos) * 100)
    : 0;

  const tarefasManuaisPendentes = planoAtivo.plano_objetivos?.filter(obj =>
    obj.tarefas_manuais && !obj.concluido_manualmente && obj.progresso_percentual < 100
  ).length || 0;

  const handleConcluirTarefa = async (objetivoId) => {
    try {
      setSalvandoTarefa(true);
      await concluirTarefaManual(objetivoId, observacao.trim() || null);
      await carregarPlanos();
      setObjetivoSelecionado(null);
      setObservacao('');
      alert('Tarefa marcada como concluída! Seu consultor será notificado.');
    } catch (err) {
      console.error('Erro ao concluir tarefa:', err);
      alert('Erro ao concluir tarefa: ' + err.message);
    } finally {
      setSalvandoTarefa(false);
    }
  };

  const getStatusColor = (progresso) => {
    if (progresso === 100) return 'text-green-600 dark:text-green-400';
    if (progresso >= 50) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-gray-600 dark:text-gray-400';
  };

  const getStatusIcon = (objetivo) => {
    if (objetivo.progresso_percentual === 100) {
      return <FiCheckCircle className="w-5 h-5 text-green-600" />;
    }
    if (objetivo.tarefas_manuais && !objetivo.concluido_manualmente) {
      return <FiClock className="w-5 h-5 text-orange-600" />;
    }
    return <FiCircle className="w-5 h-5 text-gray-400" />;
  };

  const formatarData = (data) => {
    if (!data) return null;
    return new Date(data).toLocaleDateString('pt-BR');
  };

  const calcularDiasRestantes = () => {
    if (!planoAtivo.data_fim) return null;
    const hoje = new Date();
    const fim = new Date(planoAtivo.data_fim);
    const diff = Math.ceil((fim - hoje) / (1000 * 60 * 60 * 24));
    return diff;
  };

  const diasRestantes = calcularDiasRestantes();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <button
            onClick={() => navigate('/dashboard')}
            className="mb-4 p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors inline-flex items-center gap-2"
          >
            <FiArrowLeft className="w-5 h-5" />
            Voltar para Home
          </button>

          <div className="bg-gradient-to-r from-purple-600 to-blue-600 rounded-2xl p-8 text-white">
            <div className="flex items-start justify-between mb-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <FiTarget className="w-6 h-6" />
                  <span className="text-sm opacity-90">Seu Plano Financeiro</span>
                </div>
                <h1 className="text-3xl font-bold mb-2">
                  {planoAtivo.titulo}
                </h1>
                {planoAtivo.descricao && (
                  <p className="text-white/90 max-w-2xl">
                    {planoAtivo.descricao}
                  </p>
                )}
              </div>
              <div className="text-right">
                <div className="text-5xl font-bold mb-1">{progressoGeral}%</div>
                <div className="text-sm opacity-90">Concluído</div>
              </div>
            </div>

            {/* Info adicional */}
            <div className="flex flex-wrap gap-4 text-sm">
              <div className="flex items-center gap-2">
                <FiCalendar className="w-4 h-4" />
                <span>Início: {formatarData(planoAtivo.data_inicio)}</span>
              </div>
              {planoAtivo.data_fim && (
                <div className="flex items-center gap-2">
                  <FiCalendar className="w-4 h-4" />
                  <span>
                    Término: {formatarData(planoAtivo.data_fim)}
                    {diasRestantes !== null && diasRestantes > 0 && (
                      <span className="ml-1 opacity-75">
                        ({diasRestantes} dias restantes)
                      </span>
                    )}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <FiTrendingUp className="w-4 h-4" />
                <span>{objetivosConcluidos} de {totalObjetivos} objetivos concluídos</span>
              </div>
            </div>
          </div>
        </div>

        {/* Alertas */}
        {tarefasManuaisPendentes > 0 && (
          <div className="mb-6 p-4 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-xl">
            <div className="flex items-center gap-3">
              <FiClock className="w-5 h-5 text-orange-600 dark:text-orange-400 flex-shrink-0" />
              <div>
                <p className="font-medium text-orange-900 dark:text-orange-200">
                  Você tem {tarefasManuaisPendentes} tarefa(s) aguardando sua confirmação
                </p>
                <p className="text-sm text-orange-700 dark:text-orange-300">
                  Marque como concluída quando finalizar cada ação
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Grid de Objetivos */}
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">
            Objetivos do Plano
          </h2>

          {!planoAtivo.plano_objetivos || planoAtivo.plano_objetivos.length === 0 ? (
            <div className="bg-white dark:bg-gray-800 rounded-xl p-8 text-center text-gray-500 dark:text-gray-400">
              Nenhum objetivo cadastrado ainda.
            </div>
          ) : (
            <div className="grid gap-4">
              {planoAtivo.plano_objetivos.map(objetivo => {
                const tipoInfo = TIPOS_OBJETIVOS[objetivo.tipo];
                const isExpanded = objetivoSelecionado?.id === objetivo.id;

                return (
                  <div
                    key={objetivo.id}
                    className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-gray-700"
                  >
                    {/* Header do objetivo */}
                    <div className="flex items-start gap-4 mb-4">
                      <div className="flex-shrink-0">
                        {getStatusIcon(objetivo)}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-start justify-between mb-2">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-2xl">{tipoInfo?.icon}</span>
                              <h3 className="font-bold text-gray-900 dark:text-white">
                                {objetivo.titulo}
                              </h3>
                            </div>
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                              {tipoInfo?.label}
                            </p>
                          </div>
                          <div className="text-right">
                            <div className={`text-2xl font-bold ${getStatusColor(objetivo.progresso_percentual)}`}>
                              {objetivo.progresso_percentual}%
                            </div>
                          </div>
                        </div>

                        {objetivo.descricao && (
                          <p className="text-sm text-gray-700 dark:text-gray-300 mb-3">
                            {objetivo.descricao}
                          </p>
                        )}

                        {/* Barra de progresso */}
                        <div className="mb-3">
                          <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-purple-600 to-blue-600 transition-all duration-500"
                              style={{ width: `${objetivo.progresso_percentual}%` }}
                            />
                          </div>
                        </div>

                        {/* Metadados */}
                        <div className="flex flex-wrap gap-4 text-sm text-gray-600 dark:text-gray-400 mb-3">
                          {objetivo.valor_meta && (
                            <div>
                              <span className="font-medium">Meta:</span> R$ {objetivo.valor_meta.toFixed(2)}
                            </div>
                          )}
                          {objetivo.valor_atual !== null && objetivo.valor_meta && (
                            <div>
                              <span className="font-medium">Atual:</span> R$ {objetivo.valor_atual.toFixed(2)}
                            </div>
                          )}
                          {objetivo.prazo_dias && (
                            <div>
                              <span className="font-medium">Prazo:</span> {objetivo.prazo_dias} dias
                            </div>
                          )}
                          {objetivo.item_vinculado_id && (
                            <div className="text-blue-600 dark:text-blue-400">
                              Vinculado a item existente
                            </div>
                          )}
                        </div>

                        {/* Badges de status */}
                        <div className="flex flex-wrap gap-2">
                          {objetivo.progresso_percentual === 100 && (
                            <span className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs font-medium rounded-full">
                              Concluído
                            </span>
                          )}
                          {objetivo.tarefas_manuais && !objetivo.concluido_manualmente && objetivo.progresso_percentual < 100 && (
                            <span className="px-3 py-1 bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 text-xs font-medium rounded-full">
                              Aguardando sua confirmação
                            </span>
                          )}
                          {objetivo.concluido_manualmente && (
                            <span className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-xs font-medium rounded-full">
                              Confirmado manualmente
                            </span>
                          )}
                        </div>

                        {/* Observações do cliente */}
                        {objetivo.observacoes_cliente && (
                          <div className="mt-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                              Suas Observações:
                            </p>
                            <p className="text-sm text-gray-700 dark:text-gray-300">
                              {objetivo.observacoes_cliente}
                            </p>
                          </div>
                        )}

                        {/* Ação para tarefas manuais */}
                        {objetivo.tarefas_manuais && !objetivo.concluido_manualmente && objetivo.progresso_percentual < 100 && (
                          <div className="mt-4">
                            {isExpanded ? (
                              <div className="p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                                  Adicionar observação (opcional):
                                </label>
                                <textarea
                                  value={observacao}
                                  onChange={(e) => setObservacao(e.target.value)}
                                  placeholder="Descreva como você completou esta tarefa..."
                                  rows={3}
                                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white resize-none mb-3"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handleConcluirTarefa(objetivo.id)}
                                    disabled={salvandoTarefa}
                                    className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors disabled:opacity-50"
                                  >
                                    {salvandoTarefa ? 'Salvando...' : 'Confirmar Conclusão'}
                                  </button>
                                  <button
                                    onClick={() => {
                                      setObjetivoSelecionado(null);
                                      setObservacao('');
                                    }}
                                    className="px-4 py-2 bg-gray-500 hover:bg-gray-600 text-white rounded-lg transition-colors"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                onClick={() => setObjetivoSelecionado(objetivo)}
                                className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
                              >
                                <FiCheckCircle className="w-4 h-4" />
                                Marcar como Concluído
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Histórico de atualizações */}
        <div className="mt-8 bg-white dark:bg-gray-800 rounded-xl p-6">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Histórico
          </h3>
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full" />
              <span className="text-gray-600 dark:text-gray-400">
                Plano criado em {formatarData(planoAtivo.criado_em)}
              </span>
            </div>
            {planoAtivo.atualizado_em && planoAtivo.atualizado_em !== planoAtivo.criado_em && (
              <div className="flex items-center gap-3 text-sm">
                <div className="w-2 h-2 bg-blue-500 rounded-full" />
                <span className="text-gray-600 dark:text-gray-400">
                  Última atualização em {formatarData(planoAtivo.atualizado_em)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* CTA */}
        <div className="mt-6 text-center">
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
            Dúvidas sobre seu plano financeiro?
          </p>
          <button
            onClick={() => navigate('/consultoria/agendar')}
            className="px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
          >
            Agendar Consultoria
          </button>
        </div>
      </div>
    </div>
  );
}

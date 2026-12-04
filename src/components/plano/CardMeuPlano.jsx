import { useNavigate } from 'react-router-dom';
import { usePlanosFinanceiros } from '../../hooks/usePlanosFinanceiros';
import { useAuth } from '../../contexts/AuthContext';
import { FiTarget, FiTrendingUp, FiChevronRight } from 'react-icons/fi';

export default function CardMeuPlano() {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const { planoAtivo, carregando } = usePlanosFinanceiros(usuario?.id);

  if (carregando || !planoAtivo) {
    return null;
  }

  // Calcular progresso geral
  const objetivosConcluidos = planoAtivo.plano_objetivos?.filter(obj => 
    obj.progresso_percentual === 100
  ).length || 0;
  const totalObjetivos = planoAtivo.plano_objetivos?.length || 0;
  const progressoGeral = totalObjetivos > 0 
    ? Math.round((objetivosConcluidos / totalObjetivos) * 100)
    : 0;

  // Próximas tarefas pendentes
  const tarefasPendentes = planoAtivo.plano_objetivos?.filter(obj =>
    obj.tarefas_manuais && !obj.concluido_manualmente && obj.progresso_percentual < 100
  ).slice(0, 2) || [];

  return (
    <div className="bg-gradient-to-br from-purple-50 to-blue-50 dark:from-purple-900/20 dark:to-blue-900/20 rounded-2xl p-6 border border-purple-200 dark:border-purple-800">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-purple-600 rounded-xl">
            <FiTarget className="w-6 h-6 text-white" />
          </div>
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white">
              Meu Plano Financeiro
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {planoAtivo.titulo}
            </p>
          </div>
        </div>
        <button
          onClick={() => navigate('/planos/meu')}
          className="p-2 hover:bg-white/50 dark:hover:bg-gray-700/50 rounded-lg transition-colors"
        >
          <FiChevronRight className="w-5 h-5 text-gray-600 dark:text-gray-400" />
        </button>
      </div>

      {/* Progresso Geral */}
      <div className="mb-4">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="text-gray-700 dark:text-gray-300 font-medium">
            Progresso Geral
          </span>
          <span className="text-purple-600 dark:text-purple-400 font-bold">
            {progressoGeral}%
          </span>
        </div>
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-purple-600 to-blue-600 transition-all duration-500"
            style={{ width: `${progressoGeral}%` }}
          />
        </div>
        <div className="flex items-center gap-2 mt-2 text-xs text-gray-600 dark:text-gray-400">
          <FiTrendingUp className="w-4 h-4" />
          <span>
            {objetivosConcluidos} de {totalObjetivos} objetivos concluídos
          </span>
        </div>
      </div>

      {/* Descrição */}
      {planoAtivo.descricao && (
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-4 line-clamp-2">
          {planoAtivo.descricao}
        </p>
      )}

      {/* Tarefas Pendentes */}
      {tarefasPendentes.length > 0 && (
        <div className="space-y-2 mb-4">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300 uppercase">
            Próximas Ações
          </p>
          {tarefasPendentes.map(tarefa => (
            <div
              key={tarefa.id}
              className="flex items-center gap-2 p-2 bg-white/60 dark:bg-gray-800/60 rounded-lg"
            >
              <div className="w-2 h-2 bg-orange-500 rounded-full flex-shrink-0" />
              <span className="text-sm text-gray-700 dark:text-gray-300 line-clamp-1">
                {tarefa.titulo}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* CTA */}
      <button
        onClick={() => navigate('/planos/meu')}
        className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-xl transition-colors"
      >
        Ver Detalhes do Plano
      </button>
    </div>
  );
}

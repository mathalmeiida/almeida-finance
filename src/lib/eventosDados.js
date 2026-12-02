// Aviso de alteração de dados financeiros entre telas abertas na mesma aba.
// Os hooks de dados são instâncias independentes: quando um deles grava
// (criar/editar/excluir/pagar), os demais não ficam sabendo. Quem grava chama
// avisarDadosAlterados; quem exibe totais derivados (ex.: Custo de Vida)
// escuta com ouvirDadosAlterados e relê os dados. Chamar só após escritas
// bem-sucedidas, nunca em leituras (evita laço de recarga).

const ouvintes = new Set()

export function avisarDadosAlterados(origem) {
  for (const ouvinte of [...ouvintes]) {
    try {
      ouvinte(origem)
    } catch (err) {
      console.error('[eventosDados] ouvinte falhou:', err)
    }
  }
}

export function ouvirDadosAlterados(ouvinte) {
  ouvintes.add(ouvinte)
  return () => { ouvintes.delete(ouvinte) }
}

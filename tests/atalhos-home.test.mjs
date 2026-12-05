// Testes das regras de personalização dos atalhos da Home — lib PURA (sem React/supabase).
import {
  CATALOGO_ATALHOS, ATALHOS_DESKTOP, atalhosDesktop, configPadraoAtalhos, normalizarConfigAtalhos, atalhosVisiveis,
  moverAtalho, reposicionarAtalho, alternarOcultoAtalho, alternarFavoritoAtalho, configsAtalhosIguais,
} from '../src/lib/atalhosHome.js'

let falhas = 0
function assert(nome, cond, det = '') { if (!cond) falhas++; console.log(`${cond ? 'PASS' : 'FALHA'} — ${nome} ${det}`) }
const ids = lista => lista.map(a => a.id)
const PRIORIDADE = 'gastar-hoje,cartoes,metas,investimentos,projecao,parcelamentos'

console.log('# Catálogo e padrão')
const padrao = configPadraoAtalhos()
assert('ordem do celular: prioritários primeiro', padrao.ordem.slice(0, 6).join() === PRIORIDADE)
assert('sem duplicar o menu inferior (Registrar, Calendário, Consultoria)', !CATALOGO_ATALHOS.some(a => ['registrar-gasto', 'calendario', 'consultoria'].includes(a.id)))
assert('um único acesso ao simulador de compra', CATALOGO_ATALHOS.filter(a => a.rota === '/posso-comprar').length === 1)
assert('Receitas e Despesas abrem páginas próprias', CATALOGO_ATALHOS.find(a => a.id === 'receitas').rota === '/receitas' && CATALOGO_ATALHOS.find(a => a.id === 'despesas').rota === '/despesas')
assert('nenhum destino repetido', new Set(CATALOGO_ATALHOS.map(a => a.rota || `modal:${a.modal}`)).size === CATALOGO_ATALHOS.length)
assert('computador: principais na ordem', ids(atalhosDesktop(padrao)).join() === PRIORIDADE && ATALHOS_DESKTOP.length === 6)
assert('computador respeita ocultos e favoritos', ids(atalhosDesktop(alternarFavoritoAtalho(alternarOcultoAtalho(padrao, 'metas'), 'projecao'))).join() === 'projecao,gastar-hoje,cartoes,investimentos,parcelamentos')
const v1 = normalizarConfigAtalhos({ versao: 1, ordem: ['e-se', 'registrar-gasto', 'receitas'], ocultos: ['e-se'], favoritos: [] })
assert('config antiga: prioritários no início, ordem e ocultos preservados, ids removidos descartados', v1.ordem.slice(0, 8).join() === `${PRIORIDADE},e-se,receitas` && v1.ocultos.join() === 'e-se' && v1.versao === 5 && !v1.ordem.includes('registrar-gasto'))
assert('config v5 não é reordenada', normalizarConfigAtalhos({ versao: 5, ordem: ['metas', 'receitas'] }).ordem.slice(0, 2).join() === 'metas,receitas')
assert('ids únicos no catálogo', new Set(CATALOGO_ATALHOS.map(a => a.id)).size === CATALOGO_ATALHOS.length)
assert('todo atalho tem rota OU modal', CATALOGO_ATALHOS.every(a => !!a.rota !== !!a.modal))
assert('Central de Importação aponta para a página unificada', CATALOGO_ATALHOS.find(a => a.id === 'importacao')?.rota === '/central-importacao')
assert('padrão mostra todos', atalhosVisiveis(padrao).length === CATALOGO_ATALHOS.length)

console.log('\n# Normalização de dados vindos do banco')
assert('null → padrão', configsAtalhosIguais(normalizarConfigAtalhos(null), padrao))
assert('array/strings inválidos → padrão', configsAtalhosIguais(normalizarConfigAtalhos('x'), padrao) && configsAtalhosIguais(normalizarConfigAtalhos([1, 2]), padrao))
const sujo = normalizarConfigAtalhos({ versao: 5, ordem: ['metas', 'metas', 'inexistente', 42], ocultos: ['nada', 'e-se'], favoritos: ['<script>'] })
assert('remove duplicados e desconhecidos', sujo.ordem[0] === 'metas' && sujo.ordem.filter(i => i === 'metas').length === 1 && !sujo.ordem.includes('inexistente'))
assert('acrescenta atalhos novos do catálogo', sujo.ordem.length === CATALOGO_ATALHOS.length)
assert('ocultos/favoritos filtrados', JSON.stringify(sujo.ocultos) === '["e-se"]' && sujo.favoritos.length === 0)

console.log('\n# Ocultar / favoritar')
let c = alternarOcultoAtalho(padrao, 'simular-compra')
assert('ocultar remove da Home', !ids(atalhosVisiveis(c)).includes('simular-compra'))
c = alternarOcultoAtalho(c, 'simular-compra')
assert('mostrar de novo', ids(atalhosVisiveis(c)).includes('simular-compra'))
c = alternarFavoritoAtalho(padrao, 'projecao')
assert('favorito vai para o início', ids(atalhosVisiveis(c))[0] === 'projecao')
c = alternarOcultoAtalho(c, 'projecao')
assert('ocultar favorito remove dos favoritos', !c.favoritos.includes('projecao') && !ids(atalhosVisiveis(c)).includes('projecao'))
c = alternarOcultoAtalho(padrao, 'metas'); c = alternarFavoritoAtalho(c, 'metas')
assert('favoritar oculto torna visível', ids(atalhosVisiveis(c))[0] === 'metas')
let todosOcultos = padrao
for (const a of CATALOGO_ATALHOS) todosOcultos = alternarOcultoAtalho(todosOcultos, a.id)
assert('nunca oculta todos (mínimo 1 visível)', atalhosVisiveis(todosOcultos).length === 1)

console.log('\n# Reordenar')
c = moverAtalho(padrao, 'cartoes', 1)
assert('mover para baixo', c.ordem[1] === 'metas' && c.ordem[2] === 'cartoes')
assert('mover além do limite não altera', configsAtalhosIguais(moverAtalho(padrao, 'gastar-hoje', -1), padrao))
c = reposicionarAtalho(padrao, 'metas', 'gastar-hoje')
assert('arrastar e soltar no topo', c.ordem[0] === 'metas' && c.ordem[1] === 'gastar-hoje')
assert('reposicionar preserva todos os itens', c.ordem.length === CATALOGO_ATALHOS.length)

console.log('\n# Somente leitura (consultoria)')
assert('oculta importação', !ids(atalhosVisiveis(padrao, { somenteLeitura: true })).includes('importacao'))

console.log(falhas === 0 ? '\nOK — todos os testes passaram' : `\n${falhas} FALHA(S)`)
process.exit(falhas === 0 ? 0 : 1)

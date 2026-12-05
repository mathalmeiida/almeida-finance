// Almeida Empresas: progresso do card "Configure sua empresa", papéis e permissões
// (libs puras) e verificação estática das Homes (sem grade inferior de atalhos).
import { readFileSync } from 'fs'
import { ETAPAS_EMPRESA, etapasConcluidas, progressoEmpresa } from '../src/lib/configuracaoEmpresa.js'
import { permissoesPadrao, permissoesEfetivas, papeisConviteEmpresa, papeisAlteracaoEmpresa, ehAdminEmpresa } from '../src/lib/empresaPermissoes.js'
import { resumoEmpresa } from '../src/lib/empresaFinanceiro.js'
let falhas = 0
const assert = (nome, cond) => { if (!cond) falhas++; console.log((cond ? 'PASS' : 'FALHA') + ' — ' + nome) }
const ler = p => readFileSync(new URL(p, import.meta.url), 'utf8')

console.log('# Etapas do card')
const ids = ETAPAS_EMPRESA.map(e => e.id)
assert('oito etapas pedidas, sem equipe', ids.join() === 'dados,saldo,receitas,despesas,cartoes,pro_labore,reserva,notificacoes' && !ids.includes('equipe'))
assert('"Não possuo" nas etapas opcionais de cadastro', ETAPAS_EMPRESA.filter(e => e.naoPossui).map(e => e.id).join() === 'receitas,despesas,cartoes,pro_labore,reserva')
assert('cada cadastro abre o formulário do financeiro', ETAPAS_EMPRESA.filter(e => e.novo).map(e => e.novo).join() === 'receita,despesa,cartao,pro-labore')

const vazio = etapasConcluidas({})
let p = progressoEmpresa({ concluidas: vazio })
assert('empresa nova: 0 de 8', p.feitas === 0 && p.total === 8 && p.percentual === 0)
assert('sem push no aparelho: notificações fora do total', progressoEmpresa({ concluidas: vazio, pushSuportado: false }).total === 7)

const zero = etapasConcluidas({ config: { saldoInformado: true, saldo: 0 } })
assert('saldo inicial zero conclui a etapa de saldo', zero.saldo === true)
assert('saldo não informado não conclui', etapasConcluidas({ config: { saldoInformado: false, saldo: 0 } }).saldo === false)

const L = [
  { tipo: 'receita', categoria: 'vendas' },
  { tipo: 'despesa', categoria: 'cartao' },
  { tipo: 'despesa', categoria: 'pro_labore' },
]
const c1 = etapasConcluidas({ config: { saldoInformado: true, dadosInformados: true }, lancamentos: L, metas: [{ tipo: 'faturamento' }] })
assert('receita real conclui receitas', c1.receitas)
assert('fatura de cartão conclui cartões', c1.cartoes)
assert('pró-labore conclui pró-labore', c1.pro_labore)
assert('cartão e pró-labore não contam como despesas comuns', c1.despesas === false)
assert('meta de faturamento não conta como reserva', c1.reserva === false)
p = progressoEmpresa({ concluidas: c1, naoPossui: ['despesas'] })
assert('"Não possuo" conta como concluído (6 de 8)', p.feitas === 6 && p.percentual === 75)
const tudo = etapasConcluidas({ config: { saldoInformado: true, dadosInformados: true }, lancamentos: [...L, { tipo: 'despesa', categoria: 'aluguel' }], metas: [{ tipo: 'reserva' }], pushAtivo: true })
assert('tudo preenchido: 100% (card some)', progressoEmpresa({ concluidas: tudo }).percentual === 100)

console.log('\n# Cálculo do saldo com saldo inicial zero')
const H = '2026-12-08'
const r = resumoEmpresa({ lancamentos: [{ id: 'a', tipo: 'receita', situacao: 'realizado', valor_centavos: 15000, data: '2026-12-05', categoria: 'vendas' }, { id: 'b', tipo: 'despesa', situacao: 'realizado', valor_centavos: 4000, data: '2026-12-06', categoria: 'aluguel' }], movimentos: [], saldoInicial: 0, saldoInicialData: '2026-12-01', hoje: H })
assert('saldo = 0 + 150,00 − 40,00', r.saldo === 11000)

console.log('\n# Papéis e permissões (espelho do banco)')
assert('titular e admin: acesso total', Object.values(permissoesEfetivas('titular', { ver_financeiro: false })).every(Boolean) && Object.values(permissoesPadrao('admin')).every(Boolean))
assert('gestor antigo mantém o acesso de antes', Object.values(permissoesPadrao('gestor')).every(Boolean))
const pc = permissoesPadrao('colaborador')
assert('colaborador: só visualizar por padrão', pc.ver_financeiro && !pc.lancar && !pc.pagar && !pc.relatorios)
assert('permissão do servidor prevalece', permissoesEfetivas('colaborador', { ver_financeiro: true, lancar: true, pagar: false, relatorios: false }).lancar === true)
assert('sem visualizar, nada mais vale', !permissoesEfetivas('colaborador', { ver_financeiro: false, lancar: true, pagar: true, relatorios: true }).lancar)
assert('valores não booleanos não ampliam', !permissoesEfetivas('colaborador', { ver_financeiro: 'true', lancar: 1 }).ver_financeiro)
assert('papel desconhecido: nada', !Object.values(permissoesPadrao('outro')).some(Boolean))
assert('convites do titular: Administrador e Colaborador', papeisConviteEmpresa('titular').join() === 'admin,colaborador')
assert('convites do administrador: só Colaborador', papeisConviteEmpresa('admin').join() === 'colaborador')
assert('Gestor nunca aparece em novos convites', !papeisConviteEmpresa('titular').includes('gestor') && !papeisConviteEmpresa('admin').includes('gestor'))
assert('Gestor só aparece para quem já é gestor', papeisAlteracaoEmpresa('titular', 'gestor').includes('gestor') && !papeisAlteracaoEmpresa('titular', 'colaborador').includes('gestor'))
assert('administração: titular e admin', ehAdminEmpresa('titular') && ehAdminEmpresa('admin') && !ehAdminEmpresa('gestor') && !ehAdminEmpresa('colaborador'))

console.log('\n# Homes: somente o carrossel de atalhos')
const fam = ler('../src/pages/FamiliaHome.jsx'), emp = ler('../src/pages/EmpresaHome.jsx'), acessos = ler('../src/pages/Acessos.jsx')
const grades = src => (src.match(/<GradeAbas\b[^>]*>/g) || [])
assert('Família: toda GradeAbas sem grade (só painel do atalho)', grades(fam).length === 2 && grades(fam).every(t => /\bsemGrade\b/.test(t)))
assert('Empresas: toda GradeAbas sem grade (só painel do atalho)', grades(emp).length === 1 && grades(emp).every(t => /\bsemGrade\b/.test(t)))
assert('Família e Empresas mantêm o carrossel personalizável', /<AtalhosAmbiente ambiente="familia"/.test(fam) && /<AtalhosAmbiente ambiente="empresas"/.test(emp))
assert('Família: atalhos de organização e planejamento no carrossel', /\.\.\.itensOrg\.map/.test(fam) && /\.\.\.itensPlan\.map/.test(fam))
assert('Família preserva calendário, saldo e movimentações', /CalendarioFinanceiroHome/.test(fam) && /aria-label="Saldo familiar"/.test(fam) && /id="sec-lancamentos"/.test(fam))
assert('Empresas: card de configuração da empresa (não o pessoal)', /<ConfiguracaoEmpresa /.test(emp) && !/CardConfiguracaoInicial/.test(emp))
assert('Acessos: papéis de convite pela regra nova', /papeisConviteEmpresa\(/.test(acessos) && !/\['admin','gestor','colaborador'\]/.test(acessos))
assert('sem gráficos nas telas alteradas', ![fam, emp, acessos, ler('../src/components/ambientes/ConfiguracaoEmpresa.jsx')].some(s => /from 'recharts'/.test(s)))

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK — configuração e permissões empresariais')
if (falhas) process.exitCode = 1

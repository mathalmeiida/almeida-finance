import React, { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useOcultarValores } from '../contexts/OcultarValoresContext'
import { useEmpresaPainel } from '../hooks/useEmpresaPainel'
import { useTabelaEmpresa } from '../hooks/useTabelaEmpresa'
import { saudeEmpresa } from '../lib/empresaGestao'
import { criarMoeda, Aviso } from '../components/empresas/modulos/comum'
import ContatosEmpresa from '../components/empresas/modulos/ContatosEmpresa'
import OrcamentosEmpresa from '../components/empresas/modulos/OrcamentosEmpresa'
import CobrancasEmpresa from '../components/empresas/modulos/CobrancasEmpresa'
import PrecosEmpresa from '../components/empresas/modulos/PrecosEmpresa'
import FechamentoEmpresa from '../components/empresas/modulos/FechamentoEmpresa'
import ContadorEmpresa from '../components/empresas/modulos/ContadorEmpresa'
import DocumentosEmpresa from '../components/empresas/modulos/DocumentosEmpresa'
import NotificacoesEmpresa from '../components/empresas/modulos/NotificacoesEmpresa'
import SaudeEmpresa from '../components/empresas/modulos/SaudeEmpresa'

// Módulos de gestão do Almeida Empresas abertos por /empresas?modulo=...
// (mesmo layout e menus da Home da empresa; sem rotas novas no App).
export const MODULOS = {
  contatos: { titulo: 'Clientes e fornecedores', sub: 'Cadastro e histórico financeiro de cada um' },
  orcamentos: { titulo: 'Orçamentos', sub: 'Proposta, aprovação e conversão em venda' },
  cobrancas: { titulo: 'Cobranças', sub: 'Quem deve, há quanto tempo e o que foi combinado' },
  precos: { titulo: 'Preços, margens e equilíbrio', sub: 'Quanto cobrar e quanto vender para não ter prejuízo' },
  fechamento: { titulo: 'Fechamento mensal', sub: 'Conferir e travar os números do mês' },
  contador: { titulo: 'Exportar para o contador', sub: 'Planilha com tudo o que o contador precisa' },
  documentos: { titulo: 'Central de documentos', sub: 'Notas, boletos, recibos e contratos da empresa' },
  notificacoes: { titulo: 'Notificações da empresa', sub: 'Aviso diário de contas a pagar e a receber' },
  saude: { titulo: 'Saúde financeira', sub: 'Nota de 0 a 100 com o que melhorar' },
}
const PRECISA_CONTATOS = ['contatos', 'orcamentos', 'cobrancas', 'contador']
const PRECISA_DOCS = ['documentos', 'fechamento', 'contador']

export default function EmpresaModulos({ empresa, modulo, usuarioId }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { ocultar } = useOcultarValores()
  const info = MODULOS[modulo]
  const p = useEmpresaPainel(empresa.id)
  const contatos = useTabelaEmpresa(PRECISA_CONTATOS.includes(modulo) ? empresa.id : null, 'af_empresa_contatos', { campos: 'id,nome,tipo,documento,email,telefone', ordem: 'nome', crescente: true })
  const docs = useTabelaEmpresa(PRECISA_DOCS.includes(modulo) ? empresa.id : null, 'af_empresa_documentos', { campos: 'id,nome,categoria,competencia,lancamento_id,caminho,tamanho_bytes,tipo_mime,criado_em' })
  const moeda = criarMoeda(ocultar, p.carregando)
  const saude = useMemo(() => saudeEmpresa({ lancamentos: p.lancamentos, movimentos: p.movimentos, saldoInicial: p.config.saldo, saldoInicialData: p.config.data }), [p.lancamentos, p.movimentos, p.config])
  const pode = ['titular', 'admin', 'gestor'].includes(empresa.papel)
  const administra = ['titular', 'admin'].includes(empresa.papel)
  if (!info) return <div className="card space-y-2"><p className="text-sm">Página não encontrada.</p><button type="button" className="btn-primary" onClick={() => navigate('/empresas')}>Voltar ao início da empresa</button></div>
  const comum = { empresa, painel: p, pode, administra, moeda }

  return (
    <div className="space-y-3" data-modulo={modulo}>
      <div className="flex items-start gap-2">
        <button type="button" onClick={() => navigate('/empresas')} className="touch-target rounded-xl text-marca hover:bg-marca-100" aria-label="Voltar ao início da empresa"><ArrowLeft size={20} /></button>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-gray-900">{info.titulo}</h1>
          <p className="text-xs text-gray-500">{info.sub}</p>
        </div>
      </div>
      <Aviso>{p.erro}</Aviso>
      {p.legado ? <Aviso>Este banco ainda não tem o financeiro completo do Almeida Empresas.</Aviso> : <>
        {modulo === 'contatos' && <ContatosEmpresa {...comum} />}
        {modulo === 'orcamentos' && <OrcamentosEmpresa {...comum} contatos={contatos.linhas} onConvertido={p.recarregar} />}
        {modulo === 'cobrancas' && <CobrancasEmpresa {...comum} contatos={contatos.linhas} />}
        {modulo === 'precos' && <PrecosEmpresa {...comum} />}
        {modulo === 'fechamento' && <FechamentoEmpresa {...comum} documentos={docs.linhas} titular={empresa.papel === 'titular'} />}
        {modulo === 'contador' && <ContadorEmpresa {...comum} contatos={contatos.linhas} documentos={docs.linhas} mesInicial={params.get('mes')} />}
        {modulo === 'documentos' && <DocumentosEmpresa {...comum} docs={docs} lancamentos={p.lancamentos} />}
        {modulo === 'notificacoes' && <NotificacoesEmpresa empresa={empresa} usuarioId={usuarioId} />}
        {modulo === 'saude' && <SaudeEmpresa saude={saude} carregando={p.carregando} />}
      </>}
    </div>
  )
}

import React, { useMemo, useState } from 'react'
import { FileSpreadsheet, Download } from 'lucide-react'
import { pacoteContador, csvDaPlanilha, mesesFechaveis } from '../../../lib/empresaGestao'
import { traduzirErro } from '../../../lib/errosAmigaveis'
import { Aviso, useAcao, mesBR } from './comum'

const ultimoDia = mes => { const [a, m] = mes.split('-').map(Number); return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` }
const nomeArquivo = (empresa, ini, fim, ext) => `${String(empresa).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase().slice(0, 40)}-contador-${ini}${ini === fim ? '' : '-a-' + fim}.${ext}`
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Pacote para o contador: planilha com resumo (DRE por mês), movimentações,
// estornos, contas em aberto, cadastro e lista de documentos do período.
export default function ContadorEmpresa({ empresa, painel, contatos = [], documentos = [], mesInicial }) {
  const meses = mesesFechaveis(undefined, 24)
  const [ini, setIni] = useState(mesInicial && /^\d{4}-\d{2}$/.test(mesInicial) ? mesInicial : meses[0])
  const [fim, setFim] = useState(mesInicial && /^\d{4}-\d{2}$/.test(mesInicial) ? mesInicial : meses[0])
  const [aba, setAba] = useState('Movimentações')
  const a = useAcao(traduzirErro)
  const inicio = ini <= fim ? ini : fim, final = ini <= fim ? fim : ini
  const pacote = useMemo(() => pacoteContador({ empresaNome: empresa.nome, inicio: `${inicio}-01`, fim: ultimoDia(final), lancamentos: painel.lancamentos, movimentos: painel.movimentos, contatos, documentos, saldoInicial: painel.config.saldo, saldoInicialData: painel.config.data }), [empresa.nome, inicio, final, painel, contatos, documentos])
  const opcoes = [...new Set([meses[0], ...meses, inicio, final])].sort().reverse()

  function excel() {
    a.rodar(async () => {
      const XLSX = await import('xlsx')
      const wb = XLSX.utils.book_new()
      for (const [nome, linhas] of Object.entries(pacote)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome.slice(0, 31))
      const dados = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
      baixar(new Blob([dados], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nomeArquivo(empresa.nome, inicio, final, 'xlsx'))
    }, 'Planilha gerada.')
  }
  function csv() {
    baixar(new Blob([csvDaPlanilha(pacote[aba])], { type: 'text/csv;charset=utf-8' }), nomeArquivo(empresa.nome, inicio, final, aba.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-').toLowerCase() + '.csv'))
  }

  return (
    <div className="space-y-3">
      <Aviso>{a.erro}</Aviso>
      <Aviso tipo="ok" onFechar={() => a.setAviso('')}>{a.aviso}</Aviso>
      <section className="card space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="label block">De<select className="input mt-1" aria-label="Mês inicial" value={ini} onChange={e => setIni(e.target.value)}>{opcoes.map(m => <option key={m} value={m}>{mesBR(m)}</option>)}</select></label>
          <label className="label block">Até<select className="input mt-1" aria-label="Mês final" value={fim} onChange={e => setFim(e.target.value)}>{opcoes.map(m => <option key={m} value={m}>{mesBR(m)}</option>)}</select></label>
        </div>
        <ul className="text-sm divide-y divide-gray-100" data-testid="conteudo-pacote">
          {Object.entries(pacote).map(([nome, linhas]) => <li key={nome} className="flex justify-between py-1.5"><span className="text-gray-600">{nome}</span><span className="tabular-nums text-gray-900">{nome === 'Resumo' ? `${Math.max(0, linhas.length - 8)} mês(es)` : `${Math.max(0, linhas.length - 1)} linha(s)`}</span></li>)}
        </ul>
        <button type="button" className="btn-primary w-full inline-flex items-center justify-center gap-2" disabled={a.ocupado || painel.carregando} onClick={excel}><FileSpreadsheet size={16} /> {a.ocupado ? 'Gerando…' : 'Baixar planilha Excel (todas as abas)'}</button>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] items-end">
          <label className="label block">Ou uma aba em CSV<select className="input mt-1" value={aba} onChange={e => setAba(e.target.value)}>{Object.keys(pacote).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          <button type="button" className="btn-secondary inline-flex items-center justify-center gap-2" disabled={painel.carregando} onClick={csv}><Download size={16} /> Baixar CSV</button>
        </div>
        <p className="text-xs text-gray-500">Regime de caixa: valores pelo dia em que foram pagos ou recebidos. Os arquivos da Central de documentos são listados; baixe-os por lá.</p>
      </section>
    </div>
  )
}

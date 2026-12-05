import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

// Apresentação comercial do Almeida Finance: carrossel automático de seis telas.
// - Tempo de cada tela em DURACOES (a última fica aberta, sem avanço automático).
// - Qualquer navegação manual (gesto, setas, indicadores, teclado) pausa a reprodução;
//   o botão Pausar/Reproduzir alterna a qualquer momento.
// - Com "reduzir movimento" no sistema, a reprodução começa pausada e as transições
//   viram troca simples de opacidade.
// - Capturas: telas reais do app com contas demonstrativas (ver public/branding/apresentacao/LEIA-ME.md).
//
// Props (mesmas da versão anterior):
//   onComecar + onEntrar → modo público (antes do login): "Criar minha conta" e "Já tenho uma conta".
//   aoConcluir           → modo interno (onboarding / rever apresentação).
//   rodapeCustom         → substitui o botão final no modo interno.

const LOGO = '/branding/almeida-finance-logo.png?v=3'

const TELAS = [
  { id: 'boas-vindas', rotulo: 'Boas-vindas', duracao: 4000, marca: true,
    titulo: 'Sua vida financeira, em um só lugar.',
    texto: 'Pessoal, família, empresa e consultoria no mesmo aplicativo.' },
  { id: 'individual', rotulo: 'Individual', duracao: 6000, imagem: 'individual.webp',
    titulo: 'Saiba quanto pode gastar hoje.',
    texto: 'Seu saldo e seus compromissos viram um limite claro para o dia.',
    alt: 'Tela inicial do Almeida Pessoal com o valor de quanto posso gastar hoje e o calendário financeiro' },
  { id: 'familia', rotulo: 'Família', duracao: 6000, imagem: 'familia.webp',
    titulo: 'Prosperem juntos.',
    texto: 'Despesas, metas e calendário da família, com login individual para cada pessoa.',
    alt: 'Tela inicial do Almeida Família com saldo familiar, quanto podem gastar hoje e receitas e despesas do mês' },
  { id: 'empresas', rotulo: 'Empresas', duracao: 6000, imagem: 'empresas.webp',
    titulo: 'Seu negócio sob controle.',
    texto: 'Caixa, contas a pagar e a receber e calendário da empresa, separados das finanças pessoais.',
    alt: 'Tela inicial do Almeida Empresas com saldo em caixa, faturamento, contas a receber e a pagar' },
  { id: 'consultoria', rotulo: 'Consultoria', duracao: 6000, imagem: 'consultoria.webp',
    titulo: 'Um plano para o seu futuro.',
    texto: 'Agende uma consultoria e acompanhe seu plano financeiro no próprio app.',
    alt: 'Central do Cliente da Almeida Consultoria com o botão para agendar consultoria' },
  { id: 'encerramento', rotulo: 'Encerramento', duracao: null, marca: true, final: true, destaque: 'Governa',
    titulo: 'Quem se antecipa Governa',
    texto: 'Assuma o controle da sua vida financeira hoje.' },
]
export const DURACOES = TELAS.map(t => t.duracao)

const prefereReduzir = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

// Título com a palavra de destaque (ex.: "Governa") na cor dourada da marca.
function Titulo({ tela }) {
  const { titulo, destaque } = tela
  const pos = destaque ? titulo.lastIndexOf(destaque) : -1
  if (pos < 0) return titulo
  return <>{titulo.slice(0, pos)}<span className="af-ap-destaque">{destaque}</span>{titulo.slice(pos + destaque.length)}</>
}

function Celular({ tela, ativa }) {
  const [falhou, setFalhou] = useState(false)
  return <figure className="af-ap-figura">
    <div className="af-ap-celular">
      {!falhou
        ? <img src={`/branding/apresentacao/${tela.imagem}`} alt={tela.alt} width="780" height="1688" decoding="async" loading={ativa ? 'eager' : 'lazy'} draggable="false" onError={() => setFalhou(true)} />
        : <div className="af-ap-celular-vazio" role="img" aria-label={tela.alt} />}
    </div>
  </figure>
}

export default function Apresentacao({ aoConcluir, rodapeCustom = null, onComecar, onEntrar }) {
  const publico = typeof onComecar === 'function' && typeof onEntrar === 'function'
  const total = TELAS.length
  const [idx, setIdx] = useState(0)
  const [reduz, setReduz] = useState(prefereReduzir)
  const [pausado, setPausado] = useState(prefereReduzir)
  const [oculto, setOculto] = useState(false)
  const barraRef = useRef([])
  const decorridoRef = useRef(0)
  const toqueRef = useRef(null)
  const ehUltimo = idx === total - 1
  const tela = TELAS[idx]

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const atualizar = () => { setReduz(mq.matches); if (mq.matches) setPausado(true) }
    mq.addEventListener?.('change', atualizar)
    return () => mq.removeEventListener?.('change', atualizar)
  }, [])
  useEffect(() => {
    const vis = () => setOculto(document.hidden)
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])

  const irPara = useCallback(i => {
    const destino = Math.max(0, Math.min(total - 1, i))
    decorridoRef.current = 0
    setIdx(destino)
  }, [total])
  // Navegação manual: o usuário assumiu o controle, a reprodução para.
  const manual = useCallback(i => { setPausado(true); irPara(i) }, [irPara])

  // Relógio da reprodução automática. O progresso é escrito direto no estilo da barra
  // (sem re-render a cada quadro) e retomado de onde parou após a pausa.
  useEffect(() => {
    const barra = barraRef.current[idx]
    const duracao = TELAS[idx].duracao
    barraRef.current.forEach((b, i) => { if (b && i !== idx) b.style.transform = `scaleX(${i < idx ? 1 : 0})` })
    if (barra) barra.style.transform = `scaleX(${duracao ? Math.min(1, decorridoRef.current / duracao) : 1})`
    if (!duracao || pausado || oculto) return
    let quadro
    const inicio = performance.now() - decorridoRef.current
    const passo = agora => {
      decorridoRef.current = agora - inicio
      const p = Math.min(1, decorridoRef.current / duracao)
      if (barra) barra.style.transform = `scaleX(${p})`
      if (p >= 1) { irPara(idx + 1); return }
      quadro = requestAnimationFrame(passo)
    }
    quadro = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro)
  }, [idx, pausado, oculto, irPara])

  useEffect(() => {
    const tecla = e => {
      if (e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName) || e.target?.isContentEditable) return
      if (e.key === 'ArrowRight') { e.preventDefault(); manual(idx + 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); manual(idx - 1) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [idx, manual])

  // Gestos: deslizar na horizontal troca de tela; a rolagem vertical continua livre.
  const aoTocar = e => { if (e.pointerType !== 'mouse' || e.button === 0) toqueRef.current = { x: e.clientX, y: e.clientY } }
  const aoSoltar = e => {
    const t = toqueRef.current
    toqueRef.current = null
    if (!t) return
    const dx = e.clientX - t.x, dy = e.clientY - t.y
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) manual(idx + (dx < 0 ? 1 : -1))
  }

  // Mesmo destino da versão anterior: no modo público vai para o login; no interno, conclui.
  const pular = () => (publico ? onEntrar() : aoConcluir?.())
  const concluir = () => aoConcluir?.()
  const alternar = () => {
    if (!pausado && ehUltimo) return
    if (pausado && TELAS[idx].duracao && decorridoRef.current >= TELAS[idx].duracao) decorridoRef.current = 0
    setPausado(p => !p)
  }
  const tocando = !pausado && !ehUltimo

  return <div className={`af-ap${reduz ? ' af-ap-reduz' : ''}`} data-testid="apresentacao" data-tela-atual={tela.id} data-pausado={pausado ? 'sim' : 'nao'}>
    <style>{CSS}</style>
    <header className="af-ap-topo">
      <div className="af-ap-marca"><img src={LOGO} alt="" width="36" height="36" decoding="async" /><span>Almeida Finance</span></div>
      <div className="af-ap-topo-acoes">
        {!ehUltimo && <button type="button" className="af-ap-icone" onClick={alternar} aria-pressed={pausado} aria-label={pausado ? 'Reproduzir apresentação' : 'Pausar apresentação'} data-testid="apresentacao-pausar">{pausado ? <Play size={17} /> : <Pause size={17} />}</button>}
        {!ehUltimo && <button type="button" className="af-ap-pular" onClick={pular} data-testid="apresentacao-pular">Pular</button>}
      </div>
    </header>

    <div className="af-ap-progresso" role="group" aria-label="Progresso da apresentação">
      {TELAS.map((t, i) => <button type="button" key={t.id} onClick={() => manual(i)} aria-label={`Ir para a tela ${i + 1} de ${total}: ${t.rotulo}`} aria-current={i === idx ? 'step' : undefined} data-testid="apresentacao-indicador">
        <span className="af-ap-trilha"><i ref={el => { barraRef.current[i] = el }} /></span>
      </button>)}
    </div>

    <main className="af-ap-palco" aria-roledescription="carrossel" aria-label="Apresentação do Almeida Finance" data-testid="apresentacao-trilho"
      onPointerDown={aoTocar} onPointerUp={aoSoltar} onPointerCancel={() => { toqueRef.current = null }}>
      <p className="af-ap-sr" aria-live={tocando ? 'off' : 'polite'} aria-atomic="true">{`Tela ${idx + 1} de ${total}: ${tela.titulo}`}</p>
      {TELAS.map((t, i) => {
        const ativa = i === idx
        return <section key={t.id} className={`af-ap-tela${ativa ? ' ativa' : ''}${i < idx ? ' antes' : ''}${t.marca ? ' af-ap-tela-marca' : ''}`} aria-roledescription="slide" aria-label={`${i + 1} de ${total}: ${t.rotulo}`} aria-hidden={!ativa} inert={ativa ? undefined : ''} data-tela={t.id}>
          <div className="af-ap-layout">
            <div className="af-ap-texto">
              {t.marca && <img className="af-ap-logo" src={LOGO} alt="Almeida Finance" width="512" height="512" decoding="async" />}
              {!t.marca && <span className="af-ap-rotulo">{t.rotulo}</span>}
              {t.final ? <h1><Titulo tela={t} /></h1> : <h2>{t.titulo}</h2>}
              <p>{t.texto}</p>
            </div>
            {t.imagem && <Celular tela={t} ativa={ativa || i === idx + 1} />}
          </div>
        </section>
      })}
    </main>

    <footer className="af-ap-rodape">
      <div className="af-ap-linha">
        <button type="button" className="af-ap-icone af-ap-seta" disabled={idx === 0} onClick={() => manual(idx - 1)} aria-label="Tela anterior" data-testid="apresentacao-voltar"><ChevronLeft size={22} /></button>
        {publico
          ? <button type="button" className="af-ap-primario" onClick={onComecar} data-testid="apresentacao-comecar">Criar minha conta <ArrowRight size={18} /></button>
          : ehUltimo
            ? (rodapeCustom || <button type="button" className="af-ap-primario" onClick={concluir} data-testid="apresentacao-concluir">Começar agora <ArrowRight size={18} /></button>)
            : <button type="button" className="af-ap-secundario" onClick={() => manual(idx + 1)}>Próximo</button>}
        <button type="button" className="af-ap-icone af-ap-seta" disabled={ehUltimo} onClick={() => manual(idx + 1)} aria-label="Próxima tela" data-testid="apresentacao-avancar"><ChevronRight size={22} /></button>
      </div>
      {publico && <button type="button" className="af-ap-secundario af-ap-entrar" onClick={onEntrar} data-testid="apresentacao-entrar">Já tenho uma conta</button>}
    </footer>
  </div>
}

const CSS = `
.af-ap{--af-bordo:#550119;--af-ouro:#f3c15a;position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;overflow:hidden;color:#fff;background-color:#550119;background-image:radial-gradient(120% 70% at 50% -10%,rgba(255,255,255,.10),transparent 60%),radial-gradient(90% 60% at 50% 115%,rgba(0,0,0,.28),transparent 70%);color-scheme:dark;-webkit-font-smoothing:antialiased;font-family:inherit}
.af-ap *{box-sizing:border-box}.af-ap button{font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}.af-ap button:focus-visible{outline:2px solid #fff;outline-offset:3px}
.af-ap-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.af-ap-topo{flex:none;height:calc(46px + max(10px,env(safe-area-inset-top)));display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;max-width:1240px;margin:0 auto;padding:max(10px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) 6px max(20px,env(safe-area-inset-left))}
.af-ap-marca{display:flex;align-items:center;gap:10px;font-weight:600;font-size:15px;letter-spacing:-.01em;min-width:0}.af-ap-marca img{width:34px;height:34px;border-radius:9px;flex:none}
.af-ap-topo-acoes{display:flex;align-items:center;gap:6px}
.af-ap-icone{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;border:0;color:#fff;background:rgba(255,255,255,.12);transition:background .2s}.af-ap-icone:hover{background:rgba(255,255,255,.2)}.af-ap-icone:disabled{opacity:.3;cursor:default}
.af-ap-pular{border:0;background:transparent;color:rgba(255,255,255,.85);font-size:15px;font-weight:500;line-height:20px;padding:10px 6px;height:40px}.af-ap-pular:hover{color:#fff}
.af-ap-progresso{flex:none;display:flex;gap:6px;width:100%;max-width:1240px;margin:0 auto;padding:4px max(20px,env(safe-area-inset-right)) 0 max(20px,env(safe-area-inset-left))}
.af-ap-progresso button{flex:1;border:0;background:none;padding:10px 0;min-height:24px}
.af-ap-trilha{display:block;height:3px;border-radius:3px;background:rgba(255,255,255,.25);overflow:hidden}.af-ap-trilha i{display:block;height:100%;background:#fff;border-radius:3px;transform:scaleX(0);transform-origin:left center;will-change:transform}
.af-ap-palco{position:relative;flex:1;min-height:0;touch-action:pan-y;user-select:none;-webkit-user-select:none}
.af-ap-tela{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;opacity:0;visibility:hidden;transform:translateX(36px);transition:opacity .6s ease,transform .7s cubic-bezier(.22,.61,.36,1),visibility 0s linear .7s;scrollbar-width:none}.af-ap-tela::-webkit-scrollbar{display:none}
.af-ap-tela.antes{transform:translateX(-36px)}.af-ap-tela.ativa{opacity:1;visibility:visible;transform:none;transition:opacity .6s ease,transform .7s cubic-bezier(.22,.61,.36,1),visibility 0s}
.af-ap-layout{height:100%;width:100%;max-width:1240px;margin:0 auto;padding:12px 24px 8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;text-align:center}
.af-ap-texto{max-width:620px;min-width:0}
.af-ap-texto>*{opacity:0;transform:translateY(14px);transition:opacity .7s ease,transform .8s cubic-bezier(.22,.61,.36,1)}
.af-ap-tela.ativa .af-ap-texto>*{opacity:1;transform:none}
.af-ap-tela.ativa .af-ap-texto>:nth-child(2){transition-delay:.08s}.af-ap-tela.ativa .af-ap-texto>:nth-child(3){transition-delay:.16s}
.af-ap-rotulo{display:inline-block;font-size:13px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--af-ouro);margin-bottom:10px}
.af-ap h2,.af-ap h1{margin:0;font-weight:700;letter-spacing:-.035em;line-height:1.06;font-size:clamp(30px,8.4vw,64px);text-wrap:balance}
.af-ap-texto p{margin:12px auto 0;max-width:30em;font-size:clamp(15px,4vw,21px);line-height:1.45;color:rgba(255,255,255,.82);text-wrap:pretty}
.af-ap-logo{display:block;width:min(40vw,24vh,220px);height:auto;margin:0 auto clamp(24px,4.5vh,44px);border-radius:22%;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 28px 70px rgba(0,0,0,.38)}
.af-ap-tela-marca .af-ap-layout{padding-bottom:max(8px,6vh)}
.af-ap-tela-marca h2,.af-ap-tela-marca h1{font-size:clamp(36px,10vw,80px)}
.af-ap-tela-marca .af-ap-texto p{margin-top:clamp(14px,2.4vh,22px);font-size:clamp(17px,4.6vw,24px)}
.af-ap-destaque{color:var(--af-ouro)}
.af-ap-figura{margin:0;flex:1 1 0;min-height:0;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;opacity:0;transform:translateY(28px) scale(.97);transition:opacity .8s ease .12s,transform .9s cubic-bezier(.22,.61,.36,1) .12s}
.af-ap-tela.ativa .af-ap-figura{opacity:1;transform:none}
.af-ap-celular{position:relative;flex:none;height:100%;max-height:640px;min-height:0;aspect-ratio:390/844;max-width:100%;padding:2.4%;border-radius:15%/7%;background:linear-gradient(155deg,#2a0a14,#0d0306);box-shadow:0 0 0 1.5px rgba(255,255,255,.18),0 30px 70px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.06)}
.af-ap-celular img,.af-ap-celular-vazio{display:block;width:100%;height:100%;object-fit:cover;object-position:top;border-radius:13%/6.1%;background:#140509;-webkit-user-drag:none}
.af-ap-rodape{flex:none;width:min(100%,520px);margin:0 auto;padding:6px max(16px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));display:grid;gap:8px}
.af-ap-linha{display:flex;align-items:center;gap:10px}.af-ap-linha>:not(.af-ap-seta){flex:1;min-width:0}.af-ap-seta{flex:none;width:46px;height:46px}
.af-ap-entrar{min-height:46px!important;margin:0 56px;width:auto!important}
.af-ap-primario,.af-ap-secundario{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:50px;border-radius:999px;font-size:16px!important;font-weight:600!important;transition:transform .15s,background .2s,opacity .2s}
.af-ap-primario{border:0;background:#fff;color:#550119}.af-ap-primario:hover{background:#f6eef0}.af-ap-primario:active,.af-ap-secundario:active{transform:scale(.98)}
.af-ap-secundario{border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.08);color:#fff}.af-ap-secundario:hover{background:rgba(255,255,255,.14)}
@media (max-height:700px){.af-ap-layout{gap:12px;padding-top:6px}.af-ap h2{font-size:clamp(26px,7.2vw,44px)}.af-ap-texto p{font-size:15px;margin-top:8px}.af-ap-rotulo{margin-bottom:6px;font-size:12px}.af-ap-primario,.af-ap-secundario,.af-ap-seta{min-height:44px;height:44px}.af-ap-celular{height:100%}}
@media (max-height:560px){.af-ap-figura{display:none}}
@media (min-width:900px){
  .af-ap-layout{flex-direction:row;text-align:left;gap:clamp(40px,6vw,110px);padding:16px 48px}
  .af-ap-tela-marca .af-ap-layout{text-align:center}
  .af-ap-texto{flex:1 1 0;max-width:560px}.af-ap-tela-marca .af-ap-texto{max-width:760px}
  .af-ap-texto p{margin-left:0}.af-ap-tela-marca .af-ap-texto p{margin-left:auto}
  .af-ap-figura{flex:0 1 auto;align-self:stretch;height:auto;width:auto;max-height:720px}
  .af-ap h2{font-size:clamp(44px,4.6vw,68px)}
  .af-ap-tela-marca h2,.af-ap-tela-marca h1{font-size:clamp(52px,5.6vw,84px)}
  .af-ap-rodape{width:min(100%,560px)}
}
.af-ap-reduz .af-ap-tela,.af-ap-reduz .af-ap-tela.ativa,.af-ap-reduz .af-ap-tela.antes{transform:none;transition:opacity .2s linear,visibility 0s}
.af-ap-reduz .af-ap-texto>*,.af-ap-reduz .af-ap-figura{transform:none!important;transition:opacity .2s linear!important}
@media (prefers-reduced-motion:reduce){.af-ap *{scroll-behavior:auto!important;animation:none!important}.af-ap-tela,.af-ap-texto>*,.af-ap-figura{transform:none!important;transition:opacity .2s linear!important}}
`

import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/Alerts";
import { ChanceBar, Confidence, Dial, Logo, Move, RING } from "@/components/brand";
import { ReasonDots } from "@/components/charts";
import { Spread } from "@/components/Spread";
import { C } from "@/lib/palette";
import { GRADE, INCIDENCE, RISK } from "@/lib/scales";

export const metadata: Metadata = { title: "Marca", description: "Logotipo, cores, letra e elementos do Outbreak Watch RS." };

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
/** Contrast between two colours, as WCAG counts it. Text needs 4.5. */
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return ((x + 0.05) / (y + 0.05)).toFixed(1).replace(".", ","); };

const COLOURS = [
  { name: "Preto", hex: C.black, use: "O fundo. Tudo acontece sobre ele.", wide: 5 },
  { name: "Grafite", hex: C.graphite, use: "Os painéis, um passo acima do fundo.", wide: 3 },
  { name: "Osso", hex: C.bone, use: "O que foi contado: casos, números, textos.", wide: 2 },
  { name: "Brasa", hex: C.ember, use: "Risco, o que sobe e o destaque de um gráfico.", wide: 1 },
  { name: "Mineral", hex: C.mineral, use: "O que cai.", wide: 1 },
];
const FILES = [["mark", "Principal"], ["mark-light", "Fundo claro"], ["mark-mono", "Uma cor"], ["icon", "Ícone"]] as const;
const GRADES = [["critical", "Já passou do limite, com dez casos ou mais."], ["serious", "Passou do limite com menos casos, ou a chance é de 50% ou mais."], ["warning", "Chance de 20% ou mais, ou casos que dobraram."]] as const;

export default function Brand() {
  return (
    <main className="kit">
      <header className="kit-hero">
        <Spread />
        <Link href="/" className="go"><svg width="7" height="11" viewBox="0 0 7 11" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5.800 1.200 1.500 5.500l4.300 4.300" /></svg>Voltar ao painel</Link>
        <div><h1>Outbreak Watch</h1><p>Todo surto começa com um ponto. A cor aparece onde há risco.</p></div>
      </header>

      <section>
        <div className="kit-text"><h2>O logotipo</h2><p>Um anel de vigilância com uma falha, e nela um ponto: o primeiro caso, que alguém viu a tempo. É a mesma forma do mostrador de chance e do relógio do ano.</p></div>
        <div className="kit-logo">
          <figure className="build">
            <svg viewBox="-6 -6 44 44" aria-label="Construção do logotipo">
              {Array.from({ length: 9 }, (_, i) => <g key={i} className="lines"><path d={`M${i * 4} -4V36M-4 ${i * 4}H36`} /></g>)}
              <circle cx="16" cy="16" r="10.500" className="guide" /><path d="M16 16 27 5" className="guide" />
              <path d={RING} fill="none" stroke="var(--bone)" strokeWidth="3.400" /><circle cx="23.425" cy="8.575" r="3.200" fill="var(--ember)" />
            </svg>
            <figcaption>O ponto fica no meio da falha, a 45 graus.</figcaption>
          </figure>
          <figure className="space">
            <div><i /><span className="wordmark"><Logo size="1em" /><span>Outbreak Watch</span></span><i /></div>
            <figcaption>Em volta, um espaço livre do tamanho de meio anel.</figcaption>
          </figure>
          <figure className="sizes"><div>{[96, 48, 32, 24, 16].map((n) => <span key={n}><Logo size={n} /><small>{n}</small></span>)}</div><figcaption>Funciona até 16 pixels.</figcaption></figure>
        </div>
        <ul className="kit-files">{FILES.map(([file, name]) => (
          <li key={file} className={file}><a href={`/brand/${file}.svg`} download>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/brand/${file}.svg`} alt="" loading="lazy" /><span>{name}</span><small>Baixar SVG</small></a></li>
        ))}</ul>
      </section>

      <section>
        <div className="kit-text"><h2>As cores</h2><p>Quase tudo é grafite, preto e osso. A brasa é rara de propósito: quando aparece, é porque algo está subindo ou pode virar surto.</p></div>
        <ul className="kit-colours" style={{ gridTemplateColumns: COLOURS.map((c) => `minmax(0, ${c.wide}fr)`).join(" ") }}>{COLOURS.map((c) => <li key={c.hex} style={{ background: c.hex }} />)}</ul>
        <ul className="kit-names">{COLOURS.map((c) => <li key={c.hex}><i style={{ background: c.hex }} /><b>{c.name}</b><code>{c.hex}</code><p>{c.use}</p>{c.hex !== C.black && c.hex !== C.graphite && <small>Contraste {contrast(c.hex, C.graphite)} no grafite</small>}</li>)}</ul>
      </section>

      <section className="kit-pair">
        <div>
          <div className="kit-text"><h2>A escala de risco</h2><p>O ponto cresce e acende junto com a chance. Quem não distingue as cores ainda vê o tamanho.</p></div>
          <ul className="kit-scale">{RISK.map((b, i) => <li key={b.name}><i style={{ background: b.color, width: `${10 + i * 11}px` }} /><b>{b.name}</b><small>{b.text}</small></li>)}</ul>
          <ul className="kit-scale">{INCIDENCE.map((b, i) => <li key={b.text}><i style={{ background: b.color, width: `${10 + i * 11}px` }} /><b>{b.text}</b><small>{i ? "por 100 mil" : "casos"}</small></li>)}</ul>
        </div>
        <div>
          <div className="kit-text"><h2>Os alertas</h2><p>Anel e ponto, as duas peças do logotipo. No mapa, soltam uma onda que acende os pontos por onde passa.</p></div>
          <ul className="kit-grades">{GRADES.map(([grade, text]) => <li key={grade}><Mark grade={grade} size={44} /><div><b>{GRADE[grade].name}</b><p>{text}</p></div></li>)}</ul>
        </div>
      </section>

      <section>
        <div className="kit-text"><h2>A letra</h2><p>Mona Sans, uma família só. A largura muda com a função: aberta nos títulos, normal no texto, estreita nas tabelas.</p></div>
        <div className="kit-type"><p style={{ fontStretch: "125%", fontWeight: 620 }}>Região de Caxias</p><p style={{ fontStretch: "100%", fontWeight: 450 }}>Região de Caxias</p><p style={{ fontStretch: "80%", fontWeight: 450 }}>Região de Caxias</p></div>
        <p className="kit-digits">1.016 <span>+67%</span> 47% 0,83</p>
      </section>

      <section>
        <div className="kit-text"><h2>Os elementos</h2><p>Tudo é feito de pontos e anéis.</p></div>
        <div className="kit-parts">
          <figure><Dial chance={0.47} label="Exemplo" /><figcaption>Mostrador de chance</figcaption></figure>
          <figure><ul className="kit-list">{[0.003, 0.03, 0.12, 0.34, 0.71].map((c) => <li key={c}><ChanceBar chance={c} /></li>)}</ul><figcaption>Chance em uma linha</figcaption></figure>
          <figure><ReasonDots reasons={{ own_cases: 2.4, surroundings: 0.9, season: 1.4, history: -1.1, place: 0.1 }} /><figcaption>O que pesa na previsão</figcaption></figure>
          <figure><ul className="kit-list"><li><Move now={18} before={9} /></li><li><Move now={6} before={11} /></li>{["Boa", "Razoável", "Fraca"].map((n) => <li key={n}><Confidence name={n} /></li>)}</ul><figcaption>Variação e confiança</figcaption></figure>
        </div>
      </section>

      <section className="kit-pair kit-rules">
        <div><h2>Sempre</h2><ul><li>Dizer quanto vale um ponto em cada gráfico.</li><li>Escrever o grau do alerta por extenso ao lado da marca.</li><li>Mostrar a confiança junto da previsão.</li><li>Deixar claro que não é um alerta oficial de saúde.</li></ul></div>
        <div><h2>Nunca</h2><ul><li>Usar brasa em botão, link ou enfeite.</li><li>Girar o logotipo, fechar o anel ou tirar o ponto.</li><li>Pôr sombra, degradê ou contorno no logotipo.</li><li>Criar uma cor nova para cada doença.</li></ul></div>
      </section>
    </main>
  );
}

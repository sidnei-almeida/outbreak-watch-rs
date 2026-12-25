import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/Alerts";
import { Confidence, Dial, HeatRuler, Logo, MARK, Move } from "@/components/brand";
import { ReasonDots } from "@/components/charts";
import { Blocks, Controls } from "@/components/Controls";
import { Glyph, Num } from "@/components/Glyph";
import { Icon } from "@/components/Icon";
import { Spread } from "@/components/Spread";
import { C } from "@/lib/palette";
import { GRADE, INCIDENCE, RISK } from "@/lib/scales";

export const metadata: Metadata = { title: "Marca", description: "Logotipo, cores, letras e peças do Outbreak Watch RS." };

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
/** Contrast between two colours, as WCAG counts it. Text needs 4.5, and large figures 3. */
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return ((x + 0.05) / (y + 0.05)).toFixed(1).replace(".", ","); };

const COLOURS = [
  { name: "Preto", hex: C.black, use: "Os blocos. Luz apagada.", wide: 5 },
  { name: "Grafite", hex: C.page, use: "A página, atrás dos blocos.", wide: 3 },
  { name: "Branco", hex: C.white, use: "O que foi contado: casos, números, textos.", wide: 2 },
  { name: "Vermelho", hex: C.red, use: "Perigo e o que sobe. Nunca enfeite.", wide: 1 },
  { name: "Amarelo", hex: C.yellow, use: "O que você escolheu, e o botão que faz andar.", wide: 1 },
];
const FILES = [["mark", "Principal"], ["mark-light", "Fundo claro"], ["mark-mono", "Uma cor"], ["icon", "Ícone"]] as const;
const GRADES = [["critical", "Já passou do limite, com dez casos ou mais."], ["serious", "Passou do limite com menos casos, ou a chance é de 50% ou mais."], ["warning", "Chance de 20% ou mais, ou casos que dobraram."]] as const;

export default function Brand() {
  return (
    <main className="kit">
      <header className="kit-hero">
        <Spread />
        <Link href="/" className="go"><Icon name="left" />Voltar ao painel</Link>
        <div><h1>Outbreak<br />Watch</h1><p>Um painel de luzes apagadas. Acende onde há risco.</p></div>
      </header>

      <section>
        <div className="kit-text"><h2>O logotipo</h2><p>Dezesseis pixels em volta de um vazio. Quinze vigiam, e um acendeu: o primeiro caso, visto a tempo.</p></div>
        <div className="kit-logo">
          <figure className="build">
            <figcaption>Grade de 7 por 7</figcaption>
            <svg viewBox="-0.5 -0.5 8 8" aria-label="Construção do logotipo">
              {Array.from({ length: 49 }, (_, i) => <rect key={i} x={(i % 7) + 0.06} y={Math.floor(i / 7) + 0.06} width="0.88" height="0.88" className="cell" />)}
              <path d={MARK.ring} fill="var(--white)" /><path d={MARK.first} fill="var(--red)" />
            </svg>
          </figure>
          <figure className="space"><figcaption>Espaço livre: dois pixels do logotipo</figcaption><div><span className="wordmark"><Logo size="2em" /><span>Outbreak<br />Watch</span></span></div></figure>
          <figure className="sizes"><figcaption>Funciona até 14 pixels</figcaption><div>{[98, 49, 35, 21, 14].map((n) => <span key={n}><Logo size={n} /><small>{n}</small></span>)}</div></figure>
        </div>
        <ul className="kit-files">{FILES.map(([file, name]) => (
          <li key={file} className={file}><a href={`/brand/${file}.svg`} download>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/brand/${file}.svg`} alt="" loading="lazy" /><span>{name}</span><small>Baixar SVG</small></a></li>
        ))}</ul>
      </section>

      <section>
        <div className="kit-text"><h2>As cores</h2><p>Quase tudo é preto, cinza e branco. Vermelho quer dizer perigo, amarelo quer dizer que foi você quem escolheu.</p></div>
        <ul className="kit-colours" style={{ gridTemplateColumns: COLOURS.map((c) => `minmax(0, ${c.wide}fr)`).join(" ") }}>{COLOURS.map((c) => <li key={c.hex} style={{ background: c.hex }} />)}</ul>
        <ul className="kit-names">{COLOURS.map((c) => <li key={c.hex}><b>{c.name}</b><code>{c.hex}</code><p>{c.use}</p>{c.hex !== C.black && c.hex !== C.page && <small>Contraste {contrast(c.hex, C.black)} no preto</small>}</li>)}</ul>
      </section>

      <section className="kit-pair">
        <div>
          <div className="kit-text"><h2>A escala de risco</h2><p>São 25 luzes. Vinte tons de cinza vão do quase apagado ao branco, para que chances baixas também apareçam. O vermelho só entra acima de 50%, ou quando o limite já foi passado.</p></div>
          <div className="kit-heat"><HeatRuler /></div>
          {[RISK, INCIDENCE].map((bands, k) => <ul key={k} className="kit-scale">{bands.map((b, i) => <li key={b.text}><i style={{ background: b.color }} /><b>{"name" in b ? b.name : b.text}</b><small>{"name" in b ? b.text : i ? "por 100 mil" : "casos"}</small></li>)}</ul>)}
        </div>
        <div>
          <div className="kit-text"><h2>Os alertas</h2><p>Três por três pixels. A forma diz o grau sem depender da cor. No mapa, os graves soltam ondas vermelhas.</p></div>
          <ul className="kit-grades">{GRADES.map(([grade, text]) => <li key={grade}><Mark grade={grade} size={48} /><div><b>{GRADE[grade].name}</b><p>{text}</p></div></li>)}</ul>
        </div>
      </section>

      <section>
        <div className="kit-text"><h2>As letras</h2><p>Quatro vozes, cada uma com uma função. Todas são abertas e gratuitas, e os números são desenhados por nós.</p></div>
        <div className="kit-type">
          <figure><figcaption>Números: pontos próprios</figcaption><p><Num>24.546</Num> <Num>47%</Num></p></figure>
          <figure><figcaption>Títulos: Bitter, fina</figcaption><p className="word">Caxias do Sul</p></figure>
          <figure><figcaption>Rótulos: Geist Mono</figcaption><p className="mono">Casos em 12 meses</p></figure>
          <figure><figcaption>Texto: Geist</figcaption><p>1.016 notificações em quatro semanas, 67% a mais que nas quatro anteriores.</p></figure>
        </div>
      </section>

      <section>
        <div className="kit-text"><h2>As formas</h2><p>Blocos pretos de canto redondo, discos de pixels e linhas de luzes. Botões têm os cantos cortados em degraus, como se fossem feitos de pixels.</p></div>
        <div className="kit-parts">
          <figure className="pale"><figcaption>Disco de chance</figcaption><Dial chance={0.47} label="Exemplo" /></figure>
          <figure className="round"><Glyph text="14" across={21} label="14" /></figure>
          <figure><figcaption>Um lugar por bloco</figcaption><Blocks /></figure>
          <figure><figcaption>Variação e confiança</figcaption><ul className="kit-list"><li><Move now={18} before={9} /></li><li><Move now={6} before={11} /></li>{["Boa", "Razoável", "Fraca"].map((n) => <li key={n}><Confidence name={n} /></li>)}</ul></figure>
          <figure className="broad"><figcaption>O que pesa na previsão</figcaption><ReasonDots reasons={{ own_cases: 2.4, surroundings: 0.9, season: 1.4, history: -1.1, place: 0.1 }} /></figure>
        </div>
      </section>

      <section>
        <div className="kit-text"><h2>Os controles</h2><p>Nada vem pronto do navegador. Busca, chaves, barra de rolagem e cursor são desenhados aqui, e estes funcionam.</p></div>
        <Controls />
      </section>

      <section className="kit-pair kit-rules">
        <div><h2>Sempre</h2><ul><li>Dizer quanto vale uma linha de luzes em cada gráfico.</li><li>Escrever o grau do alerta por extenso ao lado da marca.</li><li>Mostrar a confiança junto da previsão.</li><li>Deixar claro que não é um alerta oficial de saúde.</li></ul></div>
        <div><h2>Nunca</h2><ul><li>Usar vermelho em botão, link ou enfeite.</li><li>Girar o logotipo ou acender outro pixel.</li><li>Pôr sombra, degradê ou contorno.</li><li>Criar uma cor nova para cada doença.</li></ul></div>
      </section>
      <p className="kit-note">Visual inspirado nos produtos da Nothing. É um projeto independente, sem ligação com a empresa, e não usa o logotipo nem as fontes dela.</p>
    </main>
  );
}

import { count, percent } from "@/lib/format";
import { band, onScale, RISK, TONES } from "@/lib/scales";
import { Glyph, Num } from "./Glyph";

/** The mark as pixels, seven by seven: a ring that keeps watch, and the first case in it. */
export const RING = [[2, 0], [3, 0], [4, 0], [1, 1], [0, 2], [6, 2], [0, 3], [6, 3], [0, 4], [6, 4], [1, 5], [5, 5], [2, 6], [3, 6], [4, 6]] as const, FIRST = [5, 1] as const;
const pixel = ([x, y]: readonly [number, number]) => `M${x + 0.06} ${y + 0.06}h.88v.88h-.88z`;
export const MARK = { ring: RING.map(pixel).join(""), first: pixel(FIRST) };

export function Logo({ size = 26, ink = "var(--white)", dot = "var(--red)" }: { size?: number | string; ink?: string; dot?: string }) {
  return <svg className="logo" width={size} height={size} viewBox="0 0 7 7" aria-hidden><path d={MARK.ring} fill={ink} /><path d={MARK.first} fill={dot} /></svg>;
}

/** A widget with one figure: what it is above, what it means below. A pill has a round panel in place of the figure. */
export function Fact({ label, value, disc, wide, children }: { label: string; value?: React.ReactNode; disc?: string; wide?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`${disc === undefined ? "" : "pill"} ${wide ? "wide" : ""}`}>
      <dt>{label}</dt><dd>{disc === undefined ? typeof value === "string" ? <Num>{value}</Num> : value : <Glyph text={disc} across={21} label={disc} />}</dd>{children && <div className="note">{children}</div>}
    </div>
  );
}

/** The chance on a round panel of lights. The ring around it fills up along the scale, in its colours. */
export function Dial({ chance, label }: { chance: number; label: string }) {
  return <Glyph across={37} text={percent(chance)} part={Math.max(0.02, onScale(chance))} tones={TONES} label={`${label}: ${percent(chance)}, ${band(RISK, chance).name.toLowerCase()}`} />;
}

/** A level as a row of small lights. A chance has the colours of the map. */
export function Gauge({ part, steps, heat }: { part: number; steps: number; heat?: boolean }) {
  return <i className={`gauge ${heat ? "heat" : ""}`} style={{ "--steps": steps, "--part": `${(Math.max(1, Math.round(part * steps)) / steps) * 100}%` } as React.CSSProperties} aria-hidden />;
}

/** A chance inside a row. */
export function ChanceBar({ chance }: { chance: number }) {
  return <span className="chance-bar"><Gauge part={onScale(chance)} steps={20} heat />{percent(chance)}</span>;
}

/** The colours of a map or a table as one ruler, in place of a legend. */
export function Ruler({ items, dots }: { items: readonly { color: string; text: string }[]; /** Pixels with their text beside them, as on the map. */ dots?: boolean }) {
  return <ul className={`ruler ${dots ? "dots" : ""}`}>{items.map((i) => <li key={i.text}><i style={{ background: i.color }} />{i.text}</li>)}</ul>;
}
/** The same for a chance, with every colour in between. */
export function HeatRuler() {
  return <ul className="ruler heated">{RISK.map((r, i) => <li key={r.text}><i style={{ backgroundPosition: `${i * 25}% 0` }} />{r.text}</li>)}</ul>;
}

/** Up or down, in pixels. */
export function Arrow({ up, size = 9 }: { up: boolean; size?: number | string }) {
  return <svg className={`arrow ${up ? "up" : "down"}`} width={size} height={size} viewBox="0 0 5 5" aria-hidden><path d={up ? "M2 1h1v1h1v1h1v1H0V3h1V2h1z" : "M0 1h5v1H4v1H3v1H2V3H1V2H0z"} fill="currentColor" /></svg>;
}

/** A change between two counts, with its direction as a shape. */
export function Move({ now, before }: { now: number; before: number }) {
  if (!now && !before) return <span className="move">–</span>;
  const ratio = before ? now / before - 1 : 1, way = Math.abs(ratio) < 0.005 ? "flat" : ratio > 0 ? "up" : "down";
  return (
    <span className={`move ${way}`}>
      {way !== "flat" && <Arrow up={way === "up"} />}
      <span>{!before ? "novo" : now / before >= 10 ? `×${count(now / before)}` : `${way === "up" ? "+" : way === "down" ? "−" : ""}${Math.round(Math.abs(ratio) * 100)}%`}</span>
    </span>
  );
}

const LEVELS = ["Fraca", "Razoável", "Boa"];
export function Confidence({ name }: { name: string }) {
  const n = LEVELS.indexOf(name) + 1;
  return <span className="confidence"><span aria-hidden>{LEVELS.map((l, i) => <i key={l} className={i < n ? "on" : ""} />)}</span>{name}</span>;
}

/** Three methods, one above the other, so that the distance between them is what is read. */
export function ScoreLine({ model, calendar, current }: { model: number; calendar: number; current: number }) {
  const two = (v: number) => v.toFixed(2).replace(".", ","), rows = [["Esta previsão", model, "mine"], ["Só os casos atuais", current, ""], ["Só a época do ano", calendar, ""]] as const;
  return <ul className="score-line">{rows.map(([name, value, kind]) => <li key={name} className={kind}><span>{name}</span><Gauge part={value} steps={50} /><b>{two(value)}</b></li>)}</ul>;
}

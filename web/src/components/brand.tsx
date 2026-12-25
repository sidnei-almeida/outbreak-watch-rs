import { count, percent } from "@/lib/format";
import { band, RISK } from "@/lib/scales";
import { Glyph, Num } from "./Glyph";

/** The mark as pixels, seven by seven: a ring that keeps watch, and the first case in it. */
export const RING = [[2, 0], [3, 0], [4, 0], [1, 1], [0, 2], [6, 2], [0, 3], [6, 3], [0, 4], [6, 4], [1, 5], [5, 5], [2, 6], [3, 6], [4, 6]] as const, FIRST = [5, 1] as const;
const pixel = ([x, y]: readonly [number, number]) => `M${x + 0.06} ${y + 0.06}h.88v.88h-.88z`;
export const MARK = { ring: RING.map(pixel).join(""), first: pixel(FIRST) };

export function Logo({ size = 26, ink = "var(--white)", dot = "var(--red)" }: { size?: number | string; ink?: string; dot?: string }) {
  return <svg className="logo" width={size} height={size} viewBox="0 0 7 7" aria-hidden><path d={MARK.ring} fill={ink} /><path d={MARK.first} fill={dot} /></svg>;
}

/** A widget with one figure: what it is above, what it means below. A pill has a round panel in place of the figure. */
export function Fact({ label, value, disc, red, wide, children }: { label: string; value?: React.ReactNode; disc?: string; red?: boolean; wide?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`${disc === undefined ? "" : "pill"} ${wide ? "wide" : ""} ${red ? "red" : ""}`}>
      <dt>{label}</dt><dd>{disc === undefined ? typeof value === "string" ? <Num>{value}</Num> : value : <Glyph text={disc} across={13} label={disc} />}</dd>{children && <div className="note">{children}</div>}
    </div>
  );
}

/** Where a chance falls on the scale, from 0 to 1. Each band takes the same room, because the low ones are where most places are. */
export function onScale(chance: number): number {
  const i = RISK.findLastIndex((b) => chance >= b.from), from = RISK[i].from, to = RISK[i + 1]?.from ?? 1;
  return (i + Math.min(1, (chance - from) / (to - from))) / RISK.length;
}

/** The chance on a round panel of lights. The ring around it fills up along the scale. */
export function Dial({ chance, label, red }: { chance: number; label: string; red?: boolean }) {
  return <Glyph across={25} text={percent(chance)} part={Math.max(0.02, onScale(chance))} red={red} label={`${label}: ${percent(chance)}, ${band(RISK, chance).name.toLowerCase()}`} />;
}

/** A level as a row of small bars, like the ones of a signal or a battery. */
export function Gauge({ part, steps, red, className = "" }: { part: number; steps: number; red?: boolean; className?: string }) {
  const lit = Math.max(1, Math.round(part * steps)), bars = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `M${(from + i) * 5} 0h3v10h-3z`).join("");
  return <svg className={`gauge ${className}`} viewBox={`0 0 ${steps * 5 - 2} 10`} preserveAspectRatio="none" aria-hidden><path d={bars(lit, steps)} className="off" /><path d={bars(0, lit)} className={red ? "red" : "on"} /></svg>;
}

/** A chance inside a row. */
export function ChanceBar({ chance, red }: { chance: number; red?: boolean }) {
  return <span className="chance-bar"><Gauge part={onScale(chance)} steps={10} red={red || chance >= 0.5} />{percent(chance)}</span>;
}

/** The colours of a map or a table as one ruler, in place of a legend. */
export function Ruler({ items, dots }: { items: readonly { color: string; text: string }[]; /** Pixels with their text beside them, as on the map. */ dots?: boolean }) {
  return <ul className={`ruler ${dots ? "dots" : ""}`}>{items.map((i) => <li key={i.text}><i style={{ background: i.color }} />{i.text}</li>)}</ul>;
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
  return <ul className="score-line">{rows.map(([name, value, kind]) => <li key={name} className={kind}><span>{name}</span><Gauge part={value} steps={25} /><b>{two(value)}</b></li>)}</ul>;
}

import { count, percent } from "@/lib/format";
import { band, RISK } from "@/lib/scales";

export const RING = "M26.093 13.106A10.500 10.500 0 1 1 18.894 5.907";

/** A closed watch, broken by the first case. */
export function Logo({ size = 26, ink = "var(--bone)", dot = "var(--ember)", className = "" }: { size?: number | string; ink?: string; dot?: string; className?: string }) {
  return (
    <svg className={`logo ${className}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path d={RING} fill="none" stroke={ink} strokeWidth="3.400" /><circle cx="23.425" cy="8.575" r="3.200" fill={dot} />
    </svg>
  );
}

/** Where a chance falls on the scale, from 0 to 1. Each band takes the same room, because the low ones are where most places are. */
export function onScale(chance: number): number {
  const i = RISK.findLastIndex((b) => chance >= b.from), from = RISK[i].from, to = RISK[i + 1]?.from ?? 1;
  return (i + Math.min(1, (chance - from) / (to - from))) / RISK.length;
}

const TURN = 292, FROM = -18, TICKS = 46;
const at = (part: number, r: number): [number, number] => { const a = ((FROM + part * TURN) * Math.PI) / 180; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };

/** The mark as an instrument: a ring of dots that light up to the chance, which is the large one. */
export function Dial({ chance, label }: { chance: number; label: string }) {
  const here = onScale(chance), now = band(RISK, chance), hand = Math.round(here * (TICKS - 1)), [x, y] = at(hand / (TICKS - 1), 43);
  return (
    <div className="dial" role="img" aria-label={`${label}: ${percent(chance)}, ${now.name.toLowerCase()}`}>
      <svg viewBox="0 0 100 100" aria-hidden key={hand}>
        {Array.from({ length: TICKS }, (_, i) => {
          const part = i / (TICKS - 1), on = i <= hand, [cx, cy] = at(part, 43);
          return <circle key={i} cx={cx.toFixed(2)} cy={cy.toFixed(2)} r={on ? 1.5 + part * 0.9 : 1.1} fill={on ? (chance < 0.01 ? "#8b8984" : RISK[Math.min(RISK.length - 1, Math.floor(part * RISK.length))].color) : "#38383b"} className={on ? "on" : ""} style={{ animationDelay: `${i * 11}ms` }} />;
        })}
        <circle className="hand" cx={x} cy={y} r="5" fill="var(--bone)" stroke="var(--graphite)" strokeWidth="2.400" style={{ animationDelay: `${hand * 11}ms` }} />
      </svg>
      <div><strong>{percent(chance)}</strong><span>{now.name}</span></div>
    </div>
  );
}

const STEPS = 10;
/** A chance inside a row: how many of ten dots are lit, in the colour of its band. */
export function ChanceBar({ chance }: { chance: number }) {
  const lit = Math.max(1, Math.round(onScale(chance) * STEPS)), d = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `M${3 + (from + i) * 6} 3h0`).join("");
  return (
    <span className="chance-bar">
      <svg viewBox="0 0 60 6" aria-hidden><path d={d(lit, STEPS)} stroke="#38383b" strokeWidth="2.400" /><path d={d(0, lit)} stroke={band(RISK, chance).color} strokeWidth="4.200" /></svg>
      {percent(chance)}
    </span>
  );
}

/** The colours of a map or a table as one ruler, in place of a legend. On the map, each step is a dot of its size. */
export function Ruler({ items, dots }: { items: readonly { color: string; text: string }[]; dots?: boolean }) {
  return <ul className={`ruler ${dots ? "dots" : ""}`}>{items.map((i, n) => <li key={i.text}><i style={dots ? { width: `${3 + (n / Math.max(1, items.length - 1)) * 7}px`, background: i.color } : { background: i.color }} />{i.text}</li>)}</ul>;
}

/** A change between two counts, with its direction as a shape. */
export function Move({ now, before }: { now: number; before: number }) {
  if (!now && !before) return <span className="move">–</span>;
  const ratio = before ? now / before - 1 : 1, way = Math.abs(ratio) < 0.005 ? "flat" : ratio > 0 ? "up" : "down";
  return (
    <span className={`move ${way}`}>
      {way !== "flat" && <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden><path d={way === "up" ? "M4 .800 7.600 7H.400z" : "M4 7.200.400 1h7.200z"} fill="currentColor" /></svg>}
      <span>{!before ? "novo" : now / before >= 10 ? `×${count(now / before)}` : `${way === "up" ? "+" : way === "down" ? "−" : ""}${Math.round(Math.abs(ratio) * 100)}%`}</span>
    </span>
  );
}

const LEVELS = ["Fraca", "Razoável", "Boa"];
export function Confidence({ name }: { name: string }) {
  const n = LEVELS.indexOf(name) + 1;
  return <span className="confidence"><span aria-hidden>{LEVELS.map((l, i) => <i key={l} className={i < n ? "on" : ""} />)}</span>{name}</span>;
}

/** Three methods on one line, so that the distance between them is what is read. */
export function ScoreLine({ model, calendar, current }: { model: number; calendar: number; current: number }) {
  const two = (v: number) => v.toFixed(2).replace(".", ","), rows = [["Esta previsão", model, "mine"], ["Só os casos atuais", current, ""], ["Só a época do ano", calendar, ""]] as const;
  return (
    <ul className="score-line">
      {rows.map(([name, value, kind]) => <li key={name} className={kind}><span>{name}</span><div><i style={{ left: `${value * 100}%` }} /></div><b>{two(value)}</b></li>)}
    </ul>
  );
}

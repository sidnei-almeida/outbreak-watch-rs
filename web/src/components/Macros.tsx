"use client";

import { count, percent } from "@/lib/format";
import type { Grade, Place } from "@/lib/situation";
import { Mark } from "./Alerts";
import { onScale } from "@/lib/scales";
import { Gauge } from "./brand";

const ACROSS = 6;

/** So few places and cases that every case can be seen: one dot each, by year, in rows that share the height of the panel. */
export function Macros({ places, grades, year, selected, onSelect, plain }: { places: Place[]; grades?: Map<number, Grade>; /** The current one. */ year: number; selected?: number; onSelect?: (id: number) => void; /** Only the counts, without the chance. */ plain?: boolean }) {
  const chances = !plain && places.some((p) => p.chance !== null), years = [year - 2, year - 1, year], first = Math.min(...places.flatMap((p) => Object.keys(p.years ?? {}).map(Number)), year);
  const since = (p: Place) => Object.values(p.years ?? {}).reduce((a, b) => a + b, 0), rows = [...places].sort((a, b) => (b.chance ?? 0) - (a.chance ?? 0));
  return (
    <div className={`macros ${chances ? "" : "plain"}`}>
      <div className="macro-years" aria-hidden><span />{years.map((y) => <span key={y}>{y}</span>)}{chances && <span>Chance</span>}</div>
      <ul>
        {rows.map((p) => {
          const body = (
            <>
              <span className="macro-name"><b>{p.name}</b><small>{count(since(p))} desde {first}</small></span>
              {years.map((y) => {
                const n = p.years?.[y] ?? 0;
                return (
                  <span key={y} className={`macro-cases ${y === year ? "now" : ""} ${n ? "" : "zero"}`}>
                    {n > 0 && <svg viewBox={`0 0 ${Math.min(n, ACROSS) * 9} 36`} style={{ aspectRatio: `${Math.min(n, ACROSS) * 9} / 36` }} aria-hidden>{Array.from({ length: Math.min(n, ACROSS * 4) }, (_, i) => <rect key={i} x={1 + (i % ACROSS) * 9} y={28 - Math.floor(i / ACROSS) * 9} width="7" height="7" style={{ animationDelay: `${i * 22}ms` }} />)}</svg>}
                    <b>{count(n)}</b>
                  </span>
                );
              })}
              {chances && <span className="macro-chance"><b>{grades?.has(p.id) && <Mark grade={grades.get(p.id)!} />}{percent(p.chance ?? 0)}</b><Gauge part={onScale(p.chance ?? 0)} steps={18} heat /></span>}
            </>
          );
          const label = `${p.name}, ${p.chance === null ? "" : `chance de ${percent(p.chance)}, `}${years.map((y) => `${count(p.years?.[y] ?? 0)} em ${y}`).join(", ")}`;
          return <li key={p.id}>{onSelect ? <button type="button" aria-label={label} aria-pressed={p.id === selected} onClick={() => onSelect(p.id)}>{body}</button> : <div>{body}</div>}</li>;
        })}
      </ul>
      <p className="aside">1 ponto = 1 caso. Por cidade ou por semana, tão poucos casos poderiam apontar uma pessoa.</p>
    </div>
  );
}

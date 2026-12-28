"use client";

import { useState } from "react";
import { onScale } from "@/lib/scales";
import type { Grade, Place } from "@/lib/situation";
import { Mark } from "./Alerts";
import { Gauge } from "./brand";
import { Num } from "./Glyph";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { finder, match, Search, steps } from "./Table";

const ACROSS = 6;

/** So few places and cases that every case can be seen: a block for each place, with a panel of lights for each year and one light for each case. The first one is wide, so seven fill eight. */
export function Macros({ places, grades, year, selected, onSelect }: { places: Place[]; grades?: Map<number, Grade>; /** The current one. */ year: number; selected?: number; onSelect: (id: number) => void }) {
  const { t, count, percent } = useSay(), chances = places.some((p) => p.chance !== null), years = [year - 2, year - 1, year], first = Math.min(...places.flatMap((p) => Object.keys(p.years ?? {}).map(Number)), year);
  const since = (p: Place) => Object.values(p.years ?? {}).reduce((a, b) => a + b, 0), rows = [...places].sort((a, b) => (chances ? (b.chance ?? 0) - (a.chance ?? 0) : since(b) - since(a)));
  // Four rows of lights, or as many as the busiest year needs.
  const down = Math.max(4, Math.ceil(Math.max(...places.flatMap((p) => years.map((y) => p.years?.[y] ?? 0))) / ACROSS)), at = (i: number) => ({ x: (i % ACROSS) * 9 + 1, y: (down - 1 - Math.floor(i / ACROSS)) * 9 + 1 });
  const off = Array.from({ length: ACROSS * down }, (_, i) => `M${at(i).x} ${at(i).y}h7v7h-7z`).join("");
  const [query, setQuery] = useState(""), found = new Map(rows.map((p) => [p.id, match(p, query)])), named = finder(query), hits = rows.filter((p) => found.get(p.id)).sort((a, b) => named(b) - named(a));
  return (
    <div className="macros">
      <Search value={query} onChange={setQuery} found={hits.length} of={rows.length} onEnter={() => { if (query && hits[0]) onSelect(hits[0].id); }} />
      <Scroll>
        <ul className="tiles" onKeyDown={steps}>
          {rows.map((p, k) => {
            const body = (
              <>
                <b>{grades?.has(p.id) && <Mark grade={grades.get(p.id)!} size={11} />}<span>{p.name}</span></b>
                {chances && <strong>{k ? percent(p.chance ?? 0) : <Num>{percent(p.chance ?? 0)}</Num>}</strong>}
                <small>{found.get(p.id)?.inside ? `${t("inclui", "includes")} ${found.get(p.id)!.inside}` : `${count(since(p))} ${t("desde", "since")} ${first}`}</small>
                <span className="cases">{years.map((y) => {
                  const n = p.years?.[y] ?? 0;
                  return (
                    <span key={y} className={y === year ? "now" : ""}>
                      <svg viewBox={`0 0 ${ACROSS * 9} ${down * 9}`} preserveAspectRatio="xMinYMax" aria-hidden><path d={off} />{Array.from({ length: n }, (_, i) => <rect key={i} {...at(i)} width="7" height="7" style={{ animationDelay: `${i * 22}ms` }} />)}</svg>
                      <span><b>{count(n)}</b>{y}</span>
                    </span>
                  );
                })}</span>
                {chances && <Gauge part={onScale(p.chance ?? 0)} steps={k ? 40 : 90} heat />}
              </>
            );
            const label = `${p.name}, ${p.chance === null ? "" : `${t(`chance de ${percent(p.chance)}`, `${percent(p.chance)} chance`)}, `}${years.map((y) => `${count(p.years?.[y] ?? 0)} ${t("em", "in")} ${y}`).join(", ")}`;
            return <li key={p.id} className={found.get(p.id) ? undefined : "off"}><button type="button" className="tile" aria-label={label} aria-pressed={p.id === selected} onClick={() => onSelect(p.id)}>{body}</button></li>;
          })}
        </ul>
      </Scroll>
      <p className="aside">{t("1 ponto = 1 caso. Por cidade ou por semana, tão poucos casos poderiam apontar uma pessoa.", "1 dot = 1 case. By town or by week, so few cases could point to a person.")}</p>
    </div>
  );
}

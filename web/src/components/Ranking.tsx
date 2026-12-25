"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { change, count, decimal, per100k, percent } from "@/lib/format";
import { band, RISK } from "@/lib/scales";
import type { Place } from "@/lib/types";
import { Spark } from "./charts";

type Key = "name" | "chance" | "cases" | "rate" | "change";
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const value: Record<Key, (p: Place) => number | string> = {
  name: (p) => p.name, chance: (p) => p.chance, cases: (p) => p.cases, rate: (p) => per100k(p.cases, p.people),
  change: (p) => (p.before ? p.cases / p.before : p.cases ? Infinity : 0),
};
const HEADS: [Key, string][] = [["name", "Local"], ["chance", "Chance"], ["cases", "Casos"], ["rate", "Por 100 mil"], ["change", "Variação"]];

export function Ranking({ places, selected, onSelect }: { places: Place[]; selected: number; onSelect: (id: number) => void }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: "chance", down: true });
  const list = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => {
    const wanted = plain(query.trim()), get = value[sort.key];
    return places.filter((p) => !wanted || plain(`${p.name} ${p.within}`).includes(wanted)).sort((a, b) => {
      const x = get(a), y = get(b);
      const order = typeof x === "string" ? x.localeCompare(y as string, "pt-BR") : x === y ? b.chance - a.chance : x - (y as number);
      return sort.down && typeof x !== "string" ? (x === y ? order : -order) : sort.down ? -order : order;
    });
  }, [places, query, sort]);
  // A click on the map brings its row into view.
  useEffect(() => {
    const box = list.current, row = box?.querySelector<HTMLElement>(`[data-row="${selected}"]`);
    if (!row || !box || (row.offsetTop >= box.scrollTop + 30 && row.offsetTop <= box.scrollTop + box.clientHeight - 40)) return;
    const top = Math.max(0, row.offsetTop - box.clientHeight / 2);
    // Gliding past hundreds of rows takes over a second, so only a short way glides.
    box.scrollTo({ top, behavior: Math.abs(top - box.scrollTop) < box.clientHeight * 2 ? "smooth" : "instant" });
  }, [selected]);
  return (
    <>
      <label className="search">
        <svg width="13" height="13" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden><circle cx="6.500" cy="6.500" r="4.500" /><path d="m10 10 3.500 3.500" /></svg>
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar município ou região" aria-label="Buscar município ou região" autoComplete="off" spellCheck={false} />
        <span>{count(rows.length)}</span>
      </label>
      <div className="scroll" ref={list}>
        <table>
          <thead>
            <tr>
              {HEADS.map(([key, text]) => (
                <th key={key} className={key} aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : undefined}>
                  <button type="button" onClick={() => setSort({ key, down: sort.key === key ? !sort.down : key !== "name" })}>{text}</button>
                </th>
              ))}
              <th className="run">26 semanas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const moved = change(p.cases, p.before);
              return (
                <tr key={p.id} data-row={p.id} aria-selected={p.id === selected} onClick={() => onSelect(p.id)}>
                  <td className="name"><button type="button" onClick={() => onSelect(p.id)}>{p.name}</button><small>{p.within}</small></td>
                  <td className="chance"><i style={{ background: band(RISK, p.chance).color }} />{percent(p.chance)}</td>
                  <td>{count(p.cases)}</td>
                  <td>{decimal(per100k(p.cases, p.people))}</td>
                  <td className="moved">{moved.text}</td>
                  <td className="run"><Spark values={p.recent} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="empty">Nenhum local com esse nome.</p>}
      </div>
    </>
  );
}

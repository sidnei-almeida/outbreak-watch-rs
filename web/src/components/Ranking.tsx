"use client";

import { useMemo } from "react";
import { change, count, decimal, per100k, percent } from "@/lib/format";
import { band, RISK } from "@/lib/scales";
import type { Grade, Place } from "@/lib/situation";
import { Mark } from "./Alerts";
import { Spark } from "./charts";
import { Table, type Column } from "./Table";

/** Growth, for sorting: from nothing to something is the largest there is. */
export const growth = (now: number, before: number) => (before ? now / before : now ? Infinity : 0);

export function Ranking({ places, grades, chance, year, selected, onSelect }: {
  places: Place[]; /** The alert of each place, by its id. */ grades: Map<number, Grade>; /** The title of the chance column. */ chance: string;
  /** For mpox, which only has counts by year. */ year?: number; selected: number | null; onSelect: (id: number) => void;
}) {
  const columns = useMemo<Column<Place>[]>(() => {
    const said: Column<Place> = {
      key: "chance", title: chance, value: (p) => p.chance ?? -1,
      cell: (p) => (p.chance === null ? "–" : <>{grades.has(p.id) && <Mark grade={grades.get(p.id)!} size={12} />}<i style={{ background: band(RISK, p.chance).color }} />{percent(p.chance)}</>),
    };
    if (year) return [said, ...[year, year - 1, year - 2, year - 3].map((y): Column<Place> => ({ key: `y${y}`, title: String(y), value: (p) => p.years?.[y] ?? 0, cell: (p) => count(p.years?.[y] ?? 0) }))];
    const list: Column<Place>[] = [
      said,
      { key: "cases", title: "Casos", value: (p) => p.tally[0], cell: (p) => count(p.tally[0]) },
      { key: "rate", title: "Por 100 mil", value: (p) => per100k(p.tally[0], p.people), cell: (p) => decimal(per100k(p.tally[0], p.people)) },
      { key: "moved", title: "Variação", value: (p) => growth(p.tally[0], p.tally[1]), cell: (p) => change(p.tally[0], p.tally[1]).text },
      { key: "total", title: "12 meses", value: (p) => p.tally[2], cell: (p) => count(p.tally[2]) },
    ];
    if (places.some((p) => p.recent)) list.push({ key: "run", title: "26 semanas", cell: (p) => p.recent && <Spark values={p.recent} /> });
    return list;
  }, [places, grades, chance, year]);
  return <Table rows={places} columns={columns} first={places.length > 30 && chance !== "Chance" ? "cases" : "chance"} selected={selected} onSelect={onSelect} search={places.length > 30 ? "Buscar município ou região" : undefined} />;
}

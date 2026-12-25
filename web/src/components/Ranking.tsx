"use client";

import { memo, useCallback, useMemo } from "react";
import { count } from "@/lib/format";
import type { Grade, Place } from "@/lib/situation";
import { Mark } from "./Alerts";
import { ChanceBar, Move } from "./brand";
import { Table, type Column } from "./Table";

/** Growth, for sorting: from nothing to something is the largest there is. */
export const growth = (now: number, before: number) => (before ? now / before : now ? Infinity : 0);

export const Ranking = memo(function Ranking({ places, grades, chance, selected, onSelect }: {
  places: Place[]; /** The alert of each place, by its id. */ grades: Map<number, Grade>; /** The title of the chance column. */ chance: string;
  selected: number | null; onSelect: (id: number) => void;
}) {
  const columns = useMemo<Column<Place>[]>(() => {
    const said: Column<Place> = { key: "chance", title: chance, value: (p) => p.chance ?? -1, cell: (p) => (p.chance === null ? "–" : <ChanceBar chance={p.chance} red={(grades.get(p.id) ?? "warning") !== "warning"} />) };
    return [
      said,
      { key: "cases", title: "Casos", value: (p) => p.tally[0], cell: (p) => count(p.tally[0]) },
      { key: "moved", title: "Variação", value: (p) => growth(p.tally[0], p.tally[1]), cell: (p) => <Move now={p.tally[0]} before={p.tally[1]} /> },
    ];
  }, [chance, grades]);
  const mark = useCallback((p: Place) => grades.has(p.id) && <Mark grade={grades.get(p.id)!} size={13} />, [grades]);
  return <Table rows={places} columns={columns} first={places.length > 30 && chance !== "Chance" ? "cases" : "chance"} selected={selected} onSelect={onSelect} mark={mark} search={places.length > 30 ? "Buscar município ou região" : undefined} />;
});

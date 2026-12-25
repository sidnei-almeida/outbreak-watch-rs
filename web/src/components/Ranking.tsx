"use client";

import { change, count, decimal, per100k, percent } from "@/lib/format";
import { band, RISK } from "@/lib/scales";
import type { Place } from "@/lib/types";
import { Spark } from "./charts";
import { Table, type Column } from "./Table";

/** Growth, for sorting: from nothing to something is the largest there is. */
export const growth = (now: number, before: number) => (before ? now / before : now ? Infinity : 0);

const COLUMNS: Column<Place>[] = [
  { key: "chance", title: "Chance", value: (p) => p.chance, cell: (p) => <><i style={{ background: band(RISK, p.chance).color }} />{percent(p.chance)}</> },
  { key: "cases", title: "Casos", value: (p) => p.cases, cell: (p) => count(p.cases) },
  { key: "rate", title: "Por 100 mil", value: (p) => per100k(p.cases, p.people), cell: (p) => decimal(per100k(p.cases, p.people)) },
  { key: "moved", title: "Variação", value: (p) => growth(p.cases, p.before), cell: (p) => change(p.cases, p.before).text },
  { key: "run", title: "26 semanas", cell: (p) => <Spark values={p.recent} /> },
];

export function Ranking(props: { places: Place[]; selected: number; onSelect: (id: number) => void }) {
  return <Table rows={props.places} columns={COLUMNS} first="chance" selected={props.selected} onSelect={props.onSelect} search="Buscar município ou região" />;
}

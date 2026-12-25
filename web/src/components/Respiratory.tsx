"use client";

import { useMemo, useState } from "react";
import { addWeeks, count, decimal, per100k, span, weeksBetween } from "@/lib/format";
import { C } from "@/lib/palette";
import { VIRUS } from "@/lib/scales";
import type { Snapshot, Virus } from "@/lib/types";
import { Fact, Move } from "./brand";
import { Columns, virusStacks } from "./charts";
import { growth } from "./Ranking";
import { Table, type Column, type Named } from "./Table";
import { Legend, Panel, Segmented } from "./ui";

const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

type Region = Named & Snapshot["respiratory"]["regions"][number] & { rate: number };
const COLUMNS: Column<Region>[] = [
  { key: "cases", title: "Casos", value: (p) => p.cases, cell: (p) => count(p.cases) },
  { key: "rate", title: "Por 100 mil", value: (p) => p.rate, cell: (p) => decimal(p.rate) },
  { key: "moved", title: "Variação", value: (p) => growth(p.cases, p.before), cell: (p) => <Move now={p.cases} before={p.before} /> },
  { key: "intensive", title: "UTI", value: (p) => p.intensive, cell: (p) => count(p.intensive) },
  { key: "deaths", title: "Mortes", value: (p) => p.deaths, cell: (p) => count(p.deaths) },
];

export function Respiratory({ data }: { data: Snapshot }) {
  const { respiratory: r, regions, municipalities } = data;
  const [weeks, setWeeks] = useState<"52" | "156" | "9999">("156");
  const { series, under } = useMemo(() => virusStacks(r.byVirus), [r]), stacks = [...series, under], deaths = useMemo(() => [{ name: "Mortes", color: C.white, values: r.deaths }], [r]);
  const last = weeksBetween(r.first, r.lastComplete);
  const recent = (values: number[]) => total(values.slice(last - 3, last + 1)), earlier = (values: number[]) => total(values.slice(last - 7, last - 3));
  const cases = total(stacks.map((s) => recent(s.values)));
  const rows = useMemo<Region[]>(() => {
    const about = new Map(regions.map((p) => [p.id, p])), members = Map.groupBy(municipalities, (p) => p.region);
    return r.regions.map((row) => { const { name, within, people } = about.get(row.id)!; return { ...row, name, within, inside: members.get(row.id)?.map((p) => p.name), rate: per100k(row.cases, people) }; });
  }, [r, regions, municipalities]);
  const share = (value: number) => (cases ? `${Math.round((value / cases) * 100)}% dos casos` : "–");
  const viruses = (Object.keys(VIRUS) as Virus[]).map((v) => ({ v, now: recent(r.byVirus[v]), before: earlier(r.byVirus[v]) })).sort((a, b) => b.now - a.now);
  return (
    <div className="respiratory">
      <dl className="facts">
        <Fact wide label="Internações e casos graves" value={count(cases)}><Move now={cases} before={total(stacks.map((s) => earlier(s.values)))} /> que nas 4 anteriores</Fact>
        <Fact label="Em UTI" value={count(recent(r.intensive))}>{share(recent(r.intensive))}</Fact>
        <Fact label="Mortes" value={count(recent(r.deaths))}>{share(recent(r.deaths))}</Fact>
        <Fact label="Período" value={<span className="word">{span(addWeeks(r.lastComplete, -3), 4)}</span>}>As 4 semanas já completas</Fact>
      </dl>
      <Panel title="Casos graves por vírus" className="wide" note="Acima da linha, o vírus foi identificado. Abaixo, ninguém soube qual era"
        tools={<><Legend items={stacks.map((s) => ({ color: s.color, text: s.name }))} /><Segmented label="Período" value={weeks} options={[["52", "1 ano"], ["156", "3 anos"], ["9999", "Desde 2019"]]} onChange={setWeeks} /></>}>
        <Columns first={r.first} weeks={Number(weeks)} complete={r.lastComplete} series={series} under={under} label="Casos graves por semana e vírus" extra={(i) => [["Mortes", count(r.deaths[i])]]} />
      </Panel>
      <Panel title="Regiões de saúde" note="Casos das últimas 4 semanas completas">
        <Table rows={rows} columns={COLUMNS} first="rate" />
      </Panel>
      <Panel title="Vírus em circulação" note="Últimas 4 semanas completas">
        <table>
          <thead><tr><th className="name">Vírus</th><th>Casos</th><th>Parte do total</th><th>Variação</th></tr></thead>
          <tbody>{viruses.map(({ v, now, before }) => <tr key={v}><td className="name"><i className="dot" style={{ background: VIRUS[v].color }} />{VIRUS[v].name}</td><td>{count(now)}</td><td>{cases ? Math.round((now / cases) * 100) : 0}%</td><td><Move now={now} before={before} /></td></tr>)}</tbody>
        </table>
        <h3 className="sub">Mortes por semana</h3>
        <Columns first={r.first} weeks={Number(weeks)} complete={r.lastComplete} series={deaths} noun={["morte", "mortes"]} label="Mortes por semana" />
      </Panel>
    </div>
  );
}

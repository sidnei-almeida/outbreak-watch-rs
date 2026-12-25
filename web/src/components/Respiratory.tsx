"use client";

import { useMemo, useState } from "react";
import { addDays, addWeeks, change, count, decimal, per100k, shortDate, span, weeksBetween } from "@/lib/format";
import { VIRUS } from "@/lib/scales";
import type { Snapshot, Virus } from "@/lib/types";
import { Columns, virusStacks } from "./charts";
import { Legend, Panel, Segmented } from "./ui";

const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function Respiratory({ data }: { data: Snapshot }) {
  const { respiratory: r, regions } = data;
  const [weeks, setWeeks] = useState<"52" | "156" | "9999">("156");
  const stacks = useMemo(() => virusStacks(r.byVirus), [r]);
  const last = weeksBetween(r.first, r.lastComplete);
  const recent = (values: number[]) => total(values.slice(last - 3, last + 1)), earlier = (values: number[]) => total(values.slice(last - 7, last - 3));
  const cases = total(stacks.map((s) => recent(s.values))), moved = change(cases, total(stacks.map((s) => earlier(s.values))));
  const people = new Map(regions.map((p) => [p.id, p]));
  const rows = [...r.regions].sort((a, b) => per100k(b.cases, people.get(b.id)!.people) - per100k(a.cases, people.get(a.id)!.people));
  const share = (value: number) => (cases ? `${Math.round((value / cases) * 100)}% dos casos` : "–");
  const viruses = (Object.keys(VIRUS) as Virus[]).map((v) => ({ v, now: recent(r.byVirus[v]), before: earlier(r.byVirus[v]) })).sort((a, b) => b.now - a.now);
  return (
    <div className="respiratory">
      <dl className="figures">
        <div><dt>Internações e casos graves</dt><dd>{count(cases)}</dd><p>{moved.text} contra as 4 semanas anteriores</p></div>
        <div><dt>Em UTI</dt><dd>{count(recent(r.intensive))}</dd><p>{share(recent(r.intensive))}</p></div>
        <div><dt>Mortes</dt><dd>{count(recent(r.deaths))}</dd><p>{share(recent(r.deaths))}</p></div>
        <div><dt>Período</dt><dd className="words">{span(addWeeks(r.lastComplete, -3), 4)}</dd><p>As semanas depois de {shortDate(addDays(r.lastComplete, 6))} ainda estão incompletas</p></div>
      </dl>
      <Panel title="Casos graves por vírus" className="wide" note="Por semana dos primeiros sintomas"
        tools={<><Legend items={stacks.map((s) => ({ color: s.color, text: s.name }))} /><Segmented label="Período" value={weeks} options={[["52", "1 ano"], ["156", "3 anos"], ["9999", "Desde 2019"]]} onChange={setWeeks} /></>}>
        <Columns first={r.first} weeks={Number(weeks)} complete={r.lastComplete} series={stacks} label="Casos graves por semana e vírus" extra={(i) => [["Mortes", count(r.deaths[i])]]} />
      </Panel>
      <Panel title="Regiões de saúde" note="Ordenadas por casos por 100 mil habitantes">
        <div className="scroll"><table>
          <thead><tr><th className="name">Região</th><th>Casos</th><th>Por 100 mil</th><th>Variação</th><th>UTI</th><th>Mortes</th></tr></thead>
          <tbody>{rows.map((row) => {
            const p = people.get(row.id)!;
            return <tr key={row.id}><td className="name">{p.name}<small>{p.within}</small></td><td>{count(row.cases)}</td><td>{decimal(per100k(row.cases, p.people))}</td><td className="moved">{change(row.cases, row.before).text}</td><td>{count(row.intensive)}</td><td>{count(row.deaths)}</td></tr>;
          })}</tbody>
        </table></div>
      </Panel>
      <Panel title="Vírus em circulação" note="Últimas 4 semanas completas">
        <table>
          <thead><tr><th className="name">Vírus</th><th>Casos</th><th>Parte do total</th><th>Variação</th></tr></thead>
          <tbody>{viruses.map(({ v, now, before }) => <tr key={v}><td className="name"><i className="dot" style={{ background: VIRUS[v].color }} />{VIRUS[v].name}</td><td>{count(now)}</td><td>{cases ? Math.round((now / cases) * 100) : 0}%</td><td className="moved">{change(now, before).text}</td></tr>)}</tbody>
        </table>
        <h3 className="sub">Mortes por semana</h3>
        <Columns first={r.first} weeks={Number(weeks)} complete={r.lastComplete} series={[{ name: "Mortes", color: "#8a96a0", values: r.deaths }]} label="Mortes por semana" />
        <p className="aside">Ainda sem previsão: aqui o painel mostra só o que foi registrado.</p>
      </Panel>
    </div>
  );
}

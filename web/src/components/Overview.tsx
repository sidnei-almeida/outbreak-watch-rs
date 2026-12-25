"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, addWeeks, change, count, epiWeek, per100k, percent, rate, shortDate, span, weeksBetween } from "@/lib/format";
import { DISEASES } from "@/lib/places";
import { band, DISEASE, rateBands, RISK } from "@/lib/scales";
import type { Course, Disease, Level, Snapshot, Tally } from "@/lib/types";
import { Columns, Spark } from "./charts";
import { growth } from "./Ranking";
import { StateMap } from "./StateMap";
import { Table, type Column } from "./Table";
import { Legend, Panel, Segmented, TipRows, useTip } from "./ui";

/** `ids` are the regions on the map that a row stands for. */
type Row = { id: number; name: string; within: string; people: number; tally: Tally; ids: number[] };
type Window = "now" | "year" | "next";
const NONE: Tally = [0, 0, 0, 0, 0];
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Every place with the counts of one disease. Mpox stops at the macroregion, by calendar year. */
function rowsOf(data: Snapshot, disease: Disease, level: Level): Row[] {
  if (disease === "mpox") {
    const year = epiWeek(data.diseases.mpox.lastComplete).year;
    return data.mpox.map(({ macroregion, years }, i) => {
      const regions = data.regions.filter((r) => r.macroregion === macroregion), now = years[year] ?? 0, before = years[year - 1] ?? 0;
      return { id: i + 1, name: macroregion, within: `${regions.length} regiões de saúde`, people: total(regions.map((r) => r.people)), ids: regions.map((r) => r.id), tally: [now, before, now + before, 0, 0] };
    });
  }
  const { municipalities } = data.diseases[disease];
  if (level === "municipality") return data.municipalities.map((p) => ({ id: p.id, name: p.name, within: p.within, people: p.people, ids: [p.id], tally: municipalities[p.id] ?? NONE }));
  const members = Map.groupBy(data.municipalities, (p) => p.region);
  return data.regions.map((r) => {
    const mine = members.get(r.id)!.map((p) => municipalities[p.id]).filter(Boolean);
    return { id: r.id, name: r.name, within: r.within, people: r.people, ids: [r.id], tally: NONE.map((_, i) => total(mine.map((t) => t[i]))) as Tally };
  });
}

const kept = new Map<string, Course>();
function useCourse(path: string | null) {
  const [answer, setAnswer] = useState("");
  useEffect(() => {
    if (!path || kept.has(path)) return;
    const stop = new AbortController();
    fetch(`/api/disease/${path}`, { signal: stop.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((course: Course) => { kept.set(path, course); setAnswer(path); })
      .catch((error) => { if (error.name !== "AbortError") setAnswer(path); });
    return () => stop.abort();
  }, [path]);
  const course = path ? kept.get(path) : undefined;
  return { course, failed: !!path && !course && answer === path };
}

export function Overview({ data }: { data: Snapshot }) {
  // It opens on what is growing the most, among diseases with enough cases for that to mean something.
  const [disease, setDisease] = useState<Disease>(() => DISEASES.filter((d) => data.diseases[d].tally[0] >= 30)
    .reduce((a, b) => (growth(data.diseases[b].tally[0], data.diseases[b].tally[1]) > growth(data.diseases[a].tally[0], data.diseases[a].tally[1]) ? b : a), "dengue"));
  const [level, setLevel] = useState<Level>("region");
  const [frame, setFrame] = useState<Window>("year");
  const [picked, setPicked] = useState<{ key: string; id: number } | null>(null);
  const { show, hide, tip } = useTip();
  const rare = disease === "mpox", about = DISEASE[disease], { lastComplete, tally, state } = data.diseases[disease];
  const key = rare ? "macroregion" : level, year = epiWeek(lastComplete).year;
  const rows = useMemo(() => rowsOf(data, disease, level), [data, disease, level]);
  // Only RSV has a forecast here, and only by region. Dengue's has a screen of its own.
  const { rsv } = data, forecast = disease === "rsv" && level === "region" && rsv.first !== "", next = forecast && frame === "next";
  const at = rare || frame !== "now" ? 2 : 0;
  const rateOf = useCallback((r: Row) => per100k(r.tally[at], r.people), [at]);
  const chanceOf = useCallback((r: Row) => rsv.chances[r.id] ?? 0, [rsv]);
  const bands = useMemo(() => rateBands(rows.map(rateOf)), [rows, rateOf]);
  const owner = useMemo(() => new Map(rows.flatMap((r) => r.ids.map((id) => [id, r] as const))), [rows]);
  const chosen = picked?.key === key ? rows.find((r) => r.id === picked.id) : undefined;
  const pick = useCallback((id: number) => setPicked((old) => (old?.key === key && old.id === id ? null : { key, id })), [key]);
  const color = useCallback((id: number) => (next ? band(RISK, chanceOf(owner.get(id)!)) : band(bands, rateOf(owner.get(id)!))).color, [bands, owner, rateOf, next, chanceOf]);
  const four = span(addWeeks(lastComplete, -3), 4), until = shortDate(addDays(lastComplete, 6));
  const ahead = rsv.first && span(rsv.first, 4);
  const period = next ? `chance de ${ahead.replace(" – ", " a ")}` : rare ? `${year - 1} e ${year}` : at === 2 ? `12 meses até ${until}` : four;
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    const r = id ? owner.get(id) : undefined;
    if (!r) return hide();
    const [now, before, all] = r.tally;
    show(e, <TipRows title={r.name} rows={rare
      ? [[`Casos em ${year}`, count(now)], [`Casos em ${year - 1}`, count(before)]]
      : [...(next ? [["Chance de mês em alta", percent(chanceOf(r)), color(id!)] as [string, string, string]] : []),
        ["Casos em 4 semanas", count(now)], ["Casos em 12 meses", count(all)], ["Por 100 mil hab.", rate(rateOf(r)), ...(next ? [] : [color(id!)])] as [string, string, string?]]} />);
  }, [owner, rare, year, rateOf, color, show, hide, next, chanceOf]);
  const mapped = useMemo(() => chosen?.ids, [chosen]);

  const columns = useMemo<Column<Row>[]>(() => {
    const per: Column<Row> = { key: "chance", title: "Por 100 mil", value: rateOf, cell: (r) => <><i style={{ background: band(bands, rateOf(r)).color }} />{rate(rateOf(r))}</> };
    if (rare) return [per, { key: "now", title: String(year), value: (r) => r.tally[0], cell: (r) => count(r.tally[0]) }, { key: "before", title: String(year - 1), value: (r) => r.tally[1], cell: (r) => count(r.tally[1]) }];
    return [
      next ? { key: "chance", title: "Chance", value: chanceOf, cell: (r) => <><i style={{ background: band(RISK, chanceOf(r)).color }} />{percent(chanceOf(r))}</> } : per,
      { key: "now", title: "4 semanas", value: (r) => r.tally[0], cell: (r) => count(r.tally[0]) },
      { key: "moved", title: "Variação", value: (r) => growth(r.tally[0], r.tally[1]), cell: (r) => change(r.tally[0], r.tally[1]).text },
      { key: "year", title: "12 meses", value: (r) => r.tally[2], cell: (r) => count(r.tally[2]) },
      { key: "deaths", title: "Mortes", value: (r) => r.tally[4], cell: (r) => count(r.tally[4]) },
    ];
  }, [rare, year, bands, rateOf, next, chanceOf]);

  return (
    <div className="overview">
      <div className="figures picks" role="group" aria-label="Doença">
        {DISEASES.map((d) => {
          const o = data.diseases[d], end = weeksBetween(o.state.first, o.lastComplete) + 1;
          return (
            <button key={d} type="button" aria-pressed={d === disease} onClick={() => setDisease(d)}>
              <span className="term">{DISEASE[d].name}</span>
              <span className="big">{count(o.tally[0])}<Spark values={o.state.cases.slice(end - 26, end)} /></span>
              <span className="fine">{o.tally[0] + o.tally[1] > 0 && `${change(o.tally[0], o.tally[1]).text}, `}4 semanas até {shortDate(addDays(o.lastComplete, 6))}</span>
            </button>
          );
        })}
      </div>
      <Panel title={`${about.name} no RS`} className="map-panel" note={next ? "Chance" : rare ? `Por 100 mil, ${period}` : "Por 100 mil"}
        tools={!rare && <><Segmented label="Nível" value={level} options={[["region", "Regiões"], ["municipality", "Municípios"]]} onChange={setLevel} /><Segmented label="Período" value={forecast || frame !== "next" ? frame : "year"} options={[["now", "4 semanas"], ["year", "12 meses"], ...(forecast ? [["next", "Previsão"] as [Window, string]] : [])]} onChange={setFrame} /></>}>
        <div className="map-box">
          <StateMap label={`Mapa do Rio Grande do Sul, ${about.name}`} level={rare ? "region" : level} color={color} selected={mapped} onHover={hover}
            onSelect={(id) => pick(owner.get(id)!.id)} />
          <Legend items={(next ? RISK : bands).map((b) => ({ color: b.color, text: b.text }))} />
        </div>
        {tip}
      </Panel>
      <Panel title={rare ? "Macrorregiões" : level === "region" ? "Regiões de saúde" : "Municípios"} className="ranking" note={`${about.counts}, ${period}`}>
        <Table key={key + rare} rows={rows} columns={columns} first="chance" selected={chosen?.id ?? null} onSelect={pick} search={key === "municipality" ? "Buscar município ou região" : undefined} />
        {next && <p className="aside">Mês em alta são 3 ou mais casos graves por 100 mil habitantes em quatro semanas, e no mínimo 5 casos.</p>}
        {rare && <p className="aside">Com tão poucos casos, mostrar por cidade poderia apontar uma pessoa.</p>}
      </Panel>
      <Panel title={chosen ? (key === "region" ? `Região de ${chosen.name}` : chosen.name) : "Rio Grande do Sul"} className="detail-panel" note={`${about.name}, ${about.counts.toLowerCase()}`}
        tools={chosen && <button type="button" className="back" onClick={() => setPicked(null)}>Ver o estado</button>}>
        <Place key={`${disease}${chosen?.id}`} name={chosen?.name ?? "Rio Grande do Sul"} disease={disease} tally={rare || !chosen ? tally : chosen.tally} state={state} four={four} until={until} lastComplete={lastComplete}
          path={chosen && !rare ? `${disease}/${key}/${chosen.id}` : null} macro={chosen && rare ? { year, now: chosen.tally[0], before: chosen.tally[1] } : undefined}
          chance={chosen && forecast ? { when: ahead, value: chanceOf(chosen) } : undefined} />
      </Panel>
    </div>
  );
}

function Place({ name, disease, tally, state, path, four, until, lastComplete, macro, chance }: {
  name: string; disease: Disease; tally: Tally; state: Course; /** Where to ask for a place's own weeks, or nothing for the whole state. */ path: string | null;
  four: string; until: string; lastComplete: string; /** Mpox in one macroregion has a count for each year and nothing finer. */ macro?: { year: number; now: number; before: number };
  /** The chance of a busy month, where there is a forecast. */ chance?: { when: string; value: number };
}) {
  const { course, failed } = useCourse(path), shown = path ? course : state;
  const [range, setRange] = useState<"52" | "156" | "9999">("52");
  const [now, before, year, yearBefore, deaths] = tally;
  return (
    <div className="detail">
      {macro ? (
        <div className="figure">
          <div><strong>{count(macro.now)}</strong><span>em {macro.year}</span></div>
          <p>Casos confirmados na macrorregião</p>
          <dl><div><dt>Em {macro.year - 1}</dt><dd>{count(macro.before)}</dd></div></dl>
        </div>
      ) : <div className="figure">
        <div><strong>{count(now)}</strong><span>{change(now, before).text}{before > 0 && `, eram ${count(before)}`}</span></div>
        <p>{four}, contra as 4 semanas antes</p>
        <dl>
          <div><dt>12 meses até {until}</dt><dd>{count(year)}</dd></div>
          <div><dt>12 meses antes</dt><dd>{count(yearBefore)}</dd></div>
          <div><dt>Mortes em 12 meses</dt><dd>{count(deaths)}</dd></div>
          {chance && <div><dt>Chance de alta, {chance.when}</dt><dd>{percent(chance.value)}</dd></div>}
        </dl>
      </div>}
      <div className="row"><h4>{macro ? "Casos por semana no estado inteiro" : "Casos por semana"}</h4><Segmented label="Período" value={range} options={[["52", "1 ano"], ["156", "3 anos"], ["9999", "Desde 2019"]]} onChange={setRange} /></div>
      {shown ? (
        <>
          <Columns first={shown.first} weeks={Number(range)} complete={lastComplete} label={`${DISEASE[disease].name} por semana, ${name}`}
            series={[{ name: "Casos", color: "#5b9fd0", values: shown.cases }]} extra={(i) => [["Mortes", count(shown.deaths[i])]]} />
          <Years course={shown} />
        </>
      ) : <div className="chart waiting">{failed ? "Não consegui carregar o histórico. Escolha o local de novo." : "Carregando histórico"}</div>}
    </div>
  );
}

/** Whole epidemiological years, the current one so far. */
function Years({ course }: { course: Course }) {
  const years = new Map<number, [number, number]>();
  course.cases.forEach((n, i) => { const y = epiWeek(addWeeks(course.first, i)).year, [cases, deaths] = years.get(y) ?? [0, 0]; years.set(y, [cases + n, deaths + course.deaths[i]]); });
  const list = [...years], from = Math.max(0, Math.min(list.findIndex(([, [cases]]) => cases > 0), list.length - 3)), shown = list.slice(from);
  return (
    <div className="years"><table>
      <thead><tr><th className="name">Ano</th>{shown.map(([y]) => <th key={y}>{y}</th>)}</tr></thead>
      <tbody>
        <tr><td className="name">Casos</td>{shown.map(([y, [n]]) => <td key={y}>{count(n)}</td>)}</tr>
        <tr><td className="name">Mortes</td>{shown.map(([y, [, n]]) => <td key={y}>{count(n)}</td>)}</tr>
      </tbody>
    </table></div>
  );
}

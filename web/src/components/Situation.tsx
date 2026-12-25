"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { addWeeks, count, decimal, epiWeek, per100k, percent, span } from "@/lib/format";
import { C } from "@/lib/palette";
import { band, DISEASE, GRADE, rateBands, RISK, ruleText } from "@/lib/scales";
import { alertsOf, placesOf, ruleOf, skillOf, type AllScores, type Grade, type Place } from "@/lib/situation";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { Mark } from "./Alerts";
import { Confidence, Fact, Gauge, Move, onScale, Ruler, ScoreLine } from "./brand";
import { Num } from "./Glyph";
import { YearClock } from "./charts";
import type { Focus } from "./Dashboard";
import { Detail, titleOf } from "./Detail";
import { Macros } from "./Macros";
import { Ranking } from "./Ranking";
import { StateMap } from "./StateMap";
import { Panel, Segmented, TipRows, useTip } from "./ui";

type Metric = "chance" | "rate";
const LISTED = 5, GRADES = ["critical", "serious", "warning"] as const;

/** Everything about one disease now: the risk, the alerts, every place, and how this season compares. The same screen for all of them. */
export function Situation({ data, scores, focus, onFocus, onChoose }: { data: Snapshot; scores: AllScores; focus: Focus; onFocus: (change: Partial<Focus>) => void; onChoose: (id: number | null) => void }) {
  const { disease } = focus, rare = disease === "mpox", level: Level = rare ? "region" : focus.level, about = DISEASE[disease], outlook = data.diseases[disease];
  const [wanted, setMetric] = useState<Metric>("chance");
  // A municipality only has a chance of its own for dengue. For the others the map shows cases there, with the alerts of the regions.
  const own = level === "region" || disease === "dengue", metric: Metric = own && outlook.forecast ? wanted : "rate";
  const { show, hide, tip } = useTip(), [lit, setLit] = useState<number | null>(null);
  const places = useMemo(() => placesOf(data, disease, level, scores), [data, disease, level, scores]);
  const alerts = useMemo(() => alertsOf(data, disease, level, scores), [data, disease, level, scores]);
  const owner = useMemo(() => new Map(places.flatMap((p) => p.ids.map((id) => [id, p] as const))), [places]);
  const top = useMemo(() => places.reduce((a, b) => ((b.chance ?? -1) > (a.chance ?? -1) || (b.chance === a.chance && b.tally[0] > a.tally[0]) ? b : a)), [places]);
  // With nothing chosen, the panel tells about the most serious alert, or about the highest chance.
  const picked = places.find((p) => p.id === focus.place), chosen = picked ?? places.find((p) => p.id === alerts.find((a) => a.place && a.level === level)?.place?.id) ?? top;
  const year = epiWeek(outlook.lastComplete).year;
  const rateOf = useCallback((p: Place) => per100k(rare ? (p.years?.[year] ?? 0) : p.tally[0], p.people), [rare, year]);
  const bands = useMemo(() => rateBands(places.map(rateOf)), [places, rateOf]);
  const grades = useMemo(() => new Map<number, Grade>(alerts.filter((a) => a.place && a.level === level).map((a) => [a.place!.id, a.grade])), [alerts, level]);
  // Red is for a place that is past the limit, or more likely than not to get there.
  const color = useCallback((id: number) => { const p = owner.get(id)!; return metric === "rate" ? band(bands, rateOf(p)).color : (grades.get(p.id) ?? "warning") !== "warning" ? C.red : band(RISK, p.chance ?? 0).color; }, [owner, metric, bands, rateOf, grades]);
  const raised = useMemo(() => new Map(alerts.filter((a) => a.place).map((a) => [a.place!.ids[0], a])), [alerts]);
  const marks = useMemo(() => [...raised].map(([id, a]) => ({ id, grade: a.grade, name: a.place!.name, note: a.grade === "warning" ? undefined : a.reason.split(": ").at(-1)!.replace(" em 4 semanas", "") })), [raised]);
  const pick = useCallback((id: number | null) => { const p = id === null ? null : owner.get(id); if (p === undefined) onFocus({ level: "region", place: id }); else onChoose(p && p.id); }, [owner, onChoose, onFocus]);
  const kin = useCallback((id: number) => owner.get(id)?.ids ?? [id], [owner]);
  const group = useCallback((id: number) => owner.get(id)?.id ?? id, [owner]);
  // A click on the empty parts of the screen clears the choice, and so does Escape.
  useEffect(() => {
    if (!picked) return;
    const away = (e: MouseEvent) => { if (!(e.target as Element).closest(".panel, .map, button, a, input, label, .sheet")) onChoose(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onChoose(null); };
    document.addEventListener("click", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("click", away); document.removeEventListener("keydown", key); };
  }, [picked, onChoose]);
  const { forecast, lastComplete } = outlook, four = span(addWeeks(lastComplete, -3), 4), ahead = forecast ? span(forecast.first, 4) : "";
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    // On the map of municipalities, an alert mark can stand for a whole region.
    const alert = id ? raised.get(id) : undefined, p = id ? owner.get(id) ?? alert?.place : undefined;
    if (!p) return hide();
    const mine = alert ?? raised.get(p.ids[0]);
    show(e, <>
      <TipRows title={titleOf(p, disease, owner.has(id!) ? level : "region")} rows={[
        ...(p.chance !== null ? [[own || !owner.has(id!) ? `Chance de ${about.event}` : `Chance de ${about.event} na região`, percent(p.chance), band(RISK, p.chance).color] as [string, string, string]] : []),
        ...(rare ? [[`Casos em ${year}`, count(p.years?.[year] ?? 0)] as [string, string]] : [["Casos em 4 semanas", count(p.tally[0])], ["Por 100 mil", decimal(per100k(p.tally[0], p.people))]] as [string, string][]),
      ]} />
      {mine && <p className="reason"><Mark grade={mine.grade} size={13} />{mine.reason}</p>}
    </>);
  }, [owner, raised, disease, level, own, about, rare, year, show, hide]);

  const [, , twelve, twelveBefore, deaths] = outlook.tally, skill = skillOf(disease, scores);
  // What came of chances like this one in the test. Too few examples say nothing.
  const tested = disease === "dengue" ? scores.dengue[level].bands : scores.others[disease].bands, said = chosen.chance === null ? undefined : tested.find((b) => b.examples >= 100 && chosen.chance! >= b.from && chosen.chance! < b.to);
  const placed = alerts.filter((a) => a.place), counted = (g: Grade) => placed.filter((a) => a.grade === g).length;
  return (
    <div className="situation">
      <dl className="facts">
        <Fact wide label={`Maior chance de ${about.event}`} red={(top.chance ?? 0) >= 0.5} value={forecast ? <><Num>{percent(top.chance ?? 0)}</Num><Gauge part={onScale(top.chance ?? 0)} steps={25} red={(top.chance ?? 0) >= 0.5} /></> : "–"}>{!forecast ? "Arquivo federal atrasado" : own ? titleOf(top, disease, level) : top.within}</Fact>
        <Fact label="Em alerta" disc={String(placed.length)}>{placed.length ? <span className="grades">{GRADES.filter(counted).map((g) => <span key={g}><Mark grade={g} />{counted(g)}</span>)}</span> : "Nenhum lugar"}</Fact>
        <Fact label="Casos em 12 meses" value={count(twelve)}><Move now={twelve} before={twelveBefore} /> que nos 12 antes</Fact>
        <Fact label="Mortes em 12 meses" value={count(deaths)}>Nos registros federais</Fact>
        <Fact label="Confiança da previsão" value={<Confidence name={skill.name} />}>{Math.round(skill.gain * 100)}% melhor que supor a média</Fact>
      </dl>
      <section className="stage map-panel" aria-label="Mapa">
        <header>
          <div><h2>{metric === "chance" ? `Chance de ${about.event}` : rare ? `Casos em ${year}, por 100 mil` : "Casos por 100 mil"}</h2><p>{metric === "chance" ? `Próximas semanas, ${ahead}` : rare ? "Por macrorregião" : four}</p></div>
          <div className="tools">
            {!rare && <Segmented label="Nível" value={level} options={[["municipality", "Municípios"], ["region", "Regiões"]]} onChange={(l) => onFocus({ level: l, place: null })} />}
            {own && forecast && <Segmented label="Medida" value={metric} options={[["chance", "Chance"], ["rate", "Incidência"]]} onChange={setMetric} />}
          </div>
        </header>
        <div className="map-box">
          <StateMap label={`Mapa do Rio Grande do Sul, ${about.name}`} level={level} color={color} selected={picked?.ids} kin={kin} group={rare ? group : undefined} alerts={marks} lit={lit} onSelect={pick} onHover={hover} top={62} bottom={placed.length ? 104 : 56} zoom />
        </div>
        {placed.length > 0 && (
          <div className="watch">
            <h3>Em alerta, com os casos de 4 semanas</h3>
            <ul onPointerLeave={() => setLit(null)}>
              {placed.slice(0, LISTED).map((a) => (
                <li key={a.key}><button type="button" aria-pressed={a.level === level && a.place!.id === picked?.id} onPointerEnter={() => setLit(a.place!.ids[0])} onFocus={() => setLit(a.place!.ids[0])} onBlur={() => setLit(null)} onClick={() => (a.level === level ? onChoose(a.place!.id) : onFocus({ level: a.level, place: a.place!.id }))}><Mark grade={a.grade} /><b>{a.place!.name}</b><span>{a.reason.replace(" em 4 semanas", "")}</span></button></li>
              ))}
            </ul>
            {placed.length > LISTED && <p>e mais {placed.length - LISTED} no mapa</p>}
          </div>
        )}
        <footer><Ruler dots items={metric === "chance" ? RISK.map((r) => (r.color === C.red && grades.size && about.event !== "caso novo" ? { ...r, text: `Mais de 50% ou em ${about.event}` } : r)) : bands} />{marks.length > 0 && <ul className="key">{GRADES.filter(counted).map((g) => <li key={g}><Mark grade={g} />{GRADE[g].name}</li>)}</ul>}</footer>
        {tip}
      </section>
      <Panel title={rare ? "Macrorregiões" : level === "region" ? "Regiões de saúde" : "Municípios"} className="ranking" note={rare ? "Casos confirmados por ano" : `Casos de ${four.replace(" – ", " a ")}`}>
        {rare ? <Macros places={places} grades={grades} year={year} selected={picked?.id} onSelect={onChoose} />
          : <Ranking key={`${disease}${level}`} places={places} grades={grades} chance={own ? "Chance" : "Chance na região"} selected={picked?.id ?? null} onSelect={onChoose} />}
      </Panel>
      <Detail key={rare ? "state" : "place"} lead={picked ? undefined : alerts.some((a) => a.place?.id === chosen.id && a.level === level) ? "Alerta mais grave" : "Maior chance"} onClear={() => onChoose(null)} disease={disease} level={level} place={chosen} outlook={outlook} alert={alerts.find((a) => a.place && a.level === level && a.place.id === chosen.id)} onMonths={() => onFocus({ view: "historico", place: chosen.id })} />
      <Panel title={about.season === 10 ? "Temporada contra temporada" : "Ano contra ano"} className="seasons" note="Uma volta por ano. Cada raio é uma semana">
        <YearClock outlook={outlook} start={about.season} log={about.log} name={about.name} />
      </Panel>
      <Panel title="Quanto a previsão acerta" className="trust" note="Precisão no teste, de 0 a 1">
        <ScoreLine {...precisionsOf(disease, scores)} />
        <p className="aside">Prevê {ruleText(disease, ruleOf(disease, scores))}{rare && ", na macrorregião"}.{said && ` No teste, chances de ${Math.round(said.from * 100)}% a ${Math.round(said.to * 100)}% se confirmaram em ${percent(said.happened)} das vezes.`}</p>
      </Panel>
    </div>
  );
}

function precisionsOf(disease: Disease, scores: AllScores) {
  if (disease !== "dengue") { const { calendar, current, model } = scores.others[disease].methods; return { model: model.precision, calendar: calendar.precision, current: current.precision }; }
  const { all, method } = scores.dengue.region;
  return { model: all.methods[method].precision, calendar: all.methods.calendar.precision, current: all.methods.current.precision };
}

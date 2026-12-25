"use client";

import { useCallback, useMemo, useState } from "react";
import { addDays, addWeeks, change, count, decimal, epiWeek, per100k, percent, shortDate, span, weeksBetween } from "@/lib/format";
import { band, DISEASE, GRADE, rateBands, RISK, ruleText } from "@/lib/scales";
import { alertsOf, placesOf, ruleOf, skillOf, type AllScores, type Grade, type Place } from "@/lib/situation";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { Mark } from "./Alerts";
import { ScoreBars, Seasons, seasonLegend, Spark } from "./charts";
import type { Focus } from "./Dashboard";
import { Detail, titleOf } from "./Detail";
import { Ranking } from "./Ranking";
import { StateMap } from "./StateMap";
import { Legend, Panel, Segmented, TipRows, useTip } from "./ui";

type Metric = "chance" | "rate";

/** Everything about one disease now: the risk, the alerts, every place, and how this season compares. The same screen for all of them. */
export function Situation({ data, scores, focus, onFocus }: { data: Snapshot; scores: AllScores; focus: Focus; onFocus: (change: Partial<Focus>) => void }) {
  const { disease } = focus, rare = disease === "mpox", level: Level = rare ? "region" : focus.level, about = DISEASE[disease], outlook = data.diseases[disease];
  const [wanted, setMetric] = useState<Metric>("chance");
  // A municipality only has a chance of its own for dengue. For the others the map shows cases there, with the alerts of the regions.
  const own = level === "region" || disease === "dengue", metric: Metric = own && outlook.forecast ? wanted : "rate";
  const { show, hide, tip } = useTip();
  const places = useMemo(() => placesOf(data, disease, level, scores), [data, disease, level, scores]);
  const alerts = useMemo(() => alertsOf(data, disease, level, scores), [data, disease, level, scores]);
  const owner = useMemo(() => new Map(places.flatMap((p) => p.ids.map((id) => [id, p] as const))), [places]);
  const top = useMemo(() => places.reduce((a, b) => ((b.chance ?? -1) > (a.chance ?? -1) || (b.chance === a.chance && b.tally[0] > a.tally[0]) ? b : a)), [places]);
  const chosen = places.find((p) => p.id === focus.place) ?? top;
  const select = useCallback((id: number) => { const p = owner.get(id); onFocus({ place: p ? p.id : id }); }, [owner, onFocus]);
  const year = epiWeek(outlook.lastComplete).year;
  const rateOf = useCallback((p: Place) => per100k(rare ? (p.years?.[year] ?? 0) : p.tally[0], p.people), [rare, year]);
  const bands = useMemo(() => rateBands(places.map(rateOf)), [places, rateOf]);
  const color = useCallback((id: number) => { const p = owner.get(id)!; return metric === "chance" ? band(RISK, p.chance ?? 0).color : band(bands, rateOf(p)).color; }, [owner, metric, bands, rateOf]);
  const raised = useMemo(() => new Map(alerts.filter((a) => a.place).map((a) => [a.place!.ids[0], a])), [alerts]);
  const marks = useMemo(() => [...raised].map(([id, a]) => ({ id, grade: a.grade })), [raised]);
  const grades = useMemo(() => new Map<number, Grade>(alerts.filter((a) => a.place && a.level === level).map((a) => [a.place!.id, a.grade])), [alerts, level]);
  const { forecast, lastComplete } = outlook, four = span(addWeeks(lastComplete, -3), 4), ahead = forecast ? span(forecast.first, 4) : "";
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    // On the map of municipalities, an alert mark can stand for a whole region.
    const alert = id ? raised.get(id) : undefined, p = id ? owner.get(id) ?? alert?.place : undefined;
    if (!p) return hide();
    const mine = alert ?? raised.get(p.ids[0]);
    show(e, <>
      <TipRows title={titleOf(p, disease, owner.has(id!) ? level : "region")} rows={[
        ...(p.chance !== null ? [[own || !owner.has(id!) ? `Chance de ${about.event}` : `Chance de ${about.event} na região`, percent(p.chance), band(RISK, p.chance).color] as [string, string, string]] : []),
        ...(rare ? [[`Casos em ${year}`, count(p.years?.[year] ?? 0)] as [string, string]] : [["Casos em 4 semanas", count(p.tally[0])], ["Por 100 mil hab.", decimal(per100k(p.tally[0], p.people))]] as [string, string][]),
      ]} />
      {mine && <p className="reason"><Mark grade={mine.grade} size={13} />{mine.reason}</p>}
    </>);
  }, [owner, raised, disease, level, own, about, rare, year, show, hide]);

  const [now, before, twelve, twelveBefore, deaths] = outlook.tally, risk = band(RISK, top.chance ?? 0), skill = skillOf(disease, scores), end = weeksBetween(outlook.state.first, lastComplete) + 1;
  // What came of chances like this one in the test. Too few examples say nothing.
  const tested = disease === "dengue" ? scores.dengue[level].bands : scores.others[disease].bands, said = chosen.chance === null ? undefined : tested.find((b) => b.examples >= 100 && chosen.chance! >= b.from && chosen.chance! < b.to);
  const placed = alerts.filter((a) => a.place), counted = (g: Grade) => placed.filter((a) => a.grade === g).length;
  const selectedAlert = alerts.find((a) => a.place && a.level === level && a.place.id === chosen.id);
  return (
    <div className="situation">
      <dl className="figures">
        <div><dt>Maior chance de {about.event}</dt>{forecast ? <><dd><i style={{ background: risk.color }} />{percent(top.chance ?? 0)}</dd><p>{own ? titleOf(top, disease, level) : top.within}, {ahead}</p></> : <><dd className="words">Sem previsão</dd><p>Arquivo federal atrasado</p></>}</div>
        <div><dt>{about.counts}</dt><dd>{count(now)}<Spark values={outlook.state.cases.slice(0, end).slice(-26)} /></dd><p>{now + before > 0 && `${change(now, before).text}, `}4 semanas até {shortDate(addDays(lastComplete, 6))}</p></div>
        <div><dt>Alertas no mapa</dt><dd>{placed.length}</dd><p>{placed.length ? (["critical", "serious", "warning"] as const).filter(counted).map((g) => `${counted(g)} ${g === "critical" ? (counted(g) === 1 ? "grave" : "graves") : g === "serious" ? "em alerta" : "em atenção"}`).join(", ") : "Nenhum lugar em alerta"}</p></div>
        <div><dt>Casos em 12 meses</dt><dd>{count(twelve)}</dd><p>{change(twelve, twelveBefore).text} contra os 12 meses antes</p></div>
        <div><dt>Mortes em 12 meses</dt><dd>{count(deaths)}</dd><p>Nos registros federais</p></div>
        <div><dt>Confiança da previsão</dt><dd className="words">{skill.name}</dd><p>{Math.round(skill.gain * 100)}% melhor que supor a média</p></div>
      </dl>
      <Panel
        title={metric === "chance" ? `Chance de ${about.event}` : rare ? `Casos em ${year}` : "Casos por 100 mil"} className="map-panel" note={metric === "chance" ? ahead : rare ? "Por 100 mil" : four}
        tools={<>
          {!rare && <Segmented label="Nível" value={level} options={[["municipality", "Municípios"], ["region", "Regiões"]]} onChange={(l) => onFocus({ level: l, place: null })} />}
          {own && forecast && <Segmented label="Medida" value={metric} options={[["chance", "Chance"], ["rate", "Incidência"]]} onChange={setMetric} />}
        </>}
      >
        <div className="map-box">
          <StateMap label={`Mapa do Rio Grande do Sul, ${about.name}`} level={level} color={color} selected={chosen.ids} alerts={marks} onSelect={(id) => (owner.has(id) ? select(id) : onFocus({ level: "region", place: id }))} onHover={hover} />
          <Legend items={(metric === "chance" ? RISK : bands).map((b) => ({ color: b.color, text: b.text }))} />
          {marks.length > 0 && <ul className="key">{(["critical", "serious", "warning"] as const).filter(counted).map((g) => <li key={g}><Mark grade={g} />{GRADE[g].name}</li>)}</ul>}
        </div>
        {tip}
      </Panel>
      <Panel title={rare ? "Macrorregiões" : level === "region" ? "Regiões de saúde" : "Municípios"} className="ranking" note={rare ? `${about.counts} por ano` : `Casos de ${four.replace(" – ", " a ")}, contra as 4 semanas antes`}>
        <Ranking key={`${disease}${level}`} places={places} grades={grades} chance={own ? "Chance" : "Chance na região"} year={rare ? year : undefined} selected={chosen.id} onSelect={(id) => onFocus({ place: id })} />
        {rare && <p className="aside">Com tão poucos casos, mostrar por cidade ou por semana poderia apontar uma pessoa.</p>}
      </Panel>
      <Panel title="Local selecionado" className="detail-panel" tools={<button type="button" className="back" onClick={() => onFocus({ view: "historico", place: chosen.id })}>Ver mês a mês</button>}>
        <Detail key={`${disease}${level}${chosen.id}`} disease={disease} level={level} place={chosen} outlook={outlook} alert={selectedAlert} />
      </Panel>
      <Panel title={`${about.name} por ${about.season === 10 ? "temporada" : "ano"}`} className="seasons" note={about.log ? "Casos por semana no estado, escala logarítmica" : "Casos por semana no estado"} tools={<Legend items={seasonLegend(outlook, about.season)} />}>
        <Seasons outlook={outlook} start={about.season} log={about.log} name={about.name} />
      </Panel>
      <Panel title="Quanto a previsão acerta" className="trust" note="Precisão no teste, de 0 a 1">
        <ScoreBars {...barsOf(disease, scores)} />
        <p className="aside">O que é previsto: {ruleText(disease, ruleOf(disease, scores))}{rare && ", na macrorregião"}.{said && ` No teste, chances de ${Math.round(said.from * 100)}% a ${Math.round(said.to * 100)}% se confirmaram em ${percent(said.happened)} das vezes.`}</p>
      </Panel>
    </div>
  );
}

function barsOf(disease: Disease, scores: AllScores) {
  if (disease !== "dengue") { const { calendar, current, model } = scores.others[disease].methods; return { model: model.precision, calendar: calendar.precision, current: current.precision }; }
  const { all, method } = scores.dengue.region;
  return { model: all.methods[method].precision, calendar: all.methods.calendar.precision, current: all.methods.current.precision };
}

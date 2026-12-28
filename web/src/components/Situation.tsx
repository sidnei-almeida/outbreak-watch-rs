"use client";

import { useCallback, useMemo, useState } from "react";
import { addWeeks, epiWeek, per100k } from "@/lib/format";
import { band, CALM_LINE, DISEASE, eventsOf, gradesOf, heat, isCalm, onScale, OVER, rateBands, ruleText, toldOf } from "@/lib/scales";
import { placesOf, ruleOf, signsOf, skillOf, sorted, type Alert, type AllScores, type Grade, type Place, precisionsOf } from "@/lib/situation";
import { placeFor } from "@/lib/local";
import { useWeekly } from "@/lib/useAsked";
import type { Level, Snapshot } from "@/lib/types";
import { Mark } from "./Alerts";
import { Confidence, Fact, Gauge, HeatRuler, Move, Ruler, ScoreLine } from "./brand";
import { Num } from "./Glyph";
import { YearClock } from "./charts";
import type { Focus } from "./Dashboard";
import { Detail, titleOf } from "./Detail";
import { Macros } from "./Macros";
import { Ranking } from "./Ranking";
import { useSay } from "./Say";
import { StateMap } from "./StateMap";
import { Panel, Segmented, TipRows, useTip, type Where } from "./ui";

type Metric = "chance" | "rate";
const LISTED = 7, GRADES = ["critical", "serious", "warning", "past"] as const;

/** Everything about one disease now: the risk, the alerts, every place, and how this season compares. The same screen for all of them. */
export function Situation({ data, scores, focus, onFocus, onChoose }: { data: Snapshot; scores: AllScores; focus: Focus; onFocus: (change: Partial<Focus>) => void; onChoose: (id: number | null) => void }) {
  const s = useSay(), { t, count, decimal, percent, span } = s, { disease } = focus, { name } = toldOf(s)[disease], event = eventsOf(s)[disease], rare = disease === "mpox", calm = isCalm(disease), level: Level = rare ? "region" : focus.level, about = DISEASE[disease], outlook = data.diseases[disease];
  const [wanted, setMetric] = useState<Metric>("chance");
  // A municipality only has a chance of its own for dengue. For the others the map shows cases there, with the alerts of the regions.
  const own = level === "region" || disease === "dengue", metric: Metric = own && outlook.forecast ? wanted : "rate";
  const { show, hide, tip } = useTip(), [lit, setLit] = useState<number | null>(null);
  const places = useMemo(() => placesOf(s, data, disease, level, scores), [s, data, disease, level, scores]);
  const { signs, alerts, notes } = useMemo(() => sorted(signsOf(s, data, disease, level, scores)), [s, data, disease, level, scores]);
  const owner = useMemo(() => new Map(places.flatMap((p) => p.ids.map((id) => [id, p] as const))), [places]);
  const top = useMemo(() => places.reduce((a, b) => ((b.chance ?? -1) > (a.chance ?? -1) || (b.chance === a.chance && b.tally[0] > a.tally[0]) ? b : a)), [places]);
  // With nothing chosen, the panel tells about the most serious alert, or about the highest chance.
  const picked = placeFor(data, places, focus.place), chosen = picked ?? places.find((p) => p.id === alerts.find((a) => a.place && a.level === level)?.place?.id) ?? top;
  const year = epiWeek(outlook.lastComplete).year;
  const rateOf = useCallback((p: Place) => per100k(rare ? (p.years?.[year] ?? 0) : p.tally[0], p.people), [rare, year]);
  const bands = useMemo(() => rateBands(s, places.map(rateOf)), [s, places, rateOf]);
  const grades = useMemo(() => new Map<number, Grade>(signs.filter((a) => a.place && a.level === level).map((a) => [a.place!.id, a.grade])), [signs, level]);
  const red = useMemo(() => new Set(alerts.filter((a) => (a.grade === "critical" || a.grade === "serious") && a.level === level && !a.town).map((a) => a.place?.id)), [alerts, level]);
  // Red is for a place in a serious alert of its own. One of its municipalities only puts a mark on it.
  const color = useCallback((id: number) => { const p = owner.get(id)!; return metric === "rate" ? band(bands, rateOf(p)).color : red.has(p.id) ? OVER : heat(p.chance ?? 0, calm); }, [owner, metric, bands, rateOf, red, calm]);
  const raised = useMemo(() => new Map(signs.filter((a) => a.place).map((a) => [a.place!.ids[0], a])), [signs]);
  const marks = useMemo(() => [...raised].map(([id, a]) => ({ id, grade: a.grade, name: a.place!.name, note: a.grade === "warning" ? undefined : a.brief })), [raised]);
  const pick = useCallback((id: number | null) => { const p = id === null ? null : owner.get(id); if (p === undefined) onFocus({ level: "region", place: id }); else onChoose(p && p.id); }, [owner, onChoose, onFocus]);
  const kin = useCallback((id: number) => owner.get(id)?.ids ?? [id], [owner]);
  const group = useCallback((id: number) => owner.get(id)?.id ?? id, [owner]);
  const { forecast, lastComplete } = outlook, four = span(addWeeks(lastComplete, -3), 4), ahead = forecast ? span(forecast.first, 4) : "";
  // What is counted for dengue has not been checked yet.
  const what = disease === "dengue" ? t("Notificações", "Notifications") : t("Casos", "Cases");
  const hover = useCallback((e: Where, id: number | null) => {
    // On the map of municipalities, an alert mark can stand for a whole region.
    const alert = id ? raised.get(id) : undefined, p = id ? owner.get(id) ?? alert?.place : undefined;
    if (!p) return hide();
    const mine = alert ?? raised.get(p.ids[0]);
    show(e, <>
      <TipRows title={titleOf(s, p, disease, owner.has(id!) ? level : "region")} rows={[
        ...(p.chance !== null ? [[`${event.chance}${own || !owner.has(id!) ? "" : t(" na região", " in the region")}`, percent(p.chance), heat(p.chance, calm)] as [string, string, string]] : []),
        ...(rare ? [[`${t("Casos em", "Cases in")} ${year}`, count(p.years?.[year] ?? 0)] as [string, string]] : [[t(`${what} em 4 semanas`, `${what} in 4 weeks`), count(p.tally[0])], [t("Por 100 mil", "Per 100,000"), decimal(per100k(p.tally[0], p.people))]] as [string, string][]),
      ]} />
      {mine && <p className="reason"><Mark grade={mine.grade} size={13} />{mine.reason}</p>}
    </>);
  }, [s, t, count, decimal, percent, owner, raised, disease, level, own, event, rare, calm, what, year, show, hide]);

  // With a place chosen, everything is about it.
  const weekly = useWeekly(disease, level, rare || !picked ? null : picked.id), waits = !!picked && !rare && !weekly.answer, course = weekly.answer ?? weekly.last, seen = useMemo(() => (picked && !rare && course ? { ...outlook, state: course } : outlook), [picked, rare, course, outlook]);
  const measure = (p: Place) => (own && forecast ? (p.chance ?? -1) : rateOf(p)), position = picked && places.filter((p) => measure(p) > measure(picked)).length + 1;
  const [, , twelve, twelveBefore, deaths] = picked?.tally ?? outlook.tally, skill = skillOf(disease, scores);
  // What came of chances like this one in the test. Too few examples say nothing.
  const tested = disease === "dengue" ? scores.dengue[level].bands : scores.others[disease].bands, said = chosen.chance === null ? undefined : tested.find((b) => b.examples >= 100 && chosen.chance! >= b.from && chosen.chance! < b.to);
  const placed = alerts.filter((a) => a.place), counted = (g: Grade) => (g === "past" ? notes : placed).filter((a) => a.grade === g).length;
  const listed: [string, Alert[], number][] = [[t("Em alerta", "On alert"), placed, LISTED], [t("Passaram do limite, previsão baixa", "Past the limit, low forecast"), notes, Math.max(2, LISTED - placed.length)]];
  return (
    <div className="situation" style={calm ? { "--heat": CALM_LINE } as React.CSSProperties : undefined}>
      <dl className="facts">
        <Fact wide label={picked ? `${event.chance}${own ? "" : t(" na região", " in the region")}` : `${t("Maior chance", "Highest chance")} ${event.of}`} value={forecast ? <><Num>{percent((picked ?? top).chance ?? 0)}</Num><Gauge part={onScale((picked ?? top).chance ?? 0)} steps={50} heat /></> : "–"}>{!forecast ? t("Arquivo federal atrasado", "Federal data is late") : own ? titleOf(s, picked ?? top, disease, level) : (picked ?? top).within}</Fact>
        {picked ? <Fact label={t("Posição no estado", "Rank in the state")} disc={String(position)}>{measure(picked) > 0 ? `${t("de", "of")} ${count(places.length)}, ${own && forecast ? t("pela chance", "by forecast") : t("por 100 mil hab.", "by cases per 100,000")}` : t("Sem casos, como outros", "No cases, like others")}</Fact> : <Fact label={`${rare ? t("Macrorregiões", "Macroregions") : placed.some((a) => a.level === "region") ? placed.every((a) => a.level === "region") ? t("Regiões", "Regions") : t("Locais", "Places") : disease === "dengue" && level === "municipality" ? t("Cidades", "Towns") : t("Regiões", "Regions")} ${t("em alerta", "on alert")}`} disc={String(placed.length)}>{placed.length ? <span className="grades">{GRADES.filter((g) => g !== "past" && counted(g)).map((g) => <span key={g}><Mark grade={g} />{counted(g)}</span>)}</span> : t("Nenhum lugar", "None")}</Fact>}
        {picked && rare ? <><Fact label={`${t("Casos em", "Cases in")} ${year}`} value={count(picked.years?.[year] ?? 0)}>{count(picked.years?.[year - 1] ?? 0)} {t("em", "in")} {year - 1}</Fact><Fact label={t("Desde o começo", "Since the start")} value={count(Object.values(picked.years ?? {}).reduce((a, b) => a + b, 0))}>{t("Casos na macrorregião", "Cases in the macroregion")}</Fact></> : <>
        <Fact label={t("Casos em 12 meses", "Cases in 12 months")} value={count(twelve)}><Move now={twelve} before={twelveBefore} /> {t("que nos 12 antes", "against the 12 before")}</Fact>
        <Fact label={t("Mortes em 12 meses", "Deaths in 12 months")} value={count(deaths)}>{t("Nos registros federais", "In the federal records")}</Fact></>}
        <Fact label={t("Confiança da previsão", "Forecast confidence")} value={<Confidence trust={skill.trust} />}>{Math.round(skill.gain * 100)}% {t("melhor que a média", "better than the average")}</Fact>
      </dl>
      <section className="stage map-panel" aria-label={t("Mapa", "Map")}>
        <header>
          <div><h2>{metric === "chance" ? event.chance : rare ? t(`Casos em ${year}, por 100 mil`, `Cases in ${year}, per 100,000`) : t("Casos por 100 mil", "Cases per 100,000")}</h2><p>{metric === "chance" ? `${t("Próximas semanas", "Coming weeks")}, ${ahead}` : rare ? t("Por macrorregião", "By macroregion") : four}</p></div>
          <div className="tools">
            {!rare && <Segmented label={t("Nível", "Level")} value={level} options={[["municipality", t("Municípios", "Municipalities")], ["region", t("Regiões", "Regions")]]} onChange={(l) => onFocus({ level: l, place: null })} />}
            {own && forecast && <Segmented label={t("Medida", "Measure")} value={metric} options={[["chance", "Chance"], ["rate", t("Incidência", "Incidence")]]} onChange={setMetric} />}
          </div>
        </header>
        <div className="map-box">
          <StateMap label={`${t("Mapa do Rio Grande do Sul", "Map of Rio Grande do Sul")}, ${name}`} level={level} color={color} selected={picked?.ids} kin={kin} group={rare ? group : undefined} alerts={marks} lit={lit} onSelect={pick} onHover={hover} top={50} bottom={raised.size ? 70 : 48} zoom />
        </div>
        {raised.size > 0 && (
          <div className="watch" onPointerLeave={() => setLit(null)}>
            {listed.filter(([, some]) => some.length).map(([title, some, most]) => (
              <section key={title}>
                <h3>{title}</h3>
                <ul>
                  {some.slice(0, most).map((a) => (
                    <li key={a.key}><button type="button" aria-pressed={a.level === level && a.place!.id === picked?.id} onPointerEnter={() => setLit(a.place!.ids[0])} onFocus={() => setLit(a.place!.ids[0])} onBlur={() => setLit(null)} onClick={() => (a.level === level ? onChoose(a.place!.id) : onFocus({ level: a.level, place: a.place!.id }))}><Mark grade={a.grade} /><b>{a.place!.name}</b><span>{a.brief}</span></button></li>
                  ))}
                </ul>
                {some.length > most && <p>{t(`e mais ${some.length - most} no mapa`, `and ${some.length - most} more on the map`)}</p>}
              </section>
            ))}
          </div>
        )}
        <footer>{metric === "chance" ? <HeatRuler /> : <Ruler items={bands} />}{marks.length > 0 && <ul className="key">{GRADES.filter(counted).map((g) => <li key={g}><Mark grade={g} />{gradesOf(s)[g]}</li>)}</ul>}</footer>
        {tip}
      </section>
      {rare ? <Panel title={t("Macrorregiões", "Macroregions")} className="ranking" note={t("Casos confirmados por ano", "Confirmed cases by year")}><Macros places={places} grades={grades} year={year} selected={picked?.id} onSelect={onChoose} /></Panel>
        : <Ranking key={`${disease}${level}`} title={level === "region" ? t("Regiões de saúde", "Health regions") : t("Municípios", "Municipalities")} note={`${what} ${t("de", "from")} ${four.replace(" – ", t(" a ", " to "))}`} places={places} grades={grades} lent={!own} selected={picked?.id ?? null} onSelect={onChoose} />}
      <Detail key={rare ? "state" : "place"} lead={picked ? undefined : alerts.some((a) => a.place?.id === chosen.id && a.level === level) ? t("Alerta mais grave", "Top alert") : t("Maior chance", "Highest chance")} onClear={() => onChoose(null)} disease={disease} level={level} place={chosen} outlook={outlook} alert={signs.find((a) => a.place && a.level === level && a.place.id === chosen.id)} onMonths={() => onFocus(picked ? { view: "history" } : { view: "history", place: chosen.id })} />
      <Panel title={about.season === 10 ? t("Temporada contra temporada", "Season against season") : t("Ano contra ano", "Year against year")} className="seasons" note={`${picked ? (rare ? t("Estado inteiro. ", "The whole state. ") : `${titleOf(s, picked, disease, level)}. `) : ""}${about.season === 10 ? t("Branco é esta, cinza é a passada", "White is this one, grey is the last") : t("Branco é este ano, cinza é o passado", "White is this year, grey is the last")}`}>
        {waits && weekly.failed ? <div className="chart waiting">{t("Não consegui carregar o histórico. Escolha o local de novo.", "The history could not be loaded. Choose the place again.")}</div> : <YearClock outlook={seen} start={about.season} log={about.log} name={name} waits={waits} />}
      </Panel>
      <Panel title={t("Quanto a previsão acerta", "How well the forecast does")} className="trust" note={t("Precisão no teste, de 0 a 1", "Precision in the test, from 0 to 1")}>
        <ScoreLine {...precisionsOf(disease, level, scores)} />
        <p className="aside">{t("Prevê", "It forecasts")} {ruleText(s, disease, ruleOf(disease, scores))}{rare && t(", na macrorregião", ", in the macroregion")}.{said && t(` No teste, chances de ${Math.round(said.from * 100)}% a ${Math.round(said.to * 100)}% se confirmaram em ${percent(said.happened)} das vezes.`, ` In the test, chances of ${Math.round(said.from * 100)}% to ${Math.round(said.to * 100)}% came true ${percent(said.happened)} of the time.`)}</p>
      </Panel>
    </div>
  );
}

"use client";

import { useCallback, useMemo, useState } from "react";
import { addDays, addWeeks, epiWeek, per100k, weeksBetween } from "@/lib/format";
import { regionOf, type Local } from "@/lib/local";
import { lede } from "@/lib/lede";
import { monthsOf } from "@/lib/months";
import { DISEASES } from "@/lib/places";
import type { Say } from "@/lib/say";
import { CALM_LINE, DISEASE, eventsOf, GRADE, gradesOf, heat, isCalm, onScale, OVER, riskOf, TONES, toldOf, virusesOf } from "@/lib/scales";
import { isAlert, placesOf, signsOf, skillOf, type Alert, type AllScores, type Grade, type Place } from "@/lib/situation";
import type { Course, Disease, Outlook, PlaceCourses, Snapshot, Virus } from "@/lib/types";
import type { usePlace } from "@/lib/useAsked";
import { Mark, Tallies } from "./Alerts";
import { Confidence, Fact, Gauge, HeatRuler, Move, Ruler } from "./brand";
import { dates, Trace, weekTitle } from "./charts";
import { Num } from "./Glyph";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { StateMap } from "./StateMap";
import { finder, match, Search } from "./Table";
import { Panel, Segmented, TipRows, useSize, useTip, type TipRow, type Where } from "./ui";

const START = "2018-12-30";
const GRADES: Grade[] = ["critical", "serious", "warning"], worstOf = (alerts: (Alert | undefined)[]) => GRADES.find((g) => alerts.some((a) => a?.grade === g));
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** When in the year a disease comes: the part of a year's cases in each month, over the years that are whole. The pandemic years of covid do not count. */
function seasonOf(outlook: Outlook, since = 0): { parts: number[]; peak: number; years: number; clear: boolean } | null {
  const years = [...Map.groupBy(monthsOf(outlook.state.first, outlook.state.cases, outlook.lastComplete), (m) => Number(m.key.slice(0, 4)))]
    .filter(([y, months]) => y >= since && months.length === 12 && months.every((m) => m.whole)).map(([, months]) => months.map((m) => m.cases)).filter((cases) => total(cases) >= 10);
  if (years.length < 2) return null;
  const parts = Array.from({ length: 12 }, (_, m) => total(years.map((cases) => cases[m] / total(cases))) / years.length), peak = parts.indexOf(Math.max(...parts));
  // With no season, every month would have a twelfth. A season is clear when the peaks of most years are close to each other.
  const near = years.filter((cases) => { const top = cases.indexOf(Math.max(...cases)), apart = Math.abs(top - peak); return Math.min(apart, 12 - apart) <= 1; }).length;
  return { parts, peak, years: years.length, clear: near / years.length >= 0.6 && years.length >= 3 };
}

type Row = { d: Disease; outlook: Outlook; alerts: Alert[]; way: number; season: ReturnType<typeof seasonOf>; top: { name: string; chance: number } | null; skill: ReturnType<typeof skillOf>; /** Mpox in a place, which is only counted by year. */ years?: Record<number, number> };
/** How the numbers of a chosen place are coming. */
type Asked = { waits: boolean; failed: boolean };
const failedOf = ({ t }: Say) => t("Não consegui carregar este lugar. Escolha de novo.", "This place could not be loaded. Choose it again.");
const EMPTY: Course = { first: START, cases: [], deaths: [] };

/** The seven diseases side by side: how each one is going, when it usually comes, and which regions have more than one to worry about. With a place chosen, all of it is about that place. */
export function General({ data, scores, alerts: all, place, locals, local, onChoose, onOpen }: {
  data: Snapshot; scores: AllScores; alerts: Alert[]; place: number | null; locals: Local[] | null; local: ReturnType<typeof usePlace>; onChoose: (id: number | null) => void; onOpen: (disease: Disease, place?: number) => void;
}) {
  const s = useSay(), { t, count, list } = s, told = toldOf(s);
  const regions = useMemo(() => regionsOf(s, data, scores), [s, data, scores]), answer = locals ? (local.answer ?? local.last) : undefined, failed = !!locals && local.failed, waits = !!locals && !local.answer && !failed, region = place === null ? null : regionOf(data, place);
  const rows = useMemo<Row[]>(() => DISEASES.map((d) => {
    const whole = data.diseases[d], own = locals?.find((l) => l.d === d), rare = d === "mpox", alerts = own?.alerts ?? all.filter((a) => a.disease === d), skill = skillOf(d, scores);
    if (own) {
      const outlook = { ...whole, tally: own.place.tally, state: answer ? (answer.courses[d] ?? EMPTY) : failed ? EMPTY : whole.state }, chance = own.place.chance;
      return { d, outlook, alerts, way: rare ? 0 : lede(s, d, outlook.tally, alerts).way, season: rare ? null : seasonOf(outlook, DISEASE[d].usual), top: chance === null ? null : { name: `${eventsOf(s)[d].one}${own.lent ? t(" na região", " in the region") : ""}`, chance }, skill, years: rare ? own.place.years : undefined };
    }
    const best = placesOf(s, data, d, "region", scores).reduce((a, b) => ((b.chance ?? -1) > (a.chance ?? -1) ? b : a));
    return { d, outlook: whole, alerts, way: lede(s, d, whole.tally, alerts).way, season: seasonOf(whole, DISEASE[d].usual), top: best.chance === null ? null : { name: best.name, chance: best.chance }, skill };
  }), [s, t, data, scores, all, locals, answer, failed]), alerts = rows.flatMap((r) => r.alerts);
  const month = Number(addDays(data.lastWeek, 6).slice(5, 7)) - 1, up = rows.filter((r) => r.way > 0), deaths = [...rows].sort((a, b) => b.outlook.tally[4] - a.outlook.tally[4]);
  // Of the counts that are large enough for a percentage to mean something.
  const fastest = rows.filter((r) => r.outlook.tally[0] >= 10 && r.outlook.tally[0] > r.outlook.tally[1]).sort((a, b) => b.outlook.tally[0] / (b.outlook.tally[1] || 0.5) - a.outlook.tally[0] / (a.outlook.tally[1] || 0.5))[0];
  const ahead = rows.filter((r) => r.season?.clear).map((r) => ({ d: r.d, peak: r.season!.peak, wait: (r.season!.peak - month + 12) % 12 || 12 })).sort((a, b) => a.wait - b.wait), next = ahead.filter((a) => a.wait === ahead[0]?.wait);
  return (
    <div className="general">
      <dl className="facts">
        <Fact label={t("Doenças subindo", "Diseases rising")} value={count(up.length)}>{up.length ? list(up.map((r) => told[r.d].name)) : t("Nenhuma agora", "None right now")}</Fact>
        <Fact label={place !== null && place !== region ? t("Alertas, com os da região", "Alerts, with the region’s") : t("Alertas", "Alerts")} disc={String(alerts.length)}><Tallies alerts={alerts} /></Fact>
        <Fact label={t("Maior alta em 4 semanas", "Largest rise in 4 weeks")} value={<span className="word">{fastest ? told[fastest.d].name : t("Nenhuma", "None")}</span>}>{fastest && <><Move now={fastest.outlook.tally[0]} before={fastest.outlook.tally[1]} /> {count(fastest.outlook.tally[1])} → {count(fastest.outlook.tally[0])}</>}</Fact>
        <Fact label={t("Próxima época de pico", "Next peak season")} value={<span className="word" aria-busy={waits}>{next.length ? s.monthLong(next[0].peak) : "–"}</span>}><span aria-busy={waits}>{failed ? t("Não carregou", "Did not load") : next.length ? list(next.map((n) => told[n.d].name)) : t("Faltam anos para comparar", "Too few years to compare")}</span></Fact>
        <Fact label={t("Mortes em 12 meses", "Deaths in 12 months")} value={count(total(rows.map((r) => r.outlook.tally[4])))}>{deaths[0].outlook.tally[4] ? `${told[deaths[0].d].name}: ${count(deaths[0].outlook.tally[4])}` : t("Nenhuma nos registros", "None in the records")}</Fact>
      </dl>
      <Together regions={regions} place={region} onChoose={onChoose} />
      <Compare rows={rows} lastWeek={data.lastWeek} own={!!locals} waits={waits} failed={failed} onOpen={onOpen} />
      <Seasons rows={rows} month={month} waits={waits} failed={failed} onOpen={onOpen} />
      <Wards data={data} own={failed ? null : answer?.wards} waits={waits} onOpen={onOpen} />
      <Regions regions={regions} place={region} onChoose={onChoose} onOpen={onOpen} />
    </div>
  );
}

/** One row for each disease, all over the same weeks. The sizes are too far apart for one scale, so each row has its own and says its peak. */
function Compare({ rows, lastWeek, own, waits, failed, onOpen }: { rows: Row[]; lastWeek: string; /** All of it is about a chosen place. */ own: boolean; onOpen: (disease: Disease) => void } & Asked) {
  const s = useSay(), { t, count } = s, told = toldOf(s), year = epiWeek(rows.find((r) => r.d === "mpox")!.outlook.lastComplete).year, [weeks, setWeeks] = useState<"52" | "156" | "9999">("156"), [over, setOver] = useState<number | null>(null), { show, hide, tip } = useTip();
  const all = weeksBetween(START, lastWeek) + 1, length = Math.min(all, Number(weeks)), first = addWeeks(START, all - length);
  const runs = useMemo(() => rows.map(({ outlook: { state, lastComplete } }) => { const from = weeksBetween(state.first, first); return { values: Array.from({ length }, (_, i) => state.cases[from + i] ?? 0), open: weeksBetween(first, lastComplete) }; }), [rows, first, length]);
  const point = (e: React.PointerEvent<SVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(length - 1, Math.round(((e.clientX - box.left) / box.width) * (length - 1)))), week = addWeeks(first, i);
    setOver(i); show(e, <TipRows title={weekTitle(s, week)} rows={rows.flatMap((r, n): TipRow[] => (r.years ? [] : [[told[r.d].name, i > runs[n].open ? t("incompleta", "incomplete") : count(runs[n].values[i])]]))} even />, { x: (i / (length - 1)) * box.width, wide: 0 });
  };
  return (
    <Panel title={t("As sete, semana a semana", "The seven, week by week")} className="compare" note={failed ? failedOf(s) : t("Cada linha tem a própria escala: compare quando sobe, e não o tamanho", "Each line has its own scale: compare when it rises, not how much")} tools={<Segmented label={t("Período", "Period")} value={weeks} options={[["52", t("1 ano", "1 year")], ["156", t("3 anos", "3 years")], ["9999", t("Desde 2019", "Since 2019")]]} onChange={setWeeks} />}>
      <div className="seven" aria-busy={waits} onPointerLeave={() => { hide(); setOver(null); }}>
        <p className="heads" aria-hidden><span>{t("Doença", "Disease")}</span><span>{t("4 semanas", "4 weeks")}</span><span /><span>{t("12 meses", "12 months")}</span><span>{own ? "Chance" : t("Maior chance", "Highest chance")}</span><span>{t("Confiança", "Confidence")}</span></p>
        <ul>
          {rows.map(({ d, outlook: { tally }, alerts, way, top, skill, years }, n) => {
            const worst = worstOf(alerts);
            return (
              <li key={d}>
                <button type="button" onClick={() => onOpen(d)} aria-label={`${t("Abrir", "Open")} ${told[d].name}`}>
                  <span className="sick">{worst ? <Mark grade={worst} size={11} /> : <i />}<b>{told[d].name}</b><small>{told[d].brief}</small></span>
                  {years ? <>
                    <span className="figure"><Num>{count(years[year] ?? 0)}</Num><small>{t("em", "in")} {year}</small></span>
                    <span className="by-year">{Array.from({ length: year - 2021 }, (_, i) => 2022 + i).map((y) => <span key={y}><b>{count(years[y] ?? 0)}</b>{y}</span>)}<small>{t("Num lugar, só por ano e macrorregião", "By year and macroregion only")}</small></span>
                    <span className="figure"><b>{count(total(Object.values(years)))}</b><small>{t("desde 2022", "since 2022")}</small></span>
                  </> : <>
                    <span className="figure"><Num>{count(tally[0])}</Num><Move now={tally[0]} before={tally[1]} /></span>
                    {failed ? <span className="chart strip waiting">{t("Não carregou", "Did not load")}</span> : <Trace values={runs[n].values} lit={[runs[n].open - 4, runs[n].open]} open={runs[n].open} over={over} up={way > 0} onPoint={point} />}
                    <span className="figure"><b>{count(tally[2])}</b><Move now={tally[2]} before={tally[3]} /></span>
                  </>}
                  <span className="figure"><b>{top ? s.percent(top.chance) : "–"}</b><small>{top ? top.name : t("Arquivo atrasado", "Data is late")}</small></span>
                  <Confidence trust={skill.trust} />
                </button>
              </li>
            );
          })}
        </ul>
        <Dates first={first} length={length} />
      </div>
      {tip}
    </Panel>
  );
}

function Dates({ first, length }: { first: string; length: number }) {
  const [box, { width }] = useSize<HTMLSpanElement>(), { monthName } = useSay();
  return <p className="heads dates" aria-hidden><span /><span /><span ref={box}>{dates(monthName, first, 0, length, width).filter((t) => t.at < length * 0.97).map((t) => <i key={t.at} style={{ left: `${(t.at / length) * 100}%` }}>{t.year}</i>)}</span><span /><span /><span /></p>;
}

/** When each disease comes. The brightest month is the one with the most cases in a common year. */
function Seasons({ rows, month, waits, failed, onOpen }: { rows: Row[]; month: number; onOpen: (disease: Disease) => void } & Asked) {
  const s = useSay(), { t, monthName } = s, told = toldOf(s), { show, hide, tip } = useTip();
  const tone = (part: number) => { const v = Math.round(19 + 236 * part ** 1.3); return { background: `rgb(${v} ${v} ${v})` }; };
  return (
    <Panel title={t("Quando cada uma costuma vir", "When each one usually comes")} className="year" note={failed ? failedOf(s) : t("Quanto mais claro, mais casos do ano caem no mês", "The brighter, the more of the year’s cases fall in the month")}>
      <div className="twelve" aria-busy={waits} onPointerLeave={hide}>
        <span />{Array.from({ length: 12 }, (_, m) => <span key={m} className={m === month ? "now" : ""}>{monthName(m)}</span>)}<span>{t("Pico", "Peak")}</span>
        {rows.map(({ d, season }) => (
          <div key={d} className="line">
            <button type="button" onClick={() => onOpen(d)}>{told[d].name}</button>
            {Array.from({ length: 12 }, (_, m) => <i key={m} className={m === month ? "now" : ""} style={season ? tone(season.parts[m] / season.parts[season.peak]) : undefined} onPointerMove={(e) => show(e, season ? <><TipRows title={`${told[d].name} ${t("em", "in")} ${s.monthLong(m)}`} rows={[[t("dos casos do ano", "of the year’s cases"), `${Math.round(season.parts[m] * 100)}%`]]} /><p>{t(`Média de ${season.years} anos completos`, `Average of ${season.years} full years`)}</p></> : <><strong>{told[d].name}</strong><p>{t("Poucos casos para dizer a época", "Too few cases to tell the season")}</p></>)} />)}
            <b>{!season ? "–" : season.clear ? monthName(season.peak) : t("varia", "varies")}</b>
          </div>
        ))}
      </div>
      {tip}
    </Panel>
  );
}

/** What took people to hospital with severe breathing trouble, and what nobody could name, which no other screen shows. */
function Wards({ data, own, waits, onOpen }: { data: Snapshot; /** Of the chosen place, or null when it did not come. */ own?: PlaceCourses["wards"] | null; waits: boolean; onOpen: (disease: Disease) => void }) {
  const s = useSay(), { t, count } = s, names = virusesOf(s), title = t("Nos hospitais, por vírus", "In the hospitals, by virus"), r = data.respiratory, last = weeksBetween(r.first, r.lastComplete), recent = (v: number[], ago = 0) => total(v.slice(last - 3 - ago, last + 1 - ago));
  const [intensive, deaths] = own ? [own.intensive, own.deaths] : [recent(r.intensive), recent(r.deaths)];
  const viruses = (Object.keys(names) as Virus[]).map((v) => ({ v, now: own ? own.byVirus[v][0] : recent(r.byVirus[v]), before: own ? own.byVirus[v][1] : recent(r.byVirus[v], 4) })).sort((a, b) => b.now - a.now), all = total(viruses.map((v) => v.now)), before = total(viruses.map((v) => v.before));
  if (own === null) return <Panel title={title} className="wards"><div className="chart waiting">{failedOf(s)}</div></Panel>;
  return (
    <Panel title={title} className="wards" note={`${t("Casos respiratórios graves", "Severe respiratory cases")}, ${s.span(addWeeks(r.lastComplete, -3), 4)}`}>
      <dl aria-busy={waits}><div><dt>{t("Casos", "Cases")}</dt><dd><Num>{count(all)}</Num><Move now={all} before={before} /></dd></div><div><dt>{t("Em UTI", "Intensive care")}</dt><dd><Num>{count(intensive)}</Num></dd></div><div><dt>{t("Mortes", "Deaths")}</dt><dd><Num>{count(deaths)}</Num></dd></div></dl>
      <ul aria-busy={waits}>
        {viruses.map(({ v, now, before }) => {
          const body = <><span>{names[v]}</span><Gauge part={all ? now / all : 0} steps={40} /><b>{all ? Math.round((now / all) * 100) : 0}%</b><Move now={now} before={before} /></>;
          return <li key={v}>{v === "covid" || v === "influenza" || v === "rsv" ? <button type="button" onClick={() => onOpen(v)}>{body}</button> : <div>{body}</div>}</li>;
        })}
      </ul>
    </Panel>
  );
}

type Region = { id: number; name: string; within: string; inside?: string[]; people: number; cells: { d: Disease; place: Place; alert?: Alert; /** Past the limit, with a low forecast. */ note?: Alert }[]; raised: Alert[]; sum: number };
/** Every region with its chance for each disease. The ones with more to worry about come first. */
function regionsOf(s: Say, data: Snapshot, scores: AllScores): Region[] {
  const by = DISEASES.map((d) => {
    const signs = new Map(signsOf(s, data, d, "region", scores).filter((a) => a.place).map((a) => [a.place!.id, a]));
    return { d, of: new Map(placesOf(s, data, d, "region", scores).flatMap((p) => { const a = signs.get(p.id), said = a && isAlert(a); return p.ids.map((id) => [id, { place: p, alert: said ? a : undefined, note: said ? undefined : a }] as const); })) };
  });
  return data.regions.map((r) => {
    const cells = by.map(({ d, of }) => ({ d, ...of.get(r.id)! }));
    return { id: r.id, name: r.name, within: `${r.within} ${s.macro(r.macroregion)}`, inside: cells[0].place.inside, people: r.people, cells, raised: cells.flatMap((c) => c.alert ?? []), sum: total(cells.map((c) => c.place.chance ?? 0)) };
  }).sort((a, b) => b.raised.length - a.raised.length || b.sum - a.sum);
}

const HOW_MANY = [TONES[1], TONES[8], TONES[14], TONES[19]], LISTED = 5;
/** The map with all the diseases at once: how many are in alert in each region. Or with only one of them. */
function Together({ regions, place, onChoose }: { regions: Region[]; place: number | null; onChoose: (id: number | null) => void }) {
  const s = useSay(), { t, percent, list } = s, told = toldOf(s), [shown, setShown] = useState<Disease | "all">("all"), [lit, setLit] = useState<number | null>(null), { show, hide, tip } = useTip();
  const owner = useMemo(() => new Map(regions.map((r) => [r.id, r])), [regions]), at = DISEASES.indexOf(shown as Disease);
  const color = useCallback((id: number) => {
    const { raised, cells } = owner.get(id)!;
    if (at < 0) return worstOf(raised) === "critical" ? OVER : HOW_MANY[Math.min(3, raised.length)];
    const { place, alert } = cells[at];
    return alert && alert.grade !== "warning" && !alert.town ? OVER : heat(place.chance ?? 0, isCalm(shown as Disease));
  }, [owner, at, shown]);
  // Mpox is known by macroregion, so its mark goes on the largest region of each one, as on its own map.
  const flagged = useMemo(() => regions.map((r) => ({ r, alerts: r.cells.flatMap((c) => (c.alert && (at < 0 || c.d === shown) && (c.d !== "mpox" || c.place.ids[0] === r.id) ? [c.alert] : [])) })).filter((f) => f.alerts.length), [regions, at, shown]);
  const marks = useMemo(() => flagged.map(({ r, alerts }) => ({ id: r.id, grade: worstOf(alerts)!, name: r.name, note: worstOf(alerts) === "warning" ? undefined : list(alerts.filter((a) => a.grade !== "warning").map((a) => told[a.disease].name)) })), [flagged, list, told]);
  const chosen = useMemo(() => (place === null ? undefined : [place]), [place]);
  const hover = useCallback((e: Where, id: number | null) => {
    const r = id ? owner.get(id) : undefined;
    if (!r) return hide();
    show(e, <><TipRows title={s.region(r.name)} rows={r.cells.map((c) => [told[c.d].name, c.place.chance === null ? "–" : percent(c.place.chance), c.alert ? GRADE[c.alert.grade] : "#8f8f8f", onScale(c.place.chance ?? 0)])} even />{r.raised.length > 0 && <p>{t("Em alerta", "On alert")}: {list(r.raised.map((a) => told[a.disease].name))}</p>}</>);
  }, [s, t, percent, list, told, owner, show, hide]);
  const most = regions.filter((r) => r.raised.length > 1).slice(0, LISTED);
  return (
    <section className="stage map-panel" aria-label={t("Mapa de todas as doenças", "Map of all the diseases")} style={at >= 0 && isCalm(shown as Disease) ? { "--heat": CALM_LINE } as React.CSSProperties : undefined}>
      <header>
        <div><h2>{at < 0 ? t("Doenças em alerta", "Diseases on alert") : `${told[shown as Disease].name}, chance ${eventsOf(s)[shown as Disease].of}`}</h2><p>{at < 0 ? t("Quantas das sete em cada região", "How many of the seven in each region") : shown === "mpox" ? t("Por macrorregião", "By macroregion") : t("Por região de saúde", "By health region")}</p></div>
        <div className="tools"><Segmented label={t("Doença no mapa", "Disease on the map")} value={shown} options={[["all", t("Todas", "All")], ...DISEASES.map((d) => [d, told[d].short] as [Disease, string])]} onChange={setShown} /></div>
      </header>
      <div className="map-box"><StateMap label={t("Mapa do Rio Grande do Sul, todas as doenças", "Map of Rio Grande do Sul, all the diseases")} level="region" color={color} selected={chosen} alerts={marks} lit={lit} onSelect={onChoose} onHover={hover} top={52} bottom={48} zoom /></div>
      {at < 0 && most.length > 0 && (
        <div className="watch">
          <h3>{t("Com mais de uma em alerta", "More than one on alert")}</h3>
          <ul onPointerLeave={() => setLit(null)}>
            {most.map((r) => <li key={r.id}><button type="button" aria-pressed={r.id === place} onPointerEnter={() => setLit(r.id)} onFocus={() => setLit(r.id)} onBlur={() => setLit(null)} onClick={() => onChoose(r.id)}><Mark grade={worstOf(r.raised)!} /><b>{r.name}</b><span>{list(r.raised.map((a) => told[a.disease].name))}</span></button></li>)}
          </ul>
        </div>
      )}
      <footer>{at < 0 ? <Ruler items={[...HOW_MANY.map((color, n) => ({ color, text: n === 3 ? t("3 ou mais", "3 or more") : n ? `${n} ${t("em alerta", "on alert")}` : t("Nenhuma", "None") })), { color: OVER, text: gradesOf(s).critical }]} /> : <HeatRuler />}<ul className="key">{GRADES.filter((g) => marks.some((m) => m.grade === g)).map((g) => <li key={g}><Mark grade={g} />{gradesOf(s)[g]}</li>)}</ul></footer>
      {tip}
    </section>
  );
}

/** Every region as seven columns of lights, one for each disease. They grow with the chance, along the scale of the map. */
function Regions({ regions, place, onChoose, onOpen }: { regions: Region[]; place: number | null; onChoose: (id: number | null) => void; onOpen: (disease: Disease, place: number) => void }) {
  const s = useSay(), { t, count, percent } = s, told = toldOf(s), [query, setQuery] = useState(""), { show, hide, tip } = useTip();
  // The one chosen on the map comes to the top.
  const named = finder(query), shown = regions.filter((r) => match(r, query)).sort((a, b) => Number(b.id === place) - Number(a.id === place) || named(b) - named(a));
  return (
    <Panel title={t("Onde preocupa mais", "Where it is most worrying")} className="where" note={t("A chance das sete em cada região, com mais alertas primeiro", "The chance of the seven in each region, most alerts first")}>
      <Search value={query} onChange={setQuery} found={shown.length} of={regions.length} onEnter={() => { if (query && shown[0] && shown[0].id !== place) onChoose(shown[0].id); }} />
      <Scroll>
        <ul className="areas" onPointerLeave={hide}>
          {shown.map((r) => {
            const top = r.cells.reduce((a, b) => ((b.place.chance ?? 0) > (a.place.chance ?? 0) ? b : a)), inside = match(r, query)?.inside;
            return (
              <li key={r.id} className={`area ${r.id === place ? "mine" : ""}`}>
                <button type="button" className="name" aria-pressed={r.id === place} onClick={() => onChoose(r.id)} onPointerEnter={hide}><b>{r.name}</b><Tallies alerts={r.raised} /><small>{inside ?? <><em>{percent(top.place.chance ?? 0)}</em> {told[top.d].name}, {t("a maior", "the highest")}</>}</small></button>
                <div className="lamps">
                  {r.cells.map(({ d, place: p, alert, note }) => {
                    const chance = p.chance ?? 0;
                    return (
                      <button key={d} type="button" aria-label={`${told[d].name} ${t("em", "in")} ${r.name}: ${p.chance === null ? t("sem previsão", "no forecast") : percent(chance)}`} onClick={() => onOpen(d, r.id)}
                        onPointerEnter={(e) => show(e, <><TipRows title={d === "mpox" ? t(`Mpox, macrorregião ${p.name}`, `Mpox, ${p.name} macroregion`) : `${told[d].name}, ${r.name}`} rows={[[`chance ${eventsOf(s)[d].of}`, p.chance === null ? "–" : percent(chance)], ...(d === "mpox" ? [] : [[d === "dengue" ? t("Notificações em 4 semanas", "Notifications in 4 weeks") : t("Casos em 4 semanas", "Cases in 4 weeks"), count(p.tally[0])], [t("Por 100 mil", "Per 100,000"), s.decimal(per100k(p.tally[0], p.people))]] as [string, string][])]} />{(alert ?? note) && <p className="reason"><Mark grade={(alert ?? note)!.grade} size={13} />{(alert ?? note)!.reason}</p>}</>)}>
                        <i className="lamp" style={{ "--part": `${Math.max(1, Math.round(onScale(chance) * 10)) * 10}%`, "--lit": alert ? GRADE[alert.grade] : undefined } as React.CSSProperties} />{told[d].short}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        {!shown.length && <p className="empty">{t("Nenhum local com esse nome.", "No place by that name.")}</p>}
      </Scroll>
      <footer>
        <ul className="steps">{riskOf(s).map((r, n) => <li key={r.text}><i className="lamp" style={{ "--part": `${(n + 1) * 20}%` } as React.CSSProperties} />{r.text}</li>)}</ul>
        <ul className="key"><li><Mark grade="serious" />{gradesOf(s).serious}</li><li><Mark grade="warning" />{gradesOf(s).warning}</li></ul>
      </footer>
      {tip}
    </Panel>
  );
}

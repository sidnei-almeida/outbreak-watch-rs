"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { addDays, addWeeks, count, decimal, epiWeek, longDate, monthName, per100k, percent, span, weeksBetween } from "@/lib/format";
import { regionOf, type Local } from "@/lib/local";
import { lede } from "@/lib/lede";
import { LONG, monthsOf } from "@/lib/months";
import { DISEASES } from "@/lib/places";
import { DISEASE, GRADE, heat, onScale, OVER, RISK, TONES, VIRUS } from "@/lib/scales";
import { smooth } from "@/lib/smooth";
import { alertsOf, placesOf, skillOf, type Alert, type AllScores, type Grade, type Place } from "@/lib/situation";
import type { Course, Disease, Outlook, PlaceCourses, Snapshot, Virus } from "@/lib/types";
import type { usePlace } from "@/lib/useAsked";
import { Mark, Tallies } from "./Alerts";
import { Confidence, Fact, Gauge, HeatRuler, Move, Ruler } from "./brand";
import { dates, useGlide } from "./charts";
import { Num } from "./Glyph";
import { Scroll } from "./Scroll";
import { StateMap } from "./StateMap";
import { finder, match, Search } from "./Table";
import { Panel, Segmented, TipRows, useSize, useTip, type TipRow } from "./ui";

const START = "2018-12-30", SHORT: Record<Disease, string> = { dengue: "Den", covid: "Cov", mpox: "Mpx", influenza: "Inf", rsv: "VSR", chikungunya: "Chk", zika: "Zik" };
const GRADES: Grade[] = ["critical", "serious", "warning"], worstOf = (alerts: (Alert | undefined)[]) => GRADES.find((g) => alerts.some((a) => a?.grade === g));
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0]);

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
const FAILED = "Não consegui carregar este lugar. Escolha de novo.";
const EMPTY: Course = { first: START, cases: [], deaths: [] };

/** The seven diseases side by side: how each one is going, when it usually comes, and which regions have more than one to worry about. With a place chosen, all of it is about that place. */
export function General({ data, scores, alerts: all, place, locals, local, onChoose, onOpen }: {
  data: Snapshot; scores: AllScores; alerts: Alert[]; place: number | null; locals: Local[] | null; local: ReturnType<typeof usePlace>; onChoose: (id: number | null) => void; onOpen: (disease: Disease, place?: number) => void;
}) {
  const regions = useMemo(() => regionsOf(data, scores), [data, scores]), answer = locals ? (local.answer ?? local.last) : undefined, failed = !!locals && local.failed, waits = !!locals && !local.answer && !failed, region = place === null ? null : regionOf(data, place);
  const rows = useMemo<Row[]>(() => DISEASES.map((d) => {
    const whole = data.diseases[d], own = locals?.find((l) => l.d === d), rare = d === "mpox", alerts = own?.alerts ?? all.filter((a) => a.disease === d), skill = skillOf(d, scores);
    if (own) {
      const outlook = { ...whole, tally: own.place.tally, state: answer ? (answer.courses[d] ?? EMPTY) : failed ? EMPTY : whole.state }, chance = own.place.chance;
      return { d, outlook, alerts, way: rare ? 0 : lede(d, outlook.tally, alerts).way, season: rare ? null : seasonOf(outlook, DISEASE[d].usual), top: chance === null ? null : { name: `${DISEASE[d].event}${own.lent ? " na região" : ""}`, chance }, skill, years: rare ? own.place.years : undefined };
    }
    const best = placesOf(data, d, "region", scores).reduce((a, b) => ((b.chance ?? -1) > (a.chance ?? -1) ? b : a));
    return { d, outlook: whole, alerts, way: lede(d, whole.tally, alerts).way, season: seasonOf(whole, DISEASE[d].usual), top: best.chance === null ? null : { name: best.name, chance: best.chance }, skill };
  }), [data, scores, all, locals, answer, failed]), alerts = rows.flatMap((r) => r.alerts);
  const month = Number(addDays(data.lastWeek, 6).slice(5, 7)) - 1, up = rows.filter((r) => r.way > 0), deaths = [...rows].sort((a, b) => b.outlook.tally[4] - a.outlook.tally[4]);
  // Of the counts that are large enough for a percentage to mean something.
  const fastest = rows.filter((r) => r.outlook.tally[0] >= 10 && r.outlook.tally[0] > r.outlook.tally[1]).sort((a, b) => b.outlook.tally[0] / (b.outlook.tally[1] || 0.5) - a.outlook.tally[0] / (a.outlook.tally[1] || 0.5))[0];
  const ahead = rows.filter((r) => r.season?.clear).map((r) => ({ d: r.d, peak: r.season!.peak, wait: (r.season!.peak - month + 12) % 12 || 12 })).sort((a, b) => a.wait - b.wait), next = ahead.filter((a) => a.wait === ahead[0]?.wait);
  return (
    <div className="general">
      <dl className="facts">
        <Fact label="Doenças subindo" value={count(up.length)}>{up.length ? list(up.map((r) => DISEASE[r.d].name)) : "Nenhuma agora"}</Fact>
        <Fact label={place !== null && place !== region ? "Alertas, com os da região" : "Alertas"} disc={String(alerts.length)}><Tallies alerts={alerts} /></Fact>
        <Fact label="Maior alta em 4 semanas" value={<span className="word">{fastest ? DISEASE[fastest.d].name : "Nenhuma"}</span>}>{fastest && <><Move now={fastest.outlook.tally[0]} before={fastest.outlook.tally[1]} /> {count(fastest.outlook.tally[1])} → {count(fastest.outlook.tally[0])}</>}</Fact>
        <Fact label="Próxima época de pico" value={<span className="word" aria-busy={waits}>{next.length ? LONG[next[0].peak] : "–"}</span>}><span aria-busy={waits}>{failed ? "Não carregou" : next.length ? list(next.map((n) => DISEASE[n.d].name)) : "Faltam anos para comparar"}</span></Fact>
        <Fact label="Mortes em 12 meses" value={count(total(rows.map((r) => r.outlook.tally[4])))}>{deaths[0].outlook.tally[4] ? `${DISEASE[deaths[0].d].name}: ${count(deaths[0].outlook.tally[4])}` : "Nenhuma nos registros"}</Fact>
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
  const year = epiWeek(rows.find((r) => r.d === "mpox")!.outlook.lastComplete).year, [weeks, setWeeks] = useState<"52" | "156" | "9999">("156"), [over, setOver] = useState<number | null>(null), { show, hide, tip } = useTip();
  const all = weeksBetween(START, lastWeek) + 1, length = Math.min(all, Number(weeks)), first = addWeeks(START, all - length);
  const runs = useMemo(() => rows.map(({ outlook: { state, lastComplete } }) => { const from = weeksBetween(state.first, first); return { values: Array.from({ length }, (_, i) => state.cases[from + i] ?? 0), open: weeksBetween(first, lastComplete) }; }), [rows, first, length]);
  const point = (e: React.PointerEvent<SVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(length - 1, Math.round(((e.clientX - box.left) / box.width) * (length - 1)))), week = addWeeks(first, i);
    setOver(i); show(e, <TipRows title={`Semana ${epiWeek(week).week}, ${longDate(week)}`} rows={rows.flatMap((r, n): TipRow[] => (r.years ? [] : [[DISEASE[r.d].name, i > runs[n].open ? "incompleta" : count(runs[n].values[i])]]))} even />, { x: (i / (length - 1)) * box.width, wide: 0 });
  };
  return (
    <Panel title="As sete, semana a semana" className="compare" note={failed ? FAILED : "Cada linha tem a própria escala: compare quando sobe, e não o tamanho"} tools={<Segmented label="Período" value={weeks} options={[["52", "1 ano"], ["156", "3 anos"], ["9999", "Desde 2019"]]} onChange={setWeeks} />}>
      <div className="seven" aria-busy={waits} onPointerLeave={() => { hide(); setOver(null); }}>
        <p className="heads" aria-hidden><span>Doença</span><span>4 semanas</span><span /><span>12 meses</span><span>{own ? "Chance" : "Maior chance"}</span><span>Confiança</span></p>
        <ul>
          {rows.map(({ d, outlook: { tally }, alerts, way, top, skill, years }, n) => {
            const worst = worstOf(alerts);
            return (
              <li key={d}>
                <button type="button" onClick={() => onOpen(d)} aria-label={`Abrir ${DISEASE[d].name}`}>
                  <span className="sick">{worst ? <Mark grade={worst} size={11} /> : <i />}<b>{DISEASE[d].name}</b><small>{DISEASE[d].counts === "Internações e casos graves" ? "Casos graves" : DISEASE[d].counts}</small></span>
                  {years ? <>
                    <span className="figure"><Num>{count(years[year] ?? 0)}</Num><small>em {year}</small></span>
                    <span className="by-year">{Array.from({ length: year - 2021 }, (_, i) => 2022 + i).map((y) => <span key={y}><b>{count(years[y] ?? 0)}</b>{y}</span>)}<small>Num lugar, só por ano e macrorregião</small></span>
                    <span className="figure"><b>{count(total(Object.values(years)))}</b><small>desde 2022</small></span>
                  </> : <>
                    <span className="figure"><Num>{count(tally[0])}</Num><Move now={tally[0]} before={tally[1]} /></span>
                    {failed ? <span className="chart strip waiting">Não carregou</span> : <Strip values={runs[n].values} open={runs[n].open} over={over} up={way > 0} onPoint={point} />}
                    <span className="figure"><b>{count(tally[2])}</b><Move now={tally[2]} before={tally[3]} /></span>
                  </>}
                  <span className="figure"><b>{top ? percent(top.chance) : "–"}</b><small>{top ? top.name : "Arquivo atrasado"}</small></span>
                  <Confidence name={skill.name} />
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

/** One thin line for a disease. Its last four whole weeks are bright, and red when they rise. What comes after them is still filling up. */
function Strip({ values, open, over, up, onPoint }: { values: number[]; /** The last complete week. */ open: number; over: number | null; up: boolean; onPoint: (e: React.PointerEvent<SVGElement>) => void }) {
  const [box, { width, height, unit }] = useSize<HTMLSpanElement>(), id = useId();
  const most = Math.max(...values), top = most > 0 ? values.indexOf(most) : -1, goal = useMemo(() => { const peak = Math.max(...values, 1); return values.map((n) => n / peak); }, [values]), now = useGlide(goal);
  const plot = useMemo(() => {
    if (width < 60 || height < 24 || !now || now.length < 2) return null;
    const base = height - 4 * unit, tall = base - 15 * unit, x = (i: number) => 3 * unit + (i / (now.length - 1)) * (width - 6 * unit), points = now.map((n, i): [number, number] => [x(i), base - n * tall]), line = smooth(points);
    return { x, base, points, line, under: `${line}L${x(now.length - 1)} ${base}L${x(0)} ${base}z` };
  }, [now, width, height, unit]);
  // A file can be so late that its last week comes before the first one here.
  const end = Math.max(0, Math.min(open, values.length - 1)), dot = 5 * unit, cut = plot ? [0, plot.x(Math.max(0, end - 4)), plot.x(end), width] : [];
  return (
    <span ref={box} className={`chart strip ${up ? "rises" : ""}`}>
      {plot && (
        <svg width={width} height={height} aria-hidden onPointerMove={onPoint}>
          <defs>
            <pattern id={`${id}grain`} width={dot} height={dot} patternUnits="userSpaceOnUse"><circle cx={dot / 2} cy={dot / 2} r={0.75 * unit} fill="#fff" /></pattern>
            {[0, 1, 2].map((n) => <clipPath key={n} id={`${id}${n}`}><rect x={cut[n]} y={-10} width={Math.max(0, cut[n + 1] - cut[n])} height={height + 20} /></clipPath>)}
          </defs>
          <path className="grain" d={plot.under} fill={`url(#${id}grain)`} /><path className="base" d={`M${plot.x(0)} ${plot.base}H${plot.x(values.length - 1)}`} />
          {["old", "lit", "open"].map((name, n) => <path key={name} className={`trace ${name}`} d={plot.line} clipPath={`url(#${id}${n})`} strokeWidth={(n === 1 ? 2.2 : 1.6) * unit} />)}
          {top >= 0 && <text className="peak" x={Math.max(16 * unit, Math.min(width - 16 * unit, plot.x(top)))} y={plot.base - (plot.base - 15 * unit) - 5 * unit} textAnchor="middle">{count(most)}</text>}
          {open >= 0 && <circle className="end" cx={plot.x(end)} cy={plot.points[end][1]} r={3 * unit} />}
          {over !== null && plot.points[over] && <><path className="aim" d={`M${plot.x(over)} 0V${height}`} /><circle className="chosen" cx={plot.x(over)} cy={plot.points[over][1]} r={3.2 * unit} /></>}
          <rect className="hit" width={width} height={height} />
        </svg>
      )}
    </span>
  );
}

function Dates({ first, length }: { first: string; length: number }) {
  const [box, { width }] = useSize<HTMLSpanElement>();
  return <p className="heads dates" aria-hidden><span /><span /><span ref={box}>{dates(first, 0, length, width).filter((t) => t.at < length * 0.97).map((t) => <i key={t.at} style={{ left: `${(t.at / length) * 100}%` }}>{t.year}</i>)}</span><span /><span /><span /></p>;
}

/** When each disease comes. The brightest month is the one with the most cases in a common year. */
function Seasons({ rows, month, waits, failed, onOpen }: { rows: Row[]; month: number; onOpen: (disease: Disease) => void } & Asked) {
  const { show, hide, tip } = useTip();
  const tone = (part: number) => { const v = Math.round(19 + 236 * part ** 1.3); return { background: `rgb(${v} ${v} ${v})` }; };
  return (
    <Panel title="Quando cada uma costuma vir" className="year" note={failed ? FAILED : "Quanto mais claro, mais casos do ano caem no mês"}>
      <div className="twelve" aria-busy={waits} onPointerLeave={hide}>
        <span />{Array.from({ length: 12 }, (_, m) => <span key={m} className={m === month ? "now" : ""}>{monthName(m)}</span>)}<span>Pico</span>
        {rows.map(({ d, season }) => (
          <div key={d} className="line">
            <button type="button" onClick={() => onOpen(d)}>{DISEASE[d].name}</button>
            {Array.from({ length: 12 }, (_, m) => <i key={m} className={m === month ? "now" : ""} style={season ? tone(season.parts[m] / season.parts[season.peak]) : undefined} onPointerMove={(e) => season && show(e, <><TipRows title={`${DISEASE[d].name} em ${LONG[m]}`} rows={[["dos casos do ano", `${Math.round(season.parts[m] * 100)}%`]]} /><p>Média de {season.years} anos completos</p></>)} />)}
            <b>{!season ? "–" : season.clear ? monthName(season.peak) : "varia"}</b>
          </div>
        ))}
      </div>
      {tip}
    </Panel>
  );
}

/** What took people to hospital with severe breathing trouble, and what nobody could name, which no other screen shows. */
function Wards({ data, own, waits, onOpen }: { data: Snapshot; /** Of the chosen place, or null when it did not come. */ own?: PlaceCourses["wards"] | null; waits: boolean; onOpen: (disease: Disease) => void }) {
  const r = data.respiratory, last = weeksBetween(r.first, r.lastComplete), recent = (v: number[], ago = 0) => total(v.slice(last - 3 - ago, last + 1 - ago));
  const [intensive, deaths] = own ? [own.intensive, own.deaths] : [recent(r.intensive), recent(r.deaths)];
  const viruses = (Object.keys(VIRUS) as Virus[]).map((v) => ({ v, now: own ? own.byVirus[v][0] : recent(r.byVirus[v]), before: own ? own.byVirus[v][1] : recent(r.byVirus[v], 4) })).sort((a, b) => b.now - a.now), all = total(viruses.map((v) => v.now)), before = total(viruses.map((v) => v.before));
  if (own === null) return <Panel title="Nos hospitais, por vírus" className="wards"><div className="chart waiting">{FAILED}</div></Panel>;
  return (
    <Panel title="Nos hospitais, por vírus" className="wards" note={`Casos respiratórios graves, ${span(addWeeks(r.lastComplete, -3), 4)}`}>
      <dl aria-busy={waits}><div><dt>Casos</dt><dd><Num>{count(all)}</Num><Move now={all} before={before} /></dd></div><div><dt>Em UTI</dt><dd><Num>{count(intensive)}</Num></dd></div><div><dt>Mortes</dt><dd><Num>{count(deaths)}</Num></dd></div></dl>
      <ul aria-busy={waits}>
        {viruses.map(({ v, now, before }) => {
          const body = <><span>{VIRUS[v].name}</span><Gauge part={all ? now / all : 0} steps={40} /><b>{all ? Math.round((now / all) * 100) : 0}%</b><Move now={now} before={before} /></>;
          return <li key={v}>{v === "covid" || v === "influenza" || v === "rsv" ? <button type="button" onClick={() => onOpen(v)}>{body}</button> : <div>{body}</div>}</li>;
        })}
      </ul>
    </Panel>
  );
}

type Region = { id: number; name: string; within: string; inside?: string[]; people: number; cells: { d: Disease; place: Place; alert?: Alert }[]; raised: Alert[]; sum: number };
/** Every region with its chance for each disease. The ones with more to worry about come first. */
function regionsOf(data: Snapshot, scores: AllScores): Region[] {
  const by = DISEASES.map((d) => {
    const alerts = new Map(alertsOf(data, d, "region", scores).filter((a) => a.place && a.level === "region").map((a) => [a.place!.id, a]));
    return { d, of: new Map(placesOf(data, d, "region", scores).flatMap((p) => p.ids.map((id) => [id, { place: p, alert: alerts.get(p.id) }] as const))) };
  });
  return data.regions.map((r) => {
    const cells = by.map(({ d, of }) => ({ d, ...of.get(r.id)! }));
    return { id: r.id, name: r.name, within: r.within, inside: cells[0].place.inside, people: r.people, cells, raised: cells.flatMap((c) => c.alert ?? []), sum: total(cells.map((c) => c.place.chance ?? 0)) };
  }).sort((a, b) => b.raised.length - a.raised.length || b.sum - a.sum);
}

const HOW_MANY = [TONES[1], TONES[8], TONES[14], TONES[19]], LISTED = 5;
/** The map with all the diseases at once: how many are in alert in each region. Or with only one of them. */
function Together({ regions, place, onChoose }: { regions: Region[]; place: number | null; onChoose: (id: number | null) => void }) {
  const [shown, setShown] = useState<Disease | "all">("all"), [lit, setLit] = useState<number | null>(null), { show, hide, tip } = useTip();
  const owner = useMemo(() => new Map(regions.map((r) => [r.id, r])), [regions]), at = DISEASES.indexOf(shown as Disease);
  const color = useCallback((id: number) => {
    const { raised, cells } = owner.get(id)!;
    if (at < 0) return worstOf(raised) === "critical" ? OVER : HOW_MANY[Math.min(3, raised.length)];
    const { place, alert } = cells[at];
    return alert && alert.grade !== "warning" ? OVER : heat(place.chance ?? 0);
  }, [owner, at]);
  // Mpox is known by macroregion, so its mark goes on the largest region of each one, as on its own map.
  const flagged = useMemo(() => regions.map((r) => ({ r, alerts: r.cells.flatMap((c) => (c.alert && (at < 0 || c.d === shown) && (c.d !== "mpox" || c.place.ids[0] === r.id) ? [c.alert] : [])) })).filter((f) => f.alerts.length), [regions, at, shown]);
  const marks = useMemo(() => flagged.map(({ r, alerts }) => ({ id: r.id, grade: worstOf(alerts)!, name: r.name, note: worstOf(alerts) === "warning" ? undefined : list(alerts.filter((a) => a.grade !== "warning").map((a) => DISEASE[a.disease].name)) })), [flagged]);
  const chosen = useMemo(() => (place === null ? undefined : [place]), [place]);
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    const r = id ? owner.get(id) : undefined;
    if (!r) return hide();
    show(e, <><TipRows title={`Região de ${r.name}`} rows={r.cells.map((c) => [DISEASE[c.d].name, c.place.chance === null ? "–" : percent(c.place.chance), c.alert ? GRADE[c.alert.grade].color : "#8f8f8f", onScale(c.place.chance ?? 0)])} even />{r.raised.length > 0 && <p>Em alerta: {list(r.raised.map((a) => DISEASE[a.disease].name))}</p>}</>);
  }, [owner, show, hide]);
  const most = regions.filter((r) => r.raised.length > 1).slice(0, LISTED);
  return (
    <section className="stage map-panel" aria-label="Mapa de todas as doenças">
      <header>
        <div><h2>{at < 0 ? "Doenças em alerta" : `${DISEASE[shown as Disease].name}, chance de ${DISEASE[shown as Disease].event}`}</h2><p>{at < 0 ? "Quantas das sete em cada região" : shown === "mpox" ? "Por macrorregião" : "Por região de saúde"}</p></div>
        <div className="tools"><Segmented label="Doença no mapa" value={shown} options={[["all", "Todas"], ...DISEASES.map((d) => [d, SHORT[d]] as [Disease, string])]} onChange={setShown} /></div>
      </header>
      <div className="map-box"><StateMap label="Mapa do Rio Grande do Sul, todas as doenças" level="region" color={color} selected={chosen} alerts={marks} lit={lit} onSelect={onChoose} onHover={hover} top={52} bottom={48} zoom /></div>
      {at < 0 && most.length > 0 && (
        <div className="watch">
          <h3>Com mais de uma em alerta</h3>
          <ul onPointerLeave={() => setLit(null)}>
            {most.map((r) => <li key={r.id}><button type="button" aria-pressed={r.id === place} onPointerEnter={() => setLit(r.id)} onFocus={() => setLit(r.id)} onBlur={() => setLit(null)} onClick={() => onChoose(r.id)}><Mark grade={worstOf(r.raised)!} /><b>{r.name}</b><span>{list(r.raised.map((a) => DISEASE[a.disease].name))}</span></button></li>)}
          </ul>
        </div>
      )}
      <footer>{at < 0 ? <Ruler items={[...HOW_MANY.map((color, n) => ({ color, text: n === 3 ? "3 ou mais" : n ? `${n} em alerta` : "Nenhuma" })), { color: OVER, text: "Grave" }]} /> : <HeatRuler />}<ul className="key">{GRADES.filter((g) => marks.some((m) => m.grade === g)).map((g) => <li key={g}><Mark grade={g} />{GRADE[g].name}</li>)}</ul></footer>
      {tip}
    </section>
  );
}

/** Every region as seven columns of lights, one for each disease. They grow with the chance, along the scale of the map. */
function Regions({ regions, place, onChoose, onOpen }: { regions: Region[]; place: number | null; onChoose: (id: number | null) => void; onOpen: (disease: Disease, place: number) => void }) {
  const [query, setQuery] = useState(""), { show, hide, tip } = useTip();
  // The one chosen on the map comes to the top.
  const named = finder(query), shown = regions.filter((r) => match(r, query)).sort((a, b) => Number(b.id === place) - Number(a.id === place) || named(b) - named(a));
  return (
    <Panel title="Onde preocupa mais" className="where" note="A chance das sete em cada região, com mais alertas primeiro">
      <Search value={query} onChange={setQuery} found={shown.length} of={regions.length} onEnter={() => { if (query && shown[0] && shown[0].id !== place) onChoose(shown[0].id); }} />
      <Scroll>
        <ul className="areas" onPointerLeave={hide}>
          {shown.map((r) => {
            const top = r.cells.reduce((a, b) => ((b.place.chance ?? 0) > (a.place.chance ?? 0) ? b : a)), inside = match(r, query)?.inside;
            return (
              <li key={r.id} className={`area ${r.id === place ? "mine" : ""}`}>
                <button type="button" className="name" aria-pressed={r.id === place} onClick={() => onChoose(r.id)} onPointerEnter={hide}><b>{r.name}</b><Tallies alerts={r.raised} /><small>{inside ?? <><em>{percent(top.place.chance ?? 0)}</em> {DISEASE[top.d].name}, a maior</>}</small></button>
                <div className="lamps">
                  {r.cells.map(({ d, place: p, alert }) => {
                    const chance = p.chance ?? 0;
                    return (
                      <button key={d} type="button" aria-label={`${DISEASE[d].name} em ${r.name}: ${p.chance === null ? "sem previsão" : percent(chance)}`} onClick={() => onOpen(d, r.id)}
                        onPointerEnter={(e) => show(e, <><TipRows title={d === "mpox" ? `Mpox, macrorregião ${p.name}` : `${DISEASE[d].name}, ${r.name}`} rows={[[`chance de ${DISEASE[d].event}`, p.chance === null ? "–" : percent(chance)], ...(d === "mpox" ? [] : [["Casos em 4 semanas", count(p.tally[0])], ["Por 100 mil", decimal(per100k(p.tally[0], p.people))]] as [string, string][])]} />{alert && <p className="reason"><Mark grade={alert.grade} size={13} />{alert.reason}</p>}</>)}>
                        <i className="lamp" style={{ "--part": `${Math.max(1, Math.round(onScale(chance) * 10)) * 10}%`, "--lit": alert ? GRADE[alert.grade].color : undefined } as React.CSSProperties} />{SHORT[d]}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        {!shown.length && <p className="empty">Nenhum local com esse nome.</p>}
      </Scroll>
      <footer>
        <ul className="steps">{RISK.map((r, n) => <li key={r.text}><i className="lamp" style={{ "--part": `${(n + 1) * 20}%` } as React.CSSProperties} />{r.text}</li>)}</ul>
        <ul className="key"><li><Mark grade="serious" />Alerta</li><li><Mark grade="warning" />Atenção</li></ul>
      </footer>
      {tip}
    </Panel>
  );
}

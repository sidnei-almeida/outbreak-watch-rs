"use client";

import { useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import { addDays, addWeeks, daysBetween, weeksBetween } from "@/lib/format";
import { board, column, topOf, whole, type Bar } from "@/lib/led";
import { LEAST, monthsOf, turnsOf, usualFor, type Month, type Turn } from "@/lib/months";
import { C } from "@/lib/palette";
import { each, high, type Say } from "@/lib/say";
import { band, DISEASE, heatBands, MOVE, toldOf } from "@/lib/scales";
import { placesOf, type AllScores, type Place } from "@/lib/situation";
import type { Course, Level, Snapshot } from "@/lib/types";
import { placeFor } from "@/lib/local";
import { useWeekly } from "@/lib/useAsked";
import { Lights, Trace, useGlide, weekTitle, worthOf } from "./charts";
import { Arrow, Fact, Move, Ruler } from "./brand";
import type { Focus } from "./Dashboard";
import { Icon } from "./Icon";
import { titleOf } from "./Detail";
import { growth } from "./Ranking";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { Table, type Column } from "./Table";
import { Legend, Panel, Segmented, TipRows, usePopover, useSize, useTip } from "./ui";

const yearOf = (key: string) => Number(key.slice(0, 4)), monthOf = (key: string) => Number(key.slice(5)) - 1;
const TWELVE = Array.from({ length: 12 }, (_, i) => i);
const short = (s: Say, key: string) => `${s.monthName(monthOf(key))} ${yearOf(key)}`, long = (s: Say, key: string) => `${s.monthLong(monthOf(key))} ${s.t("de ", "")}${yearOf(key)}`;
/** From one month to another: below this many cases the numbers move too much to be worth a percentage, and huge rises read better as times. */
const WORTH = 10;
const moved = ({ count, change }: Say, now: number, before: number) => (Math.max(now, before) < WORTH ? null : before > 0 && now / before >= 10 ? `×${count(now / before)}` : change(now, before));

const columnsOf = each(({ t, count }): Column<Place>[] => [
  { key: "total", title: t("12 meses", "12 months"), value: (p) => p.tally[2], cell: (p) => count(p.tally[2]) },
  { key: "moved", title: t("Variação", "Change"), value: (p) => growth(p.tally[2], p.tally[3]), cell: (p) => <Move now={p.tally[2]} before={p.tally[3]} /> },
]);

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0), since = (p: Place) => sum(Object.values(p.years ?? {}));
/** Mpox has so few cases that a macroregion is only counted by year. */
const yearly = ({ count }: Say, year: number): Column<Place>[] => [
  ...[year, year - 1].map((y): Column<Place> => ({ key: String(y), title: String(y), value: (p) => p.years?.[y] ?? 0, cell: (p) => count(p.years?.[y] ?? 0) })),
  { key: "total", title: "Total", value: since, cell: (p) => count(since(p)) },
];

/** Every month since the first record: how much, when it rose, when it fell, and what is usual for the time of the year. */
export function History({ data, scores, focus, onFocus }: { data: Snapshot; scores: AllScores; focus: Focus; onFocus: (change: Partial<Focus>) => void }) {
  const s = useSay(), { t, count } = s, { disease, level } = focus, rare = disease === "mpox", about = DISEASE[disease], told = toldOf(s)[disease], outlook = data.diseases[disease];
  const places = useMemo(() => placesOf(s, data, disease, level, scores), [s, data, disease, level, scores]);
  const place = placeFor(data, places, focus.place), weekly = useWeekly(disease, level, (!rare && place?.id) || null), course = place && !rare ? weekly.answer : outlook.state;
  const months = useMemo(() => (course ? monthsOf(course.first, course.cases, outlook.lastComplete) : []), [course, outlook]);
  // Every place starts in the year of the first case in the state, so that a quiet place shows its zeros.
  const firstYear = useMemo(() => yearOf(addDays(outlook.state.first, 7 * Math.max(0, outlook.state.cases.findIndex((n) => n > 0)) + 6)), [outlook]);
  const usual = useMemo<Usual>(() => new Map(months.map((m) => [m.key, usualFor(months, m.key, about.usual)])), [months, about]);
  const name = place ? titleOf(s, place, disease, level) : "Rio Grande do Sul";
  const year = yearOf(outlook.lastComplete), opened = rare ? Math.min(year, ...places.flatMap((p) => Object.keys(p.years ?? {}).map(Number))) : year, columns = useMemo(() => (rare ? yearly(s, year) : columnsOf(s)), [s, rare, year]), until = s.shortDate(addDays(outlook.lastComplete, 6));
  const [mode, setMode] = useState<"cases" | "moved" | "places">("cases"), [range, setRange] = useState<"3" | "99">("3");
  const { open, setOpen, box } = usePopover<HTMLDivElement>();
  return (
    <div className="history">
      <div className="facts-row">
        <div className="picker" ref={box}>
          <span>{t("Local", "Place")}</span>
          <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}><b>{name}</b><Icon name="down" size={1.9} /></button>
          <p>{place ? place.within : `${told.counts} ${t("de todo o estado", "in the whole state")}`}</p>
          {open && (
            <div className="sheet" role="dialog" aria-label={t("Escolher o local", "Choose the place")}>
              {!rare && <div className="sheet-top"><Segmented label={t("Nível", "Level")} value={level} options={[["region", t("Regiões", "Regions")], ["municipality", t("Municípios", "Municipalities")]]} onChange={(l: Level) => onFocus({ level: l, place: null })} /></div>}
              <button type="button" className="whole" aria-pressed={!place} onClick={() => { onFocus({ place: null }); setOpen(false); }}><span>Rio Grande do Sul</span><span>{count(rare ? sum(months.map((m) => m.cases)) : outlook.tally[2])}</span></button>
              <Table key={`${disease}${level}`} rows={places} columns={columns} first="total" selected={place?.id ?? null} onSelect={(id) => { onFocus({ place: id }); setOpen(false); }} />
            </div>
          )}
        </div>
        {rare && place ? <YearFacts place={place} places={places} year={year} first={opened} until={until} /> : months.length > 0 && <Now months={months} usual={usual} since={about.usual} until={until} />}
      </div>
      {months.length ? <>
        {rare && place ? <>
          <Panel title={`${told.name} ${t("ano a ano", "year by year")}`} className="bars" note={t("Cada luz é um caso. Por mês, tão poucos casos poderiam apontar uma pessoa", "Each light is a case. By month, so few cases could point to a person")}><YearLights place={place} places={places} year={year} first={opened} /></Panel>
          <Panel title={t("Macrorregiões por ano", "Macroregions by year")} className="grid-panel" note={told.counts}><PlaceYears places={places} year={year} first={opened} chosen={place.id} onChoose={(id) => onFocus({ place: id })} /></Panel>
        </> : <>
        <Panel title={`${told.name} ${t("mês a mês", "month by month")}`} className="bars" note={t("Cada coluna é um mês", "Each column is a month")} tools={<><Legend items={[{ color: C.white, text: t("Casos", "Cases") }, { color: C.red, text: t("Acima do comum", "Above usual") }, { color: "#3d3d3d", text: t("O comum, que não veio", "Usual level, not reached") }]} /><Segmented label={t("Período", "Period")} value={range} options={[["3", t("3 anos", "3 years")], ["99", t("Tudo", "All")]]} onChange={setRange} /></>}>
          <MonthBars months={months} usual={usual} since={Math.max(firstYear, yearOf(outlook.lastComplete) - Number(range) + 1)} label={`${told.name} ${t("por mês", "by month")}, ${name}`} />
        </Panel>
        <Panel title={t("Todos os anos", "All years")} className="grid-panel" note={mode === "moved" ? t("Contra o mês anterior", "Against the month before") : told.counts}
          tools={<Segmented label={t("Medida", "Measure")} value={mode} options={[["cases", t("Casos", "Cases")], ["moved", t("Subidas e descidas", "Rises and falls")], ...(rare ? [["places", t("Macrorregiões", "Macroregions")] as ["places", string]] : [])]} onChange={setMode} />}>
          {rare && mode === "places" ? <PlaceYears places={places} year={year} first={opened} onChoose={(id) => onFocus({ place: id })} /> : <Calendar months={months} usual={usual} mode={mode === "moved" ? mode : "cases"} firstYear={firstYear} />}
        </Panel>
        </>}
        <Panel title={rare && place ? t("Subidas e descidas no estado", "Rises and falls in the state") : t("Subidas e descidas", "Rises and falls")} className="turns-panel" note={t("Da mais nova para a mais antiga", "From the newest to the oldest")}>{course && <Turns months={months} course={course} lastComplete={outlook.lastComplete} />}</Panel>
      </> : <p className="notice">{weekly.failed ? t("Não consegui carregar o histórico. Escolha o local de novo.", "The history could not be loaded. Choose the place again.") : t("Carregando histórico", "Loading history")}</p>}
    </div>
  );
}

/** Clearly more than usual, and not only a little. The last light of such a month is always red, even when it is the only one. */
const isAbove = (cases: number, usual: number) => cases > usual * 1.25;

/** What is common for each month, by its key. */
type Usual = Map<string, number | null>;

function Now({ months, usual: all, since = 0, until }: { months: Month[]; usual: Usual; since?: number; until: string }) {
  const s = useSay(), { t, count, monthLong } = s, whole = months.filter((m) => m.whole), last = whole.at(-1)!, before = whole.at(-2), same = whole.find((m) => m.key === `${yearOf(last.key) - 1}${last.key.slice(4)}`);
  const year = yearOf(last.key), from = Math.max(since, year - 5, yearOf(months[0].key)), usual = all.get(last.key) ?? null, turn = turnsOf(months).at(-1), open = months.at(-1)!;
  return (
    <dl className="facts">
      <Fact label={t("Último mês completo", "Last full month")} value={count(last.cases)}>{high(monthLong(monthOf(last.key)))}{!open.whole && t(`, e mais ${count(open.cases)} até ${until}`, `, plus ${count(open.cases)} up to ${until}`)}</Fact>
      {before && <Fact label={t("Contra o mês anterior", "Against the month before")} value={<Move now={last.cases} before={before.cases} />}>{t("Eram", "From")} {count(before.cases)} {t("em", "in")} {short(s, before.key)}</Fact>}
      {same && <Fact label={t("Contra um ano antes", "Against a year earlier")} value={<Move now={last.cases} before={same.cases} />}>{t("Eram", "From")} {count(same.cases)} {t("em", "in")} {short(s, same.key)}</Fact>}
      <Fact label={`${t("Comum para", "Usual for")} ${monthLong(monthOf(last.key))}`} value={usual === null ? "–" : count(usual)}>{usual === null ? t("Faltam anos para comparar", "Too few years to compare") : `${from} ${t("a", "to")} ${year - 1}. ${t("Agora,", "Now")} ${isAbove(last.cases, usual) ? t("acima", "above it") : last.cases < usual * 0.8 ? t("abaixo", "below it") : t("perto", "close to it")}`}</Fact>
      <Fact label={t("Movimento", "Movement")} value={<span className="word">{turn?.open && <Arrow up={turn.up} size="0.6em" />}{!turn?.open ? t("Estável", "Steady") : turn.early ? (turn.up ? t("Voltando a subir", "Rising again") : t("Começando a cair", "Starting to fall")) : turn.up ? t("Subindo", "Rising") : t("Descendo", "Falling")}</span>}>{turn ? turn.open ? `${t("Desde", "Since")} ${short(s, turn.from.key)}: ${count(turn.from.cases)} → ${count(turn.to.cases)}` : `${t("Desde", "Since")} ${long(s, turn.to.key)}` : t("Nenhuma mudança clara", "No clear change")}</Fact>
    </dl>
  );
}

/** The months in blocks of a year. White is what was counted, red is what went past the usual for the month, and grey is what usually comes and did not. */
function MonthBars({ months, usual, since, label }: { months: Month[]; usual: Usual; /** The first year to show. */ since: number; label: string }) {
  const s = useSay(), { count, cases, monthName, brief } = s, [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [over, setOver] = useState<number | null>(null);
  const shown = useMemo(() => months.filter((m) => yearOf(m.key) >= since), [months, since]);
  const plot = useMemo(() => {
    const blocks = [...Map.groupBy(shown.map((m, i) => ({ m, i })), ({ m }) => yearOf(m.key))].map(([year, list]) => ({ year, from: list[0].i, to: list[list.length - 1].i }));
    const left = whole(54 * unit), right = 6 * unit, free = width - left - right, apart = Math.min(26 * unit, (free / shown.length) * 0.55), step = (free - apart * (blocks.length - 1)) / shown.length;
    if (free <= 0 || height < 90 * unit) return null;
    const letters = step > 12 * unit, base = whole(height - (letters ? 45 : 27) * unit), most = Math.max(...shown.map((m) => Math.max(m.cases, usual.get(m.key) ?? 0)), 4);
    const panel = board(most, base, base - 32 * unit, 7.4 * unit), first = yearOf(shown[0].key), at = (i: number) => left + i * step + (yearOf(shown[i].key) - first) * apart, size = column(step, panel);
    return { blocks, left, right, step, letters, most, panel, ...size, xs: shown.map((_, i) => whole(at(i) + (step - size.wide) / 2)), goal: shown.map((m) => m.cases) };
  }, [shown, usual, width, height, unit]);
  const now = useGlide(plot && plot.goal);
  const layers = useMemo(() => {
    if (!plot || !now) return [];
    const all: Record<string, Bar[]> = { ghost: [], lit: [], open: [], over: [] };
    shown.forEach((m, i) => {
      const x = plot.xs[i], normal = usual.get(m.key) ?? null, top = plot.panel.lit(now[i]), common = normal === null || m.cases < 5 || m.cases <= normal ? top : Math.min(isAbove(m.cases, normal) ? top - 1 : top, plot.panel.lit(normal));
      all[m.whole ? "lit" : "open"].push({ x, from: 0, to: common });
      all.over.push({ x, from: Math.max(0, common), to: top });
      if (normal !== null) all.ghost.push({ x, from: top, to: plot.panel.lit(normal) });
    });
    return Object.entries(all).map(([name, bars]) => ({ name, bars }));
  }, [plot, now, shown, usual]);
  const totals = useMemo(() => { const sums = new Map<number, number>(); for (const m of months) sums.set(yearOf(m.key), (sums.get(yearOf(m.key)) ?? 0) + m.cases); return sums; }, [months]);
  const centre = (i: number) => plot!.xs[i] + plot!.wide / 2;
  // The worst month of each year gets its number, when there is room for it.
  const peaks = plot ? plot.blocks.map((y) => { let top = y.from; for (let i = y.from; i <= y.to; i++) if (shown[i].cases > shown[top].cases) top = i; return top; }).filter((i) => shown[i].cases > 0).sort((a, b) => shown[b].cases - shown[a].cases).filter((i, n, all) => all.slice(0, n).every((other) => Math.abs(centre(other) - centre(i)) > 58 * unit)) : [];
  return (
    <div ref={box} className="chart months">
      {plot && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={() => { hide(); setOver(null); }}
          onPointerMove={(e) => {
            // Between two years, the nearest month stays, so that the tip does not come and go.
            const x = e.nativeEvent.offsetX, away = (n: number) => Math.abs(x - centre(n)), i = shown.reduce((best, _, n) => (away(n) < away(best) ? n : best), 0);
            if (x < plot.left) { hide(); return setOver(null); }
            setOver(i); show(e, <MonthTip month={shown[i]} months={months} usual={usual} />, { x: plot.xs[i], wide: plot.wide });
          }}>
          {plot.blocks.map((y) => {
            const x = plot.xs[y.from], wide = plot.xs[y.to] + plot.wide - x, total = cases(totals.get(y.year)!);
            return (
              <g key={y.year}>
                <Lights panel={plot.panel} xs={plot.xs.slice(y.from, y.to + 1)} wide={plot.wide} across={plot.across} over={over === null ? null : over - y.from} layers={layers.map((l) => ({ name: l.name, bars: l.bars.filter((b) => b.x >= x && b.x <= x + wide) }))} />
                {wide > 26 * unit && <text className="year" x={x} y={height - 7 * unit}>{y.year}</text>}
                {wide > (total.length * 6.1 + 44) * unit && <text x={x + wide} y={height - 7 * unit} textAnchor="end">{total}</text>}
              </g>
            );
          })}
          {plot.letters && shown.map((m, i) => <text key={m.key} className={over === i ? "letter over" : "letter"} x={centre(i)} y={plot.panel.base + 14 * unit} textAnchor="middle">{plot.step > 26 * unit ? monthName(monthOf(m.key)) : monthName(monthOf(m.key))[0]}</text>)}
          {scaleLinear([0, topOf(plot.panel)], [0, 1]).ticks(4).filter((n) => n > 0 && Number.isInteger(n)).map((n) => <text key={n} x={plot.left - 6 * unit} y={plot.panel.y(n)} dy="0.6em" textAnchor="end">{brief(n)}</text>)}
          {peaks.map((i) => <text key={shown[i].key} className="peak" x={Math.max(plot.left + 14 * unit, Math.min(width - 22 * unit, centre(i)))} y={plot.panel.base - plot.panel.lit(shown[i].cases) * plot.panel.pitch - 5 * unit} textAnchor="middle">{count(shown[i].cases)}</text>)}
          <text className="worth" x={width - plot.right} y={10 * unit} textAnchor="end">{worthOf(s, plot.panel)}</text>
          <rect className="hit" x={plot.left} y={0} width={Math.max(0, width - plot.left)} height={height} />
        </svg>
      )}
      {tip}
    </div>
  );
}

function MonthTip({ month, months, usual: all }: { month: Month; months: Month[]; usual: Usual }) {
  const s = useSay(), { t, count, change } = s, at = months.indexOf(month), before = months[at - 1], same = months[at - 12], usual = all.get(month.key) ?? null;
  const rows: [string, string][] = [[s.casesFor(month.cases), count(month.cases)]];
  if (month.whole && before) rows.push([t("Contra o mês antes", "Against the month before"), change(month.cases, before.cases)]);
  if (month.whole && same) rows.push([t("Contra um ano antes", "Against a year earlier"), change(month.cases, same.cases)]);
  if (usual !== null) rows.push([t("Comum para o mês", "Usual for the month"), count(usual)]);
  return <><TipRows title={long(s, month.key)} rows={rows} />{!month.whole && <p>{t("Mês ainda incompleto", "Month still incomplete")}</p>}</>;
}

/** A year in each row and a month in each column, so that seasons line up. */
function Calendar({ months, usual, mode, firstYear }: { months: Month[]; usual: Usual; mode: "cases" | "moved"; firstYear: number }) {
  const s = useSay(), { t, count, monthName } = s, { show, hide, tip } = useTip();
  const byKey = useMemo(() => new Map(months.map((m, i) => [m.key, { m, i }])), [months]);
  const totals = new Map<number, number>();
  for (const m of months) totals.set(yearOf(m.key), (totals.get(yearOf(m.key)) ?? 0) + m.cases);
  const years = [...totals.keys()].filter((y) => y >= firstYear).sort((a, b) => b - a);
  const bands = heatBands(s, months.filter((m) => yearOf(m.key) >= firstYear).map((m) => m.cases));
  const scale = [[t("Caiu mais da metade", "Fell by over half"), MOVE.fall], [t("Caiu", "Fell"), MOVE.ease], [t("Quase igual", "About the same"), MOVE.flat], [t("Subiu", "Rose"), MOVE.grow], [t("Mais que dobrou", "More than doubled"), MOVE.rise]] as const;
  const moveColor = (now: number, before: number) => { const r = before ? now / before : 9; return r <= 0.5 ? MOVE.fall : r < 0.9 ? MOVE.ease : r <= 1.1 ? MOVE.flat : r < 2 ? MOVE.grow : MOVE.rise; };
  return (
    <>
      <Scroll>
        <table className="calendar" onPointerLeave={hide}>
          <thead><tr><th className="name">{t("Ano", "Year")}</th>{TWELVE.map((i) => <th key={i}>{monthName(i)}</th>)}<th>Total</th><th>{t("Pico", "Peak")}</th></tr></thead>
          <tbody>{years.map((y) => {
            const mine = months.filter((m) => yearOf(m.key) === y), peak = mine.reduce((a, b) => (b.cases > a.cases ? b : a));
            return (
              <tr key={y}>
                <td className="name">{y}</td>
                {TWELVE.map((i) => {
                  const found = byKey.get(`${y}-${String(i + 1).padStart(2, "0")}`);
                  if (!found) return <td key={i} className="cell" onPointerMove={hide} />;
                  const { m } = found, before = months[found.i - 1], text = mode === "cases" ? count(m.cases) : m.whole && before ? moved(s, m.cases, before.cases) : null;
                  const step = band(bands, m.cases), color = mode === "cases" ? step.color : text ? moveColor(m.cases, before.cases) : "transparent";
                  return <td key={i} className={`cell ${m.whole ? "" : "part"}`} style={{ background: color, color: mode === "cases" ? step.ink : undefined }} onPointerMove={(e) => show(e, <MonthTip month={m} months={months} usual={usual} />)}>{text ?? "·"}</td>;
                })}
                <td className="total">{count(totals.get(y)!)}</td><td className="peak">{peak.cases >= WORTH ? monthName(monthOf(peak.key)) : "–"}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </Scroll>
      <div className="aside"><Ruler items={mode === "cases" ? bands : scale.map(([text, color]) => ({ color, text }))} /></div>
      {tip}
    </>
  );
}

/** Each rise and each fall as one movement, the newest first. */
function Turns({ months, course, lastComplete }: { months: Month[]; course: Course; lastComplete: string }) {
  const s = useSay(), { t, count, decimal } = s, turns = useMemo(() => turnsOf(months).reverse(), [months]);
  const peaks = useMemo(() => {
    // A year still going on has not shown its peak yet.
    const years = Map.groupBy(months, (m) => yearOf(m.key)), found = [...years].filter(([, list]) => list.length === 12 && list.every((m) => m.whole)).map(([, list]) => list.reduce((a, b) => (b.cases > a.cases ? b : a))).filter((m) => m.cases >= WORTH);
    const often = [...Map.groupBy(found, (m) => monthOf(m.key))].sort((a, b) => b[1].length - a[1].length)[0];
    return found.length < 3 ? null : { month: often[0], times: often[1].length, of: found.length };
  }, [months]);
  const { show, hide, tip } = useTip();
  return (
    <>
      <Scroll>
        <ul className="turns" onPointerLeave={hide}>
          {turns.map((turn) => {
            const { up, from, to, months: long, open, early } = turn, times = up ? (from.cases ? to.cases / from.cases : null) : to.cases ? from.cases / to.cases : null;
            return (
              <li key={from.key} className={up ? "rises" : "falls"}>
                <Arrow up={up} size={15} />
                <div><b>{t(`${up ? "Subida" : "Descida"} de ${long} ${long === 1 ? "mês" : "meses"}`, `${long}-month ${up ? "rise" : "fall"}`)}{open && <em>{early ? t("começando", "starting") : t("em curso", "under way")}</em>}</b><small>{short(s, from.key)} {t("a", "to")} {short(s, to.key)}</small></div>
                <div><b>{count(from.cases)} → {count(to.cases)}</b><small>{times === null ? (up ? t("a partir de zero", "from zero") : t("até zero", "to zero")) : `${up ? "×" : "÷"}${times >= 10 ? count(times) : decimal(times)}`}</small></div>
                <Run course={course} turn={turn} lastComplete={lastComplete} onShow={show} onHide={hide} />
              </li>
            );
          })}
          {!turns.length && <li className="empty">{t(`Nenhuma mudança de ${LEAST} casos ou mais entre os meses.`, `No change of ${LEAST} cases or more between months.`)}</li>}
          <li className="how">{!peaks ? "" : peaks.times * 2 >= peaks.of ? t(`O pico do ano foi em ${s.monthLong(peaks.month)} em ${peaks.times} de ${peaks.of} anos. `, `The yearly peak came in ${s.monthLong(peaks.month)} in ${peaks.times} of ${peaks.of} years. `) : t("O mês do pico muda de um ano para outro. ", "The month of the peak changes from one year to the next. ")}{t("Uma subida conta quando os casos dobram, e uma descida quando caem pela metade. Antes disso, a tela diz que está começando.", "A rise counts once the cases double, and a fall once they halve. Before that, the screen says that it is starting.")}</li>
        </ul>
      </Scroll>
      {tip}
    </>
  );
}

/** A movement week by week, bright between what came before it and what came after. */
function Run({ course, turn, lastComplete, onShow, onHide }: { course: Course; turn: Turn; lastComplete: string; onShow: ReturnType<typeof useTip>["show"]; onHide: () => void }) {
  const s = useSay(), { t, count } = s, [over, setOver] = useState<number | null>(null), { first, cases } = course;
  const { start, values, lit, open } = useMemo(() => {
    const week = (day: string) => Math.floor(daysBetween(first, day) / 7), last = weeksBetween(first, lastComplete), [year, month] = turn.to.key.split("-").map(Number);
    const from = week(`${turn.from.key}-01`), to = Math.min(last, week(addDays(`${month === 12 ? year + 1 : year}-${String((month % 12) + 1).padStart(2, "0")}-01`, -1))), aside = Math.max(6, Math.round((to - from) * 0.3));
    // A larger wave next to it would flatten this one, so what came before and after stops where it goes past its peak.
    const peak = Math.max(...cases.slice(from, to + 1));
    let start = Math.max(0, from), end = to + 1;
    while (start > 0 && from - start < aside && cases[start - 1] <= peak) start -= 1;
    while (end < cases.length && end - to <= aside && (end > last || cases[end] <= peak)) end += 1;
    return { start, values: cases.slice(start, end), lit: [from - start, to - start] as [number, number], open: last - start };
  }, [first, cases, turn, lastComplete]);
  const point = (e: React.PointerEvent<SVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(values.length - 1, Math.round(((e.clientX - box.left) / box.width) * (values.length - 1))));
    setOver(i); onShow(e, <><TipRows title={weekTitle(s, addWeeks(first, start + i))} rows={[[s.casesFor(values[i]), count(values[i])]]} />{i > open && <p>{t("Semana ainda incompleta", "Week still incomplete")}</p>}</>, { x: (i / (values.length - 1)) * box.width, wide: 0 });
  };
  return <Trace className="run" values={values} lit={lit} open={open} over={over} up={turn.up} noun={` ${t("na semana", "in the week")}`} onPoint={point} onLeave={() => { onHide(); setOver(null); }} />;
}

/** What a macroregion counted, by year. */
function YearFacts({ place, places, year, first, until }: { place: Place; places: Place[]; year: number; first: number; until: string }) {
  const { t, count, cases } = useSay(), of = (p: Place, y: number) => p.years?.[y] ?? 0, now = of(place, year), before = of(place, year - 1), state = sum(places.map((p) => of(p, year))), worst = Object.entries(place.years ?? {}).reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0] as [string, number]);
  return (
    <dl className="facts">
      <Fact label={`${t("Casos em", "Cases in")} ${year}`} value={count(now)}>{t("Até", "Up to")} {until}</Fact>
      <Fact label={`${t("Contra", "Against")} ${year - 1}`} value={<Move now={now} before={before} />}>{t(`${before === 1 ? "Foi 1" : `Foram ${count(before)}`} no ano inteiro`, `${cases(before)} in the full year`)}</Fact>
      <Fact label={`${t("Casos desde", "Cases since")} ${first}`} value={count(since(place))}>{worst[1] > 0 ? t(`${worst[0]} foi o pior ano, com ${count(worst[1])}`, `${worst[0]} was the worst year, with ${count(worst[1])}`) : t("Nenhum caso confirmado", "No confirmed cases")}</Fact>
      <Fact label={t("Parte do estado", "Share of the state")} value={state ? `${Math.round((now / state) * 100)}%` : "–"}>{t("De", "Of")} {cases(state)} {t("em", "in")} {year}</Fact>
    </dl>
  );
}

/** One panel of lights for each year, and one light for each case. */
function YearLights({ place, places, year, first }: { place: Place; places: Place[]; year: number; first: number }) {
  const { t, count, cases, casesFor } = useSay(), [box, { width, height, unit }] = useSize<HTMLDivElement>(), { show, hide, tip } = useTip();
  const years = Array.from({ length: year - first + 1 }, (_, i) => first + i), of = (p: Place, y: number) => p.years?.[y] ?? 0, most = Math.max(...years.map((y) => of(place, y)), 1);
  const left = 10 * unit, apart = Math.min(26 * unit, width * 0.03), wide = (width - left - 4 * unit - apart * (years.length - 1)) / years.length, tall = height - 46 * unit;
  // Lights as large as they go, with room for the worst year.
  let pitch = whole(48 * unit);
  while (pitch > 3 && Math.floor(wide / pitch) * Math.floor(tall / pitch) < most) pitch -= 1;
  const across = Math.max(1, Math.floor(wide / pitch)), rows = Math.floor(tall / pitch), size = pitch - Math.max(1, whole(pitch * 0.24)), base = whole(height - 28 * unit);
  const lights = (x: number, from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, k) => `M${x + ((from + k) % across) * pitch} ${base - (Math.floor((from + k) / across) + 1) * pitch}h${size}v${size}h${-size}z`).join("");
  return (
    <div ref={box} className="chart">
      {wide > 20 && tall > 40 && (
        <svg width={width} height={height} role="img" aria-label={`${t("Casos por ano", "Cases by year")}, ${place.name}`} onPointerLeave={hide}>
          {years.map((y, i) => {
            const x = whole(left + i * (wide + apart)), n = of(place, y), state = sum(places.map((p) => of(p, y)));
            return (
              <g key={y} className="lights" onPointerMove={(e) => show(e, <TipRows title={String(y)} rows={[[casesFor(n), count(n)], [t("No estado", "In the state"), count(state)], [t("Parte do estado", "Share of the state"), state ? `${Math.round((n / state) * 100)}%` : "–"]]} />)}>
                <path className="off" d={lights(x, n, across * rows)} /><path className={y === year ? "lit" : "open"} d={lights(x, 0, n)} />
                <text className="year" x={x} y={height - 7 * unit}>{y}</text><text x={x + across * pitch - (pitch - size)} y={height - 7 * unit} textAnchor="end">{wide < 100 * unit ? count(n) : cases(n)}</text>
                <rect className="hit" x={x} y={0} width={wide} height={height} />
              </g>
            );
          })}
        </svg>
      )}
      {tip}
    </div>
  );
}

/** Every macroregion by year, side by side. A click on one opens it. */
function PlaceYears({ places, year, first, chosen, onChoose }: { places: Place[]; year: number; first: number; chosen?: number; onChoose: (id: number) => void }) {
  const s = useSay(), { t, count } = s, years = Array.from({ length: year - first + 1 }, (_, i) => year - i), rows = [...places].sort((a, b) => since(b) - since(a)), bands = heatBands(s, rows.flatMap((p) => years.map((y) => p.years?.[y] ?? 0)));
  return (
    <>
      <Scroll>
        <table className="calendar by-place">
          <thead><tr><th className="name">{t("Macrorregião", "Macroregion")}</th>{years.map((y) => <th key={y}>{y}</th>)}<th>Total</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id} aria-selected={p.id === chosen} onClick={() => onChoose(p.id)}>
              <td className="name"><button type="button" onClick={(e) => { e.stopPropagation(); onChoose(p.id); }}>{p.name}</button></td>
              {years.map((y) => { const n = p.years?.[y] ?? 0, step = band(bands, n); return <td key={y} className="cell" style={{ background: step.color, "--ink": step.ink } as React.CSSProperties}>{count(n)}</td>; })}
              <td className="total">{count(since(p))}</td>
            </tr>
          ))}</tbody>
        </table>
      </Scroll>
      <div className="aside"><Ruler items={bands} /></div>
    </>
  );
}

"use client";

import { useId, useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import { addDays, change, count, monthName, shortDate } from "@/lib/format";
import { board, brief, column, topOf, whole, type Bar } from "@/lib/led";
import { LEAST, monthsOf, turnsOf, usualFor, type Month } from "@/lib/months";
import { C } from "@/lib/palette";
import { band, DISEASE, heatBands, MOVE } from "@/lib/scales";
import { placesOf, type AllScores, type Place } from "@/lib/situation";
import type { Level, Snapshot } from "@/lib/types";
import { useWeekly } from "@/lib/useWeekly";
import { Lights, useGlide, worthOf } from "./charts";
import { Arrow, Fact, Move, Ruler } from "./brand";
import type { Focus } from "./Dashboard";
import { Icon } from "./Icon";
import { titleOf } from "./Detail";
import { growth } from "./Ranking";
import { Scroll } from "./Scroll";
import { Table, type Column } from "./Table";
import { Legend, Panel, Segmented, TipRows, usePopover, useSize, useTip } from "./ui";

const LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const yearOf = (key: string) => Number(key.slice(0, 4)), monthOf = (key: string) => Number(key.slice(5)) - 1;
const short = (key: string) => `${monthName(monthOf(key))} ${yearOf(key)}`, long = (key: string) => `${LONG[monthOf(key)]} de ${yearOf(key)}`;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
/** From one month to another: below this many cases the numbers move too much to be worth a percentage, and huge rises read better as times. */
const WORTH = 10;
const moved = (now: number, before: number) => (Math.max(now, before) < WORTH ? null : before > 0 && now / before >= 10 ? `×${count(now / before)}` : change(now, before).text);

const COLUMNS: Column<Place>[] = [
  { key: "total", title: "12 meses", value: (p) => p.tally[2], cell: (p) => count(p.tally[2]) },
  { key: "moved", title: "Variação", value: (p) => growth(p.tally[2], p.tally[3]), cell: (p) => <Move now={p.tally[2]} before={p.tally[3]} /> },
];

const casesOf = (n: number) => `${count(n)} ${n === 1 ? "caso" : "casos"}`;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0), since = (p: Place) => sum(Object.values(p.years ?? {}));
/** Mpox has so few cases that a macroregion is only counted by year. */
const yearly = (year: number): Column<Place>[] => [
  ...[year, year - 1].map((y): Column<Place> => ({ key: String(y), title: String(y), value: (p) => p.years?.[y] ?? 0, cell: (p) => count(p.years?.[y] ?? 0) })),
  { key: "total", title: "Total", value: since, cell: (p) => count(since(p)) },
];

/** Every month since the first record: how much, when it rose, when it fell, and what is usual for the time of the year. */
export function History({ data, scores, focus, onFocus }: { data: Snapshot; scores: AllScores; focus: Focus; onFocus: (change: Partial<Focus>) => void }) {
  const { disease, level } = focus, rare = disease === "mpox", about = DISEASE[disease], outlook = data.diseases[disease];
  const places = useMemo(() => placesOf(data, disease, level, scores), [data, disease, level, scores]);
  const place = places.find((p) => p.id === focus.place), weekly = useWeekly(disease, level, (!rare && place?.id) || null), course = place && !rare ? weekly.course : outlook.state;
  const months = useMemo(() => (course ? monthsOf(course.first, course.cases, outlook.lastComplete) : []), [course, outlook]);
  // Every place starts in the year of the first case in the state, so that a quiet place shows its zeros.
  const firstYear = useMemo(() => yearOf(addDays(outlook.state.first, 7 * Math.max(0, outlook.state.cases.findIndex((n) => n > 0)) + 6)), [outlook]);
  const usual = useMemo<Usual>(() => new Map(months.map((m) => [m.key, usualFor(months, m.key, about.usual)])), [months, about]);
  const name = place ? titleOf(place, disease, level) : "Rio Grande do Sul";
  const year = yearOf(outlook.lastComplete), opened = rare ? Math.min(year, ...places.flatMap((p) => Object.keys(p.years ?? {}).map(Number))) : year, columns = useMemo(() => (rare ? yearly(year) : COLUMNS), [rare, year]);
  const [mode, setMode] = useState<"cases" | "moved" | "places">("cases"), [range, setRange] = useState<"3" | "99">("3");
  const { open, setOpen, box } = usePopover<HTMLDivElement>();
  return (
    <div className="history">
      <div className="facts-row">
        <div className="picker" ref={box}>
          <span>Local</span>
          <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}><b>{name}</b><Icon name="down" size={1.9} /></button>
          <p>{place ? place.within : `${about.counts} de todo o estado`}</p>
          {open && (
            <div className="sheet" role="dialog" aria-label="Escolher o local">
              {!rare && <div className="sheet-top"><Segmented label="Nível" value={level} options={[["region", "Regiões"], ["municipality", "Municípios"]]} onChange={(l: Level) => onFocus({ level: l, place: null })} /></div>}
              <button type="button" className="whole" aria-pressed={!place} onClick={() => { onFocus({ place: null }); setOpen(false); }}><span>Rio Grande do Sul</span><span>{count(rare ? sum(months.map((m) => m.cases)) : outlook.tally[2])}</span></button>
              <Table key={`${disease}${level}`} rows={places} columns={columns} first="total" selected={place?.id ?? null} onSelect={(id) => { onFocus({ place: id }); setOpen(false); }} />
            </div>
          )}
        </div>
        {rare && place ? <YearFacts place={place} places={places} year={year} first={opened} until={shortDate(addDays(outlook.lastComplete, 6))} /> : months.length > 0 && <Now months={months} usual={usual} since={about.usual} until={shortDate(addDays(outlook.lastComplete, 6))} />}
      </div>
      {months.length ? <>
        {rare && place ? <>
          <Panel title={`${about.name} ano a ano`} className="bars" note="Cada luz é um caso. Por mês, tão poucos casos poderiam apontar uma pessoa"><YearLights place={place} places={places} year={year} first={opened} /></Panel>
          <Panel title="Macrorregiões por ano" className="grid-panel" note={about.counts}><PlaceYears places={places} year={year} first={opened} chosen={place.id} onChoose={(id) => onFocus({ place: id })} /></Panel>
        </> : <>
        <Panel title={`${about.name} mês a mês`} className="bars" note="Cada coluna é um mês" tools={<><Legend items={[{ color: C.white, text: "Casos" }, { color: C.red, text: "Acima do comum" }, { color: "#3d3d3d", text: "O comum, que não veio" }]} /><Segmented label="Período" value={range} options={[["3", "3 anos"], ["99", "Tudo"]]} onChange={setRange} /></>}>
          <MonthBars months={months} usual={usual} since={Math.max(firstYear, yearOf(outlook.lastComplete) - Number(range) + 1)} label={`${about.name} por mês, ${name}`} />
        </Panel>
        <Panel title="Todos os anos" className="grid-panel" note={mode === "moved" ? "Contra o mês anterior" : about.counts}
          tools={<Segmented label="Medida" value={mode} options={[["cases", "Casos"], ["moved", "Subidas e descidas"], ...(rare ? [["places", "Macrorregiões"] as ["places", string]] : [])]} onChange={setMode} />}>
          {rare && mode === "places" ? <PlaceYears places={places} year={year} first={opened} onChoose={(id) => onFocus({ place: id })} /> : <Calendar months={months} usual={usual} mode={mode === "moved" ? mode : "cases"} firstYear={firstYear} />}
        </Panel>
        </>}
        <Panel title={rare && place ? "Subidas e descidas no estado" : "Subidas e descidas"} className="turns-panel" note="Da mais nova para a mais antiga"><Turns months={months} /></Panel>
      </> : <p className="notice">{weekly.failed ? "Não consegui carregar o histórico. Escolha o local de novo." : "Carregando histórico"}</p>}
    </div>
  );
}

/** Clearly more than usual, and not only a little. The last light of such a month is always red, even when it is the only one. */
const isAbove = (cases: number, usual: number) => cases > usual * 1.25;

/** What is common for each month, by its key. */
type Usual = Map<string, number | null>;

function Now({ months, usual: all, since = 0, until }: { months: Month[]; usual: Usual; since?: number; until: string }) {
  const whole = months.filter((m) => m.whole), last = whole.at(-1)!, before = whole.at(-2), same = whole.find((m) => m.key === `${yearOf(last.key) - 1}${last.key.slice(4)}`);
  const year = yearOf(last.key), from = Math.max(since, year - 5, yearOf(months[0].key)), usual = all.get(last.key) ?? null, turn = turnsOf(months).at(-1), open = months.at(-1)!;
  return (
    <dl className="facts">
      <Fact label="Último mês completo" value={count(last.cases)}>{capital(LONG[monthOf(last.key)])}{!open.whole && `, e mais ${count(open.cases)} até ${until}`}</Fact>
      {before && <Fact label="Contra o mês anterior" value={<Move now={last.cases} before={before.cases} />}>Eram {count(before.cases)} em {short(before.key)}</Fact>}
      {same && <Fact label="Contra um ano antes" value={<Move now={last.cases} before={same.cases} />}>Eram {count(same.cases)} em {short(same.key)}</Fact>}
      <Fact label={`Comum para ${LONG[monthOf(last.key)]}`} value={usual === null ? "–" : count(usual)}>{usual === null ? "Faltam anos para comparar" : `${from} a ${year - 1}. Agora, ${isAbove(last.cases, usual) ? "acima" : last.cases < usual * 0.8 ? "abaixo" : "perto"}`}</Fact>
      <Fact label="Movimento" value={<span className="word">{turn?.open && <Arrow up={turn.up} size="0.6em" />}{!turn?.open ? "Estável" : turn.early ? (turn.up ? "Voltando a subir" : "Começando a cair") : turn.up ? "Subindo" : "Descendo"}</span>}>{turn ? turn.open ? `Desde ${short(turn.from.key)}: ${count(turn.from.cases)} → ${count(turn.to.cases)}` : `Desde ${long(turn.to.key)}` : "Nenhuma mudança clara"}</Fact>
    </dl>
  );
}

/** The months in blocks of a year. White is what was counted, red is what went past the usual for the month, and grey is what usually comes and did not. */
function MonthBars({ months, usual, since, label }: { months: Month[]; usual: Usual; /** The first year to show. */ since: number; label: string }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [over, setOver] = useState<number | null>(null);
  const shown = useMemo(() => months.filter((m) => yearOf(m.key) >= since), [months, since]);
  const plot = useMemo(() => {
    const blocks = [...Map.groupBy(shown.map((s, i) => ({ s, i })), ({ s }) => yearOf(s.key))].map(([year, list]) => ({ year, from: list[0].i, to: list[list.length - 1].i }));
    const left = whole(54 * unit), right = 6 * unit, free = width - left - right, apart = Math.min(26 * unit, (free / shown.length) * 0.55), step = (free - apart * (blocks.length - 1)) / shown.length;
    if (free <= 0 || height < 90 * unit) return null;
    const letters = step > 12 * unit, base = whole(height - (letters ? 45 : 27) * unit), most = Math.max(...shown.map((s) => Math.max(s.cases, usual.get(s.key) ?? 0)), 4);
    const panel = board(most, base, base - 32 * unit, 7.4 * unit), first = yearOf(shown[0].key), at = (i: number) => left + i * step + (yearOf(shown[i].key) - first) * apart, size = column(step, panel);
    return { blocks, left, right, step, letters, most, panel, ...size, xs: shown.map((_, i) => whole(at(i) + (step - size.wide) / 2)), goal: shown.map((s) => s.cases) };
  }, [shown, usual, width, height, unit]);
  const now = useGlide(plot && plot.goal);
  const layers = useMemo(() => {
    if (!plot || !now) return [];
    const all: Record<string, Bar[]> = { ghost: [], lit: [], open: [], over: [] };
    shown.forEach((s, i) => {
      const x = plot.xs[i], normal = usual.get(s.key) ?? null, top = plot.panel.lit(now[i]), common = normal === null || s.cases < 5 || s.cases <= normal ? top : Math.min(isAbove(s.cases, normal) ? top - 1 : top, plot.panel.lit(normal));
      all[s.whole ? "lit" : "open"].push({ x, from: 0, to: common });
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
            const x = e.nativeEvent.offsetX, i = plot.xs.findIndex((left) => Math.abs(x - left - plot.wide / 2) <= plot.step / 2 + 1);
            if (i < 0) { hide(); return setOver(null); }
            setOver(i); show(e, <MonthTip month={shown[i]} months={months} usual={usual} />);
          }}>
          {plot.blocks.map((y) => {
            const x = plot.xs[y.from], wide = plot.xs[y.to] + plot.wide - x, total = `${count(totals.get(y.year)!)} ${totals.get(y.year) === 1 ? "caso" : "casos"}`;
            return (
              <g key={y.year}>
                <Lights panel={plot.panel} xs={plot.xs.slice(y.from, y.to + 1)} wide={plot.wide} across={plot.across} over={over === null ? null : over - y.from} layers={layers.map((l) => ({ name: l.name, bars: l.bars.filter((b) => b.x >= x && b.x <= x + wide) }))} />
                {wide > 26 * unit && <text className="year" x={x} y={height - 7 * unit}>{y.year}</text>}
                {wide > (total.length * 6.1 + 44) * unit && <text x={x + wide} y={height - 7 * unit} textAnchor="end">{total}</text>}
              </g>
            );
          })}
          {plot.letters && shown.map((s, i) => <text key={s.key} className={over === i ? "letter over" : "letter"} x={centre(i)} y={plot.panel.base + 14 * unit} textAnchor="middle">{plot.step > 26 * unit ? monthName(monthOf(s.key)) : monthName(monthOf(s.key))[0]}</text>)}
          {scaleLinear([0, topOf(plot.panel)], [0, 1]).ticks(4).filter((t) => t > 0 && Number.isInteger(t)).map((t) => <text key={t} x={plot.left - 6 * unit} y={plot.panel.y(t)} dy="0.6em" textAnchor="end">{brief(t)}</text>)}
          {peaks.map((i) => <text key={shown[i].key} className="peak" x={Math.max(plot.left + 14 * unit, Math.min(width - 22 * unit, centre(i)))} y={plot.panel.base - plot.panel.lit(shown[i].cases) * plot.panel.pitch - 5 * unit} textAnchor="middle">{count(shown[i].cases)}</text>)}
          <text className="worth" x={width - plot.right} y={10 * unit} textAnchor="end">{worthOf(plot.panel, ["caso", "casos"])}</text>
          <rect className="hit" x={plot.left} y={0} width={Math.max(0, width - plot.left)} height={height} />
        </svg>
      )}
      {tip}
    </div>
  );
}

function MonthTip({ month, months, usual: all }: { month: Month; months: Month[]; usual: Usual }) {
  const at = months.indexOf(month), before = months[at - 1], same = months[at - 12], usual = all.get(month.key) ?? null;
  const rows: [string, string][] = [["Casos", count(month.cases)]];
  if (month.whole && before) rows.push(["Contra o mês antes", change(month.cases, before.cases).text]);
  if (month.whole && same) rows.push(["Contra um ano antes", change(month.cases, same.cases).text]);
  if (usual !== null) rows.push(["Comum para o mês", count(usual)]);
  return <><TipRows title={long(month.key)} rows={rows} />{!month.whole && <p>Mês ainda incompleto</p>}</>;
}

/** A year in each row and a month in each column, so that seasons line up. */
function Calendar({ months, usual, mode, firstYear }: { months: Month[]; usual: Usual; mode: "cases" | "moved"; firstYear: number }) {
  const { show, hide, tip } = useTip();
  const byKey = useMemo(() => new Map(months.map((m, i) => [m.key, { m, i }])), [months]);
  const totals = new Map<number, number>();
  for (const m of months) totals.set(yearOf(m.key), (totals.get(yearOf(m.key)) ?? 0) + m.cases);
  const years = [...totals.keys()].filter((y) => y >= firstYear).sort((a, b) => b - a);
  const bands = heatBands(months.filter((m) => yearOf(m.key) >= firstYear).map((m) => m.cases));
  const scale = [["Caiu mais da metade", MOVE.fall], ["Caiu", MOVE.ease], ["Quase igual", MOVE.flat], ["Subiu", MOVE.grow], ["Mais que dobrou", MOVE.rise]] as const;
  const moveColor = (now: number, before: number) => { const r = before ? now / before : 9; return r <= 0.5 ? MOVE.fall : r < 0.9 ? MOVE.ease : r <= 1.1 ? MOVE.flat : r < 2 ? MOVE.grow : MOVE.rise; };
  return (
    <>
      <Scroll>
        <table className="calendar" onPointerLeave={hide}>
          <thead><tr><th className="name">Ano</th>{LONG.map((_, i) => <th key={i}>{monthName(i)}</th>)}<th>Total</th><th>Pico</th></tr></thead>
          <tbody>{years.map((y) => {
            const mine = months.filter((m) => yearOf(m.key) === y), peak = mine.reduce((a, b) => (b.cases > a.cases ? b : a));
            return (
              <tr key={y}>
                <td className="name">{y}</td>
                {LONG.map((_, i) => {
                  const found = byKey.get(`${y}-${String(i + 1).padStart(2, "0")}`);
                  if (!found) return <td key={i} className="cell" />;
                  const { m } = found, before = months[found.i - 1], text = mode === "cases" ? count(m.cases) : m.whole && before ? moved(m.cases, before.cases) : null;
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
function Turns({ months }: { months: Month[] }) {
  const turns = useMemo(() => turnsOf(months).reverse(), [months]);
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
          {turns.map((t) => {
            const times = t.up ? (t.from.cases ? t.to.cases / t.from.cases : null) : t.to.cases ? t.from.cases / t.to.cases : null, run = months.slice(months.indexOf(t.from), months.indexOf(t.to) + 1);
            return (
              <li key={t.from.key} className={t.up ? "rises" : "falls"}>
                <Arrow up={t.up} size={15} />
                <div><b>{t.up ? "Subida" : "Descida"} de {t.months} {t.months === 1 ? "mês" : "meses"}{t.open && <em>{t.early ? "começando" : "em curso"}</em>}</b><small>{short(t.from.key)} a {short(t.to.key)}</small></div>
                <div><b>{count(t.from.cases)} → {count(t.to.cases)}</b><small>{times === null ? (t.up ? "a partir de zero" : "até zero") : `${t.up ? "×" : "÷"}${times >= 10 ? count(times) : times.toFixed(1).replace(".", ",")}`}</small></div>
                <Run months={run} up={t.up} onShow={show} onHide={hide} />
              </li>
            );
          })}
          {!turns.length && <li className="empty">Nenhuma mudança de {LEAST} casos ou mais entre os meses.</li>}
          <li className="how">{!peaks ? "" : peaks.times * 2 >= peaks.of ? `O pico do ano foi em ${LONG[peaks.month]} em ${peaks.times} de ${peaks.of} anos. ` : "O mês do pico muda de um ano para outro. "}Uma subida conta quando os casos dobram, e uma descida quando caem pela metade. Antes disso, a tela diz que está começando.</li>
        </ul>
      </Scroll>
      {tip}
    </>
  );
}

/** A smooth line through all the points that never goes past any of them, so that it shows no peak that did not happen. */
function smooth(points: [number, number][]) {
  const step = points[1][0] - points[0][0], slope = points.slice(1).map((p, i) => (p[1] - points[i][1]) / step), last = points.length - 1;
  const lean = points.map((_, i) => { const a = slope[i - 1], b = slope[i]; return i === 0 ? b : i === last ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  return `M${points[0].join(" ")}` + points.slice(1).map(([x, y], i) => `C${points[i][0] + step / 3} ${points[i][1] + (lean[i] * step) / 3} ${x - step / 3} ${y - (lean[i + 1] * step) / 3} ${x} ${y}`).join("");
}

/** A movement as one thin line that lights up the way it went, from its first month to its last. */
function Run({ months, up, onShow, onHide }: { months: Month[]; up: boolean; onShow: ReturnType<typeof useTip>["show"]; onHide: () => void }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>(), [over, setOver] = useState<number | null>(null), id = useId();
  const plot = useMemo(() => {
    if (width < 40 || height < 16) return null;
    const most = Math.max(...months.map((m) => m.cases), 1), side = 5 * unit, base = height - 5 * unit, points = months.map((m, i): [number, number] => [side + (i / (months.length - 1)) * (width - 2 * side), base - (m.cases / most) * (base - side)]), line = smooth(points);
    return { points, line, base, under: `${line}L${points[points.length - 1][0]} ${base}L${side} ${base}z` };
  }, [months, width, height, unit]);
  const end = months.length - 1, dot = 5 * unit;
  return (
    <div ref={box} className="run">
      {plot && (
        <svg width={width} height={height} aria-hidden onPointerLeave={() => { onHide(); setOver(null); }}
          onPointerMove={(e) => { const i = Math.max(0, Math.min(end, Math.round((e.nativeEvent.offsetX / width) * end))); setOver(i); onShow(e, <TipRows title={long(months[i].key)} rows={[["Casos", count(months[i].cases)]]} />); }}>
          <defs>
            <linearGradient id={`${id}way`} gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0"><stop offset="0" className={up ? "dim" : "bright"} /><stop offset="1" className={up ? "bright" : "dim"} /></linearGradient>
            <pattern id={`${id}grain`} width={dot} height={dot} patternUnits="userSpaceOnUse"><circle cx={dot / 2} cy={dot / 2} r={0.75 * unit} fill="#fff" /></pattern>
            <mask id={`${id}under`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}><path d={plot.under} fill={`url(#${id}grain)`} /></mask>
          </defs>
          <rect className="grain" width={width} height={height} fill={`url(#${id}way)`} mask={`url(#${id}under)`} />
          <path className="base" d={`M${plot.points[0][0]} ${plot.base}H${plot.points[end][0]}`} />
          <path className="line" d={plot.line} stroke={`url(#${id}way)`} strokeWidth={1.8 * unit} />
          <circle className="end" cx={plot.points[end][0]} cy={plot.points[end][1]} r={3.2 * unit} />
          {over !== null && plot.points[over] && <><path className="aim" d={`M${plot.points[over][0]} ${plot.points[over][1]}V${plot.base}`} /><circle className="chosen" cx={plot.points[over][0]} cy={plot.points[over][1]} r={3.4 * unit} /></>}
          <rect className="hit" width={width} height={height} />
        </svg>
      )}
    </div>
  );
}

/** What a macroregion counted, by year. */
function YearFacts({ place, places, year, first, until }: { place: Place; places: Place[]; year: number; first: number; until: string }) {
  const of = (p: Place, y: number) => p.years?.[y] ?? 0, now = of(place, year), before = of(place, year - 1), state = sum(places.map((p) => of(p, year))), worst = Object.entries(place.years ?? {}).reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0] as [string, number]);
  return (
    <dl className="facts">
      <Fact label={`Casos em ${year}`} value={count(now)}>Até {until}</Fact>
      <Fact label={`Contra ${year - 1}`} value={<Move now={now} before={before} />}>{before === 1 ? "Foi 1" : `Foram ${count(before)}`} no ano inteiro</Fact>
      <Fact label={`Casos desde ${first}`} value={count(since(place))}>{worst[1] > 0 ? `${worst[0]} foi o pior ano, com ${count(worst[1])}` : "Nenhum caso confirmado"}</Fact>
      <Fact label="Parte do estado" value={state ? `${Math.round((now / state) * 100)}%` : "–"}>De {casesOf(state)} em {year}</Fact>
    </dl>
  );
}

/** One panel of lights for each year, and one light for each case. */
function YearLights({ place, places, year, first }: { place: Place; places: Place[]; year: number; first: number }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>(), { show, hide, tip } = useTip();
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
        <svg width={width} height={height} role="img" aria-label={`Casos por ano, ${place.name}`} onPointerLeave={hide}>
          {years.map((y, i) => {
            const x = whole(left + i * (wide + apart)), n = of(place, y), state = sum(places.map((p) => of(p, y)));
            return (
              <g key={y} className="lights" onPointerMove={(e) => show(e, <TipRows title={String(y)} rows={[["Casos", count(n)], ["No estado", count(state)], ["Parte do estado", state ? `${Math.round((n / state) * 100)}%` : "–"]]} />)}>
                <path className="off" d={lights(x, n, across * rows)} /><path className={y === year ? "lit" : "open"} d={lights(x, 0, n)} />
                <text className="year" x={x} y={height - 7 * unit}>{y}</text><text x={x + across * pitch - (pitch - size)} y={height - 7 * unit} textAnchor="end">{wide < 100 * unit ? count(n) : casesOf(n)}</text>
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
  const years = Array.from({ length: year - first + 1 }, (_, i) => year - i), rows = [...places].sort((a, b) => since(b) - since(a)), bands = heatBands(rows.flatMap((p) => years.map((y) => p.years?.[y] ?? 0)));
  return (
    <>
      <Scroll>
        <table className="calendar by-place">
          <thead><tr><th className="name">Macrorregião</th>{years.map((y) => <th key={y}>{y}</th>)}<th>Total</th></tr></thead>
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

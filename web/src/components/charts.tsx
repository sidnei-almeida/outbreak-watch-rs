"use client";

import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { scaleLinear, scaleLog, scaleSqrt } from "d3-scale";
import { addWeeks, count, epiWeek, longDate, monthName, seasonOf, weeksBetween } from "@/lib/format";
import { bars, board, brief, column, next, topOf, whole, type Bar, type Board } from "@/lib/led";
import { C } from "@/lib/palette";
import { monthsOf } from "@/lib/months";
import { band, heatBands, REASONS, VIRUS } from "@/lib/scales";
import type { Outlook, Reasons, Virus } from "@/lib/types";
import { digits, Num } from "./Glyph";
import { TipRows, useSize, useTip } from "./ui";

const weekTitle = (sunday: string) => `Semana ${epiWeek(sunday).week}, ${longDate(sunday)}`;

/** A tiny run of weeks. The last one is still filling up, so it is fainter, unless they are all `whole`. */
export function Spark({ values, width = 78, height = 18, whole = false }: { values: number[]; width?: number; height?: number; whole?: boolean }) {
  const top = Math.max(...values, 1), step = width / values.length;
  return (
    <svg className="spark" width={width} height={height} aria-hidden>
      {values.map((v, i) => {
        const h = v ? Math.max(1.5, (v / top) * height) : 0;
        return <rect key={i} x={i * step} y={height - h} width={Math.max(1, step - 1.2)} height={h} className={i >= values.length - 4 ? "new" : ""} opacity={!whole && i === values.length - 1 ? 0.45 : 1} />;
      })}
    </svg>
  );
}

const SIDE = 16;
/** What pushed the chance up or down, from the strongest to the weakest. The bars leave the middle on the side they pushed to. */
export function ReasonDots({ reasons }: { reasons: Reasons }) {
  const rows = (Object.keys(REASONS) as (keyof Reasons)[]).map((key) => ({ key, value: reasons[key] })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const most = Math.max(...rows.map((r) => Math.abs(r.value)), 2), bars = (cells: number[]) => cells.map((n) => `M${n * 5 - 1.5} -5h3v10h-3z`).join(""), all = Array.from({ length: SIDE * 2 }, (_, i) => (i < SIDE ? i - SIDE : i - SIDE + 1));
  return (
    <ul className="reasons">
      {rows.map(({ key, value }) => {
        const lit = Math.abs(value) < 0.3 ? 0 : Math.max(1, Math.round((Math.abs(value) / most) * SIDE)), on = all.filter((n) => Math.sign(n) === Math.sign(value) && Math.abs(n) <= lit);
        return (
          <li key={key} className={value > 0 ? "rises" : "falls"}>
            <span>{REASONS[key]}</span>
            <svg viewBox={`${-SIDE * 5 - 2} -5 ${SIDE * 10 + 4} 10`} preserveAspectRatio="none" aria-hidden><path d={bars(all.filter((n) => !on.includes(n)))} className="off" /><path d="M-.5-5h1V5h-1z" className="middle" /><path d={bars(on)} className="on" /></svg>
            <em>{!lit ? "neutro" : value > 0 ? (value > 1.5 ? "sobe muito" : "sobe") : value < -1.5 ? "desce muito" : "desce"}</em>
          </li>
        );
      })}
    </ul>
  );
}

/** Where each year starts, for charts that run over several. Close years drop their labels. */
function yearTicks(first: string, from: number, to: number, room: number) {
  const ticks: { at: number; year: string }[] = [];
  for (let i = Math.max(from, 1); i < to; i++) {
    const year = addWeeks(first, i).slice(0, 4);
    if (year !== addWeeks(first, i - 1).slice(0, 4)) ticks.push({ at: i, year });
  }
  const every = Math.max(1, Math.ceil(ticks.length / Math.max(1, room)));
  return ticks.filter((_, i) => i % every === 0);
}

/** Numbers that travel to their new value instead of jumping there. A list of another length rises from the ground. */
export function useGlide(goal: number[] | null): number[] | null {
  const [now, setNow] = useState<number[]>([]), last = useRef(now);
  useEffect(() => {
    if (!goal) return;
    const from = last.current.length === goal.length ? last.current : goal.map(() => 0), began = performance.now(), lasts = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 560;
    let frame = 0;
    const step = (t: number) => {
      const part = lasts ? Math.min(1, Math.max(0, (t - began) / lasts)) : 1, eased = 1 - (1 - part) ** 3;
      last.current = part === 1 ? goal : goal.map((g, i) => from[i] + (g - from[i]) * eased); setNow(last.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [goal]);
  return goal && now.length === goal.length ? now : null;
}

/** What a row of lights is worth, in words. */
export const worthOf = ({ worth }: Board, [one, many]: [string, string]) => (worth < 1 ? `${Math.round(1 / worth)} linhas = 1 ${one}` : `1 linha = ${count(worth)} ${worth === 1 ? one : many}`);

/** A panel of lights. The ones that are off are there too, and each layer turns some of them on. The dark between the lights is drawn once, over everything. */
export function Lights({ panel, xs, wide, across, layers, over }: { panel: Board; xs: number[]; wide: number; across: number; layers: { name: string; bars: Bar[] }[]; over?: number | null }) {
  const { pitch, gap, rows, base } = panel, left = xs[0], room = xs[xs.length - 1] + wide - left;
  const off = useMemo(() => bars(xs.map((x) => ({ x, from: 0, to: rows })), wide, panel), [xs, wide, rows, panel]);
  const dark = useMemo(() => {
    // Both run the same way round, so that where they cross stays dark.
    const upright = across > 1 ? xs.flatMap((x) => Array.from({ length: across - 1 }, (_, k) => `M${x + (k + 1) * pitch - gap} ${base - rows * pitch}h${gap}V${base}h${-gap}z`)) : [];
    return [...Array.from({ length: rows }, (_, k) => `M${left} ${base - (k + 1) * pitch}h${room}v${gap}h${-room}z`), ...upright].join("");
  }, [xs, across, pitch, gap, rows, base, left, room]);
  return (
    <g className="lights">
      <path className="off" d={off} />
      {over !== null && over !== undefined && xs[over] !== undefined && <rect className="aim" x={xs[over]} width={wide} y={base - rows * pitch} height={rows * pitch} />}
      {layers.map((l) => <path key={l.name} className={l.name} d={bars(l.bars, wide, panel)} />)}
      <path className="dark" d={dark} />
    </g>
  );
}

/** Weeks put together when there is no room for a light each, and where each group starts. */
function groups(length: number, weeks: number, room: number, least: number) {
  const from = Math.max(0, length - weeks), group = Math.max(1, Math.ceil((least * (length - from)) / Math.max(1, room))), columns = Math.ceil((length - from) / group);
  return { from, group, columns, starts: Array.from({ length: columns }, (_, c) => length - (columns - c) * group) };
}
const sumOf = (values: number[], from: number, start: number, group: number) => { let n = 0; for (let i = Math.max(from, start); i < start + group; i++) n += values[i] ?? 0; return n; };
/** Months for up to a year or so, and years for more. */
function dates(first: string, from: number, length: number, room: number) {
  return length - from > 60 ? yearTicks(first, from, length, room / 60)
    : Array.from({ length: length - from }, (_, i) => from + i).filter((i) => i > from && addWeeks(first, i).slice(5, 7) !== addWeeks(first, i - 1).slice(5, 7))
        .map((i) => ({ at: i, year: monthName(Number(addWeeks(first, i).slice(5, 7)) - 1) })).filter((_, i) => i % (room < 420 ? 2 : 1) === 0);
}

/** Weeks as columns of lights. The last four complete ones are the bright ones, and those after `complete` are still filling up. */
export function Columns({ first, values, name, weeks, complete, label, extra, noun = ["caso", "casos"], stale }: {
  first: string; values: number[]; name: string; weeks: number; complete?: string; label: string; extra?: (index: number) => [string, string][]; /** What is counted. */ noun?: [string, string]; /** The numbers are of the place before, and the new ones are on their way. */ stale?: boolean;
}) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [over, setOver] = useState<number | null>(null);
  const length = values.length, open = complete ? weeksBetween(first, complete) : length, left = whole((Math.max(...values) >= 1000 ? 48 : 34) * unit), right = 4 * unit, room = width - left - right;
  const plot = useMemo(() => {
    if (room <= 0 || height <= 40 * unit) return null;
    const cut = groups(length, weeks, room, 3 * unit), goal = cut.starts.map((s) => sumOf(values, cut.from, s, cut.group)), most = Math.max(...goal, 1), base = whole(height - 20 * unit);
    const panel = board(most, base, base - 15 * unit, 4.4 * unit), step = room / cut.columns;
    return { ...cut, goal, most, panel, step, ...column(step, panel), xs: goal.map((_, c) => whole(left + c * step)), top: goal.indexOf(most) };
  }, [values, length, weeks, room, height, unit, left]);
  const now = useGlide(plot && plot.goal);
  const layers = useMemo(() => {
    if (!plot || !now) return [];
    const tone = (start: number) => (start > open ? "open" : start + plot.group - 1 <= open - 4 ? "old" : "lit");
    return ["old", "lit", "open"].map((name) => ({ name, bars: now.flatMap((n, c) => (tone(plot.starts[c]) === name ? [{ x: plot.xs[c], from: 0, to: plot.panel.lit(n) }] : [])) }));
  }, [plot, now, open]);
  const caption = plot ? `${plot.group > 1 ? `${plot.group} semanas por coluna, ` : ""}${worthOf(plot.panel, noun)}` : "", clear = width - right - caption.length * 5.9 * unit - 26 * unit;
  return (
    <div ref={box} className={`chart ${stale ? "stale" : ""}`}>
      {plot && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={() => { hide(); setOver(null); }}
          onPointerMove={(e) => {
            const c = Math.floor((e.nativeEvent.offsetX - left) / plot.step);
            if (c < 0 || c >= plot.columns) { hide(); return setOver(null); }
            const start = Math.max(plot.from, plot.starts[c]), last = plot.starts[c] + plot.group - 1;
            setOver(c);
            show(e, <><TipRows title={plot.group > 1 ? `${plot.group} semanas, ${longDate(addWeeks(first, start))}` : weekTitle(addWeeks(first, start))} rows={[[name, count(plot.goal[c])], ...(plot.group === 1 ? (extra?.(start) ?? []) : [])]} />{last > open && <p>Semana ainda incompleta</p>}</>);
          }}>
          <Lights {...plot} layers={layers} over={over} />
          {scaleLinear([0, topOf(plot.panel)], [0, 1]).ticks(3).filter((t) => t > 0 && Number.isInteger(t)).map((t) => <text key={t} x={left - 7 * unit} y={plot.panel.y(t)} dy="0.6em" textAnchor="end">{brief(t)}</text>)}
          {plot.goal[plot.top] > 0 && <text className="peak" x={Math.max(left + 12 * unit, Math.min(width - 14 * unit, plot.xs[plot.top] + plot.wide / 2))} y={plot.panel.base - plot.panel.lit(plot.most) * plot.panel.pitch - 4 * unit} textAnchor="middle">{count(plot.most)}</text>}
          {dates(first, plot.from, length, width).map((t) => ({ ...t, x: left + ((t.at - plot.starts[0]) / plot.group) * plot.step })).filter((t) => t.x < clear).map((t) => <text key={t.at} className="tick" x={t.x} y={height - 5}>{t.year}</text>)}
          <text className="worth" x={width - right} y={height - 5} textAnchor="end">{caption}</text>
          <rect className="hit" x={left} y={0} width={room} height={height} />
        </svg>
      )}
      {tip}
    </div>
  );
}

type Lane = { name: string; values: number[]; /** Nobody could tell what these were. */ unknown?: boolean };
/** Several counts over the same weeks, each on its own floor. A row of lights is worth the same in all of them, so a taller lane is a larger count. */
export function Lanes({ first, lanes, weeks, complete, label, extra }: { first: string; lanes: Lane[]; weeks: number; complete: string; label: string; extra?: (index: number) => [string, string][] }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [over, setOver] = useState<number | null>(null);
  const length = lanes[0].values.length, open = weeksBetween(first, complete), beside = width > 620 * unit, left = whole((beside ? 128 : 4) * unit), room = width - left - 4 * unit;
  const plot = useMemo(() => {
    if (room <= 0 || height <= 100 * unit) return null;
    const cut = groups(length, weeks, room, 3.4 * unit), sums = lanes.map((l) => cut.starts.map((s) => sumOf(l.values, cut.from, s, cut.group))), tops = sums.map((s) => Math.max(...s, 1)), head = (beside ? 17 : 28) * unit, foot = 20 * unit;
    const tall = height - foot - head * lanes.length, light = 4.4 * unit, least = 4, all = tops.reduce((a, b) => a + b, 0);
    // With no room for the least of each lane, no worth would ever fit.
    if (tall < least * lanes.length * whole(light)) return null;
    // The least a row can be worth with every lane still fitting, and then the lights as large as they go.
    const size = board(all, 0, tall, light), rowsAt = (worth: number) => tops.map((n) => Math.max(least, Math.ceil(n / worth)));
    let worth = size.worth;
    while (rowsAt(worth).reduce((a, b) => a + b, 0) * whole(light) > tall) worth = next(worth);
    const rows = rowsAt(worth), pitch = whole(Math.min(light * 1.5, tall / rows.reduce((a, b) => a + b, 0))), step = room / cut.columns;
    let floor = 0;
    const panels = rows.map((n): Board => { floor += head + n * pitch; const base = whole(floor); return { ...size, worth, pitch, rows: n, base, y: (v) => base - (v / worth) * pitch, lit: (v) => (v > 0 ? Math.min(n, Math.max(1, Math.round(v / worth))) : 0) }; });
    return { ...cut, sums, goal: sums.flat(), tops, panels, step, ...column(step, panels[0]), xs: cut.starts.map((_, c) => whole(left + c * step)) };
  }, [lanes, length, weeks, room, height, unit, left, beside]);
  const now = useGlide(plot && plot.goal);
  const caption = plot ? `${plot.group > 1 ? `${plot.group} semanas por coluna, ` : ""}${worthOf(plot.panels[0], ["caso", "casos"])}` : "", clear = width - caption.length * 5.9 * unit - 30 * unit;
  return (
    <div ref={box} className="chart lanes">
      {plot && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={() => { hide(); setOver(null); }}
          onPointerMove={(e) => {
            const c = Math.floor((e.nativeEvent.offsetX - left) / plot.step);
            if (c < 0 || c >= plot.columns) { hide(); return setOver(null); }
            const start = Math.max(plot.from, plot.starts[c]), rows = lanes.map((l, n): [string, string] => [l.name, count(plot.sums[n][c])]);
            setOver(c);
            show(e, <><TipRows title={plot.group > 1 ? `${plot.group} semanas, ${longDate(addWeeks(first, start))}` : weekTitle(addWeeks(first, start))} rows={[...rows, ["Total", count(plot.sums.reduce((n, s) => n + s[c], 0))], ...(plot.group === 1 ? (extra?.(start) ?? []) : [])]} />{plot.starts[c] + plot.group - 1 > open && <p>Semana ainda incompleta</p>}</>);
          }}>
          {lanes.map((lane, n) => {
            const panel = plot.panels[n], mine = now?.slice(n * plot.columns, (n + 1) * plot.columns) ?? [], bar = (keep: (start: number) => boolean) => mine.flatMap((v, c) => (keep(plot.starts[c]) ? [{ x: plot.xs[c], from: 0, to: panel.lit(v) }] : []));
            const top = plot.sums[n].indexOf(plot.tops[n]), peak = plot.xs[Math.max(0, top)] + plot.wide / 2, last = lane.values.slice(open - 3, open + 1).reduce((a, b) => a + b, 0), above = panel.base - panel.rows * panel.pitch;
            return (
              <g key={lane.name}>
                <Lights panel={panel} xs={plot.xs} wide={plot.wide} across={plot.across} over={over} layers={[{ name: lane.unknown ? "old" : "lit", bars: bar((s) => s <= open) }, { name: "open", bars: bar((s) => s > open) }]} />
                <text className="lane" x={beside ? 10 * unit : left} y={beside ? panel.base - 14 * unit : above - 15 * unit}>{lane.name}</text>
                <text x={beside ? 10 * unit : left + lane.name.length * 8 * unit + 10 * unit} y={beside ? panel.base - 1 * unit : above - 15 * unit}>{count(last)} em 4 sem.</text>
                {top >= 0 && <text className="peak" x={Math.max(left + 12 * unit, Math.min(width - 14 * unit, peak))} y={panel.base - panel.lit(plot.tops[n]) * panel.pitch - 4 * unit} textAnchor="middle">{count(plot.tops[n])}</text>}
              </g>
            );
          })}
          {dates(first, plot.from, length, width).map((t) => ({ ...t, x: left + ((t.at - plot.starts[0]) / plot.group) * plot.step })).filter((t) => t.x < clear).map((t) => <text key={t.at} className="tick" x={t.x} y={height - 5}>{t.year}</text>)}
          <text className="worth" x={width - 4 * unit} y={height - 5} textAnchor="end">{caption}</text>
          <rect className="hit" x={left} y={0} width={room} height={height} />
        </svg>
      )}
      {tip}
    </div>
  );
}

/** The weekly counts of the state cut into seasons, or into years for what peaks in winter. */
function seasonsOf(outlook: Outlook, start: 1 | 10) {
  const { first, cases } = outlook.state, all = new Map<number, number[]>(), end = weeksBetween(first, outlook.lastComplete) + 1;
  cases.slice(0, end).forEach((value, i) => {
    const week = addWeeks(first, i), season = start === 10 ? seasonOf(week) : epiWeek(week).year;
    all.set(season, [...(all.get(season) ?? []), value]);
  });
  const now = Math.max(...all.keys()), total = (values: number[]) => values.reduce((a, b) => a + b, 0);
  // A first season cut short would look like a quiet one, and a year without cases says nothing.
  const shown = [...all].filter(([season, values]) => season >= now - 6 && (season === now || (values.length > 45 && total(values) > 0)));
  const largest = shown.reduce((a, b) => (total(b[1]) > total(a[1]) ? b : a), [0, []] as [number, number[]])[0];
  const color = (season: number) => (season === now ? C.white : season === largest ? "#565656" : season === now - 1 ? "#9a9a9a" : C.line);
  const name = (season: number) => (start === 10 ? `${season - 1}/${String(season).slice(2)}` : String(season));
  return { shown, now, largest, color, name };
}

const RAYS = 15;
/** The year as a clock, with January on top. Each week is a ray of lights: white for this season, and grey for what the one before had beyond it. */
export const YearClock = memo(function YearClock({ outlook, start, log, name: disease }: { outlook: Outlook; start: 1 | 10; log: boolean; name: string }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [week, setWeek] = useState<number | null>(null);
  const { shown, now, largest, color, name } = useMemo(() => seasonsOf(outlook, start), [outlook, start]);
  const side = Math.min(height, width * 0.6), middle = side / 2, outer = middle - 21 * unit, inner = outer * 0.3, shift = start === 10 ? 39 : 0, step = (outer - inner) / RAYS;
  const peak = Math.max(...shown.flatMap(([, v]) => v), 4), floor = peak > 9000 ? 10 : 1;
  const scale = log ? scaleLog([floor, peak], [1, RAYS]).clamp(true) : scaleSqrt([0, peak], [0, RAYS]);
  /** How many lights a count is worth. A single case still has one. */
  const lights = (v: number) => (v ? Math.max(1, Math.round(scale(Math.max(v, log ? floor : 0)))) : 0);
  const current = shown.find(([s]) => s === now)![1], before = shown.find(([s]) => s === now - 1)?.[1] ?? [], last = Math.min(51, current.length - 1);
  const sum = (v: number[], to = v.length) => v.slice(0, to).reduce((a, b) => a + b, 0), keys = [now, now - 1, largest].filter((s, i, list) => list.indexOf(s) === i && shown.some(([q]) => q === s)), most = Math.max(...keys.map((s) => sum(shown.find(([q]) => q === s)![1], last + 1)), 1);
  const ray = (from: number, to: number) => `M0 ${-(inner + from * step + step * 0.2)}V${-(inner + to * step)}`, dash = `${step * 0.7} ${step * 0.3}`;
  return (
    <div ref={box} className="chart clock">
      {side > 60 && (
        <>
          <svg width={side} height={side} role="img" aria-label={`${disease} por semana, ${start === 10 ? "temporada a temporada" : "ano a ano"}`} onPointerLeave={() => { hide(); setWeek(null); }}
            onPointerMove={(e) => {
              const dx = e.nativeEvent.offsetX - middle, dy = e.nativeEvent.offsetY - middle;
              if (Math.hypot(dx, dy) > middle || Math.hypot(dx, dy) < inner * 0.6) { hide(); return setWeek(null); }
              const i = (Math.round(((Math.atan2(dy, dx) + Math.PI / 2 + 2 * Math.PI) / (2 * Math.PI)) * 52) + 52 - shift) % 52, rows = shown.filter(([, v]) => v[i] !== undefined).map(([s, v]): [string, string, string] => [name(s), count(v[i]), color(s)]).reverse();
              setWeek(i); show(e, <TipRows title={`${i + 1}ª semana ${start === 10 ? "da temporada" : "do ano"}`} rows={rows} />);
            }}>
            {[0, 3, 6, 9].map((n) => { const a = (n / 12) * 2 * Math.PI - Math.PI / 2, r = outer + 10 * unit; return <text key={n} x={middle + r * Math.cos(a)} y={middle + r * Math.sin(a)} dy="0.34em" textAnchor="middle">{monthName(n)}</text>; })}
            <g transform={`translate(${middle} ${middle})`} strokeDasharray={dash}>
              {Array.from({ length: 52 }, (_, i) => {
                const mine = i <= last ? lights(current[i]) : 0, past = lights(before[i] ?? 0);
                return (
                  <g key={i} transform={`rotate(${(((i + shift) % 52) / 52) * 360})`} strokeWidth={2.1 * unit} className={week === i ? "ray over" : "ray"}>
                    <path d={ray(0, RAYS)} className="off" />{past > mine && <path d={ray(mine, past)} className="past" />}{mine > 0 && <path d={ray(0, mine)} className={i === last ? "now last" : "now"} />}
                  </g>
                );
              })}
            </g>
            {(() => { const { wide, d } = digits(String(last + 1)), size = 2.1 * unit; return <path className="digits" d={d} transform={`translate(${middle - (wide * size) / 2} ${middle - 3.5 * size}) scale(${size})`} />; })()}
          </svg>
          <div className="clock-key">
            <h3>{start === 10 ? "Da temporada até aqui" : "Do ano até aqui"}</h3>
            <ul>{keys.map((s) => { const v = shown.find(([q]) => q === s)![1], n = sum(v, last + 1); return <li key={s} style={{ color: color(s) }}><Num>{count(n)}</Num><span>{name(s)}{s === largest && ", a maior"}</span><i style={{ width: `${Math.max(1.5, (n / most) * 100)}%` }} /></li>; })}</ul>
          </div>
        </>
      )}
      {tip}
    </div>
  );
});

/** The viruses that were identified, and last the cases that nobody could name. */
export const virusLanes = (byVirus: Record<Virus, number[]>): Lane[] => (["influenza", "rsv", "covid", "other virus", "unspecified"] as Virus[]).map((v) => ({ name: VIRUS[v].name, values: byVirus[v], unknown: v === "unspecified" }));

/** What the forecast said, as a frame, and what happened, as a pixel. Inside the frame, the chance was right. */
export function Honesty({ bands }: { bands: { said: number; happened: number; examples: number }[] }) {
  const { show, hide, tip } = useTip();
  return (
    <div className="honesty" onPointerLeave={hide}>
      <ul>
        {bands.map(({ said, happened, examples }) => (
          <li key={said} onPointerMove={(e) => show(e, <TipRows title={`${count(examples)} previsões`} rows={[["Chance prevista, em média", `${Math.round(said * 100)}%`], ["Aconteceu", `${Math.round(happened * 100)}%`]]} />)}>
            <span>{Math.round(said * 100)}%</span>
            <div><i className="thread" style={{ left: `${Math.min(said, happened) * 100}%`, width: `${Math.abs(said - happened) * 100}%` }} /><i className="said" style={{ left: `${said * 100}%` }} /><i className="happened" style={{ left: `${happened * 100}%` }} /></div>
            <b>{Math.round(happened * 100)}%</b>
          </li>
        ))}
      </ul>
      <p className="honesty-key"><span><i className="said" />A previsão dizia</span><span><i className="happened" />Aconteceu</span></p>
      {tip}
    </div>
  );
}

const FIFTY = 50;
/** Of every fifty first outbreaks, how many had a warning, by how early it came. */
export function LeadDots({ lead }: { lead: { weeks: number; warned: number }[] }) {
  return (
    <ul className="lead">
      {lead.map((l) => {
        const lit = Math.round(l.warned * FIFTY), d = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `M${8 + ((from + i) % 25) * 16} ${8 + Math.floor((from + i) / 25) * 16}h0`).join("");
        return <li key={l.weeks}><div><Num>{`${Math.round(l.warned * 100)}%`}</Num><span>{l.weeks === 1 ? "1 semana antes" : `${l.weeks} semanas antes`}</span></div><svg viewBox="0 0 400 32" role="img" aria-label={`${lit} de cada ${FIFTY}`}><path d={d(lit, FIFTY)} className="off" /><path d={d(0, lit)} className="on" /></svg></li>;
      })}
    </ul>
  );
}

/** The last six years in months, one light each, so that the seasons line up. */
export function MonthGrid({ first, cases, lastComplete }: { first: string; cases: number[]; lastComplete: string }) {
  const { show, hide, tip } = useTip(), months = useMemo(() => monthsOf(first, cases, lastComplete), [first, cases, lastComplete]);
  const last = Number(months.at(-1)!.key.slice(0, 4)), years = Array.from({ length: 6 }, (_, i) => last - i), found = new Map(months.map((m) => [m.key, m])), recent = months.filter((m) => Number(m.key.slice(0, 4)) > last - 6), bands = heatBands(recent.map((m) => m.cases));
  return (
    <div className="month-grid" onPointerLeave={hide}>
      <span />{Array.from({ length: 12 }, (_, i) => <span key={i}>{monthName(i)[0]}</span>)}<span>Total</span>
      {years.map((y) => (
        <Fragment key={y}>
          <span>{y}</span>
          {Array.from({ length: 12 }, (_, i) => { const m = found.get(`${y}-${String(i + 1).padStart(2, "0")}`); return <i key={i} className={m && !m.whole ? "part" : ""} style={{ background: m ? band(bands, m.cases).color : undefined }} onPointerMove={(e) => { if (m) show(e, <TipRows title={`${monthName(i)} ${y}`} rows={[["Casos", count(m.cases)]]} />); }} />; })}
          <b>{count(recent.filter((m) => m.key.startsWith(String(y))).reduce((sum, m) => sum + m.cases, 0))}</b>
        </Fragment>
      ))}
      {tip}
    </div>
  );
}

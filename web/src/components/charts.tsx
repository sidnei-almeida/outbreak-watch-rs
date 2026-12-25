"use client";

import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { scaleLinear, scaleLog, scaleSqrt } from "d3-scale";
import { fit, shape, type Dot, unlit } from "@/lib/dots";
import { addWeeks, count, epiWeek, longDate, monthName, seasonOf, weeksBetween } from "@/lib/format";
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

type Stack = { name: string; color: string; values: number[] };

/** Numbers that travel to their new value instead of jumping there. A list of another length rises from the ground. */
function useGlide(goal: number[] | null): number[] | null {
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

/**
 * Weeks as columns of pixels, each one worth the same number of cases. `under` hangs below the line, away from the others.
 * The last four complete weeks are the bright ones, and those after `complete` are still filling up.
 */
export function Columns({ first, series, under, weeks, complete, label, extra, noun = ["caso", "casos"], stale }: {
  first: string; series: Stack[]; under?: Stack; weeks: number; complete?: string; label: string; extra?: (index: number) => [string, string][]; /** What a dot counts. */ noun?: [string, string]; /** The numbers are of the place before, and the new ones are on their way. */ stale?: boolean;
}) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [over, setOver] = useState<number | null>(null);
  const all = useMemo(() => (under ? [under, ...series] : series), [under, series]), length = series[0].values.length, from = Math.max(0, length - weeks), open = complete ? weeksBetween(first, complete) : length;
  const m = { left: 40 * unit, right: 4 * unit, top: 10 * unit, bottom: 21 * unit }, room = width - m.left - m.right;
  // Weeks too narrow for a dot are put together.
  const group = Math.max(1, Math.ceil((2.6 * unit * (length - from)) / Math.max(1, room))), columns = Math.ceil((length - from) / group), step = room / columns;
  const plot = useMemo(() => {
    if (room <= 0 || height <= 0) return null;
    const starts = Array.from({ length: columns }, (_, c) => length - (columns - c) * group), sum = (s: Stack, start: number) => { let n = 0; for (let i = Math.max(from, start); i < start + group; i++) n += s.values[i] ?? 0; return n; };
    const up = starts.map((i) => series.map((s) => sum(s, i))), down = starts.map((i) => (under ? sum(under, i) : 0)), total = (v: number[]) => v.reduce((x, y) => x + y, 0);
    const highest = Math.max(...up.map(total), 1), lowest = Math.max(...down, 0), tall = height - m.top - m.bottom - (under ? 10 * unit : 0);
    const size = fit(highest + lowest, step, tall, 2.6 * unit, 5 * unit), base = height - m.bottom - (under ? (lowest / (highest + lowest)) * tall + 10 * unit : 0);
    return { ...size, base, highest, lowest, starts, goal: [...up.flat(), ...down], off: under ? "" : unlit(size, highest, starts.map((_, c) => m.left + c * step + size.pitch / 2), base) };
  }, [series, under, room, height, step, columns, group, from, length, unit, m.top, m.bottom, m.left]);
  const glide = useGlide(plot && plot.goal), paths = useMemo(() => {
    if (!plot || !glide) return [];
    const size = plot, { base, starts } = plot, many = series.length, up = starts.map((_, c) => glide.slice(c * many, (c + 1) * many)), down = glide.slice(starts.length * many), total = (v: number[]) => v.reduce((x, y) => x + y, 0);
    const paths = new Map<string, Dot[]>();
    starts.forEach((start, c) => {
      const left = m.left + c * step + size.pitch / 2, put = (color: string, k: number, way: 1 | -1, part: number) => {
        const tone = start > open ? "open" : series.length === 1 && start + group - 1 <= open - 4 ? "old" : "new", key = `${color}|${tone}`;
        if (!paths.has(key)) paths.set(key, []);
        paths.get(key)!.push({ x: left + (k % size.across) * size.pitch, y: base - way * ((Math.floor(k / size.across) + 0.5) * size.rise + (way < 0 ? 8 * unit : 0)), part });
      };
      const cases = Math.min(plot.highest, total(up[c])), limits = up[c].map((_, n) => total(up[c].slice(0, n + 1)));
      for (let k = 0; k * size.worth < cases; k++) { const middle = Math.min(cases, (k + 0.5) * size.worth), n = Math.max(0, limits.findIndex((l) => l >= middle)); put(series[n].color, k, 1, Math.min(1, cases / size.worth - k)); }
      for (let k = 0; k * size.worth < down[c]; k++) put(under!.color, k, -1, Math.min(1, down[c] / size.worth - k));
    });
    return [...paths].map(([key, dots]) => { const [color, tone] = key.split("|"); return { key, color, tone, parts: shape(dots) }; });
  }, [plot, glide, series, under, step, group, open, unit, m.left]);
  const ticks = length - from <= 60
    ? Array.from({ length: length - from }, (_, i) => from + i).filter((i) => i > from && addWeeks(first, i).slice(5, 7) !== addWeeks(first, i - 1).slice(5, 7))
        .map((i) => ({ at: i, year: monthName(Number(addWeeks(first, i).slice(5, 7)) - 1) })).filter((_, i) => i % (width < 420 ? 2 : 1) === 0)
    : yearTicks(first, from, length, width / 60);
  const caption = plot ? `${group > 1 ? `${group} semanas por coluna, ` : ""}1 ponto = ${count(plot.worth)} ${noun[plot.worth === 1 ? 0 : 1]}` : "", clear = width - m.right - caption.length * 5.9 * unit - 26 * unit;
  const x = (i: number) => m.left + ((i - (length - columns * group)) / group) * step, high = (n: number) => plot!.base - (n / plot!.worth / plot!.across) * plot!.rise;
  return (
    <div ref={box} className={`chart dotted ${stale ? "stale" : ""}`}>
      {plot && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={() => { hide(); setOver(null); }}
          onPointerMove={(e) => {
            const c = Math.floor((e.nativeEvent.offsetX - m.left) / step);
            if (c < 0 || c >= columns) { hide(); return setOver(null); }
            const start = Math.max(from, plot.starts[c]), last = plot.starts[c] + group - 1, of = (s: Stack) => { let n = 0; for (let i = start; i <= last; i++) n += s.values[i]; return n; };
            const rows: [string, string, string?][] = all.map((s) => [s.name, count(of(s)), s.color]);
            if (all.length > 1) rows.push(["Total", count(all.reduce((n, s) => n + of(s), 0))]);
            setOver(c);
            show(e, <><TipRows title={group > 1 ? `${group} semanas, ${longDate(addWeeks(first, start))}` : weekTitle(addWeeks(first, start))} rows={[...rows.reverse(), ...(group === 1 ? (extra?.(start) ?? []) : [])]} />{last > open && <p>Semana ainda incompleta</p>}</>);
          }}>
          {scaleLinear([0, plot.highest], [0, 1]).ticks(under ? 3 : 4).filter((t) => t > 0 && Number.isInteger(t)).map((t) => <g key={t} className="grid"><line x1={m.left} x2={width - m.right} y1={high(t)} y2={high(t)} /><text x={m.left - 8 * unit} y={high(t)} dy="0.32em" textAnchor="end">{count(t)}</text></g>)}
          {under && scaleLinear([0, plot.lowest], [0, 1]).ticks(2).filter((t) => t > 0 && Number.isInteger(t)).map((t) => { const y = plot.base + 8 * unit + (t / plot.worth / plot.across) * plot.rise; return <g key={-t} className="grid"><line x1={m.left} x2={width - m.right} y1={y} y2={y} /><text x={m.left - 8 * unit} y={y} dy="0.32em" textAnchor="end">{count(t)}</text></g>; })}
          <line className="ground" x1={m.left} x2={width - m.right} y1={plot.base + (under ? 4 * unit : 1)} y2={plot.base + (under ? 4 * unit : 1)} />
          {over !== null && <rect className="column" x={m.left + over * step - 1} width={Math.max(3, step)} y={m.top - 6} height={height - m.top - m.bottom + 6} />}
          {plot.off && <path className="unlit" d={plot.off} strokeWidth={plot.pitch * 0.8} />}
          <g className="columns">{paths.map((p) => <g key={p.key} className={p.tone} stroke={p.color}>{p.parts.map((q) => <path key={q.width} d={q.d} strokeWidth={q.width * plot.pitch * 0.8} />)}</g>)}</g>
          {ticks.filter((t) => x(t.at) < clear).map((t) => <text key={t.at} className="tick" x={x(t.at)} y={height - 5}>{t.year}</text>)}
          <text className="worth" x={width - m.right} y={height - 5} textAnchor="end">{caption}</text>
          <rect className="hit" x={m.left} y={0} width={room} height={height} />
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

const RAYS = 22;
/** The year as a clock, with January on top. Each week is a ray of lights: white for this season, over the grey of the largest one, and a notch where the last one was. */
export const YearClock = memo(function YearClock({ outlook, start, log, name: disease }: { outlook: Outlook; start: 1 | 10; log: boolean; name: string }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [week, setWeek] = useState<number | null>(null);
  const { shown, now, largest, color, name } = useMemo(() => seasonsOf(outlook, start), [outlook, start]);
  const side = Math.min(height, width * 0.6), middle = side / 2, outer = middle - 21 * unit, inner = outer * 0.3, shift = start === 10 ? 39 : 0, step = (outer - inner) / RAYS;
  const peak = Math.max(...shown.flatMap(([, v]) => v), 4), floor = peak > 9000 ? 10 : 1;
  const scale = log ? scaleLog([floor, peak], [1, RAYS]).clamp(true) : scaleSqrt([0, peak], [0, RAYS]);
  /** How many lights a count is worth. A single case still has one. */
  const lights = (v: number) => (v ? Math.max(1, Math.round(scale(Math.max(v, log ? floor : 0)))) : 0);
  const current = shown.find(([s]) => s === now)![1], top = shown.find(([s]) => s === largest)?.[1] ?? [], before = shown.find(([s]) => s === now - 1)?.[1] ?? [], last = Math.min(51, current.length - 1);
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
                const mine = i <= last ? lights(current[i]) : 0, most = lights(top[i] ?? 0), past = lights(before[i] ?? 0);
                return (
                  <g key={i} transform={`rotate(${(((i + shift) % 52) / 52) * 360})`} strokeWidth={2.1 * unit} className={week === i ? "ray over" : "ray"}>
                    <path d={ray(0, RAYS)} className="off" />{largest !== now && most > mine && <path d={ray(mine, most)} className="top" />}{mine > 0 && <path d={ray(0, mine)} className={i === last ? "now last" : "now"} />}{past > mine && <path d={ray(past - 1, past)} className="past" />}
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

const stackOf = (virus: Virus, byVirus: Record<Virus, number[]>): Stack => ({ ...VIRUS[virus], values: byVirus[virus] });
/** The viruses that were identified, and apart from them the cases that nobody could name. */
export const virusStacks = (byVirus: Record<Virus, number[]>) => ({ series: (["covid", "influenza", "rsv", "other virus"] as Virus[]).map((v) => stackOf(v, byVirus)), under: stackOf("unspecified", byVirus) });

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

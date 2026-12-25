"use client";

import { scaleLinear, scaleLog } from "d3-scale";
import { line } from "d3-shape";
import { addWeeks, count, epiWeek, longDate, monthName, seasonOf, weeksBetween } from "@/lib/format";
import { REASONS, VIRUS } from "@/lib/scales";
import type { Outlook, Reasons, Virus } from "@/lib/types";
import { TipRows, useSize, useTip } from "./ui";
import { useMemo } from "react";

const weekTitle = (sunday: string) => `Semana ${epiWeek(sunday).week}, ${longDate(sunday)}`;

/** A tiny run of weeks. The last one is still filling up, so it is fainter. */
export function Spark({ values, width = 78, height = 18 }: { values: number[]; width?: number; height?: number }) {
  const top = Math.max(...values, 1), step = width / values.length;
  return (
    <svg className="spark" width={width} height={height} aria-hidden>
      {values.map((v, i) => {
        const h = v ? Math.max(1.5, (v / top) * height) : 0;
        return <rect key={i} x={i * step} y={height - h} width={Math.max(1, step - 1)} height={h} opacity={i === values.length - 1 ? 0.45 : 1} />;
      })}
    </svg>
  );
}

/** What pushed the chance up or down, from the strongest to the weakest. */
export function ReasonBars({ reasons }: { reasons: Reasons }) {
  const rows = (Object.keys(REASONS) as (keyof Reasons)[]).map((key) => ({ key, value: reasons[key] })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const most = Math.max(...rows.map((r) => Math.abs(r.value)), 2);
  return (
    <ul className="reasons">
      {rows.map(({ key, value }) => (
        <li key={key}>
          <span>{REASONS[key]}</span>
          <div className="track"><i className={value > 0 ? "up" : "down"} style={{ width: `${(Math.abs(value) / most) * 50}%` }} /></div>
          <em>{Math.abs(value) < 0.3 ? "neutro" : value > 0 ? (value > 1.5 ? "sobe muito" : "sobe") : value < -1.5 ? "desce muito" : "desce"}</em>
        </li>
      ))}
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

/** Weekly columns, one or several per week on top of each other. Weeks after `complete` are still filling up. */
export function Columns({ first, series, weeks, complete, label, extra }: {
  first: string; series: Stack[]; weeks: number; complete?: string; label: string; extra?: (index: number) => [string, string][];
}) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip();
  const length = series[0].values.length, from = Math.max(0, length - weeks);
  const m = { left: 44 * unit, right: 6 * unit, top: 8, bottom: 20 * unit };
  const totals = Array.from({ length }, (_, i) => series.reduce((a, s) => a + s.values[i], 0));
  const y = scaleLinear([0, Math.max(...totals.slice(from), 4)], [height - m.bottom, m.top]).nice(4);
  const step = (width - m.left - m.right) / (length - from), gap = step > 5 ? 2 : step > 2.5 ? 1 : 0;
  const open = complete ? weeksBetween(first, complete) : length;
  const short = length - from <= 60;
  const ticks = short
    ? Array.from({ length: length - from }, (_, i) => from + i).filter((i) => i > from && addWeeks(first, i).slice(5, 7) !== addWeeks(first, i - 1).slice(5, 7))
        .map((i) => ({ at: i, year: monthName(Number(addWeeks(first, i).slice(5, 7)) - 1) })).filter((_, i) => i % (width < 420 ? 2 : 1) === 0)
    : yearTicks(first, from, length, width / 60);
  return (
    <div ref={box} className="chart">
      {width > 0 && height > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={hide}
          onPointerMove={(e) => {
            const i = from + Math.floor((e.nativeEvent.offsetX - m.left) / step);
            if (i < from || i >= length) return hide();
            const rows: [string, string, string?][] = series.map((s) => [s.name, count(s.values[i]), s.color]);
            if (series.length > 1) rows.push(["Total", count(totals[i])]);
            show(e, <><TipRows title={weekTitle(addWeeks(first, i))} rows={[...rows, ...(extra?.(i) ?? [])]} />{i > open && <p>Semana ainda incompleta</p>}</>);
          }}>
          {y.ticks(4).map((t) => <g key={t} className="grid"><line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} /><text x={m.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{count(t)}</text></g>)}
          {ticks.map((t) => <text key={t.at} className="tick" x={m.left + (t.at - from) * step} y={height - 5}>{t.year}</text>)}
          {Array.from({ length: length - from }, (_, k) => {
            const i = from + k;
            const below = series.map((_, n) => series.slice(0, n).reduce((a, s) => a + s.values[i], 0));
            return (
              <g key={i} opacity={i > open ? 0.45 : 1}>
                {series.map((s, n) => s.values[i] > 0 && (
                  <rect key={s.name} x={m.left + k * step} width={Math.max(0.8, Math.min(24, step - gap))} fill={s.color}
                    y={y(below[n] + s.values[i])} height={Math.max(0.5, y(below[n]) - y(below[n] + s.values[i]) - (n && step > 5 ? 1 : 0))} />
                ))}
              </g>
            );
          })}
          <rect className="hit" x={m.left} y={0} width={width - m.left - m.right} height={height} />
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
  const color = (season: number) => (season === now ? "#a3d0ef" : season === largest ? "#d9634f" : season === now - 1 ? "#b98c2f" : "#3f4b55");
  const name = (season: number) => (start === 10 ? `${season - 1}/${String(season).slice(2)}` : String(season));
  return { shown, now, largest, color, name };
}

export function seasonLegend(outlook: Outlook, start: 1 | 10) {
  const { shown, now, largest, color, name } = seasonsOf(outlook, start), has = (s: number) => shown.some(([season]) => season === s);
  return [
    { color: color(now), text: largest === now ? `${name(now)}, a maior` : name(now), line: true }, ...(largest && largest !== now ? [{ color: color(largest), text: `${name(largest)}, a maior`, line: true }] : []),
    ...(has(now - 1) && largest !== now - 1 ? [{ color: color(now - 1), text: name(now - 1), line: true }] : []), ...(shown.length > 3 ? [{ color: "#56616b", text: "Outras", line: true }] : []),
  ];
}

/** This season against the ones before. On a logarithmic scale where one epidemic would flatten all the others. */
export function Seasons({ outlook, start, log, name }: { outlook: Outlook; start: 1 | 10; log: boolean; name: string }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip();
  const m = { left: 48 * unit, right: 10 * unit, top: 8, bottom: 20 * unit };
  const { shown, now, largest, color, name: nameOf } = useMemo(() => seasonsOf(outlook, start), [outlook, start]);
  const peak = Math.max(...shown.flatMap(([, v]) => v), 4), floor = peak > 9000 ? 10 : 1;
  const x = scaleLinear([0, 51], [m.left, width - m.right]);
  const y = log ? scaleLog([floor, peak * 1.2], [height - m.bottom, m.top]).clamp(true) : scaleLinear([0, peak], [height - m.bottom, m.top]).nice(4);
  const ticks = log ? [1, 10, 100, 1000, 10000].filter((t) => t >= floor && t <= peak * 1.2) : y.ticks(4).filter(Number.isInteger);
  const draw = line<number>((_, i) => x(Math.min(i, 51)), (v) => y(log ? Math.max(v, floor) : v));
  const current = shown.find(([s]) => s === now)![1], first = start - 1;
  return (
    <div ref={box} className="chart">
      {width > 0 && height > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${name} por semana, ${start === 10 ? "temporada a temporada" : "ano a ano"}`} onPointerLeave={hide}
          onPointerMove={(e) => {
            const i = Math.round(x.invert(e.nativeEvent.offsetX));
            if (i < 0 || i > 51) return hide();
            const rows = shown.filter(([, v]) => v[i] !== undefined).map(([s, v]): [string, string, string] => [nameOf(s), count(v[i]), color(s)]).reverse();
            show(e, <TipRows title={`${i + 1}ª semana ${start === 10 ? "da temporada" : "do ano"}`} rows={rows} />);
          }}>
          {ticks.map((t) => <g key={t} className="grid"><line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} /><text x={m.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{count(t)}</text></g>)}
          {[0, 2, 4, 6, 8, 10].map((k) => <text key={k} className="tick" x={x(k * 4.35)} y={height - 5}>{monthName((first + k) % 12)}</text>)}
          {[...shown].filter(([s]) => s !== now).sort(([a], [b]) => Number(a === largest || a === now - 1) - Number(b === largest || b === now - 1))
            .map(([s, v]) => <path key={s} d={draw(v)!} fill="none" stroke={color(s)} strokeWidth={s === largest || s === now - 1 ? 1.75 : 1.25} strokeLinejoin="round" />)}
          {current.length > 1 && <path d={draw(current)!} fill="none" stroke={color(now)} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />}
          <circle className="ring" cx={x(Math.min(51, current.length - 1))} cy={y(log ? Math.max(floor, current.at(-1)!) : current.at(-1)!)} r={4.5} fill={color(now)} />
        </svg>
      )}
      {tip}
    </div>
  );
}

/** The forecast beside two simple rules, in the same test. */
export function ScoreBars({ model, calendar, current }: { model: number; calendar: number; current: number }) {
  return (
    <ul className="lead scores">
      {([["Esta previsão", model], ["Só a época do ano", calendar], ["Só os casos atuais", current]] as const).map(([name, value], i) => (
        <li key={name}><span>{name}</span><div><i className={i ? "plain" : ""} style={{ width: `${value * 100}%` }} /></div><b>{value.toFixed(2).replace(".", ",")}</b></li>
      ))}
    </ul>
  );
}

export function virusStacks(byVirus: Record<Virus, number[]>): Stack[] {
  return (["unspecified", "covid", "influenza", "rsv", "other virus"] as Virus[]).map((virus) => ({ ...VIRUS[virus], values: byVirus[virus] }));
}

/** What the model said against what happened. On the diagonal, a chance of 30% comes true 30% of the time. */
export function Honesty({ bands }: { bands: { said: number; happened: number; examples: number }[] }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip();
  const m = { left: 44 * unit, right: 20 * unit, top: 10, bottom: 36 * unit };
  const x = scaleLinear([0, 1], [m.left, width - m.right]), y = scaleLinear([0, 1], [height - m.bottom, m.top]);
  return (
    <div ref={box} className="chart">
      {width > 0 && height > 0 && (
        <svg width={width} height={height} role="img" aria-label="Chance prevista contra frequência real de surtos" onPointerLeave={hide}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t} className="grid"><line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} /><text x={m.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{t * 100}%</text><text x={x(t)} y={height - 18} textAnchor="middle">{t * 100}%</text></g>)}
          <line className="reference" x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} />
          <path d={line<(typeof bands)[number]>((b) => x(b.said), (b) => y(b.happened))(bands)!} fill="none" stroke="#5b9fd0" strokeWidth={2} />
          {bands.map((b) => (
            <g key={b.said} onPointerMove={(e) => show(e, <TipRows title={`O modelo dizia ${Math.round(b.said * 100)}%`} rows={[["Aconteceu", `${Math.round(b.happened * 100)}%`], ["Previsões", count(b.examples)]]} />)}>
              <circle className="hit" cx={x(b.said)} cy={y(b.happened)} r={13} /><circle className="ring" cx={x(b.said)} cy={y(b.happened)} r={4.5} fill="#5b9fd0" />
            </g>
          ))}
          <text className="axis" x={(m.left + width - m.right) / 2} y={height - 3} textAnchor="middle">Chance prevista</text>
        </svg>
      )}
      {tip}
    </div>
  );
}

/** The share of first outbreaks that had a warning, by how early it came. */
export function LeadBars({ lead }: { lead: { weeks: number; warned: number }[] }) {
  return (
    <ul className="lead">
      {lead.map((l) => (
        <li key={l.weeks}><span>{l.weeks === 1 ? "1 semana" : `${l.weeks} semanas`}</span><div><i style={{ width: `${l.warned * 100}%` }} /></div><b>{Math.round(l.warned * 100)}%</b></li>
      ))}
    </ul>
  );
}

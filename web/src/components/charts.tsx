"use client";

import { scaleLinear, scaleLog } from "d3-scale";
import { line } from "d3-shape";
import { addWeeks, count, epiWeek, longDate, monthName, seasonOf, weeksBetween } from "@/lib/format";
import { REASONS, VIRUS } from "@/lib/scales";
import type { Reasons, Snapshot, Virus } from "@/lib/types";
import { TipRows, useSize, useTip } from "./ui";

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

/** This season against the ones before, all starting in October. The scale is logarithmic because 2024 would flatten all the others. */
export function Seasons({ dengue }: { dengue: Snapshot["dengue"] }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip();
  const m = { left: 48 * unit, right: 10 * unit, top: 8, bottom: 20 * unit };
  const seasons = new Map<number, number[]>();
  dengue.notified.forEach((value, i) => {
    const season = seasonOf(addWeeks(dengue.first, i));
    seasons.set(season, [...(seasons.get(season) ?? []), value]);
  });
  const now = Math.max(...seasons.keys());
  const shown = [...seasons].filter(([season]) => season >= now - 6 && season > 2015);
  const x = scaleLinear([0, 51], [m.left, width - m.right]);
  const y = scaleLog([10, 40000], [height - m.bottom, m.top]).clamp(true);
  const draw = line<number>((_, i) => x(i), (v) => y(Math.max(v, 10)));
  const color = (season: number) => (season === now ? "#a3d0ef" : season === 2024 ? "#d9634f" : season === 2025 ? "#b98c2f" : "#3f4b55");
  const current = seasons.get(now)!;
  return (
    <div ref={box} className="chart">
      {width > 0 && height > 0 && (
        <svg width={width} height={height} role="img" aria-label="Notificações de dengue por semana, temporada a temporada" onPointerLeave={hide}
          onPointerMove={(e) => {
            const i = Math.round(x.invert(e.nativeEvent.offsetX));
            if (i < 0 || i > 51) return hide();
            const rows = shown.filter(([, v]) => v[i] !== undefined).map(([s, v]): [string, string, string] => [`${s - 1}/${String(s).slice(2)}`, count(v[i]), color(s)]).reverse();
            show(e, <TipRows title={`${i + 1}ª semana da temporada`} rows={rows} />);
          }}>
          {[10, 100, 1000, 10000].map((t) => <g key={t} className="grid"><line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} /><text x={m.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{count(t)}</text></g>)}
          {[9, 11, 1, 3, 5, 7].map((month, i) => <text key={month} className="tick" x={x(i * 8.7)} y={height - 5}>{monthName(month)}</text>)}
          {shown.filter(([s]) => s !== now).map(([s, v]) => <path key={s} d={draw(v)!} fill="none" stroke={color(s)} strokeWidth={s >= 2024 ? 1.75 : 1.25} strokeLinejoin="round" />)}
          {/* The last week is still filling up, so the line stops before it instead of showing a fall. */}
          <path d={draw(current.slice(0, -1))!} fill="none" stroke={color(now)} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          {current.length > 1 && <circle className="ring" cx={x(current.length - 2)} cy={y(Math.max(10, current.at(-2)!))} r={4.5} fill={color(now)} />}
        </svg>
      )}
      {tip}
    </div>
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

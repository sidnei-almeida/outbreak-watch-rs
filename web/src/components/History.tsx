"use client";

import { useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import { fit, shape, type Dot } from "@/lib/dots";
import { addDays, change, count, monthName, shortDate } from "@/lib/format";
import { LEAST, monthsOf, turnsOf, usualFor, type Month } from "@/lib/months";
import { C } from "@/lib/palette";
import { band, DISEASE, heatBands, MOVE } from "@/lib/scales";
import { placesOf, type AllScores, type Place } from "@/lib/situation";
import type { Level, Snapshot } from "@/lib/types";
import { useWeekly } from "@/lib/useWeekly";
import { Move, Ruler } from "./brand";
import type { Focus } from "./Dashboard";
import { titleOf } from "./Detail";
import { Macros } from "./Macros";
import { growth } from "./Ranking";
import { Table, type Column } from "./Table";
import { Panel, Segmented, TipRows, usePopover, useSize, useTip } from "./ui";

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

/** Every month since the first record: how much, when it rose, when it fell, and what is usual for the time of the year. */
export function History({ data, scores, focus, onFocus }: { data: Snapshot; scores: AllScores; focus: Focus; onFocus: (change: Partial<Focus>) => void }) {
  const { disease, level } = focus, rare = disease === "mpox", about = DISEASE[disease], outlook = data.diseases[disease];
  const places = useMemo(() => placesOf(data, disease, level, scores), [data, disease, level, scores]);
  const place = rare ? undefined : places.find((p) => p.id === focus.place), weekly = useWeekly(disease, level, place?.id ?? null), course = place ? weekly.course : outlook.state;
  const months = useMemo(() => (course ? monthsOf(course.first, course.cases, outlook.lastComplete) : []), [course, outlook]);
  // Every place starts in the year of the first case in the state, so that a quiet place shows its zeros.
  const firstYear = useMemo(() => yearOf(addDays(outlook.state.first, 7 * Math.max(0, outlook.state.cases.findIndex((n) => n > 0)) + 6)), [outlook]);
  const usual = useMemo<Usual>(() => new Map(months.map((m) => [m.key, usualFor(months, m.key, about.usual)])), [months, about]);
  const name = place ? titleOf(place, disease, level) : "Rio Grande do Sul";
  const [mode, setMode] = useState<"cases" | "moved">("cases"), [range, setRange] = useState<"36" | "9999">("36");
  const { open, setOpen, box } = usePopover<HTMLDivElement>();
  return (
    <div className="history">
      <div className="facts-row">
        <div className="picker" ref={box}>
          <span>Local</span>
          {rare ? <b>{name}</b> : <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}><b>{name}</b><svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m1.500 1.500 4.500 4.500 4.500-4.500" /></svg></button>}
          <p>{place ? place.within : `${about.counts} de todo o estado`}</p>
          {open && (
            <div className="sheet" role="dialog" aria-label="Escolher o local">
              <div className="sheet-top"><Segmented label="Nível" value={level} options={[["region", "Regiões"], ["municipality", "Municípios"]]} onChange={(l: Level) => onFocus({ level: l, place: null })} /></div>
              <button type="button" className="whole" aria-pressed={!place} onClick={() => { onFocus({ place: null }); setOpen(false); }}><span>Rio Grande do Sul</span><span>{count(outlook.tally[2])}</span></button>
              <Table key={`${disease}${level}`} rows={places} columns={COLUMNS} first="total" selected={place?.id ?? null} onSelect={(id) => { onFocus({ place: id }); setOpen(false); }} search="Buscar" />
            </div>
          )}
        </div>
        {months.length > 0 && <Now months={months} usual={usual} since={about.usual} until={shortDate(addDays(outlook.lastComplete, 6))} />}
      </div>
      {months.length ? <>
        <Panel title={`${about.name} mês a mês`} className="bars" note={<>Os pontos <i className="up">acesos</i> passaram do comum para o mês. Embaixo, cada <i className="up">subida</i> e cada <i className="down">descida</i></>} tools={<Segmented label="Período" value={range} options={[["36", "3 anos"], ["9999", "Tudo"]]} onChange={setRange} />}>
          <MonthBars months={months} usual={usual} last={Number(range)} label={`${about.name} por mês, ${name}`} />
        </Panel>
        <Panel title="Todos os anos" className="grid-panel" note={mode === "cases" ? about.counts : "Contra o mês anterior"}
          tools={<Segmented label="Medida" value={mode} options={[["cases", "Casos"], ["moved", "Subidas e descidas"]]} onChange={setMode} />}>
          <Calendar months={months} usual={usual} mode={mode} firstYear={firstYear} />
        </Panel>
        <Panel title="Subidas e descidas" className="turns-panel" note="Da mais nova para a mais antiga"><Turns months={months} /></Panel>
        {rare && <Panel title="Macrorregiões por ano" className="years-panel"><Macros plain places={places} year={yearOf(outlook.lastComplete)} /></Panel>}
      </> : <p className="notice">{weekly.failed ? "Não consegui carregar o histórico. Escolha o local de novo." : "Carregando histórico"}</p>}
    </div>
  );
}

/** What is common for each month, by its key. */
type Usual = Map<string, number | null>;

function Now({ months, usual: all, since = 0, until }: { months: Month[]; usual: Usual; since?: number; until: string }) {
  const whole = months.filter((m) => m.whole), last = whole.at(-1)!, before = whole.at(-2), same = whole.find((m) => m.key === `${yearOf(last.key) - 1}${last.key.slice(4)}`);
  const year = yearOf(last.key), from = Math.max(since, year - 5, yearOf(months[0].key)), usual = all.get(last.key) ?? null, turn = turnsOf(months).at(-1), open = months.at(-1)!;
  return (
    <dl className="facts">
      <div><dt>Último mês completo</dt><dd>{count(last.cases)}</dd><p>{capital(LONG[monthOf(last.key)])}{!open.whole && `, e mais ${count(open.cases)} até ${until}`}</p></div>
      {before && <div><dt>Contra o mês anterior</dt><dd><Move now={last.cases} before={before.cases} /></dd><p>Eram {count(before.cases)} em {long(before.key)}</p></div>}
      {same && <div><dt>Contra um ano antes</dt><dd><Move now={last.cases} before={same.cases} /></dd><p>Eram {count(same.cases)} em {long(same.key)}</p></div>}
      <div><dt>Comum para {LONG[monthOf(last.key)]}</dt><dd>{usual === null ? "–" : count(usual)}</dd><p>{usual === null ? "Menos de 3 anos para comparar" : `Mediana de ${from} a ${year - 1}. Agora ${last.cases > usual * 1.25 ? "acima" : last.cases < usual * 0.8 ? "abaixo" : "perto"}`}</p></div>
      <div><dt>Movimento</dt><dd className={turn?.open ? (turn.up ? "up" : "down") : ""}>{!turn?.open ? "Estável" : turn.early ? (turn.up ? "Voltando a subir" : "Começando a cair") : turn.up ? "Subindo" : "Descendo"}</dd><p>{turn ? turn.open ? `Desde ${long(turn.from.key)}, de ${count(turn.from.cases)} para ${count(turn.to.cases)}` : `Sem mudança clara desde ${long(turn.to.key)}` : "Sem subida nem descida clara"}</p></div>
    </dl>
  );
}

function MonthBars({ months, usual, last, label }: { months: Month[]; usual: Usual; last: number; label: string }) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>();
  const { show, hide, tip } = useTip(), [over, setOver] = useState<number | null>(null);
  const shown = useMemo(() => months.slice(-last), [months, last]);
  const ribbon = 24 * unit, m = { left: 52 * unit, right: 4 * unit, top: 20 * unit, bottom: 24 * unit + ribbon }, room = width - m.left - m.right, step = room / shown.length, ground = height - m.bottom;
  const most = Math.max(...shown.map((s) => Math.max(s.cases, usual.get(s.key) ?? 0)), 4);
  // Each dot is worth the same number of cases. The ones past what is usual for the month are lit.
  const plot = useMemo(() => {
    if (room <= 0 || ground <= m.top) return null;
    const size = fit(most, step, ground - m.top, 3.9 * unit, 14 * unit), groups: Record<string, Dot[]> = { common: [], over: [], "common open": [], "over open": [] };
    shown.forEach((s, c) => {
      const normal = usual.get(s.key), wide = size.across * size.pitch, left = m.left + c * step + (step - wide) / 2 + size.pitch / 2;
      for (let k = 0; k * size.worth < s.cases; k++) {
        const over = normal !== null && normal !== undefined && s.cases >= 5 && (k + 0.5) * size.worth > normal && s.cases > normal;
        groups[`${over ? "over" : "common"}${s.whole ? "" : " open"}`].push({ x: left + (k % size.across) * size.pitch, y: ground - (Math.floor(k / size.across) + 0.5) * size.rise, part: Math.min(1, s.cases / size.worth - k) });
      }
    });
    return { ...size, groups: Object.entries(groups).map(([name, dots]) => ({ name, parts: shape(dots) })) };
  }, [shown, usual, most, step, room, ground, unit, m.left, m.top]);
  const y = (n: number) => ground - (n / plot!.worth / plot!.across) * plot!.rise;
  const turns = useMemo(() => turnsOf(months), [months]), place = new Map(shown.map((s, i) => [s.key, i])), centre = (key: string) => m.left + (place.get(key)! + 0.5) * step;
  // The end of every rise gets its number, when there is room for it.
  const tops = turns.filter((t) => t.up && place.has(t.to.key)).map((t) => t.to).sort((a, b) => b.cases - a.cases).filter((t, i, all) => all.slice(0, i).every((other) => Math.abs(centre(other.key) - centre(t.key)) > 64 * unit)), low = height - 25 * unit, high = low - ribbon + 9 * unit;
  // What is usual, as one line of steps through the months that have it.
  const steps = plot ? shown.map((s, i) => { const n = usual.get(s.key), x = m.left + i * step; return n === null || n === undefined ? "" : `${i && usual.get(shown[i - 1].key) !== null && usual.get(shown[i - 1].key) !== undefined ? "L" : "M"}${x.toFixed(1)} ${y(n).toFixed(1)}h${step.toFixed(1)}`; }).join("") : "";
  return (
    <div ref={box} className="chart dotted">
      {plot && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerLeave={() => { hide(); setOver(null); }}
          onPointerMove={(e) => {
            const i = Math.floor((e.nativeEvent.offsetX - m.left) / step), s = shown[i];
            if (!s) { hide(); return setOver(null); }
            setOver(i); show(e, <MonthTip month={s} months={months} usual={usual} />);
          }}>
          {scaleLinear([0, most], [0, 1]).ticks(3).filter((t) => t > 0 && Number.isInteger(t)).map((t) => <g key={t} className="grid"><line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} /><text x={m.left - 8 * unit} y={y(t)} dy="0.32em" textAnchor="end">{count(t)}</text></g>)}
          <line className="ground" x1={m.left} x2={width - m.right} y1={ground + 1} y2={ground + 1} />
          {over !== null && over < shown.length && <rect className="column" x={m.left + over * step} width={step} y={m.top - 10 * unit} height={height - m.top - 10 * unit} rx={3} />}
          <g className="reveal" key={`${label}${last}`}>{plot.groups.map((g) => <g key={g.name} className={g.name}>{g.parts.map((p) => <path key={p.width} d={p.d} strokeWidth={p.width * plot.pitch * 0.82} />)}</g>)}</g>
          <path className="usual" d={steps} />
          {tops.map((t) => <text key={t.key} className="peak" x={Math.max(m.left + 14 * unit, Math.min(width - 24 * unit, centre(t.key)))} y={y(t.cases) - 7 * unit} textAnchor="middle">{count(t.cases)}</text>)}
          {turns.filter((t) => place.has(t.to.key) && t.to.key !== shown[0].key).map((t) => {
            const from = place.has(t.from.key) ? centre(t.from.key) : m.left, to = centre(t.to.key), a = t.up ? low : high, b = t.up ? high : low, bend = (to - from) / 2;
            return <path key={t.from.key} className={`turn ${t.up ? "up" : "down"}`} d={`M${from} ${a}C${from + bend} ${a} ${to - bend} ${b} ${to} ${b}`} strokeDasharray={t.early ? "1 6" : undefined} />;
          })}
          {shown.map((s, i) => s.key.endsWith("-01") && m.left + i * step < width - 150 * unit && <text key={s.key} className="tick" x={m.left + i * step} y={height - 5}>{yearOf(s.key)}</text>)}
          <text className="worth" x={width - m.right} y={height - 5} textAnchor="end">1 ponto = {plot.worth === 1 ? "1 caso" : `${count(plot.worth)} casos`}</text>
          <rect className="hit" x={m.left} y={0} width={Math.max(0, room)} height={height} />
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
      <div className="scroll">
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
      </div>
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
  return (
    <>
      <ul className="turns scroll">
        {turns.map((t) => {
          const times = t.up ? (t.from.cases ? t.to.cases / t.from.cases : null) : t.to.cases ? t.from.cases / t.to.cases : null;
          return (
            <li key={t.from.key}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d={t.up ? "M7 2 12.500 11h-11z" : "M7 12 1.500 3h11z"} fill={t.up ? C.ember : C.mineral} /></svg>
              <div><b>{t.up ? "Subida" : "Descida"} de {t.months} {t.months === 1 ? "mês" : "meses"}{t.open && <em>{t.early ? "começando" : "em curso"}</em>}</b><small>{short(t.from.key)} a {short(t.to.key)}</small></div>
              <div><b>{count(t.from.cases)} → {count(t.to.cases)}</b><small>{times === null ? (t.up ? "a partir de zero" : "até zero") : `${t.up ? "×" : "÷"}${times >= 10 ? count(times) : times.toFixed(1).replace(".", ",")}`}</small></div>
            </li>
          );
        })}
        {!turns.length && <li className="empty">Nenhuma mudança de {LEAST} casos ou mais entre os meses.</li>}
      </ul>
      <p className="aside">{!peaks ? "" : peaks.times * 2 >= peaks.of ? `O pico do ano foi em ${LONG[peaks.month]} em ${peaks.times} de ${peaks.of} anos. ` : "O mês do pico muda de um ano para outro. "}Uma subida conta quando os casos dobram, e uma descida quando caem pela metade. Antes disso, a tela diz que está começando.</p>
    </>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, addWeeks, count, epiWeek, longDate, percent, seasonOf, span } from "@/lib/format";
import { band, DISEASE, RISK } from "@/lib/scales";
import type { AllScores } from "@/lib/situation";
import type { Disease, Snapshot } from "@/lib/types";
import { StateMap } from "./StateMap";
import { onScale, Ruler } from "./brand";
import { Panel, Segmented, Slider, TipRows, useTip } from "./ui";

type Film = { ids: number[]; weeks: string[]; chance: Uint8Array; truth: Uint8Array };
const HAPPENED = "#ff835c", QUIET = "#434347", MAP = { top: 30, bottom: 34, quick: true };
const films = new Map<Disease, Film>();

async function load(disease: Disease): Promise<Film> {
  const file = `/data/replay${disease === "dengue" ? "" : `-${disease}`}`, [head, body] = await Promise.all([fetch(`${file}.json`), fetch(`${file}.bin`)]);
  if (!head.ok || !body.ok) throw new Error("replay");
  const { ids, weeks } = await head.json(), bytes = new Uint8Array(await body.arrayBuffer()), half = ids.length * weeks.length;
  if (bytes.length !== half * 2) throw new Error("replay size");
  const film = { ids, weeks, chance: bytes.subarray(0, half), truth: bytes.subarray(half) };
  films.set(disease, film);
  return film;
}

/** Every past forecast beside what happened. Dengue by municipality, the others by region. */
export function Replay({ data, scores, disease }: { data: Snapshot; scores: AllScores; disease: Disease }) {
  const [film, setFilm] = useState<Film | "failed" | null>(films.get(disease) ?? null);
  useEffect(() => { let here = true; load(disease).then((f) => { if (here) setFilm(f); }, () => { if (here) setFilm("failed"); }); return () => { here = false; }; }, [disease]);
  if (film === "failed") return <p className="notice">Não consegui carregar a retrospectiva. Recarregue a página.</p>;
  if (!film) return <p className="notice">Carregando a retrospectiva</p>;
  return <Screen film={film} data={data} scores={scores} disease={disease} />;
}

function Screen({ film, data, scores, disease }: { film: Film; data: Snapshot; scores: AllScores; disease: Disease }) {
  const dengue = disease === "dengue", level = dengue ? "municipality" : "region", { event } = DISEASE[disease], had = event === "caso novo" ? "Teve caso" : `Teve ${event}`, none = event === "caso novo" ? "Sem caso" : `Sem ${event}`;
  // The other diseases' files end three weeks before they can be read, so their forecasts start later.
  const gap = dengue ? 1 : 4, groupOf = useCallback((week: string) => (dengue ? seasonOf(week) : epiWeek(week).year), [dengue]);
  const { ids, weeks, chance, truth } = film, size = ids.length;
  const [playing, setPlaying] = useState(false);
  const { show, hide, tip } = useTip();
  const names = useMemo(() => new Map((dengue ? data.municipalities : data.regions).map((p) => [p.id, disease === "mpox" ? `Macrorregião ${p.macroregion}` : dengue ? p.name : `Região de ${p.name}`])), [data, dengue, disease]);
  const place = useMemo(() => new Map(ids.map((id, i) => [id, i])), [ids]);
  const perWeek = useMemo(() => weeks.map((_, w) => { let n = 0; for (let i = 0; i < size; i++) n += truth[w * size + i]; return n; }), [weeks, truth, size]);
  const seasons = useMemo(() => [...new Set(weeks.map(groupOf))], [weeks, groupOf]);
  // The largest peak is the best place to start.
  const [at, setAt] = useState(() => perWeek.indexOf(Math.max(...perWeek)));

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setAt((i) => { if (i + 1 >= weeks.length) { setPlaying(false); return i; } return i + 1; }), 260);
    return () => clearInterval(timer);
  }, [playing, weeks.length]);

  const said = useCallback((id: number) => chance[at * size + place.get(id)!] / 250, [chance, at, size, place]);
  const was = useCallback((id: number) => truth[at * size + place.get(id)!] === 1, [truth, at, size, place]);
  const saidColor = useCallback((id: number) => band(RISK, said(id)).color, [said]);
  const saidWeight = useCallback((id: number) => onScale(said(id)), [said]), wasWeight = useCallback((id: number) => (was(id) ? 0.9 : 0), [was]);
  const wasColor = useCallback((id: number) => (was(id) ? HAPPENED : QUIET), [was]);
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    if (!id) return hide();
    show(e, <TipRows title={names.get(id)!} rows={[["Chance prevista", percent(said(id)), saidColor(id)], ["Nas 4 semanas seguintes", was(id) ? had : none, wasColor(id)]]} />);
  }, [names, said, was, saidColor, wasColor, show, hide, had, none]);

  const flagged = ids.filter((id) => said(id) >= 0.2), hit = flagged.filter(was).length, happened = perWeek[at];
  const top = Math.max(...perWeek), season = groupOf(weeks[at]);
  const methods = dengue ? scores.dengue.municipality.all.methods : scores.others[disease].methods, simple = Math.max(methods.calendar.precision, methods.current.precision);
  const precision = dengue ? scores.dengue.municipality.all.methods[scores.dengue.municipality.method].precision : scores.others[disease].methods.model.precision;
  return (
    <div className="replay">
      <Panel title="O que a previsão dizia" className="stage" note={`Com os dados disponíveis em ${longDate(addDays(weeks[at], 6))}`}>
        <div className="map-box"><StateMap label="Chance prevista naquela semana" level={level} color={saidColor} weight={saidWeight} onHover={hover} {...MAP} /></div>
        <footer><Ruler dots items={RISK} /></footer>
      </Panel>
      <Panel title="O que aconteceu" className="stage" note={`Entre ${span(addWeeks(weeks[at], gap), 4).replace(" – ", " e ")}`}>
        <div className="map-box"><StateMap label={`Lugares: ${had.toLowerCase()}`} level={level} color={wasColor} weight={wasWeight} onHover={hover} {...MAP} /></div>
        <footer><Ruler dots items={[{ color: QUIET, text: none }, { color: HAPPENED, text: had }]} /></footer>
      </Panel>
      <Panel title="Linha do tempo" className="timeline" note={`${dengue ? "Municípios" : "Regiões"} com ${event}, semana a semana`}
        tools={<Segmented label="Temporada" value={String(season)} options={seasons.map((s) => [String(s), dengue ? `${s - 1}/${String(s).slice(2)}` : String(s)])} onChange={(s) => { setPlaying(false); const i = weeks.findIndex((w) => groupOf(w) === Number(s)); setAt(Math.min(weeks.length - 1, i + 20)); }} />}>
        <div className="player">
          <button type="button" className="play" aria-label={playing ? "Pausar" : "Reproduzir"} onClick={() => { if (!playing && at === weeks.length - 1) setAt(0); setPlaying(!playing); }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>{playing ? <path d="M3 2h3v10H3zM8 2h3v10H8z" /> : <path d="M3.500 1.800 11.500 7l-8 5.200z" />}</svg>
          </button>
          <div className="reel">
            <svg viewBox={`0 0 ${weeks.length} 40`} preserveAspectRatio="none" aria-hidden>
              {perWeek.map((n, i) => <rect key={i} x={i} width={0.8} y={40 - (n / top) * 40} height={(n / top) * 40} className={i === at ? "now" : groupOf(weeks[i]) === season ? "near" : ""} />)}
            </svg>
            <Slider label="Semana" text={longDate(weeks[at])} value={at} max={weeks.length - 1} onChange={(i) => { setPlaying(false); setAt(i); }} />
          </div>
          <dl className="tally">
            <div><dt>Semana de</dt><dd>{longDate(weeks[at])}</dd></div>
            <div><dt>Avisados com 20% ou mais</dt><dd>{count(flagged.length)}</dd></div>
            <div><dt>Desses, {event === "caso novo" ? "tiveram caso" : `tiveram ${event}`}</dt><dd>{count(hit)}</dd></div>
            <div><dt>Sem esse aviso</dt><dd>{count(happened - hit)}</dd></div>
          </dl>
        </div>
        <p className="aside">{dengue ? "Cada temporada foi prevista por um modelo treinado só com as anteriores." : "Cada semana foi prevista por um modelo treinado só com o que se sabia até ali."} Precisão média de {decimalScore(precision)}, contra {decimalScore(simple)} da melhor regra simples.</p>
      </Panel>
      {tip}
    </div>
  );
}

const decimalScore = (value: number) => value.toFixed(2).replace(".", ",");

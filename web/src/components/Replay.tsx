"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, addWeeks, count, longDate, percent, seasonOf, span } from "@/lib/format";
import { band, RISK } from "@/lib/scales";
import type { Scores, Snapshot } from "@/lib/types";
import { StateMap } from "./StateMap";
import { Legend, Panel, Segmented, Slider, TipRows, useTip } from "./ui";

type Film = { ids: number[]; weeks: string[]; chance: Uint8Array; truth: Uint8Array };
const HAPPENED = "#f08672", QUIET = "#1b2229";
/** The peak of the largest epidemic is the best place to start. */
const START = "2024-02-25";

async function load(): Promise<Film> {
  const [head, body] = await Promise.all([fetch("/data/replay.json"), fetch("/data/replay.bin")]);
  if (!head.ok || !body.ok) throw new Error("replay");
  const { ids, weeks } = await head.json(), bytes = new Uint8Array(await body.arrayBuffer()), half = ids.length * weeks.length;
  if (bytes.length !== half * 2) throw new Error("replay size");
  return { ids, weeks, chance: bytes.subarray(0, half), truth: bytes.subarray(half) };
}

export function Replay({ data, scores }: { data: Snapshot; scores: Scores }) {
  const [film, setFilm] = useState<Film | "failed" | null>(null);
  useEffect(() => { let here = true; load().then((f) => { if (here) setFilm(f); }, () => { if (here) setFilm("failed"); }); return () => { here = false; }; }, []);
  if (film === "failed") return <p className="notice">Não consegui carregar a retrospectiva. Recarregue a página.</p>;
  if (!film) return <p className="notice">Carregando 8 temporadas</p>;
  return <Screen film={film} data={data} scores={scores} />;
}

function Screen({ film, data, scores }: { film: Film; data: Snapshot; scores: Scores }) {
  const { ids, weeks, chance, truth } = film, size = ids.length;
  const [at, setAt] = useState(() => Math.max(0, weeks.indexOf(START)));
  const [playing, setPlaying] = useState(false);
  const { show, hide, tip } = useTip();
  const names = useMemo(() => new Map(data.municipalities.map((p) => [p.id, p.name])), [data]);
  const place = useMemo(() => new Map(ids.map((id, i) => [id, i])), [ids]);
  const perWeek = useMemo(() => weeks.map((_, w) => { let n = 0; for (let i = 0; i < size; i++) n += truth[w * size + i]; return n; }), [weeks, truth, size]);
  const seasons = useMemo(() => [...new Set(weeks.map(seasonOf))], [weeks]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setAt((i) => { if (i + 1 >= weeks.length) { setPlaying(false); return i; } return i + 1; }), 260);
    return () => clearInterval(timer);
  }, [playing, weeks.length]);

  const said = useCallback((id: number) => chance[at * size + place.get(id)!] / 250, [chance, at, size, place]);
  const was = useCallback((id: number) => truth[at * size + place.get(id)!] === 1, [truth, at, size, place]);
  const saidColor = useCallback((id: number) => band(RISK, said(id)).color, [said]);
  const wasColor = useCallback((id: number) => (was(id) ? HAPPENED : QUIET), [was]);
  const hover = useCallback((e: React.PointerEvent, id: number | null) => {
    if (!id) return hide();
    show(e, <TipRows title={names.get(id)!} rows={[["Chance prevista", percent(said(id)), saidColor(id)], ["Nas 4 semanas seguintes", was(id) ? "Teve surto" : "Sem surto", wasColor(id)]]} />);
  }, [names, said, was, saidColor, wasColor, show, hide]);

  const flagged = ids.filter((id) => said(id) >= 0.2), hit = flagged.filter(was).length, happened = perWeek[at];
  const top = Math.max(...perWeek), season = seasonOf(weeks[at]);
  return (
    <div className="replay">
      <Panel title="Dengue: o que o modelo dizia" note={`Com os dados disponíveis em ${longDate(addDays(weeks[at], 6))}`}>
        <div className="map-box"><StateMap label="Chance prevista naquela semana" level="municipality" color={saidColor} onHover={hover} /><Legend items={RISK.map((b) => ({ color: b.color, text: b.text }))} /></div>
      </Panel>
      <Panel title="Dengue: o que aconteceu" note={`Surtos entre ${span(addWeeks(weeks[at], 1), 4).replace(" – ", " e ")}`}>
        <div className="map-box"><StateMap label="Municípios que tiveram surto" level="municipality" color={wasColor} onHover={hover} /><Legend items={[{ color: HAPPENED, text: "Teve surto" }, { color: QUIET, text: "Sem surto" }]} /></div>
      </Panel>
      <Panel title="Linha do tempo" className="timeline" note="Municípios em surto de dengue, semana a semana"
        tools={<Segmented label="Temporada" value={String(season)} options={seasons.map((s) => [String(s), `${s - 1}/${String(s).slice(2)}`])} onChange={(s) => { setPlaying(false); const i = weeks.findIndex((w) => seasonOf(w) === Number(s)); setAt(Math.min(weeks.length - 1, i + 20)); }} />}>
        <div className="player">
          <button type="button" className="play" aria-label={playing ? "Pausar" : "Reproduzir"} onClick={() => { if (!playing && at === weeks.length - 1) setAt(0); setPlaying(!playing); }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>{playing ? <path d="M3 2h3v10H3zM8 2h3v10H8z" /> : <path d="M3.500 1.800 11.500 7l-8 5.200z" />}</svg>
          </button>
          <div className="reel">
            <svg viewBox={`0 0 ${weeks.length} 40`} preserveAspectRatio="none" aria-hidden>
              {perWeek.map((n, i) => <rect key={i} x={i} width={0.8} y={40 - (n / top) * 40} height={(n / top) * 40} className={i === at ? "now" : seasonOf(weeks[i]) === season ? "near" : ""} />)}
            </svg>
            <Slider label="Semana" text={longDate(weeks[at])} value={at} max={weeks.length - 1} onChange={(i) => { setPlaying(false); setAt(i); }} />
          </div>
          <dl className="tally">
            <div><dt>Semana de</dt><dd>{longDate(weeks[at])}</dd></div>
            <div><dt>Avisados com 20% ou mais</dt><dd>{count(flagged.length)}</dd></div>
            <div><dt>Desses, tiveram surto</dt><dd>{count(hit)}</dd></div>
            <div><dt>Surtos sem esse aviso</dt><dd>{count(happened - hit)}</dd></div>
          </dl>
        </div>
        <p className="aside">Cada temporada foi prevista por um modelo treinado só com as anteriores. Precisão média de {decimalScore(scores.all.methods[scores.method].precision)}, contra {decimalScore(scores.all.methods.current.precision)} da regra simples.</p>
      </Panel>
      {tip}
    </div>
  );
}

const decimalScore = (value: number) => value.toFixed(2).replace(".", ",");

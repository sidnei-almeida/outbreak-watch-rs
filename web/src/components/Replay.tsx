"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, addWeeks, epiWeek, seasonOf } from "@/lib/format";
import { CALM_LINE, DISEASE, eventsOf, heat, isCalm, onScale, OVER } from "@/lib/scales";
import { levelOf, regionOf } from "@/lib/local";
import type { AllScores } from "@/lib/situation";
import type { Disease, Snapshot } from "@/lib/types";
import { StateMap } from "./StateMap";
import { HeatRuler, Ruler } from "./brand";
import { Icon } from "./Icon";
import { Num } from "./Glyph";
import { useSay } from "./Say";
import { Panel, Segmented, Slider, TipRows, useTip, type Where } from "./ui";

type Film = { ids: number[]; weeks: string[]; chance: Uint8Array; truth: Uint8Array };
const QUIET = "#3a3a3a", MAP = { top: 54, bottom: 44, quick: true };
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
type Chosen = { /** Its past forecasts are shown alone. */ place: number | null; onChoose: (id: number | null) => void };
export function Replay({ data, scores, disease, ...chosen }: { data: Snapshot; scores: AllScores; disease: Disease } & Chosen) {
  const { t } = useSay(), [film, setFilm] = useState<Film | "failed" | null>(films.get(disease) ?? null);
  useEffect(() => { let here = true; load(disease).then((f) => { if (here) setFilm(f); }, () => { if (here) setFilm("failed"); }); return () => { here = false; }; }, [disease]);
  if (film === "failed") return <p className="notice">{t("Não consegui carregar a retrospectiva. Recarregue a página.", "The replay could not be loaded. Reload the page.")}</p>;
  if (!film) return <p className="notice">{t("Carregando a retrospectiva", "Loading replay")}</p>;
  return <Screen film={film} data={data} scores={scores} disease={disease} {...chosen} />;
}

function Screen({ film, data, scores, disease, place: chosen, onChoose }: { film: Film; data: Snapshot; scores: AllScores; disease: Disease } & Chosen) {
  const s = useSay(), { t, count, percent, longDate, span, score, region: regionName, macro } = s, dengue = disease === "dengue", level = dengue ? "municipality" : "region", event = eventsOf(s)[disease], { had, none } = event, calm = isCalm(disease), happenedColor = calm ? "#ffffff" : OVER;
  // The other diseases' files end three weeks before they can be read, so their forecasts start later.
  const gap = dengue ? 1 : 4, groupOf = useCallback((week: string) => (dengue ? seasonOf(week) : epiWeek(week).year), [dengue]);
  const { ids, weeks, chance, truth } = film, size = ids.length;
  const [playing, setPlaying] = useState(false);
  const { show, hide, tip } = useTip();
  const names = useMemo(() => new Map((dengue ? data.municipalities : data.regions).map((p) => [p.id, disease === "mpox" ? t(`Macrorregião ${p.macroregion}`, `${macro(p.macroregion)} macroregion`) : dengue ? p.name : regionName(p.name)])), [t, macro, regionName, data, dengue, disease]);
  const place = useMemo(() => new Map(ids.map((id, i) => [id, i])), [ids]);
  // Mpox is forecast by macroregion, so its regions are drawn, lit and chosen together.
  const joined = useMemo(() => {
    if (disease !== "mpox") return {};
    const areas = Map.groupBy(data.regions, (r) => r.macroregion), of = new Map([...areas.values()].flatMap((rs) => rs.map((r) => [r.id, rs.map((q) => q.id)] as const)));
    return { group: (id: number) => of.get(id)![0], kin: (id: number) => of.get(id)! };
  }, [data, disease]);
  // A chosen place stands for itself, for the region that holds it, or for the towns in it, as the forecast needs.
  const mine = useMemo(() => {
    if (chosen === null) return ids;
    const region = regionOf(data, chosen);
    if (dengue) return levelOf(chosen) === "municipality" ? [chosen] : data.municipalities.filter((p) => p.region === region).map((p) => p.id);
    return disease === "mpox" ? data.regions.filter((r) => r.macroregion === data.regions.find((q) => q.id === region)!.macroregion).map((r) => r.id) : [region];
  }, [chosen, ids, data, dengue, disease]), alone = chosen === null ? undefined : mine;
  const perWeek = useMemo(() => weeks.map((_, w) => { let n = 0; for (const id of mine) n += truth[w * size + place.get(id)!]; return n; }), [weeks, truth, size, mine, place]);
  const heights = useMemo(() => (mine.length === 1 ? weeks.map((_, w) => onScale(chance[w * size + place.get(mine[0])!] / 250)) : perWeek), [mine, weeks, chance, size, place, perWeek]);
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
  const saidColor = useCallback((id: number) => heat(said(id), calm), [said, calm]);
  const wasColor = useCallback((id: number) => (was(id) ? happenedColor : QUIET), [was, happenedColor]);
  const hover = useCallback((e: Where, id: number | null) => {
    if (!id) return hide();
    show(e, <TipRows title={names.get(id)!} rows={[[t("Chance prevista", "Forecast chance"), percent(said(id)), saidColor(id)], [t("Nas 4 semanas seguintes", "In the following 4 weeks"), was(id) ? had : none, wasColor(id)]]} />);
  }, [t, percent, names, said, was, saidColor, wasColor, show, hide, had, none]);

  const enough = DISEASE[disease].alert, flagged = mine.filter((id) => said(id) >= enough), hit = flagged.filter(was).length, happened = perWeek[at];
  const top = Math.max(...heights, 0.01), season = groupOf(weeks[at]);
  const methods = dengue ? scores.dengue.municipality.all.methods : scores.others[disease].methods, simple = Math.max(methods.calendar.precision, methods.current.precision);
  const precision = dengue ? scores.dengue.municipality.all.methods[scores.dengue.municipality.method].precision : scores.others[disease].methods.model.precision;
  return (
    <div className={`replay ${calm ? "calm" : ""}`} style={calm ? { "--heat": CALM_LINE } as React.CSSProperties : undefined}>
      <Panel title={t("O que a previsão dizia", "What the forecast said")} className="stage" note={`${t("Com os dados disponíveis em", "With the data available on")} ${longDate(addDays(weeks[at], 6))}`}>
        <div className="map-box"><StateMap label={t("Chance prevista naquela semana", "Chance forecast in that week")} level={level} color={saidColor} selected={alone} onSelect={onChoose} onHover={hover} {...joined} {...MAP} /></div>
        <footer><HeatRuler /></footer>
      </Panel>
      <Panel title={t("O que aconteceu", "What happened")} className="stage" note={`${t("Entre", "Between")} ${span(addWeeks(weeks[at], gap), 4).replace(" – ", t(" e ", " and "))}`}>
        <div className="map-box"><StateMap label={`${t("Lugares", "Places")}: ${had.toLowerCase()}`} level={level} color={wasColor} selected={alone} onSelect={onChoose} onHover={hover} {...joined} {...MAP} /></div>
        <footer><Ruler dots items={[{ color: QUIET, text: none }, { color: happenedColor, text: had }]} /></footer>
      </Panel>
      <Panel title={t("Linha do tempo", "Timeline")} className="timeline" note={mine.length === 1 ? t(`Altura é a chance prevista, ${calm ? "branco" : "vermelho"} é quando ${had.toLowerCase()}`, `Height is the forecast chance, ${calm ? "white" : "red"} is when it ${had.toLowerCase()}`) : t(`${dengue ? "Municípios" : "Regiões"} com ${event.one}, semana a semana`, `${dengue ? "Municipalities" : "Regions"} with ${event.a}, week by week`)}
        tools={<Segmented label={t("Temporada", "Season")} value={String(season)} options={seasons.map((s) => [String(s), dengue ? `${s - 1}/${String(s).slice(2)}` : String(s)])} onChange={(s) => { setPlaying(false); const i = weeks.findIndex((w) => groupOf(w) === Number(s)); setAt(Math.min(weeks.length - 1, i + 20)); }} />}>
        <div className="player">
          <button type="button" className="play" aria-label={playing ? t("Pausar", "Pause") : t("Reproduzir", "Play")} onClick={() => { if (!playing && at === weeks.length - 1) setAt(0); setPlaying(!playing); }}>
            <Icon name={playing ? "pause" : "play"} size={2.7} />
          </button>
          <div className="reel">
            <svg viewBox={`0 0 ${weeks.length} 40`} preserveAspectRatio="none" aria-hidden>
              {heights.map((n, i) => <rect key={i} x={i} width={0.7} y={40 - (n / top) * 40} height={(n / top) * 40} className={i === at ? "now" : mine.length === 1 && perWeek[i] ? "hit" : groupOf(weeks[i]) === season ? "near" : ""} />)}
            </svg>
            <Slider label={t("Semana", "Week")} text={longDate(weeks[at])} value={at} max={weeks.length - 1} onChange={(i) => { setPlaying(false); setAt(i); }} />
          </div>
          <dl className="tally">
            <div><dt>{t("Semana de", "Week of")}</dt><dd>{longDate(weeks[at])}</dd></div>
            {mine.length === 1 ? <>
              <div><dt>{t("Chance prevista", "Forecast chance")}</dt><dd><Num>{percent(said(mine[0]))}</Num></dd></div>
              <div><dt>{t("Nas 4 semanas", "In the 4 weeks")}</dt><dd className={was(mine[0]) ? "hit" : ""}>{was(mine[0]) ? had : none}</dd></div>
            </> : <>
            <div><dt>{t(`Avisados com ${percent(enough)} ou mais`, `Alerts, ${percent(enough)} or more`)}</dt><dd><Num>{count(flagged.length)}</Num></dd></div>
            <div><dt>{t("Desses", "Of these")}, {event.they}</dt><dd><Num>{count(hit)}</Num></dd></div>
            <div><dt>{t("Sem esse aviso", "Without an alert")}</dt><dd><Num>{count(happened - hit)}</Num></dd></div>
            </>}
          </dl>
        </div>
        <p className="aside">{dengue ? t("Cada temporada foi prevista por um modelo treinado só com as anteriores.", "Each season was forecast by a model trained only on the ones before.") : t("Cada semana foi prevista por um modelo treinado só com o que se sabia até ali.", "Each week was forecast by a model trained only on what was known by then.")} {t(`Precisão média de ${score(precision)}, contra ${score(simple)} da melhor regra simples.`, `Average precision of ${score(precision)}, against ${score(simple)} for the best simple rule.`)}</p>
      </Panel>
      {tip}
    </div>
  );
}

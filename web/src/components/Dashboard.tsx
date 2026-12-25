"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addDays, epiWeek, longDate } from "@/lib/format";
import { lede, ledeOf } from "@/lib/lede";
import { groundOf, isChosen, levelOf, localsOf } from "@/lib/local";
import { DISEASE } from "@/lib/scales";
import { allSigns, sorted, type Alert, type AllScores } from "@/lib/situation";
import { again, watchMouse } from "@/lib/rest";
import { sweep, watchSpot } from "@/lib/sweep";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { usePlace } from "@/lib/useAsked";
import { AlertCenter, DiseaseList } from "./Alerts";
import { Arrow, Gauge, Logo } from "./brand";
import { General } from "./General";
import { History } from "./History";
import { Icon } from "./Icon";
import { Method } from "./Method";
import { Pin } from "./Pin";
import { Replay } from "./Replay";
import { Situation } from "./Situation";

const VIEWS = [["situacao", "Situação", "now"], ["historico", "Histórico", "bars"], ["retrospectiva", "Retrospectiva", "back"]] as const;
type View = (typeof VIEWS)[number][0] | "geral" | "metodo";
/** What the reader is looking at. It stays the same from one screen to the next. */
export type Focus = { view: View; disease: Disease; level: Level; /** Nothing until a place is chosen. */ place: number | null };

export function Dashboard({ data, scores }: { data: Snapshot; scores: AllScores }) {
  const [focus, setFocus] = useState<Focus>({ view: "geral", disease: "dengue", level: "municipality", place: null });
  const { view, disease } = focus, week = epiWeek(data.lastWeek), general = view === "geral" || view === "metodo";
  // The chosen place goes along to every screen and every disease, and its level goes with it.
  const latest = useRef(focus), [from, setFrom] = useState<View>("geral");
  useEffect(watchSpot, []);
  useEffect(watchMouse, []);
  useEffect(again, [focus]);
  const move = useCallback((next: (old: Focus) => Partial<Focus>) => {
    const old = latest.current, now = { ...old, ...next(old) }, place = now.place === null ? null : groundOf(data, now.place);
    latest.current = { ...now, place, level: place === null ? now.level : levelOf(place) };
    // Another screen comes in as a wave. On the same one, only the lights change. A wave takes a moment to begin, and then shows what was asked for last. It starts at the top.
    const other = now.view !== old.view, show = () => { setFocus(latest.current); if (other) window.scrollTo({ top: 0, behavior: "instant" }); };
    if (other) sweep(show); else show();
  }, [data]);
  const change = useCallback((next: Partial<Focus>) => move(() => next), [move]);
  // The same place again, or nothing, clears the choice.
  const choose = useCallback((id: number | null) => move((old) => ({ place: id !== null && isChosen(data, id, old.place) ? null : id })), [move, data]);
  // A click on the empty parts of the screen clears the choice, and so does Escape.
  const chosen = focus.place !== null && view !== "metodo";
  useEffect(() => {
    if (!chosen) return;
    // What closes a list that is open does only that.
    let list = false;
    const look = () => { list = !!document.querySelector(".sheet"); };
    const away = (e: MouseEvent) => { if (!list && !("sweep" in document.documentElement.dataset) && !(e.target as Element).closest(".panel, .map, button, a, input, label, .sheet")) choose(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !list) choose(null); };
    document.addEventListener("pointerdown", look, true); document.addEventListener("keydown", look, true);
    document.addEventListener("click", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", look, true); document.removeEventListener("keydown", look, true); document.removeEventListener("click", away); document.removeEventListener("keydown", key); };
  }, [chosen, choose]);
  // How it all works is a page behind a small link, with a way back to where the reader was.
  const reading = view === "metodo", read = useCallback(() => { if (reading) change({ view: from }); else { setFrom(view); change({ view: "metodo" }); } }, [reading, view, from, change]);
  useEffect(() => {
    if (!reading) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".sheet")) read(); };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [reading, read]);
  const about = <button type="button" className="about" aria-current={reading || undefined} onClick={read}>Como a previsão é feita</button>;
  const { alerts, notes } = useMemo(() => sorted(allSigns(data, scores)), [data, scores]);
  // Dengue is known by municipality and the others by region, so each one opens on the map that its forecast is for.
  const pick = useCallback((d: Disease) => move((old) => ({ view: old.view === "geral" || old.view === "metodo" ? "situacao" : old.view, disease: d, level: old.disease === d ? old.level : d === "dengue" ? "municipality" : "region" })), [move]);
  const go = useCallback((a: Alert) => move(() => ({ view: "situacao", disease: a.disease, level: a.level, place: a.place?.id ?? null })), [move]);
  const open = useCallback((d: Disease, place?: number) => move((old) => ({ view: "situacao", disease: d, level: d === "dengue" ? "municipality" : "region", place: place ?? old.place })), [move]);
  const locals = useMemo(() => (focus.place === null ? null : localsOf(data, scores, focus.place)), [data, scores, focus.place]), local = usePlace(focus.level, focus.place);
  const here = focus.place === null ? undefined : (focus.level === "region" ? data.regions : data.municipalities).find((p) => p.id === focus.place);
  const chip = here && <button type="button" className="here" aria-label={`Limpar o local, ${here.name}`} onClick={() => choose(null)}>{focus.level === "region" && <small>Região</small>}{here.name}<Icon name="close" size={1.4} /></button>;
  const line = useMemo(() => (locals ? ledeOf(locals.find((l) => l.d === disease)!, epiWeek(data.diseases[disease].lastComplete).year) : lede(disease, data.diseases[disease].tally, alerts.filter((a) => a.disease === disease))), [data, disease, alerts, locals]);
  return (
    <div className="shell">
      <aside className="rail"><Pin on={`${view}${disease}`} />
        <div className="brand"><Logo key={`${view}${disease}`} /><b>Outbreak<br />Watch</b><small>RS</small></div>
        <section>
          <nav className="more" aria-label="Comparação"><button type="button" aria-current={view === "geral" ? "page" : undefined} onClick={() => change({ view: "geral" })}><Icon name="pulse" />Geral</button></nav>
          <h2><span>{here ? "Doenças aqui" : "Doenças"}</span><span>4 semanas</span></h2>
          <DiseaseList data={data} disease={general ? null : disease} alerts={alerts} locals={locals} courses={local.answer?.courses} onSelect={pick} />
        </section>
        <div className="imprint"><p><span>Semana {week.week}</span><span>{week.year}</span></p><Gauge part={week.week / 52} steps={52} /><p>Dados até {longDate(addDays(data.lastWeek, 6))}</p>{about}</div>
      </aside>
      <main>
        <header className="top">
          {reading ? <div><h1 key={view}>Método</h1><button type="button" className="go" onClick={read}><Icon name="left" />Voltar</button><p>Estudo independente. Não é um alerta oficial de saúde.</p></div>
            : general ? <div><h1 key={view}>Geral</h1>{chip}<p>{here ? "As sete doenças neste lugar: como estão, quando costumam vir e a chance de cada uma." : "As sete doenças lado a lado: como estão, quando costumam vir e onde preocupam mais."}</p></div>
            : <div><h1 key={disease}>{DISEASE[disease].name}</h1>{chip}<span key={`${disease}${line.start}`} className={`trend ${line.way > 0 ? "up" : ""}`}>{line.way !== 0 && <Arrow up={line.way > 0} />}{line.start}</span><p>{line.text} {line.places}</p></div>}
          {!general && <nav className="views" aria-label="Telas">{VIEWS.map(([key, text, icon]) => <button key={key} type="button" aria-current={key === view ? "page" : undefined} onClick={() => change({ view: key })}><Icon name={icon} size={1.5} />{text}</button>)}<Pin on={view} /></nav>}
          <AlertCenter alerts={alerts} notes={notes} onSelect={go} />
        </header>
        <div className="screen">
          {view === "situacao" && <Situation data={data} scores={scores} focus={focus} onFocus={change} onChoose={choose} />}
          {view === "historico" && <History data={data} scores={scores} focus={focus} onFocus={change} />}
          {view === "retrospectiva" && <Replay key={disease} data={data} scores={scores} disease={disease} place={focus.place} onChoose={choose} />}
          {view === "geral" && <General data={data} scores={scores} alerts={alerts} place={focus.place} locals={locals} local={local} onChoose={choose} onOpen={open} />}
          {reading && <Method scores={scores} data={data} start={disease} />}
        </div>
        <footer className="foot">{about}</footer>
      </main>
    </div>
  );
}

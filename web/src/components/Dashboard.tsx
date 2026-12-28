"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addDays, epiWeek } from "@/lib/format";
import { lede, ledeOf } from "@/lib/lede";
import { groundOf, isChosen, levelOf, localsOf } from "@/lib/local";
import { toldOf } from "@/lib/scales";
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
import { Languages, useSay } from "./Say";
import { Situation } from "./Situation";

const VIEWS = [["now", "now"], ["history", "bars"], ["replay", "back"]] as const;
type View = (typeof VIEWS)[number][0] | "overview" | "method";
/** What the reader is looking at. It stays the same from one screen to the next. */
export type Focus = { view: View; disease: Disease; level: Level; /** Nothing until a place is chosen. */ place: number | null };

export function Dashboard({ data, scores }: { data: Snapshot; scores: AllScores }) {
  const s = useSay(), { t } = s, names = { now: t("Situação", "Now"), history: t("Histórico", "History"), replay: t("Retrospectiva", "Replay") };
  const [focus, setFocus] = useState<Focus>({ view: "overview", disease: "dengue", level: "municipality", place: null });
  const { view, disease } = focus, week = epiWeek(data.lastWeek), general = view === "overview" || view === "method";
  // The chosen place goes along to every screen and every disease, and its level goes with it.
  const latest = useRef(focus), [from, setFrom] = useState<View>("overview");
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
  const chosen = focus.place !== null && view !== "method";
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
  const reading = view === "method", read = useCallback(() => { if (reading) change({ view: from }); else { setFrom(view); change({ view: "method" }); } }, [reading, view, from, change]);
  useEffect(() => {
    if (!reading) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".sheet")) read(); };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [reading, read]);
  const about = <button type="button" className="about" aria-current={reading || undefined} onClick={read}>{t("Como a previsão é feita", "How the forecast is made")}</button>;
  const { alerts, notes } = useMemo(() => sorted(allSigns(s, data, scores)), [s, data, scores]);
  // Dengue is known by municipality and the others by region, so each one opens on the map that its forecast is for.
  const pick = useCallback((d: Disease) => move((old) => ({ view: old.view === "overview" || old.view === "method" ? "now" : old.view, disease: d, level: old.disease === d ? old.level : d === "dengue" ? "municipality" : "region" })), [move]);
  const go = useCallback((a: Alert) => move(() => ({ view: "now", disease: a.disease, level: a.level, place: a.place?.id ?? null })), [move]);
  const open = useCallback((d: Disease, place?: number) => move((old) => ({ view: "now", disease: d, level: d === "dengue" ? "municipality" : "region", place: place ?? old.place })), [move]);
  const locals = useMemo(() => (focus.place === null ? null : localsOf(s, data, scores, focus.place)), [s, data, scores, focus.place]), local = usePlace(focus.level, focus.place);
  const here = focus.place === null ? undefined : (focus.level === "region" ? data.regions : data.municipalities).find((p) => p.id === focus.place);
  const chip = here && <button type="button" className="here" aria-label={`${t("Limpar o local", "Clear the place")}, ${here.name}`} onClick={() => choose(null)}>{focus.level === "region" && <small>{t("Região", "Region")}</small>}{here.name}<Icon name="close" size={1.4} /></button>;
  const line = useMemo(() => (locals ? ledeOf(s, locals.find((l) => l.d === disease)!, epiWeek(data.diseases[disease].lastComplete).year) : lede(s, disease, data.diseases[disease].tally, alerts.filter((a) => a.disease === disease))), [s, data, disease, alerts, locals]);
  return (
    <div className="shell">
      <aside className="rail"><Pin on={`${view}${disease}`} />
        <div className="brand"><Logo key={`${view}${disease}`} /><b>Outbreak<br />Watch</b><small>RS</small><Languages /></div>
        <section>
          <nav className="more" aria-label={t("Comparação", "Comparison")}><button type="button" aria-current={view === "overview" ? "page" : undefined} onClick={() => change({ view: "overview" })}><Icon name="pulse" />{t("Geral", "Overview")}</button></nav>
          <h2><span>{here ? t("Doenças aqui", "Diseases here") : t("Doenças", "Diseases")}</span><span>{t("4 semanas", "4 weeks")}</span></h2>
          <DiseaseList data={data} disease={general ? null : disease} alerts={alerts} locals={locals} courses={local.answer?.courses} onSelect={pick} />
        </section>
        <div className="imprint"><p><span>{t("Semana", "Week")} {week.week}</span><span>{week.year}</span></p><Gauge part={week.week / 52} steps={52} /><p>{t("Dados até", "Data up to")} {s.longDate(addDays(data.lastWeek, 6))}</p>{about}</div>
      </aside>
      <main>
        <header className="top">
          {reading ? <div><h1 key={view}>{t("Método", "Method")}</h1><button type="button" className="go" onClick={read}><Icon name="left" />{t("Voltar", "Back")}</button><p>{t("Estudo independente. Não é um alerta oficial de saúde.", "An independent study, not an official health alert.")}</p></div>
            : general ? <div><h1 key={view}>{t("Geral", "Overview")}</h1>{chip}<p>{here ? t("As sete doenças neste lugar: como estão, quando costumam vir e a chance de cada uma.", "The seven diseases in this place: how they are, when they usually come and the chance of each one.") : t("As sete doenças lado a lado: como estão, quando costumam vir e onde preocupam mais.", "The seven diseases side by side: how they are, when they usually come and where they are most worrying.")}</p></div>
            : <div><h1 key={disease}>{toldOf(s)[disease].name}</h1>{chip}<span key={`${disease}${line.start}`} className={`trend ${line.way > 0 ? "up" : ""}`}>{line.way !== 0 && <Arrow up={line.way > 0} />}{line.start}</span><p>{line.text} {line.places}</p></div>}
          {!general && <nav className="views" aria-label={t("Telas", "Screens")}>{VIEWS.map(([key, icon]) => <button key={key} type="button" aria-current={key === view ? "page" : undefined} onClick={() => change({ view: key })}><Icon name={icon} size={1.5} />{names[key]}</button>)}<Pin on={view} /></nav>}
          <AlertCenter alerts={alerts} notes={notes} onSelect={go} />
        </header>
        <div className="screen">
          {view === "now" && <Situation data={data} scores={scores} focus={focus} onFocus={change} onChoose={choose} />}
          {view === "history" && <History data={data} scores={scores} focus={focus} onFocus={change} />}
          {view === "replay" && <Replay key={disease} data={data} scores={scores} disease={disease} place={focus.place} onChoose={choose} />}
          {view === "overview" && <General data={data} scores={scores} alerts={alerts} place={focus.place} locals={locals} local={local} onChoose={choose} onOpen={open} />}
          {reading && <Method scores={scores} data={data} start={disease} />}
        </div>
        <footer className="foot">{about}</footer>
      </main>
    </div>
  );
}

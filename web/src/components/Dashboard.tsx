"use client";

import { useCallback, useMemo, useState } from "react";
import { addDays, epiWeek, longDate } from "@/lib/format";
import { allAlerts, type Alert, type AllScores } from "@/lib/situation";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { AlertCenter, Strip } from "./Alerts";
import { History } from "./History";
import { Method } from "./Method";
import { Replay } from "./Replay";
import { Respiratory } from "./Respiratory";
import { Situation } from "./Situation";

const VIEWS = [["situacao", "Situação"], ["historico", "Histórico"], ["retrospectiva", "Retrospectiva"], ["respiratorias", "Respiratórias"], ["metodo", "Método"]] as const;
type View = (typeof VIEWS)[number][0];
/** What the reader is looking at. It stays the same from one screen to the next. */
export type Focus = { view: View; disease: Disease; level: Level; /** Nothing until a place is chosen. */ place: number | null };

export function Dashboard({ data, scores }: { data: Snapshot; scores: AllScores }) {
  const [focus, setFocus] = useState<Focus>({ view: "situacao", disease: "dengue", level: "municipality", place: null });
  const { view, disease } = focus, week = epiWeek(data.lastWeek);
  const change = useCallback((next: Partial<Focus>) => setFocus((old) => ({ ...old, ...next })), []);
  const alerts = useMemo(() => allAlerts(data, scores), [data, scores]);
  // Dengue is known by municipality and the others by region, so each one opens on the map that its forecast is for.
  const pick = useCallback((d: Disease) => setFocus((old) => (old.disease === d ? old : { ...old, disease: d, level: d === "dengue" ? "municipality" : "region", place: null })), []);
  const go = useCallback((a: Alert) => setFocus({ view: "situacao", disease: a.disease, level: a.level, place: a.place?.id ?? null }), []);
  return (
    <div className={`shell ${view}`}>
      <header className="bar">
        <div className="brand">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><path d="M2 14.500 6.500 9l3.500 3L18 3.500" fill="none" stroke="#a3d0ef" strokeWidth="1.750" strokeLinejoin="round" strokeLinecap="round" /><circle cx="18" cy="3.500" r="1.900" fill="#f08672" /><path d="M2 18h16" stroke="#56616b" strokeWidth="1.250" /></svg>
          <h1>Outbreak Watch <span>RS</span></h1>
        </div>
        <nav aria-label="Telas">{VIEWS.map(([key, text]) => <button key={key} type="button" aria-current={key === view ? "page" : undefined} onClick={() => change({ view: key })}>{text}</button>)}</nav>
        <p className="status"><span>Semana {week.week} de {week.year}</span><span>Dados até {longDate(addDays(data.lastWeek, 6))}</span></p>
        <AlertCenter alerts={alerts} onSelect={go} />
      </header>
      <main className={view === "respiratorias" || view === "metodo" ? "" : "with-strip"}>
        {view !== "respiratorias" && view !== "metodo" && <Strip data={data} disease={disease} alerts={alerts} onSelect={pick} />}
        {view === "situacao" && <Situation data={data} scores={scores} focus={focus} onFocus={change} />}
        {view === "historico" && <History data={data} scores={scores} focus={focus} onFocus={change} />}
        {view === "retrospectiva" && <Replay key={disease} data={data} scores={scores} disease={disease} />}
        {view === "respiratorias" && <Respiratory data={data} />}
        {view === "metodo" && <Method scores={scores} data={data} />}
      </main>
      <footer className="foot"><span>Estudo independente. Não é um alerta oficial de saúde.</span><span>InfoDengue, Ministério da Saúde, IBGE e NASA</span></footer>
    </div>
  );
}

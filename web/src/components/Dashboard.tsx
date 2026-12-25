"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { addDays, epiWeek, longDate } from "@/lib/format";
import { lede } from "@/lib/lede";
import { DISEASE } from "@/lib/scales";
import { allAlerts, alertsOf, type Alert, type AllScores } from "@/lib/situation";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { AlertCenter, DiseaseList } from "./Alerts";
import { Arrow, Logo } from "./brand";
import { Glyph } from "./Glyph";
import { History } from "./History";
import { Method } from "./Method";
import { Replay } from "./Replay";
import { Respiratory } from "./Respiratory";
import { Situation } from "./Situation";

const VIEWS = [["situacao", "Situação"], ["historico", "Histórico"], ["retrospectiva", "Retrospectiva"]] as const;
const MORE = [["respiratorias", "Respiratórias"], ["metodo", "Método"]] as const;
type View = (typeof VIEWS)[number][0] | (typeof MORE)[number][0];
/** What the reader is looking at. It stays the same from one screen to the next. */
export type Focus = { view: View; disease: Disease; level: Level; /** Nothing until a place is chosen. */ place: number | null };

export function Dashboard({ data, scores }: { data: Snapshot; scores: AllScores }) {
  const [focus, setFocus] = useState<Focus>({ view: "situacao", disease: "dengue", level: "municipality", place: null });
  const { view, disease } = focus, week = epiWeek(data.lastWeek), general = view === "respiratorias" || view === "metodo";
  const change = useCallback((next: Partial<Focus>) => setFocus((old) => ({ ...old, ...next })), []);
  // The same place again, or nothing, clears the choice.
  const choose = useCallback((id: number | null) => setFocus((old) => ({ ...old, place: old.place === id ? null : id })), []);
  const alerts = useMemo(() => allAlerts(data, scores), [data, scores]);
  // Dengue is known by municipality and the others by region, so each one opens on the map that its forecast is for.
  const pick = useCallback((d: Disease) => setFocus((old) => ({ view: old.view === "respiratorias" || old.view === "metodo" ? "situacao" : old.view, ...(old.disease === d ? { disease: d, level: old.level, place: old.place } : { disease: d, level: d === "dengue" ? "municipality" : "region", place: null }) })), []);
  const go = useCallback((a: Alert) => setFocus({ view: "situacao", disease: a.disease, level: a.level, place: a.place?.id ?? null }), []);
  const line = useMemo(() => lede(disease, data.diseases[disease].tally, alertsOf(data, disease, "municipality", scores)), [data, disease, scores]);
  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand"><Logo /><b>Outbreak<br />Watch <small>(RS)</small></b></div>
        <DiseaseList data={data} disease={general ? null : disease} alerts={alerts} onSelect={pick} />
        <nav className="more" aria-label="Sobre os dados">{MORE.map(([key, text]) => <button key={key} type="button" aria-current={key === view ? "page" : undefined} onClick={() => change({ view: key })}>{text}</button>)}<Link href="/marca">Marca</Link></nav>
        <div className="imprint"><Glyph text={String(week.week)} across={13} part={week.week / 52} /><p>Semana {week.week} de {week.year}<br />Dados até {longDate(addDays(data.lastWeek, 6))}</p><p>Estudo independente. Não é um alerta oficial de saúde.</p></div>
      </aside>
      <main>
        <header className="top">
          {general ? <div><h1>{view === "metodo" ? "Método" : "Respiratórias"}</h1><p>{view === "metodo" ? "O que é contado, como cada previsão é feita e quanto ela acerta." : "Covid, influenza, VSR e outros vírus que levaram gente ao hospital, lado a lado."}</p></div>
            : <div><h1>{DISEASE[disease].name}</h1><p>{line.way !== 0 && <Arrow up={line.way > 0} />}<b>{line.start}{line.way || line.start === "Estável" ? "." : ""}</b> {line.text} {line.places}</p></div>}
          {!general && <nav className="views" aria-label="Telas">{VIEWS.map(([key, text]) => <button key={key} type="button" aria-current={key === view ? "page" : undefined} onClick={() => change({ view: key })}>{text}</button>)}</nav>}
          <AlertCenter alerts={alerts} onSelect={go} />
        </header>
        {view === "situacao" && <Situation data={data} scores={scores} focus={focus} onFocus={change} onChoose={choose} />}
        {view === "historico" && <History data={data} scores={scores} focus={focus} onFocus={change} />}
        {view === "retrospectiva" && <Replay key={disease} data={data} scores={scores} disease={disease} />}
        {view === "respiratorias" && <Respiratory data={data} />}
        {view === "metodo" && <Method scores={scores} data={data} />}
      </main>
    </div>
  );
}

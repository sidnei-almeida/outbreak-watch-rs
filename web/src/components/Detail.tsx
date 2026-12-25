"use client";

import { useEffect, useState } from "react";
import { addWeeks, count, decimal, per100k, percent, span } from "@/lib/format";
import { band, RISK } from "@/lib/scales";
import type { History, Level, Place } from "@/lib/types";
import { Columns, ReasonBars } from "./charts";
import { Segmented } from "./ui";

const kept = new Map<string, History>();

function useHistory(level: Level, id: number) {
  const key = `${level}/${id}`;
  const [answer, setAnswer] = useState<{ key: string; history?: History }>({ key: "" });
  useEffect(() => {
    if (kept.has(key)) return;
    const stop = new AbortController();
    fetch(`/api/history/${key}`, { signal: stop.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((history: History) => { kept.set(key, history); setAnswer({ key, history }); })
      .catch((error) => { if (error.name !== "AbortError") setAnswer({ key }); });
    return () => stop.abort();
  }, [key]);
  const history = kept.get(key);
  return { history, failed: !history && answer.key === key };
}

export function Detail({ level, place, lastWeek, lastComplete }: { level: Level; place: Place; lastWeek: string; lastComplete: string }) {
  const { history, failed } = useHistory(level, place.id);
  const [range, setRange] = useState<"104" | "9999">("104");
  const risk = band(RISK, place.chance);
  return (
    <div className="detail">
      <div className="who">
        <div>
          <h3>{level === "region" ? `Região de ${place.name}` : place.name}</h3>
          <p>{place.within} · {count(place.people)} hab.{place.altitude !== null && ` · ${count(place.altitude)} m`}</p>
        </div>
        {place.already && <span className="flag">Já em nível de surto</span>}
      </div>
      <div className="figure">
        <div><strong>{percent(place.chance)}</strong><span><i style={{ background: risk.color }} />{risk.name}</span></div>
        <p>Surto de dengue entre {span(addWeeks(lastWeek, 1), 4).replace(" – ", " e ")}</p>
        <dl>
          <div><dt>Casos, {span(addWeeks(lastComplete, -3), 4)}</dt><dd>{count(place.cases)}</dd></div>
          <div><dt>Por 100 mil hab.</dt><dd>{decimal(per100k(place.cases, place.people))}</dd></div>
        </dl>
      </div>
      <h4>O que pesa na previsão</h4>
      <ReasonBars reasons={place.reasons} />
      <div className="row"><h4>Notificações por semana</h4><Segmented label="Período" value={range} options={[["104", "2 anos"], ["9999", "Desde 2015"]]} onChange={setRange} /></div>
      {history ? (
        <Columns
          first={history.first} weeks={Number(range)} complete={lastComplete} label={`Notificações de dengue em ${place.name}`}
          series={[{ name: "Notificados", color: "#5b9fd0", values: history.notified }]} extra={(i) => [["Prováveis", count(history.probable[i])]]}
        />
      ) : <div className="chart waiting">{failed ? "Não consegui carregar o histórico. Escolha o local de novo." : "Carregando histórico"}</div>}
    </div>
  );
}

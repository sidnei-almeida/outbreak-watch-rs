"use client";

import { useState } from "react";
import { addWeeks, change, count, decimal, per100k, percent, span } from "@/lib/format";
import { band, DISEASE, RISK } from "@/lib/scales";
import type { Alert, Place } from "@/lib/situation";
import type { Disease, Level, Outlook } from "@/lib/types";
import { useWeekly } from "@/lib/useWeekly";
import { Mark } from "./Alerts";
import { Columns, ReasonBars } from "./charts";
import { Segmented } from "./ui";

export const titleOf = (place: Place, disease: Disease, level: Level) => (level === "region" && disease !== "mpox" ? `Região de ${place.name}` : place.name);

export function Detail({ disease, level, place, outlook, alert }: { disease: Disease; level: Level; place: Place; outlook: Outlook; alert?: Alert }) {
  const rare = disease === "mpox", { forecast, lastComplete } = outlook, { event, name } = DISEASE[disease];
  const weekly = useWeekly(disease, level, rare ? null : place.id), course = rare ? outlook.state : weekly.course;
  const [range, setRange] = useState<"104" | "9999">("104");
  const [now, before, year, , deaths] = place.tally, risk = band(RISK, place.chance ?? 0), years = Object.keys(place.years ?? {}).map(Number).sort((a, b) => b - a);
  // Only dengue has a forecast smaller than a region.
  const lent = level === "municipality" && disease !== "dengue";
  return (
    <div className="detail">
      <div className="who">
        <div>
          <h3>{titleOf(place, disease, level)}</h3>
          <p>{place.within} · {count(place.people)} hab.{place.altitude !== null && ` · ${count(place.altitude)} m`}</p>
        </div>
      </div>
      {alert && <p className={`alert ${alert.grade}`}><Mark grade={alert.grade} size={16} />{alert.reason}</p>}
      <div className="figure">
        {place.chance === null || !forecast
          ? <><div><strong className="none">Sem previsão</strong></div><p>O arquivo do Ministério está atrasado demais</p></>
          : <><div><strong>{percent(place.chance)}</strong><span><i style={{ background: risk.color }} />{risk.name}</span></div>
            <p>Chance de {event}{lent && " na região"}, {span(forecast.first, 4).replace(" – ", " a ")}</p></>}
        <dl>
          {rare ? years.slice(0, 3).map((y) => <div key={y}><dt>Casos em {y}</dt><dd>{count(place.years![y])}</dd></div>) : <>
            <div><dt>Casos, {span(addWeeks(lastComplete, -3), 4)}</dt><dd>{count(now)}<small>{change(now, before).text}</small></dd></div>
            <div><dt>Por 100 mil hab.</dt><dd>{decimal(per100k(now, place.people))}</dd></div>
            <div><dt>Casos em 12 meses</dt><dd>{count(year)}</dd></div>
            <div><dt>Mortes em 12 meses</dt><dd>{count(deaths)}</dd></div>
          </>}
        </dl>
      </div>
      {place.reasons && <><h4>O que pesa na previsão{lent && " da região"}</h4><ReasonBars reasons={place.reasons} /></>}
      <div className="row"><h4>{rare ? "Casos por semana no estado inteiro" : "Casos por semana"}</h4><Segmented label="Período" value={range} options={[["104", "2 anos"], ["9999", disease === "dengue" ? "Desde 2015" : "Desde 2019"]]} onChange={setRange} /></div>
      {course ? (
        <Columns
          first={course.first} weeks={Number(range)} complete={lastComplete} label={`${name} por semana, ${place.name}`} series={[{ name: "Casos", color: "#5b9fd0", values: course.cases }]}
          extra={(i) => [...(course.probable ? [["Prováveis", count(course.probable[i])] as [string, string]] : []), ["Mortes", count(course.deaths[i])]]}
        />
      ) : <div className="chart waiting">{weekly.failed ? "Não consegui carregar o histórico. Escolha o local de novo." : "Carregando histórico"}</div>}
    </div>
  );
}

"use client";

import { useState } from "react";
import { addWeeks, count, decimal, per100k, span } from "@/lib/format";
import { C } from "@/lib/palette";
import { band, DISEASE, RISK } from "@/lib/scales";
import type { Alert, Place } from "@/lib/situation";
import type { Disease, Level, Outlook } from "@/lib/types";
import { useWeekly } from "@/lib/useWeekly";
import { Mark } from "./Alerts";
import { Dial, Move } from "./brand";
import { Num } from "./Glyph";
import { Columns, MonthGrid, ReasonDots } from "./charts";
import { Icon } from "./Icon";
import { Scroll } from "./Scroll";
import { Segmented } from "./ui";

export const titleOf = (place: Place, disease: Disease, level: Level) => (level === "region" && disease !== "mpox" ? `Região de ${place.name}` : place.name);

export function Detail({ disease, level, place, outlook, alert, lead, onClear, onMonths }: { disease: Disease; level: Level; place: Place; outlook: Outlook; alert?: Alert; /** Why this place is here, when nobody chose it. */ lead?: string; onClear: () => void; onMonths: () => void }) {
  const rare = disease === "mpox", { forecast, lastComplete } = outlook, { event, name } = DISEASE[disease];
  const weekly = useWeekly(disease, level, rare ? null : place.id), course = rare ? outlook.state : (weekly.course ?? weekly.last);
  const [range, setRange] = useState<"104" | "9999">("104");
  const [now, before, year, , deaths] = place.tally, years = Object.keys(place.years ?? {}).map(Number).sort((a, b) => b - a);
  // Only dengue has a forecast smaller than a region.
  const lent = level === "municipality" && disease !== "dengue";
  // Few cases need few rows of dots. What the chart leaves goes to the months.
  const most = Math.max(1, ...(course?.cases.slice(-Number(range)) ?? []));
  return (
    <section className={`panel detail ${alert?.grade ?? ""}`} style={{ "--most": most } as React.CSSProperties} aria-label="Local selecionado"><Scroll>
      <header className="who">
        <div>{lead && <span className="lead">{lead}</span>}<h2>{place.name}</h2><p>{level === "region" && !rare && "Região de saúde "}{place.within}, {count(place.people)} hab.</p></div>
        <div className="acts">
        <button type="button" className="go" onClick={onMonths}>Mês a mês<Icon name="right" size={1.5} /></button>
        {!lead && <button type="button" className="clear" aria-label="Limpar a seleção" onClick={onClear}><Icon name="close" size={1.7} /></button>}
        </div>
      </header>
      {alert && <p className="alert"><Mark grade={alert.grade} size={16} />{alert.reason}</p>}
      <div className="reading">
        {place.chance === null || !forecast ? <p className="none">Sem previsão: o arquivo do Ministério está atrasado demais.</p> : <figure className="lens"><Dial chance={place.chance} label={`Chance de ${event}`} /><figcaption><span>Chance de {event}{lent && " na região"}</span><b>{band(RISK, place.chance).name}</b><small>{span(forecast.first, 4)}</small></figcaption></figure>}
        <dl>
          {rare ? years.slice(0, 3).map((y, i) => <div key={y} className={i ? "" : "first"}><dt>Casos em {y}</dt><dd>{i ? count(place.years![y]) : <Num>{count(place.years![y])}</Num>}</dd></div>) : <>
            <div className="first"><dt>Casos, <span>{span(addWeeks(lastComplete, -3), 4)}</span></dt><dd><Num>{count(now)}</Num><Move now={now} before={before} /></dd></div>
            <div><dt>Por 100 mil hab.</dt><dd>{decimal(per100k(now, place.people))}</dd></div>
            <div><dt>Casos em 12 meses</dt><dd>{count(year)}</dd></div>
            <div><dt>Mortes em 12 meses</dt><dd>{count(deaths)}</dd></div>
          </>}
        </dl>
      </div>
      {place.reasons && <><h3>O que pesa na previsão{lent && " da região"}</h3><ReasonDots reasons={place.reasons} /></>}
      <div className="row"><h3>{rare ? "Casos por semana no estado inteiro" : "Casos por semana"}</h3><Segmented label="Período" value={range} options={[["104", "2 anos"], ["9999", disease === "dengue" ? "Desde 2015" : "Desde 2019"]]} onChange={setRange} /></div>
      {course && !weekly.failed ? (
        <Columns stale={!rare && !weekly.course}
          first={course.first} weeks={Number(range)} complete={lastComplete} label={`${name} por semana, ${place.name}`} series={[{ name: "Casos", color: C.white, values: course.cases }]}
          extra={(i) => [...(course.probable ? [["Prováveis", count(course.probable[i])] as [string, string]] : []), ["Mortes", count(course.deaths[i])]]}
        />
      ) : <div className="chart waiting">{weekly.failed ? "Não consegui carregar o histórico. Escolha o local de novo." : "Carregando histórico"}</div>}
      {course && !weekly.failed && <><h3>{rare ? "Casos por mês no estado inteiro" : "Casos por mês"}</h3><MonthGrid first={course.first} cases={course.cases} lastComplete={lastComplete} /></>}
    </Scroll></section>
  );
}

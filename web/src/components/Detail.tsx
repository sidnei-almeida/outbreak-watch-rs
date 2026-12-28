"use client";

import { useState } from "react";
import { addWeeks, per100k } from "@/lib/format";
import type { Say } from "@/lib/say";
import { band, eventsOf, isCalm, riskOf, toldOf } from "@/lib/scales";
import type { Alert, Place } from "@/lib/situation";
import type { Disease, Level, Outlook } from "@/lib/types";
import { useWeekly } from "@/lib/useAsked";
import { Mark } from "./Alerts";
import { Dial, Move } from "./brand";
import { Num } from "./Glyph";
import { Columns, MonthGrid, ReasonDots } from "./charts";
import { Icon } from "./Icon";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { Segmented } from "./ui";

export const titleOf = (s: Say, place: Place, disease: Disease, level: Level) => (level === "region" && disease !== "mpox" ? s.region(place.name) : place.name);

export function Detail({ disease, level, place, outlook, alert, lead, onClear, onMonths }: { disease: Disease; level: Level; place: Place; outlook: Outlook; alert?: Alert; /** Why this place is here, when nobody chose it. */ lead?: string; onClear: () => void; onMonths: () => void }) {
  const rare = disease === "mpox", { forecast, lastComplete } = outlook, s = useSay(), { t, count, span } = s, { name } = toldOf(s)[disease], event = eventsOf(s)[disease], casesByMonth = t("Casos por mês", "Cases by month"), casesByWeek = t("Casos por semana", "Cases by week"), whole = t(" no estado inteiro", " in the whole state");
  const weekly = useWeekly(disease, level, rare ? null : place.id), course = rare ? outlook.state : (weekly.answer ?? weekly.last);
  const [range, setRange] = useState<"104" | "9999">("104");
  const [now, before, year, , deaths] = place.tally, years = Object.keys(place.years ?? {}).map(Number).sort((a, b) => b - a);
  // Only dengue has a forecast smaller than a region.
  const lent = level === "municipality" && disease !== "dengue";
  // Few cases need few rows of dots. What the chart leaves goes to the months.
  return (
    <section className={`panel detail ${alert?.grade ?? ""}`} aria-label={t("Local selecionado", "Selected place")}><Scroll>
      <header className="who">
        <div>{lead && <span className="lead">{lead}</span>}<h2 key={place.id}>{place.name}</h2><p>{level === "region" && !rare && t("Região de saúde ", "Health region ")}{place.within}, {count(place.people)} {t("hab.", "people")}</p></div>
        <div className="acts">
        <button type="button" className="go" onClick={onMonths}>{rare ? t("Ano a ano", "Year by year") : t("Mês a mês", "Month by month")}<Icon name="right" size={1.5} /></button>
        {!lead && <button type="button" className="clear" aria-label={t("Limpar a seleção", "Clear the selection")} onClick={onClear}><Icon name="close" size={1.7} /></button>}
        </div>
      </header>
      {alert && <p className="alert"><Mark grade={alert.grade} size={16} />{alert.reason}</p>}
      <div className="reading">
        {place.chance === null || !forecast ? <p className="none">{t("Sem previsão: o arquivo do Ministério está atrasado demais.", "No forecast: the Ministry’s data is too far behind.")}</p> : <figure className="lens"><Dial chance={place.chance} label={event.chance} calm={isCalm(disease)} /><figcaption><span>{event.chance}{lent && t(" na região", " in the region")}</span><b>{band(riskOf(s), place.chance).name}</b><small>{span(forecast.first, 4)}</small></figcaption></figure>}
        <dl>
          {rare ? years.slice(0, 3).map((y, i) => <div key={y} className={i ? "" : "first"}><dt>{t("Casos em", "Cases in")} {y}</dt><dd>{i ? count(place.years![y]) : <Num>{count(place.years![y])}</Num>}</dd></div>) : <>
            <div className="first"><dt>{disease === "dengue" ? t("Notificações", "Notifications") : t("Casos", "Cases")}, <span>{span(addWeeks(lastComplete, -3), 4)}</span></dt><dd><Num>{count(now)}</Num><Move now={now} before={before} /></dd></div>
            <div><dt>{t("Por 100 mil hab.", "Per 100,000 people")}</dt><dd>{s.decimal(per100k(now, place.people))}</dd></div>
            <div><dt>{t("Casos em 12 meses", "Cases in 12 months")}</dt><dd>{count(year)}</dd></div>
            <div><dt>{t("Mortes em 12 meses", "Deaths in 12 months")}</dt><dd>{count(deaths)}</dd></div>
          </>}
        </dl>
      </div>
      {place.reasons && <><h3>{t("O que pesa na previsão", "What weighs on the forecast")}{lent && t(" da região", " of the region")}</h3><ReasonDots reasons={place.reasons} /></>}
      <div className="row"><h3>{casesByWeek}{rare && whole}</h3><Segmented label={t("Período", "Period")} value={range} options={[["104", t("2 anos", "2 years")], ["9999", `${t("Desde", "Since")} ${disease === "dengue" ? 2015 : 2019}`]]} onChange={setRange} /></div>
      {course && !weekly.failed ? (
        <Columns stale={!rare && !weekly.answer}
          first={course.first} weeks={Number(range)} complete={lastComplete} label={`${name} ${t("por semana", "by week")}, ${place.name}`} values={course.cases}
          extra={(i) => [...(course.probable ? [[t("Prováveis", "Probable"), count(course.probable[i])] as [string, string]] : []), [t("Mortes", "Deaths"), count(course.deaths[i])]]}
        />
      ) : <div className="chart waiting">{weekly.failed ? t("Não consegui carregar o histórico. Escolha o local de novo.", "The history could not be loaded. Choose the place again.") : t("Carregando histórico", "Loading history")}</div>}
      {course && !weekly.failed && <><h3>{casesByMonth}{rare && whole}</h3><MonthGrid first={course.first} cases={course.cases} lastComplete={lastComplete} waits={!rare && !weekly.answer} /></>}
    </Scroll></section>
  );
}

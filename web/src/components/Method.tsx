"use client";

import { useState } from "react";
import { epiWeek } from "@/lib/format";
import { HEALTH, recipesOf, signalsOf, sourcesOf } from "@/lib/method";
import { DISEASES } from "@/lib/places";
import { low } from "@/lib/say";
import { DISEASE, eventsOf, gradesOf, isCalm, riskOf, ruleText, toldOf } from "@/lib/scales";
import { precisionsOf, ruleOf, skillOf, type AllScores } from "@/lib/situation";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { Mark } from "./Alerts";
import { Confidence, ScoreLine } from "./brand";
import { Fifty, Honesty } from "./charts";
import { Num } from "./Glyph";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { Panel, Segmented, useTip } from "./ui";

const FIRST = 2010;
const whole = (part: number) => String(Math.round(part * 100));

/** How each disease is forecast, from the source to the alert. The one that is chosen on top fills everything below. */
export function Method({ scores, data, start }: { scores: AllScores; data: Snapshot; start: Disease }) {
  const s = useSay(), { t } = s, told = toldOf(s), [disease, setDisease] = useState(start), [level, setLevel] = useState<Level>("municipality");
  const { alert } = DISEASE[disease], { name } = told[disease], recipe = recipesOf(s)[disease], risk = riskOf(s), names = gradesOf(s), dengue = disease === "dengue", calm = isCalm(disease), cut = `${whole(alert)}%`;
  const score = dengue ? scores.dengue[level] : scores.others[disease], warned = score.warnings.find((w) => w.from === alert)!;
  const levels = dengue && <Segmented label={t("Nível", "Level")} value={level} options={[["municipality", t("Municípios", "Municipalities")], ["region", t("Regiões", "Regions")]]} onChange={setLevel} />;
  const grades = [
    ["critical", names.critical, t(`já passou do limite, com 10 casos ou mais, e tem ${cut} de chance ou mais de continuar`, `already past the limit, with 10 cases or more and at least a ${cut} chance of continuing`), !calm], ["serious", names.serious, t("o mesmo com menos de 10 casos, ou chance de 50% ou mais", "the same with fewer than 10 cases, or a chance of 50% or more"), !calm],
    ["warning", names.warning, t(`chance de ${cut} ou mais, ou casos que dobraram no estado`, `a chance of ${cut} or more, or cases that doubled in the state`), true], ["past", t("Nota", "Note"), t(`passou do limite, mas a chance é menor que ${cut}. Não conta como alerta`, `past the limit, but with a chance under ${cut}. It does not count as an alert`), !calm],
  ] as const;
  return (
    <div className="method">
      <div className="which" role="group" aria-label={t("Doença", "Disease")}>
        {DISEASES.map((d) => <button key={d} type="button" aria-pressed={d === disease} onClick={() => setDisease(d)}><b>{told[d].name}</b><small>{t("Confiança", "Confidence")}</small><Confidence trust={skillOf(d, scores).trust} /></button>)}
      </div>

      <Panel title={t("1. De onde vêm os dados", "1. Where the data comes from")} note={`${t("Tudo público e aberto. Em branco, o que entra na previsão de", "All of it public and open. In white, what goes into the forecast of")} ${disease === "rsv" ? name : low(name)}`} className="origins"><Sources disease={disease} last={epiWeek(data.lastWeek).year} /></Panel>

      <Panel title={t("2. O que é previsto", "2. What is forecast")} note={recipe.where} className="recipe">
        <Scroll>
          <p className="promise">{t("A chance de ter", "The chance of having")} {ruleText(s, disease, ruleOf(disease, scores))}.</p>
          <dl>
            <div><dt>{t("Limite", "Limit")}</dt><dd>{dengue ? t("A partir dele, o Ministério da Saúde chama a incidência de média", "From there on, the Ministry of Health calls the incidence medium") : t("Não há um oficial. Este é do estudo", "There is no official one. This one was set by the study")}</dd></div>
            <div><dt>{t("Um caso é", "A case is")}</dt><dd>{recipe.counts}</dd></div>
            <div><dt>{t("Modelo", "Model")}</dt><dd>{recipe.model}</dd></div>
            <div><dt>{t("Aprende com", "Learns from")}</dt><dd>{recipe.learns}</dd></div>
          </dl>
          <h3>{t("O que o modelo olha", "What the model looks at")}</h3>
          <p className="idea">{recipe.idea}</p>
          <ul className="signals">
            {(Object.entries(signalsOf(s)) as [(typeof recipe.signals)[number], string][]).map(([key, text]) => { const on = recipe.signals.includes(key), never = key === "weather" || key === "ocean"; return <li key={key} className={on ? "on" : ""}><i /><span>{text}</span>{never && <small>{t("testado, não ajudou", "tested, did not help")}</small>}<em className="unseen">{on ? t(", usa", ", used") : t(", não usa", ", not used")}</em></li>; })}
          </ul>
        </Scroll>
      </Panel>

      <Panel title={t("3. Quanto acerta", "3. How well it does")} note={dengue ? t("Temporadas de 2018/19 até hoje", "Seasons from 2018/19 until today") : t("Previsões de 2023 até hoje", "Forecasts from 2023 until today")} tools={levels} className="hits">
        <ul className="shares">
          <li><Num>{`${whole(warned.right)}%`}</Num><p>{t("dos avisos se confirmaram", "of the alerts came true")}</p><Fifty part={warned.right} label={t(`${whole(warned.right)} de cada 100 avisos se confirmaram`, `${whole(warned.right)} of every 100 alerts came true`)} /></li>
          <li><Num>{`${whole(warned.found)}%`}</Num><p>{eventsOf(s)[disease].ofMany} {t("tiveram aviso", "had an alert")}</p><Fifty part={warned.found} label={t(`${whole(warned.found)} de cada 100 tiveram aviso`, `${whole(warned.found)} of every 100 had an alert`)} /></li>
        </ul>
        <h3>{t("Contra duas regras simples", "Against two simple rules")}</h3>
        <ScoreLine {...precisionsOf(disease, level, scores)} />
        <p className="aside">{t("Precisão média, de 0 a 1. Quanto maior, melhor.", "Average precision, from 0 to 1. The higher, the better.")}</p>
      </Panel>

      <Panel title={t("4. A chance se confirma?", "4. Does the chance come true?")} note={t("Dentro da moldura, a previsão acertou em cheio", "Inside the frame, the forecast was spot on")} tools={levels} className="honest"><Honesty bands={score.bands} /></Panel>

      <Panel title={t("5. O que vira alerta", "5. What becomes an alert")} note={calm ? t(`${name} nunca fica em vermelho: a previsão é de um único caso`, `${name} is never red: what is forecast is a single case`) : t("Todo alerta depende da previsão", "Every alert depends on the forecast")} className="grades">
        <ul className="levels">{grades.map(([grade, title, text, on]) => <li key={grade} className={on ? "" : "out"}><Mark grade={grade} /><b>{title}</b><span>{on ? text : t("não se aplica", "does not apply")}</span></li>)}</ul>
        <h3>{t("Níveis de chance, com nomes deste estudo", "Chance levels, named by this study")}</h3>
        <ul className="bands">{risk.map((r) => <li key={r.name}><i style={{ background: r.color }} /><b>{r.name}</b><span>{r.text}</span></li>)}</ul>
      </Panel>

      <Panel title={t("6. Onde erra, e como foi testado", "6. Where it fails, and how it was tested")} className="limits">
        <Scroll><dl>
          <div><dt>{t("Onde erra", "Where it fails")}</dt><dd>{recipe.misses}</dd></div>
          <div><dt>{t("O teste", "The test")}</dt><dd>{dengue ? t("Cada temporada foi prevista por um modelo que só viu as anteriores.", "Each season was forecast by a model that had only seen the ones before.") : t("Cada semana foi prevista só com o que se sabia até ela. A receita foi escolhida nos mesmos anos, então o acerto real pode ser um pouco menor.", "Each week was forecast only with what was known by then. The recipe was chosen on the same years, so the real scores may be a little lower.")} {t("As semanas novas entram incompletas, como estavam na época.", "The new weeks go in incomplete, as they were at the time.")}</dd></div>
          <div><dt>{t("Semanas novas", "New weeks")}</dt><dd>{t(`As ${dengue ? "duas" : "três"} últimas ainda estão chegando e ficam fora dos números da tela. Na previsão elas entram, com o atraso levado em conta.`, `The last ${dengue ? "two" : "three"} are still coming in, so they stay out of the numbers on the screen. The forecast does use them, and allows for the delay.`)}</dd></div>
          <div><dt>{t("Atualização", "Updates")}</dt><dd>{t("Toda terça e sexta de manhã. Previsão publicada não é alterada depois.", "Every Tuesday and Friday morning. A published forecast is never changed afterwards.")}</dd></div>
        </dl></Scroll>
      </Panel>
    </div>
  );
}

/** One light for each year of each source. */
function Sources({ disease, last }: { disease: Disease; last: number }) {
  const s = useSay(), { t } = s, { show, hide, tip } = useTip(), years = Array.from({ length: last - FIRST + 1 }, (_, i) => FIRST + i), { since } = recipesOf(s)[disease];
  return (
    <div className="sources" style={{ "--years": years.length } as React.CSSProperties} onPointerLeave={hide}>
      <p className="axis"><span>{FIRST}</span><span>{last}</span></p>
      <ul>
        {sourcesOf(s).map((from) => {
          const on = from.used.includes(disease), start = from.group === HEALTH ? Math.max(from.since!, since) : from.since!;
          return (
            <li key={from.key} className={on ? "on" : ""}>
              <a href={from.url} target="_blank" rel="noreferrer" onPointerMove={(e) => show(e, <><strong>{from.by}, {from.pace}</strong><p>{from.about}</p><p>{t("Clique para abrir a fonte.", "Click to open the source.")}</p></>)}>
                <b>{from.name}</b><small>{from.by}<span>, {from.pace}</span></small>
                {from.since === null ? <em>{t("não muda com o ano", "same every year")}</em> : <span className="years" role="img" aria-label={`${t("Desde", "Since")} ${from.since}`}>{years.map((y) => <i key={y} className={y < from.since! ? "none" : on && y >= start ? "lit" : ""} />)}</span>}
              </a>
            </li>
          );
        })}
      </ul>
      {tip}
    </div>
  );
}

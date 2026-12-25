"use client";

import { useState } from "react";
import { epiWeek } from "@/lib/format";
import { HEALTH, RECIPES, SIGNALS, SOURCES } from "@/lib/method";
import { DISEASES } from "@/lib/places";
import { DISEASE, isCalm, RISK, ruleText } from "@/lib/scales";
import { precisionsOf, ruleOf, skillOf, type AllScores } from "@/lib/situation";
import type { Disease, Level, Snapshot } from "@/lib/types";
import { Mark } from "./Alerts";
import { Confidence, ScoreLine } from "./brand";
import { Fifty, Honesty } from "./charts";
import { Num } from "./Glyph";
import { Scroll } from "./Scroll";
import { Panel, Segmented, useTip } from "./ui";

const FIRST = 2010, MANY = { surto: "surtos", alta: "altas", "caso novo": "casos novos" } as const;
const whole = (part: number) => String(Math.round(part * 100));

/** How each disease is forecast, from the source to the alert. The one that is chosen on top fills everything below. */
export function Method({ scores, data, start }: { scores: AllScores; data: Snapshot; start: Disease }) {
  const [disease, setDisease] = useState(start), [level, setLevel] = useState<Level>("municipality");
  const { name, event, alert, cases } = DISEASE[disease], recipe = RECIPES[disease], dengue = disease === "dengue", calm = isCalm(disease), cut = `${whole(alert)}%`;
  const score = dengue ? scores.dengue[level] : scores.others[disease], warned = score.warnings.find((w) => w.from === alert)!;
  const levels = dengue && <Segmented label="Nível" value={level} options={[["municipality", "Municípios"], ["region", "Regiões"]]} onChange={setLevel} />;
  const grades = [
    ["critical", "Grave", `já passou do limite, com 10 casos ou mais, e tem ${cut} de chance ou mais de continuar`, !calm], ["serious", "Alerta", "o mesmo com menos de 10 casos, ou chance de 50% ou mais", !calm],
    ["warning", "Atenção", `chance de ${cut} ou mais, ou casos que dobraram no estado`, true], ["past", "Nota", `passou do limite, mas a chance é menor que ${cut}. Não conta como alerta`, !calm],
  ] as const;
  return (
    <div className="method">
      <div className="which" role="group" aria-label="Doença">
        {DISEASES.map((d) => <button key={d} type="button" aria-pressed={d === disease} onClick={() => setDisease(d)}><b>{DISEASE[d].name}</b><small>Confiança</small><Confidence name={skillOf(d, scores).name} /></button>)}
      </div>

      <Panel title="1. De onde vêm os dados" note={`Tudo público e aberto. Em branco, o que entra na previsão de ${name.toLowerCase().replace("vsr", "VSR")}`} className="origins"><Sources disease={disease} last={epiWeek(data.lastWeek).year} /></Panel>

      <Panel title="2. O que é previsto" note={recipe.where} className="recipe">
        <Scroll>
          <p className="promise">A chance de ter {ruleText(disease, ruleOf(disease, scores))}.</p>
          <dl>
            <div><dt>Limite</dt><dd>{dengue ? "A partir dele, o Ministério da Saúde chama a incidência de média" : "Não há um oficial. Este é do estudo"}</dd></div>
            <div><dt>Um caso é</dt><dd>{recipe.counts}</dd></div>
            <div><dt>Modelo</dt><dd>{recipe.model}</dd></div>
            <div><dt>Aprende com</dt><dd>{recipe.learns}</dd></div>
          </dl>
          <h3>O que o modelo olha</h3>
          <p className="idea">{recipe.idea}</p>
          <ul className="signals">
            {(Object.entries(SIGNALS) as [keyof typeof SIGNALS, string][]).map(([key, text]) => { const on = recipe.signals.includes(key), never = key === "weather" || key === "ocean"; return <li key={key} className={on ? "on" : ""}><i /><span>{text}</span>{never && <small>testado, não ajudou</small>}<em className="unseen">{on ? ", usa" : ", não usa"}</em></li>; })}
          </ul>
        </Scroll>
      </Panel>

      <Panel title="3. Quanto acerta" note={dengue ? "Temporadas de 2018/19 até hoje" : "Previsões de 2023 até hoje"} tools={levels} className="hits">
        <ul className="shares">
          <li><Num>{`${whole(warned.right)}%`}</Num><p>dos avisos se confirmaram</p><Fifty part={warned.right} label={`${whole(warned.right)} de cada 100 avisos se confirmaram`} /></li>
          <li><Num>{`${whole(warned.found)}%`}</Num><p>{event === "alta" ? "das" : "dos"} {MANY[event]} tiveram aviso</p><Fifty part={warned.found} label={`${whole(warned.found)} de cada 100 tiveram aviso`} /></li>
        </ul>
        <h3>Contra duas regras simples</h3>
        <ScoreLine {...precisionsOf(disease, level, scores)} />
        <p className="aside">Precisão média, de 0 a 1. Quanto maior, melhor.</p>
      </Panel>

      <Panel title="4. A chance se confirma?" note="Dentro da moldura, a previsão acertou em cheio" tools={levels} className="honest"><Honesty bands={score.bands} /></Panel>

      <Panel title="5. O que vira alerta" note={calm ? `${name} nunca fica em vermelho: a previsão é de um único ${cases[0].split(" ")[0]}` : "Todo alerta depende da previsão"} className="grades">
        <ul className="levels">{grades.map(([grade, title, text, on]) => <li key={grade} className={on ? "" : "out"}><Mark grade={grade} /><b>{title}</b><span>{on ? text : "não se aplica"}</span></li>)}</ul>
        <h3>Níveis de chance, com nomes deste estudo</h3>
        <ul className="bands">{RISK.map((r) => <li key={r.name}><i style={{ background: r.color }} /><b>{r.name}</b><span>{r.text}</span></li>)}</ul>
      </Panel>

      <Panel title="6. Onde erra, e como foi testado" className="limits">
        <Scroll><dl>
          <div><dt>Onde erra</dt><dd>{recipe.misses}</dd></div>
          <div><dt>O teste</dt><dd>{dengue ? "Cada temporada foi prevista por um modelo que só viu as anteriores." : "Cada semana foi prevista só com o que se sabia até ela. A receita foi escolhida nos mesmos anos, então o acerto real pode ser um pouco menor."} As semanas novas entram incompletas, como estavam na época.</dd></div>
          <div><dt>Semanas novas</dt><dd>As {dengue ? "duas" : "três"} últimas ainda estão chegando e ficam fora dos números da tela. Na previsão elas entram, com o atraso levado em conta.</dd></div>
          <div><dt>Atualização</dt><dd>Toda terça e sexta de manhã. Previsão publicada não é alterada depois.</dd></div>
        </dl></Scroll>
      </Panel>
    </div>
  );
}

/** One light for each year of each source. */
function Sources({ disease, last }: { disease: Disease; last: number }) {
  const { show, hide, tip } = useTip(), years = Array.from({ length: last - FIRST + 1 }, (_, i) => FIRST + i), { since } = RECIPES[disease];
  return (
    <div className="sources" style={{ "--years": years.length } as React.CSSProperties} onPointerLeave={hide}>
      <p className="axis"><span>{FIRST}</span><span>{last}</span></p>
      <ul>
        {SOURCES.map((s) => {
          const on = s.used.includes(disease), from = s.by === HEALTH ? Math.max(s.since!, since) : s.since!;
          return (
            <li key={s.key} className={on ? "on" : ""}>
              <a href={s.url} target="_blank" rel="noreferrer" onPointerMove={(e) => show(e, <><strong>{s.by}, {s.pace}</strong><p>{s.about}</p><p>Clique para abrir a fonte.</p></>)}>
                <b>{s.name}</b><small>{s.by}<span>, {s.pace}</span></small>
                {s.since === null ? <em>não muda com o ano</em> : <span className="years" role="img" aria-label={`Desde ${s.since}`}>{years.map((y) => <i key={y} className={y < s.since! ? "none" : on && y >= from ? "lit" : ""} />)}</span>}
              </a>
            </li>
          );
        })}
      </ul>
      {tip}
    </div>
  );
}

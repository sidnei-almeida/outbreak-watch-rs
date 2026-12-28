"use client";

import { epiWeek, weeksBetween } from "@/lib/format";
import { DISEASES } from "@/lib/places";
import { GRADE, gradesOf, toldOf } from "@/lib/scales";
import type { Alert, Grade } from "@/lib/situation";
import { fromRegion, type Local } from "@/lib/local";
import type { Course, Disease, Snapshot } from "@/lib/types";
import { Move } from "./brand";
import { Icon } from "./Icon";
import { Spark } from "./charts";
import { useSay } from "./Say";
import { Scroll } from "./Scroll";
import { usePopover } from "./ui";

const GRADES: Grade[] = ["critical", "serious", "warning"];

/** Three by three pixels, by grade: all of them, a cross, only the edge, or only the corners. The shape says it without the colour, and the map draws the same ones. */
export const SHAPES: Record<Grade, { edge: string; core: string }> = (() => {
  const draw = (cells: number[]) => cells.map((i) => `M${(i % 3) * 7 - 10} ${Math.floor(i / 3) * 7 - 10}h6v6h-6z`).join("");
  return { critical: { edge: draw([0, 1, 2, 3, 5, 6, 7, 8]), core: draw([4]) }, serious: { edge: draw([1, 3, 4, 5, 7]), core: "" }, warning: { edge: draw([0, 1, 2, 3, 5, 6, 7, 8]), core: "" }, past: { edge: draw([0, 2, 6, 8]), core: "" } };
})();
export function Mark({ grade, size = 13 }: { grade: Grade; size?: number }) {
  const color = GRADE[grade], name = gradesOf(useSay())[grade], { edge, core } = SHAPES[grade];
  return <svg className="mark" width={size} height={size} viewBox="-10 -10 20 20" role="img" aria-label={name}><path d={edge} fill={color} />{core && <path d={core} fill="#fff" />}</svg>;
}

/** How many alerts of each grade, or nothing at all. */
export function Tallies({ alerts }: { alerts: Alert[] }) {
  return <span className="tallies">{GRADES.map((g) => { const n = alerts.filter((a) => a.grade === g).length; return n > 0 && <span key={g}><Mark grade={g} />{n}</span>; })}</span>;
}

/** Every disease, always in sight: whether it needs a look, how its last half year went, how many cases, and which way they go. */
export function DiseaseList({ data, disease, alerts, locals, courses, onSelect }: { data: Snapshot; disease: Disease | null; alerts: Alert[]; /** Only for a chosen place. */ locals: Local[] | null; courses?: Partial<Record<Disease, Course>>; onSelect: (disease: Disease) => void }) {
  const s = useSay(), { t, count } = s, told = toldOf(s);
  return (
    <div className="diseases" role="group" aria-label={t("Doença", "Disease")}>
      {DISEASES.map((d) => {
        const own = locals?.find((l) => l.d === d), year = epiWeek(data.diseases[d].lastComplete).year, rare = own && d === "mpox";
        const { state, lastComplete } = data.diseases[d], [now, before] = own?.place.tally ?? data.diseases[d].tally, course = own ? courses?.[d] : state, end = weeksBetween(state.first, lastComplete) + 1, mine = own?.alerts ?? alerts.filter((a) => a.disease === d), worst = GRADES.find((g) => mine.some((a) => a.grade === g));
        return (
          <button key={d} type="button" aria-pressed={d === disease} onClick={() => onSelect(d)}>
            <span className="state">{worst ? <Mark grade={worst} size={11} /> : <i />}</span>
            <span className="term">{told[d].name}</span><small>{rare ? `${own.place.name}, ${year}` : mine.length ? own && fromRegion(own) ? t("Alerta na região", "Alert in the region") : `${mine.length} ${mine.length === 1 ? t("alerta", "alert") : t("alertas", "alerts")}` : t("Sem alertas", "No alerts")}</small>
            {course ? <Spark values={course.cases.slice(0, end).slice(-26)} whole width={44} height={20} /> : <span />}
            <b>{count(rare ? (own.place.years?.[year] ?? 0) : now)}</b>{rare ? <span className="move">{t("no ano", "this year")}</span> : <Move now={now} before={before} />}
          </button>
        );
      })}
    </div>
  );
}

/** Every alert of every disease, one click away from any screen. */
export function AlertCenter({ alerts, notes, onSelect }: { alerts: Alert[]; /** Places past the limit with a low forecast. They are not counted. */ notes: Alert[]; onSelect: (alert: Alert) => void }) {
  const { open, setOpen, box } = usePopover<HTMLDivElement>(), s = useSay(), { t } = s, told = toldOf(s), low = t("Passaram do limite, previsão baixa", "Past the limit, low forecast");
  const line = (a: Alert, text: string) => (
    <li key={a.key}><button type="button" onClick={() => { setOpen(false); onSelect(a); }}>
      <Mark grade={a.grade} size={16} /><span><b>{a.place ? (a.level === "region" && a.disease !== "mpox" ? s.region(a.place.name) : a.place.name) : "Rio Grande do Sul"}</b><small>{text}</small></span>
    </button></li>
  );
  return (
    <div className="center" ref={box}>
      <button type="button" className="bell" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{alerts.length ? (alerts.length === 1 ? t("Alerta", "Alert") : t("Alertas", "Alerts")) : t("Sem alertas", "No alerts")}</span>{alerts.length ? <Tallies alerts={alerts} /> : null}<Icon name="down" size={1.4} />
      </button>
      {open && (
        <div className="sheet" role="dialog" aria-label={t("Alertas", "Alerts")}>
          <Scroll>
            {DISEASES.map((d) => ({ d, mine: alerts.filter((a) => a.disease === d) })).filter(({ mine }) => mine.length).map(({ d, mine }) => (
              <section key={d}>
                <h3>{told[d].name}</h3>
                <ul>{mine.map((a) => line(a, a.reason))}</ul>
              </section>
            ))}
            {!alerts.length && <p className="empty">{t("Nenhuma doença em alerta agora.", "No disease is on alert right now.")}</p>}
            {notes.length > 0 && <section><h3>{low}</h3><ul>{notes.map((a) => line(a, `${told[a.disease].name}, ${a.brief}`))}</ul></section>}
          </Scroll>
          <ul className="key">{GRADES.map((g) => <li key={g}><Mark grade={g} />{gradesOf(s)[g]}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

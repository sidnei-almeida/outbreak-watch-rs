"use client";

import { count, weeksBetween } from "@/lib/format";
import { DISEASES } from "@/lib/places";
import { DISEASE, GRADE } from "@/lib/scales";
import type { Alert, Grade } from "@/lib/situation";
import type { Disease, Snapshot } from "@/lib/types";
import { Move } from "./brand";
import { Spark } from "./charts";
import { usePopover } from "./ui";

const GRADES: Grade[] = ["critical", "serious", "warning"];

/** The logo's dot and ring, by grade: both, only the dot, or only the ring. The shape says it without the colour, and the map draws the same ones. */
export function Mark({ grade, size = 14 }: { grade: Grade; size?: number }) {
  const { color, name } = GRADE[grade];
  return (
    <svg className="mark" width={size} height={size} viewBox="-10 -10 20 20" role="img" aria-label={name}>
      {grade === "critical" && <><circle r="4.600" fill="#fff" /><circle r="8.300" fill="none" stroke={color} strokeWidth="2.400" /></>}
      {grade === "serious" && <circle r="6" fill={color} />}
      {grade === "warning" && <circle r="5.200" fill="none" stroke={color} strokeWidth="2.200" />}
    </svg>
  );
}

/** How many alerts of each grade, or nothing at all. */
export function Tallies({ alerts }: { alerts: Alert[] }) {
  return <span className="tallies">{GRADES.map((g) => { const n = alerts.filter((a) => a.grade === g).length; return n > 0 && <span key={g}><Mark grade={g} />{n}</span>; })}</span>;
}

/** Every disease, always in sight: how much, which way, and whether it needs a look. */
export function DiseaseList({ data, disease, alerts, onSelect }: { data: Snapshot; disease: Disease | null; alerts: Alert[]; onSelect: (disease: Disease) => void }) {
  return (
    <div className="diseases" role="group" aria-label="Doença">
      {DISEASES.map((d) => {
        const { tally: [now, before], state, lastComplete } = data.diseases[d], end = weeksBetween(state.first, lastComplete) + 1;
        return (
          <button key={d} type="button" aria-pressed={d === disease} onClick={() => onSelect(d)}>
            <span className="term">{DISEASE[d].name}</span><Tallies alerts={alerts.filter((a) => a.disease === d)} />
            <Spark values={state.cases.slice(0, end).slice(-26)} whole width={86} height={15} /><span className="now"><b>{count(now)}</b><Move now={now} before={before} /></span>
          </button>
        );
      })}
    </div>
  );
}

/** Every alert of every disease, one click away from any screen. */
export function AlertCenter({ alerts, onSelect }: { alerts: Alert[]; onSelect: (alert: Alert) => void }) {
  const { open, setOpen, box } = usePopover<HTMLDivElement>();
  return (
    <div className="center" ref={box}>
      <button type="button" className="bell" aria-expanded={open} onClick={() => setOpen(!open)}>
        {alerts.length ? <Tallies alerts={alerts} /> : null}<span>{alerts.length ? (alerts.length === 1 ? "alerta" : "alertas") : "Sem alertas"}</span>
      </button>
      {open && (
        <div className="sheet" role="dialog" aria-label="Alertas">
          <div className="scroll">
            {DISEASES.map((d) => ({ d, mine: alerts.filter((a) => a.disease === d) })).filter(({ mine }) => mine.length).map(({ d, mine }) => (
              <section key={d}>
                <h3>{DISEASE[d].name}</h3>
                <ul>{mine.map((a) => (
                  <li key={a.key}><button type="button" onClick={() => { setOpen(false); onSelect(a); }}>
                    <Mark grade={a.grade} size={16} /><span><b>{a.place ? (a.level === "region" && d !== "mpox" ? `Região de ${a.place.name}` : a.place.name) : "Rio Grande do Sul"}</b><small>{a.reason}</small></span>
                  </button></li>
                ))}</ul>
              </section>
            ))}
            {!alerts.length && <p className="empty">Nenhuma doença em alerta agora.</p>}
          </div>
          <ul className="key">{GRADES.map((g) => <li key={g}><Mark grade={g} />{GRADE[g].name}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

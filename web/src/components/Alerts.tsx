"use client";

import { useEffect, useRef, useState } from "react";
import { change, count } from "@/lib/format";
import { DISEASES } from "@/lib/places";
import { DISEASE, GRADE } from "@/lib/scales";
import type { Alert, Grade } from "@/lib/situation";
import type { Disease, Snapshot } from "@/lib/types";

const GRADES: Grade[] = ["critical", "serious", "warning"];

/** Each grade has its own shape, so that it does not depend on colour. */
export function Mark({ grade, size = 14 }: { grade: Grade; size?: number }) {
  const { color, name } = GRADE[grade], ink = grade === "critical" ? "#fff" : "#0b0b0b";
  return (
    <svg className="mark" width={size} height={size} viewBox="-10 -10 20 20" role="img" aria-label={name}>
      {grade === "critical" ? <path d="M-3.700-9h7.400L9-3.700v7.400L3.700 9h-7.400L-9 3.700v-7.400z" fill={color} /> : grade === "serious" ? <path d="M0-9.500 9.500 0 0 9.500-9.500 0z" fill={color} /> : <path d="M0-8.500 9.500 8h-19z" fill={color} />}
      <path d={grade === "warning" ? "M0-2.500v5M0 5v.1" : "M0-4.500v5M0 4v.1"} stroke={ink} strokeWidth="2.200" strokeLinecap="round" />
    </svg>
  );
}

/** How many alerts of each grade, or nothing at all. */
export function Tallies({ alerts }: { alerts: Alert[] }) {
  return <span className="tallies">{GRADES.map((g) => { const n = alerts.filter((a) => a.grade === g).length; return n > 0 && <span key={g}><Mark grade={g} />{n}</span>; })}</span>;
}

/** The disease that every screen is about, with what is happening to each one. */
export function Strip({ data, disease, alerts, onSelect }: { data: Snapshot; disease: Disease; alerts: Alert[]; onSelect: (disease: Disease) => void }) {
  return (
    <div className="strip" role="group" aria-label="Doença">
      {DISEASES.map((d) => {
        const [now, before] = data.diseases[d].tally;
        return (
          <button key={d} type="button" aria-pressed={d === disease} onClick={() => onSelect(d)}>
            <span className="term">{DISEASE[d].name}</span><Tallies alerts={alerts.filter((a) => a.disease === d)} />
            <span className="fine">{count(now)} {now === 1 ? "caso" : "casos"}{now + before > 0 && `, ${change(now, before).text}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Every alert of every disease, one click away from any screen. */
export function AlertCenter({ alerts, onSelect }: { alerts: Alert[]; onSelect: (alert: Alert) => void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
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

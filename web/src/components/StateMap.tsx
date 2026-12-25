"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Point } from "@/lib/atlas";
import { LABEL, Stage, WAYS, type Flag } from "@/lib/stage";
import type { Level } from "@/lib/types";
import { SHAPES } from "./Alerts";
import { Icon } from "./Icon";
import { useSize, type Where } from "./ui";

type Props = {
  label: string;
  level: Level;
  color: (id: number) => string;
  /** Regions that are shown as one have the same group. */
  group?: (id: number) => number;
  /** What the reader chose: one place, or the regions that make up a larger one. The view leans towards it, a little. */
  selected?: number[];
  /** The regions that go together with one. */
  kin?: (id: number) => number[];
  /** Alerts, by municipality or region, from the most serious one. */
  alerts?: Flag[];
  /** An alert that is being pointed at somewhere else. */
  lit?: number | null;
  /** Nothing, when the click falls outside the state. */
  onSelect?: (id: number | null) => void;
  onHover: (e: Where, id: number | null) => void;
  /** Room kept free above and below, and whether the reader can come closer. */
  top?: number; bottom?: number; zoom?: boolean;
  /** For a film: colours change at once, without a wave. */
  quick?: boolean;
};
const NONE: Flag[] = [], NOWHERE: number[] = [];

/**
 * The state on a panel of lights. They brighten with the risk, and an alert is a red wave that spreads from one to the next.
 * The ranking beside it holds the same data for the keyboard.
 */
export const StateMap = memo(function StateMap({ label, level, color, group, selected = NOWHERE, kin, alerts = NONE, lit = null, onSelect, onHover, top: above = 0, bottom: below = 0, zoom, quick = false }: Props) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>(), names = useRef<SVGSVGElement>(null), stage = useRef<Stage>(null), [times, setTimes] = useState(1);
  // A click comes with rounded coordinates, so the place is the one that was under the pointer when it went down.
  const pressed = useRef<number | null>(null), drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  // On a phone, what lies over the map elsewhere comes after it.
  const tight = width < 480, top = tight ? 14 : above, bottom = tight ? 14 : below, ready = width > 0 && height > 0;

  useLayoutEffect(() => { const made = new Stage(box.current!, names.current!, setTimes); stage.current = made; return () => { made.destroy(); stage.current = null; }; }, [box]);
  useLayoutEffect(() => { if (ready) stage.current!.size(width, height, unit, top, bottom); }, [ready, width, height, unit, top, bottom]);
  useLayoutEffect(() => { if (ready) stage.current!.alarm(alerts, lit); }, [ready, alerts, lit]);
  useLayoutEffect(() => { if (ready) stage.current!.paint({ level, color, group, quick }); }, [ready, level, color, group, quick]);
  useLayoutEffect(() => { if (ready) stage.current!.choose(selected); }, [ready, selected]);

  const at = (e: { clientX: number; clientY: number }): Point => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  useEffect(() => {
    const frame = box.current;
    if (!frame || !zoom) return;
    // Where the page itself scrolls, the wheel stays with the page.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && document.documentElement.scrollHeight > window.innerHeight + 1) return;
      e.preventDefault(); const r = frame.getBoundingClientRect(); stage.current?.closer(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), [e.clientX - r.left, e.clientY - r.top]);
    };
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => frame.removeEventListener("wheel", wheel);
  }, [zoom, box]);
  // Where the pointer rests, and the place that was last under it.
  const rests = useRef<Where | null>(null), under = useRef<number | null>(null);
  const point = (e: Where, id: number | null) => { under.current = id; stage.current?.point(id === null || !onSelect ? [] : (kin?.(id) ?? [id])); box.current!.toggleAttribute("data-over", id !== null); onHover(e, id); };

  // The map can slide under a pointer that does not move, and the tip has to name what is there now.
  useEffect(() => {
    stage.current!.moved = () => { const e = rests.current, id = e && !drag.current?.moved ? stage.current!.find(at(e)) : under.current; if (e && id !== under.current) point(e, id); };
  });

  return (
    <div
      ref={box} className={`map ${onSelect ? "live" : ""} ${times > 1 ? "close" : ""}`} role="img" aria-label={label}
      onPointerDown={(e) => { pressed.current = stage.current?.find(at(e)) ?? null; if (times > 1) drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
      onPointerMove={(e) => {
        rests.current = { clientX: e.clientX, clientY: e.clientY, currentTarget: e.currentTarget };
        const held = drag.current;
        if (held && e.buttons) {
          const dx = e.clientX - held.x, dy = e.clientY - held.y;
          if (held.moved || Math.hypot(dx, dy) > 4) { drag.current = { x: e.clientX, y: e.clientY, moved: true }; stage.current?.drag(dx, dy); point(e, null); return; }
        }
        point(e, stage.current?.find(at(e)) ?? null);
      }}
      onPointerLeave={(e) => { drag.current = rests.current = null; point(e, null); }}
      onClick={() => { const moved = drag.current?.moved; drag.current = null; if (!moved) onSelect?.(pressed.current); }}
    >
      <svg ref={names} className="callouts" width={width} height={height} aria-hidden>
        {[...alerts].reverse().map((flag) => (
          <g key={flag.id} data-id={flag.id} className={`${flag.grade} ${flag.id === lit ? "lit" : ""} ${selected.includes(flag.id) ? "lit chosen" : ""}`}>
            {WAYS.map(([far, dx, dy], way) => {
              const reach = LABEL.reach * far * unit, x = dx * (reach + LABEL.gap * unit);
              return (
                <g key={way} data-way={way}>
                  <path d={`M${dx * 6 * unit} ${dy * 6 * unit}L${dx * reach} ${dy * reach}h${dx * 7 * unit}`} />
                  <text x={x} y={dy * reach} dy="0.32em" textAnchor={dx > 0 ? "start" : "end"}>{flag.name}{flag.note && <tspan x={x} dy="1.25em">{flag.note}</tspan>}</text>
                </g>
              );
            })}
            <g className="mark" transform={`scale(${(flag.grade === "past" ? 0.3 : 0.5) * unit})`}><rect x="-14" y="-14" width="28" height="28" rx="6" /><path d={SHAPES[flag.grade].edge} className="edge" /><path d={SHAPES[flag.grade].core} fill="#fff" /></g>
          </g>
        ))}
      </svg>
      {zoom && ready && (
        <div className="zoom" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onPointerMove={(e) => { e.stopPropagation(); point(e, null); }}>
          <button type="button" aria-label="Aproximar" onClick={() => stage.current?.closer(1.7)} disabled={times >= 7}><Icon name="plus" /></button>
          <button type="button" aria-label="Afastar" onClick={() => stage.current?.closer(1 / 1.7)} disabled={times === 1}><Icon name="minus" /></button>
          <button type="button" aria-label="Ver o estado inteiro" onClick={() => stage.current?.home()} disabled={times === 1}><Icon name="whole" /></button>
        </div>
      )}
    </div>
  );
});

"use client";

import { memo } from "react";
import map from "@/data/map.json";
import type { Grade } from "@/lib/situation";
import type { Level } from "@/lib/types";
import { Mark } from "./Alerts";

const places = Object.entries(map.places as Record<string, string>), regions = Object.entries(map.regions as Record<string, string>);

/** The middle of a shape: of its largest part, when it has several. */
function middle(d: string): [number, number] {
  let best = { area: 0, x: 0, y: 0 };
  for (const part of d.split("M").slice(1)) {
    const points = part.replace("Z", "").split("L").map((p) => p.split(",").map(Number));
    let area = 0, x = 0, y = 0;
    points.forEach(([ax, ay], i) => { const [bx, by] = points[(i + 1) % points.length], cross = ax * by - bx * ay; area += cross; x += (ax + bx) * cross; y += (ay + by) * cross; });
    if (Math.abs(area) > Math.abs(best.area)) best = { area, x: x / (3 * area), y: y / (3 * area) };
  }
  return [best.x, best.y];
}
const kept = new Map<number, [number, number]>();
const centre = (id: number) => {
  if (!kept.has(id)) kept.set(id, middle((map.places as Record<string, string>)[id] ?? (map.regions as Record<string, string>)[id]));
  return kept.get(id)!;
};

type Props = {
  label: string;
  level: Level;
  color: (id: number) => string;
  /** One place, or the regions that make up a larger one. */
  selected?: number | number[] | null;
  /** Marks on top of the map, by municipality or region. */
  alerts?: { id: number; grade: Grade }[];
  onSelect?: (id: number) => void;
  onHover: (e: React.PointerEvent, id: number | null) => void;
};

/** The state, by municipality or by health region. The ranking beside it holds the same data for the keyboard. */
export const StateMap = memo(function StateMap({ label, level, color, selected, alerts = [], onSelect, onHover }: Props) {
  const shapes = level === "region" ? regions : places;
  const wanted = selected ? [selected].flat() : [], chosen = shapes.filter(([id]) => wanted.includes(Number(id))).map(([, d]) => d).join("");
  const at = (e: React.SyntheticEvent) => Number((e.target as Element).closest?.<SVGElement>("[data-id]")?.dataset.id) || null;
  return (
    <svg
      viewBox={`0 0 ${map.size[0]} ${map.size[1]}`} className={`map ${level} ${onSelect ? "live" : ""}`} role="img" aria-label={label}
      onPointerMove={(e) => onHover(e, at(e))} onPointerLeave={(e) => onHover(e, null)} onClick={(e) => { const id = at(e); if (id) onSelect?.(id); }}
    >
      <g className="shapes">{shapes.map(([id, d]) => <path key={id} data-id={id} d={d} fill={color(Number(id))} />)}</g>
      {level === "municipality" && <path className="region-lines" d={map.regionLines} />}
      <path className="outline" d={map.outline} />
      {chosen && <path className="chosen" d={chosen} />}
      {/* The most serious ones are drawn last, on top. */}
      {[...alerts].reverse().map(({ id, grade }) => {
        const [x, y] = centre(id);
        return <g key={id} data-id={id} className={`flagged ${grade}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}><circle className="pulse" r="15" /><circle className="halo" r="17" /><g transform="translate(-13 -13)"><Mark grade={grade} size={26} /></g></g>;
      })}
    </svg>
  );
});

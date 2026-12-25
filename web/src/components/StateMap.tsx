"use client";

import { memo } from "react";
import map from "@/data/map.json";
import type { Level } from "@/lib/types";

const places = Object.entries(map.places as Record<string, string>), regions = Object.entries(map.regions as Record<string, string>);

type Props = {
  label: string;
  level: Level;
  color: (id: number) => string;
  /** One place, or the regions that make up a larger one. */
  selected?: number | number[] | null;
  onSelect?: (id: number) => void;
  onHover: (e: React.PointerEvent, id: number | null) => void;
};

/** The state, by municipality or by health region. The ranking beside it holds the same data for the keyboard. */
export const StateMap = memo(function StateMap({ label, level, color, selected, onSelect, onHover }: Props) {
  const shapes = level === "region" ? regions : places;
  const wanted = selected ? [selected].flat() : [], chosen = shapes.filter(([id]) => wanted.includes(Number(id))).map(([, d]) => d).join("");
  const at = (e: React.SyntheticEvent) => Number((e.target as SVGElement).dataset?.id) || null;
  return (
    <svg
      viewBox={`0 0 ${map.size[0]} ${map.size[1]}`} className={`map ${level} ${onSelect ? "live" : ""}`} role="img" aria-label={label}
      onPointerMove={(e) => onHover(e, at(e))} onPointerLeave={(e) => onHover(e, null)} onClick={(e) => { const id = at(e); if (id) onSelect?.(id); }}
    >
      <g className="shapes">{shapes.map(([id, d]) => <path key={id} data-id={id} d={d} fill={color(Number(id))} />)}</g>
      {level === "municipality" && <path className="region-lines" d={map.regionLines} />}
      <path className="outline" d={map.outline} />
      {chosen && <path className="chosen" d={chosen} />}
    </svg>
  );
});

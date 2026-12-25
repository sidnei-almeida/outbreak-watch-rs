"use client";

import { useEffect, useRef, useState } from "react";

/** Digits as lights, seven tall. Each string is a row. They are our own: a zero has to look like one from far away. */
const LARGE: Record<string, string[]> = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"], "1": ["010", "110", "010", "010", "010", "010", "111"], "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"], "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"], "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"], "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"], "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"], ",": ["0", "0", "0", "0", "0", "1", "1"], ".": ["0", "0", "0", "0", "0", "0", "1"], "<": ["000", "001", "010", "100", "010", "001", "000"],
};
/** Lights that come on go on one after another, in this many groups. */
const GROUPS = 4;
/** A figure in round dots, as tall as a capital letter. What is not a digit, like a percent sign, is small and comes after it. When it changes, only the dots that differ go on and off. */
export function Num({ children }: { children: string }) {
  const [said, setSaid] = useState({ now: children, before: "" });
  if (said.now !== children) setSaid({ now: children, before: said.now });
  const [, figure, unit] = children.match(FIGURE) ?? [];
  if (!figure) return <span className="word">{children}</span>;
  const { wide, dots } = dotsOf(figure), old = dotsOf(said.before.match(FIGURE)?.[1] ?? "").dots, had = new Set(old.map(String)), has = new Set(dots.map(String)), fresh = dots.filter((p) => !had.has(String(p)));
  return <span className="num"><svg viewBox={`0 0 ${wide} 7`} style={{ width: `${(wide * 0.72) / 7}em` }} aria-hidden><path d={drawn(dots.filter((p) => had.has(String(p))))} /><g key={`${said.before}>${children}`}><path className="gone" d={drawn(old.filter((p) => !has.has(String(p))))} />{Array.from({ length: GROUPS }, (_, n) => <path key={n} className="come" style={{ "--n": n } as React.CSSProperties} d={drawn(fresh.filter(([x, y]) => (x * 7 + y * 5) % GROUPS === n))} />)}</g></svg><span>{figure}</span>{unit && <small>{unit}</small>}</span>;
}
/** The dots of a figure, as lines of no length with round ends. */
export function digits(text: string): { wide: number; d: string } {
  const { wide, dots } = dotsOf(text);
  return { wide, d: drawn(dots) };
}
type Dot = [x: number, y: number];
const FIGURE = /^(.*?\d)?(\D*)$/, drawn = (dots: Dot[]) => dots.map(([x, y]) => `M${x + 0.5} ${y + 0.5}h0`).join("");
function dotsOf(text: string): { wide: number; dots: Dot[] } {
  let left = 0;
  const dots: Dot[] = [];
  for (const c of text) { const rows = LARGE[c]; if (!rows) continue; rows.forEach((row, y) => [...row].forEach((bit, x) => { if (bit === "1") dots.push([left + x, y]); })); left += rows[0].length + 1; }
  return { wide: Math.max(1, left - 1), dots };
}

/** A level that runs to where it should be, one light at a time. */
function useRun(goal: number | undefined, lights: number): number | undefined {
  const [now, setNow] = useState(goal), at = useRef(goal);
  useEffect(() => {
    const from = at.current;
    if (goal === undefined || from === undefined || from === goal || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { at.current = goal; setNow(goal); return; }
    const began = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const part = Math.min(1, Math.max(0, (t - began) / 520)), v = part === 1 ? goal : Math.round((from + (goal - from) * (1 - (1 - part) ** 3)) * lights) / lights;
      at.current = v; setNow(v); if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [goal, lights]);
  return now;
}

const pixels = (cells: [number, number][]) => cells.map(([x, y]) => `M${x + 0.1} ${y + 0.1}h.8v.8h-.8z`).join("");

/**
 * A round panel of square lights with a number on it. The ring of lights at its edge fills up clockwise with `part`.
 * With 37 lights across it takes a percentage, and with 21 it takes up to three digits.
 */
export function Glyph({ text, across, part: goal, tones, label }: { text: string; across: 37 | 21; part?: number; /** Colours of the ring, from its start to its end. White without them. */ tones?: string[]; label?: string }) {
  const part = useRun(goal, 48), font = LARGE, tall = 7, thick = across > 21 ? 2 : 1, middle = (across - 1) / 2, letters = [...text].flatMap((c) => font[c] ? [font[c]] : []);
  const wide = letters.reduce((sum, rows) => sum + rows[0].length + 1, -1), on = new Set<string>();
  let left = Math.round((across - wide) / 2);
  for (const rows of letters) { rows.forEach((row, y) => [...row].forEach((bit, x) => { if (bit === "1") on.add(`${left + x},${Math.round((across - tall) / 2) + y}`); })); left += rows[0].length + 1; }
  const off: [number, number][] = [], lit: [number, number][] = [], ring = new Map<string, [number, number][]>();
  for (let y = 0; y < across; y++) for (let x = 0; x < across; x++) {
    const far = Math.hypot(x - middle, y - middle), turn = (Math.atan2(x - middle, middle - y) / (2 * Math.PI) + 1) % 1;
    if (far > middle + 0.4) continue;
    if (on.has(`${x},${y}`)) lit.push([x, y]);
    else if (part === undefined || far <= middle - thick || turn > part) off.push([x, y]);
    else { const color = tones?.[Math.min(tones.length - 1, Math.floor(turn * tones.length))] ?? "#fff"; ring.set(color, [...(ring.get(color) ?? []), [x, y]]); }
  }
  return (
    <svg className="glyph" viewBox={`-1 -1 ${across + 2} ${across + 2}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle cx={across / 2} cy={across / 2} r={across / 2 + 0.9} className="disc" /><path d={pixels(off)} className="off" />{[...ring].map(([color, cells]) => <path key={color} d={pixels(cells)} fill={color} />)}<path d={pixels(lit)} className="on" />
    </svg>
  );
}

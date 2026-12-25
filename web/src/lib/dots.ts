/** Where a dot goes, and how much of it there is: the last one of a count is smaller, by what is left of it. */
export type Dot = { x: number; y: number; part: number };

const UNITS = Array.from({ length: 7 }, (_, power) => [1, 2, 5].map((n) => n * 10 ** power)).flat();

/** How to fill columns of `step` by `height` pixels with dots. Each one is worth the least it can while still being seen. */
export function fit(most: number, step: number, height: number, small: number, large: number): { worth: number; across: number; pitch: number; rise: number } {
  const wide = step * (step > small * 3 ? 0.78 : 1);
  for (const worth of UNITS) {
    let best = { across: 1, pitch: 0, rows: 1 };
    for (let across = 1; across <= Math.max(1, Math.floor(wide / small)); across++) {
      const rows = Math.ceil(most / worth / across), pitch = Math.min(large, wide / across, height / rows);
      if (pitch > best.pitch) best = { across, pitch, rows };
    }
    // A few cases stand further apart, so that they still fill the room.
    if (best.pitch >= Math.min(small, wide)) return { worth, across: best.across, pitch: best.pitch, rise: Math.min(height / best.rows, best.pitch * 4.5) };
  }
  return { worth: UNITS.at(-1)!, across: 1, pitch: small, rise: small };
}

/** With one light for each case there is room for the ones that are off too, so that a chart of a few cases is a full panel and not an empty one. */
export function unlit({ worth, across, rise }: { worth: number; across: number; rise: number }, most: number, xs: number[], ground: number): string {
  if (worth > 1 || across > 1) return "";
  return Array.from({ length: Math.ceil(most) }, (_, k) => { const y = (ground - (k + 0.5) * rise).toFixed(1); return xs.map((x) => `M${x.toFixed(1)} ${y}h0`).join(""); }).join("");
}

/** Many pixels as one shape: lines of no length with square ends. The browser draws thousands of them at once. */
export function shape(dots: Dot[]): { width: number; d: string }[] {
  const sizes = Map.groupBy(dots, (p) => Math.max(0.35, Math.round(Math.sqrt(p.part) * 5) / 5));
  return [...sizes].map(([width, list]) => ({ width, d: list.map((p) => `M${p.x.toFixed(1)} ${p.y.toFixed(1)}h0`).join("") }));
}

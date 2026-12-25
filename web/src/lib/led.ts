/** Every chart is a panel of lights: columns of equal lights, each one worth the same number of cases. The ones that are off are drawn too, so a panel is never half empty. */

/** What a light may be worth. Numbers that are easy to say, close enough to each other that the highest column always reaches near the top. */
const WORTH = Array.from({ length: 7 }, (_, power) => [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].map((n) => n * 10 ** power)).flat().filter(Number.isInteger);

/** The next larger worth of a light. */
export const next = (worth: number) => WORTH[WORTH.indexOf(worth) + 1] ?? worth * 10;

/** Whole pixels of the screen, so that no light is blurred. */
export function whole(size: number): number {
  const ratio = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  return Math.floor(size * ratio + 1e-6) / ratio;
}

export type Board = { worth: number; /** From one light to the next one up. */ pitch: number; /** The dark between them. */ gap: number; rows: number; base: number; y: (n: number) => number; /** How many lights a count turns on. A single case still has one. */ lit: (n: number) => number };

/** With fewer cases than this, the columns stay low, so that two cases do not look like an epidemic. */
const FEW = 5;
/** The lights of a panel `tall` pixels high for counts up to `most`. The grid is the same for every place, large or small: only what a row is worth changes, down to a part of a case. */
export function board(most: number, base: number, tall: number, light: number): Board {
  const pitch = Math.max(whole(light), whole(2)), rows = Math.max(1, Math.floor(tall / pitch + 1e-6)), each = Math.floor(rows / Math.max(most, FEW));
  const worth = each > 1 ? 1 / each : (WORTH.find((w) => most / w <= rows) ?? WORTH.at(-1)!);
  return { worth, pitch, gap: Math.max(whole(1), whole(pitch * 0.24)), rows, base, y: (n) => base - (n / worth) * pitch, lit: (n) => (n > 0 ? Math.min(rows, Math.max(1, Math.round(n / worth))) : 0) };
}
/** The most that fits in a panel, for the numbers on its side. */
export const topOf = ({ rows, worth }: Board) => rows * worth;

export type Bar = { x: number; from: number; to: number };
/** Columns of lights as one shape, from one light to another. */
export const bars = (list: Bar[], wide: number, { base, pitch }: Board) => list.filter((b) => b.to > b.from).map((b) => `M${b.x} ${base - b.to * pitch}h${wide}V${base - b.from * pitch}h${-wide}z`).join("");

/** How wide a column is in a step of the chart. A wide one is made of square lights side by side, which light up together. */
export function column(step: number, { pitch, gap }: Board): { wide: number; across: number } {
  const across = Math.floor((step * 0.86 + gap) / pitch);
  return across > 1 ? { wide: across * pitch - gap, across } : { wide: Math.max(whole(1), whole(step - Math.max(whole(1), step * 0.24))), across: 1 };
}

/** A number on the side of a chart: short, because the exact ones are one move away. */
export const brief = (n: number) => (n >= 1000 ? `${String(Math.round(n / 100) / 10).replace(".", ",")} mil` : String(n));

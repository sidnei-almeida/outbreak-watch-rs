/** Digits as lights, seven tall. Each string is a row. They are our own: a zero has to look like one from far away. */
const LARGE: Record<string, string[]> = {
  "0": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"], "1": ["010", "110", "010", "010", "010", "010", "111"], "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"], "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"], "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"], "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"], "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"], ",": ["0", "0", "0", "0", "0", "1", "1"], ".": ["0", "0", "0", "0", "0", "0", "1"], "<": ["000", "001", "010", "100", "010", "001", "000"],
};
/** And five tall, for a small disc. */
const SMALL: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"], "1": ["01", "11", "01", "01", "01"], "2": ["111", "001", "111", "100", "111"], "3": ["111", "001", "111", "001", "111"], "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"], "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "010", "010", "010"], "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "111"],
};

/** A figure in round dots, as tall as a capital letter. What is not a digit, like a percent sign, is small and comes after it. */
export function Num({ children }: { children: string }) {
  const [, figure, unit] = children.match(/^(.*?\d)?(\D*)$/) ?? [];
  if (!figure) return <span className="word">{children}</span>;
  const { wide, d } = digits(figure);
  return <span className="num"><svg viewBox={`0 0 ${wide} 7`} style={{ width: `${(wide * 0.72) / 7}em` }} aria-hidden><path d={d} /></svg><span>{figure}</span>{unit && <small>{unit}</small>}</span>;
}
/** The dots of a figure, as lines of no length with round ends. */
export function digits(text: string): { wide: number; d: string } {
  let left = 0, d = "";
  for (const c of text) { const rows = LARGE[c]; if (!rows) continue; rows.forEach((row, y) => [...row].forEach((bit, x) => { if (bit === "1") d += `M${left + x + 0.5} ${y + 0.5}h0`; })); left += rows[0].length + 1; }
  return { wide: Math.max(1, left - 1), d };
}

const pixels = (cells: [number, number][]) => cells.map(([x, y]) => `M${x + 0.1} ${y + 0.1}h.8v.8h-.8z`).join("");

/**
 * A round panel of square lights with a number on it. The ring of lights at its edge fills up clockwise with `part`.
 * With 25 lights across it takes a percentage, and with 13 it takes up to three digits.
 */
export function Glyph({ text, across, part, red, label }: { text: string; across: 25 | 13; part?: number; /** The ring is a warning. */ red?: boolean; label?: string }) {
  const font = across === 25 ? LARGE : SMALL, tall = across === 25 ? 7 : 5, middle = (across - 1) / 2, letters = [...text].flatMap((c) => font[c] ? [font[c]] : []);
  const wide = letters.reduce((sum, rows) => sum + rows[0].length + 1, -1), on = new Set<string>();
  let left = Math.round((across - wide) / 2);
  for (const rows of letters) { rows.forEach((row, y) => [...row].forEach((bit, x) => { if (bit === "1") on.add(`${left + x},${Math.round((across - tall) / 2) + y}`); })); left += rows[0].length + 1; }
  const off: [number, number][] = [], lit: [number, number][] = [], ring: [number, number][] = [];
  for (let y = 0; y < across; y++) for (let x = 0; x < across; x++) {
    const far = Math.hypot(x - middle, y - middle), turn = (Math.atan2(x - middle, middle - y) / (2 * Math.PI) + 1) % 1;
    if (far > middle + 0.4) continue;
    (on.has(`${x},${y}`) ? lit : part !== undefined && far > middle - 1 && turn <= part ? ring : off).push([x, y]);
  }
  return (
    <svg className="glyph" viewBox={`-1 -1 ${across + 2} ${across + 2}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle cx={across / 2} cy={across / 2} r={across / 2 + 0.9} className="disc" /><path d={pixels(off)} className="off" /><path d={pixels(ring)} className={red ? "red" : "on"} /><path d={pixels(lit)} className="on" />
    </svg>
  );
}

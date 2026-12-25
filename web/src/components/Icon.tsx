/** Icons drawn pixel by pixel, from the same lights as everything else. */
const ICONS = {
  search: [".###...", "#...#..", "#...#..", "#...#..", ".###...", "....##.", ".....##"],
  close: ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  plus: ["..#..", "..#..", "#####", "..#..", "..#.."],
  minus: [".....", ".....", "#####", ".....", "....."],
  whole: ["##.##", "#...#", ".....", "#...#", "##.##"],
  right: ["..#..", "...#.", "#####", "...#.", "..#.."],
  left: ["..#..", ".#...", "#####", ".#...", "..#.."],
  down: ["#...#", "##.##", ".###.", "..#.."],
  now: ["###.###", "###.###", "###.###", ".......", "###.###", "###.###", "###.###"],
  bars: ["......#", "....#.#", "....#.#", "..#.#.#", "..#.#.#", "#.#.#.#", "#.#.#.#"],
  back: ["..#....", ".#.....", "######.", ".#....#", "..#...#", "......#", "..####."],
  pulse: ["...#...", "...#...", "..###..", "..#.#..", "###.###", "....#..", "....#.."],
  text: ["#######", ".......", "#####..", ".......", "#######", ".......", "####..."],
  ring: ["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "..###.."],
  play: ["#...", "##..", "###.", "####", "###.", "##..", "#..."],
  pause: ["##.##", "##.##", "##.##", "##.##", "##.##", "##.##", "##.##"],
} satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICONS;

/** `size` is the side of one pixel, in the unit of the text around it. */
export function Icon({ name, size = 1.7 }: { name: IconName; size?: number }) {
  const rows = ICONS[name], wide = rows[0].length, d = rows.flatMap((row, y) => [...row].flatMap((bit, x) => (bit === "#" ? `M${x + 0.07} ${y + 0.07}h.86v.86h-.86z` : []))).join("");
  return <svg className="icon" viewBox={`0 0 ${wide} ${rows.length}`} style={{ width: `calc(${wide * size} * var(--u))`, height: `calc(${rows.length * size} * var(--u))` }} aria-hidden><path d={d} /></svg>;
}

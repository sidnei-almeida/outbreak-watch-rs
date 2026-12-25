/** A smooth line through all the points that never goes past any of them, so that it shows no peak that did not happen. */
export function smooth(points: [number, number][]) {
  const step = points[1][0] - points[0][0], slope = points.slice(1).map((p, i) => (p[1] - points[i][1]) / step), last = points.length - 1;
  const lean = points.map((_, i) => { const a = slope[i - 1], b = slope[i]; return i === 0 ? b : i === last ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  return `M${points[0].join(" ")}` + points.slice(1).map(([x, y], i) => `C${points[i][0] + step / 3} ${points[i][1] + (lean[i] * step) / 3} ${x - step / 3} ${y - (lean[i + 1] * step) / 3} ${x} ${y}`).join("");
}

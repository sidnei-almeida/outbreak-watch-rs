"use client";

import { useEffect, useRef } from "react";
import { FIRST, RING } from "./brand";
import { useSize } from "./ui";

const CELL = 4;
/** The mark on a wall of lights. Red waves leave its first case and light the ones they pass, as an alert does on the map. */
export function Spread() {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !canvas.current || !width || !height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1), pitch = Math.max(8, Math.min(height * 0.66, width * 0.42) / (7 * CELL)), side = pitch * 0.78, across = Math.ceil(width / pitch), down = Math.ceil(height / pitch), still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const left = Math.round(across * (width > 800 * unit ? 0.7 : 0.62)) - Math.round(3.5 * CELL), top = Math.round(down / 2 - 3.5 * CELL), at = (cells: readonly (readonly [number, number])[]) => new Set(cells.flatMap(([x, y]) => Array.from({ length: CELL * CELL }, (_, i) => `${left + x * CELL + (i % CELL)},${top + y * CELL + Math.floor(i / CELL)}`)));
    const ring = at(RING), first = at([FIRST]), from = [left + (FIRST[0] + 0.5) * CELL - 0.5, top + (FIRST[1] + 0.5) * CELL - 0.5], reach = Math.hypot(across, down) * 0.8;
    canvas.current.width = width * ratio; canvas.current.height = height * ratio;
    const paint = (time: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
      for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
        const key = `${x},${y}`, far = Math.hypot(x - from[0], y - from[1]);
        let power = 0;
        for (let wave = 0; wave < 3; wave++) { const t = still ? 0.2 + wave * 0.25 : (time / 9000 + wave / 3) % 1; power = Math.max(power, (1 - Math.abs(far - t * reach) / 2.6) * (1 - t) ** 1.4); }
        power = Math.ceil(Math.max(0, power) * 4) / 4;
        ctx.fillStyle = ring.has(key) ? "#fff" : first.has(key) ? "#d71921" : power ? `rgb(${Math.round(34 + 181 * power)},${Math.round(34 - 9 * power)},${Math.round(34 - power)})` : "#222";
        ctx.fillRect(x * pitch, y * pitch, side, side);
      }
    };
    if (still) return paint(0);
    // A dozen pictures a second, like the map: the lights go by steps.
    let timer = 0, frame = 0;
    const step = (t: number) => { paint(t); timer = window.setTimeout(() => { frame = requestAnimationFrame(step); }, 72); };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [width, height, unit]);
  return <div ref={box} className="spread" aria-hidden><canvas ref={canvas} /></div>;
}

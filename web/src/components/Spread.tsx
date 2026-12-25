"use client";

import { useEffect, useRef } from "react";
import { RING } from "./brand";
import { useSize } from "./ui";

/** The mark over a field of dots. Each wave leaves its dot and lights the ones it passes, as an alert does on the map. */
export function Spread() {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>(), canvas = useRef<HTMLCanvasElement>(null);
  const size = Math.min(height * 0.62, width * 0.4), left = width * 0.72 - size / 2, top = (height - size) / 2, source = { x: left + (size * 23.425) / 32, y: top + (size * 8.575) / 32 };
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !canvas.current || !width || !height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1), pitch = 11 * unit, still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, dots: { x: number; y: number; far: number }[] = [];
    canvas.current.width = width * ratio; canvas.current.height = height * ratio;
    for (let row = 0; row * pitch * 0.866 < height + pitch; row++) for (let col = 0; col * pitch < width + pitch; col++) {
      const x = (col + (row % 2) / 2) * pitch, y = row * pitch * 0.866;
      dots.push({ x, y, far: Math.hypot(x - source.x, y - source.y) });
    }
    const reach = Math.hypot(width, height) * 0.8;
    const paint = (time: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
      for (const p of dots) {
        let power = 0;
        for (let wave = 0; wave < 3; wave++) { const t = still ? 0.2 + wave * 0.25 : (time / 9000 + wave / 3) % 1, off = Math.abs(p.far - t * reach) / (38 * unit); if (off < 1) power = Math.max(power, (1 - off) ** 1.5 * (1 - t) ** 1.8); }
        const [r, g, b] = [[52, 242], [52, 90], [55, 56]].map(([a, z]) => Math.round(a + (z - a) * Math.min(1, power * 1.5)));
        ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.beginPath(); ctx.arc(p.x, p.y, (1.1 + power * 3) * unit, 0, 7); ctx.fill();
      }
    };
    let frame = 0, last = 0;
    const step = (t: number) => { if (t - last > 28) { last = t; paint(t); } frame = requestAnimationFrame(step); };
    if (still) paint(0); else frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [width, height, unit, source.x, source.y]);
  return (
    <div ref={box} className="spread" aria-hidden>
      <canvas ref={canvas} />
      {width > 0 && <svg viewBox="0 0 32 32" style={{ left, top, width: size, height: size }}><circle cx="16" cy="16" r="14.500" fill="var(--black)" /><path d={RING} fill="none" stroke="var(--bone)" strokeWidth="3.400" /><circle cx="23.425" cy="8.575" r="5" fill="var(--black)" /><circle cx="23.425" cy="8.575" r="3.200" fill="var(--ember)" /></svg>}
    </div>
  );
}

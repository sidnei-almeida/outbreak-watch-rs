"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import map from "@/data/map.json";
import { C } from "@/lib/palette";
import type { Grade } from "@/lib/situation";
import type { Level } from "@/lib/types";
import { useSize } from "./ui";

type Point = [number, number];
type Box = [number, number, number, number];
type Shape = { id: number; d: string; path: Path2D; box: Box; centre: Point };
type Seed = { x: number; y: number; shape: number };
type View = { scale: number; x: number; y: number };

/** The size and the middle of a shape: of its largest part, when it has several. */
function measure(d: string): { box: Box; centre: Point } {
  let best = { area: 0, x: 0, y: 0 };
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const part of d.split("M").slice(1)) {
    const points = part.replace("Z", "").split("L").map((p) => p.split(",").map(Number));
    let area = 0, x = 0, y = 0;
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length], cross = ax * by - bx * ay;
      area += cross; x += (ax + bx) * cross; y += (ay + by) * cross;
      box[0] = Math.min(box[0], ax); box[1] = Math.min(box[1], ay); box[2] = Math.max(box[2], ax); box[3] = Math.max(box[3], ay);
    });
    if (Math.abs(area) > Math.abs(best.area)) best = { area, x: x / (3 * area), y: y / (3 * area) };
  }
  return { box, centre: [best.x, best.y] };
}

/** The shapes are read once, on the first map of the visit. */
let kept: { region: Shape[]; municipality: Shape[]; outline: Path2D; lines: Path2D; probe: CanvasRenderingContext2D } | null = null;
function atlas() {
  const read = (from: Record<string, string>): Shape[] => Object.entries(from).map(([id, d]) => ({ id: Number(id), d, path: new Path2D(d), ...measure(d) }));
  return (kept ??= { region: read(map.regions as Record<string, string>), municipality: read(map.places as Record<string, string>), outline: new Path2D(map.outline), lines: new Path2D(map.regionLines), probe: document.createElement("canvas").getContext("2d")! });
}
const inside = (s: Shape, x: number, y: number) => x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3] && atlas().probe.isPointInPath(s.path, x, y);
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const ease = (t: number) => 1 - (1 - t) ** 3;
/** A place that comes forward goes a little past its height, and settles. */
const settle = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;

export type Flag = { id: number; grade: Grade; name: string; /** What happened, in a few words. */ note?: string };
type Callout = Flag & { at: Point; text: Point; elbow: Point; anchor: "start" | "end" };

/** The names of the alerts, the most serious first. One that finds no free side stays out: the list beside the map has it. */
function callouts(flags: Flag[], place: (id: number) => Point | null, width: number, height: number, unit: number, blocked: Box[]): Callout[] {
  const size = 11.5 * unit, reach = 15 * unit, touch = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const points = flags.map((f) => place(f.id)), taken: Box[] = [...blocked, ...points.flatMap((p): Box[] => (p ? [[p[0] - 8 * unit, p[1] - 8 * unit, p[0] + 8 * unit, p[1] + 8 * unit]] : []))];
  return flags.flatMap((flag, i): Callout[] => {
    const at = points[i];
    if (!at) return [];
    const wide = Math.max(flag.name.length * size * 0.6, (flag.note?.length ?? 0) * size * 0.52), tall = size * (flag.note ? 2.5 : 1.3);
    for (const [far, dx, dy] of [[1, 1, -1], [1, -1, -1], [1, 1, 1], [1, -1, 1], [2, 1, -1], [2, -1, -1], [2, 1, 1], [2, -1, 1]]) {
      const elbow: Point = [at[0] + dx * reach * far, at[1] + dy * reach * far], text: Point = [elbow[0] + dx * 11 * unit, elbow[1]], left = dx > 0 ? text[0] : text[0] - wide;
      const box: Box = [left - 7 * unit, text[1] - size * 0.8, left + wide + 7 * unit, text[1] - size * 0.8 + tall];
      if (left < 0 || left + wide > width || box[1] < 0 || box[3] > height || taken.some((other) => touch(box, other))) continue;
      taken.push(box);
      return [{ ...flag, at, elbow, text, anchor: dx > 0 ? "start" : "end" }];
    }
    return [];
  });
}

type Props = {
  label: string;
  level: Level;
  color: (id: number) => string;
  /** How large the dots of a place are, from 0 to 1. */
  weight: (id: number) => number;
  /** One place, or the regions that make up a larger one. */
  selected?: number | number[] | null;
  /** Alerts, by municipality or region, from the most serious one. */
  alerts?: Flag[];
  /** An alert that is being pointed at somewhere else. */
  lit?: number | null;
  onSelect?: (id: number) => void;
  onHover: (e: React.PointerEvent, id: number | null) => void;
  /** Room kept free above and below, and whether the reader can come closer. */
  top?: number; bottom?: number; zoom?: boolean;
  /** For a film: colours change at once, without a wave. */
  quick?: boolean;
  /** The reader chose the place: the view leans towards it, a little. */
  lean?: boolean;
};
/** A place that is coming forward or going back, and how far it has come. */
type Lift = { ids: number[]; from: number; to: number; now: number };
const NONE: Flag[] = [], WAVES = 10, LIFT = 620;

/**
 * The state as a field of dots. They grow and light up with the risk, and an alert is a wave that spreads from dot to dot.
 * The ranking beside it holds the same data for the keyboard.
 */
export const StateMap = memo(function StateMap({ label, level, color, weight, selected, alerts = NONE, lit, onSelect, onHover, top: above = 0, bottom: below = 0, zoom, quick, lean }: Props) {
  const [box, { width, height, unit }] = useSize<HTMLDivElement>(), field = useRef<HTMLCanvasElement>(null), light = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState({ times: 1, x: 500, y: 480 }), [over, setOver] = useState<number | null>(null);
  // A click comes with rounded coordinates, so the place is the one that was under the pointer when it went down.
  const pressed = useRef<number | null>(null);
  const lifts = useRef(new Map<string, Lift>()), seeds = useRef<Seed[]>([]), shown = useRef<{ size: Float32Array; tone: Float32Array; level: Level } | null>(null), drag = useRef<{ x: number; y: number; from: typeof near; moved: boolean } | null>(null);

  // On a phone, what lies over the map elsewhere comes after it.
  const tight = width < 480, top = tight ? 14 : above, bottom = tight ? 14 : below;
  // The whole state, or closer around a point of it.
  const view = useMemo((): View => {
    const whole = Math.min((width - 46 * unit) / map.size[0], (height - (top + bottom) * unit) / map.size[1]), scale = whole * near.times;
    const middle = [width / 2, top * unit + (height - (top + bottom) * unit) / 2];
    return near.times === 1 ? { scale, x: middle[0] - 500 * scale, y: middle[1] - 480 * scale } : { scale, x: middle[0] - near.x * scale, y: middle[1] - near.y * scale };
  }, [width, height, unit, top, bottom, near]);
  const ready = width > 0 && height > 0 && view.scale > 0;
  const toScreen = useCallback(([x, y]: Point): Point => [view.x + x * view.scale, view.y + y * view.scale], [view]);
  const centreOf = useCallback((id: number): Point | null => { const a = atlas(), s = a.municipality.find((q) => q.id === id) ?? a.region.find((q) => q.id === id); return s ? toScreen(s.centre) : null; }, [toScreen]);

  // The dots keep the same distance on the screen, so coming closer shows more of them.
  useEffect(() => {
    if (!ready) return;
    const pitch = 5.6 * unit, line = pitch * 0.866, list: Seed[] = [];
    atlas()[level].forEach((s, shape) => {
      const from = toScreen([s.box[0], s.box[1]]), to = toScreen([s.box[2], s.box[3]]), before = list.length;
      for (let row = Math.floor(Math.max(0, from[1]) / line); row * line <= Math.min(height, to[1]); row++) {
        for (let col = Math.floor(Math.max(0, from[0]) / pitch); col * pitch <= Math.min(width, to[0]); col++) {
          const x = (col + (row % 2) / 2) * pitch, y = row * line;
          if (inside(s, (x - view.x) / view.scale, (y - view.y) / view.scale)) list.push({ x, y, shape });
        }
      }
      // The smallest towns still get theirs.
      if (list.length === before) { const [x, y] = toScreen(s.centre); list.push({ x, y, shape }); }
    });
    seeds.current = list;
  }, [ready, level, view, width, height, unit, toScreen]);

  // The field, drawn again only when something about it changes.
  useEffect(() => {
    const canvas = field.current, ctx = canvas?.getContext("2d");
    if (!ready || !canvas || !ctx) return;
    const a = atlas(), shapes = a[level], ratio = Math.min(2, window.devicePixelRatio || 1), pitch = 5.6 * unit, chosen = selected ? [selected].flat() : [];
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    const bySize = shapes.map((s) => weight(s.id)), byTone = shapes.map((s) => rgb(color(s.id)));
    if (shown.current?.level !== level) shown.current = { level, size: new Float32Array(shapes.length), tone: new Float32Array(shapes.length * 3).fill(40) };
    const now = shown.current!, size = now.size.slice(), tone = now.tone.slice(), still = quick || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dots = Map.groupBy(seeds.current, (s) => s.shape), first = alerts[0] ? centreOf(alerts[0].id) : null, origin = first ?? toScreen([500, 420]);
    const wait = shapes.map((s) => { const [x, y] = toScreen(s.centre); return still ? 0 : Math.min(420, Math.hypot(x - origin[0], y - origin[1]) * 0.7); }), lasts = still ? (quick ? 180 : 1) : 380, end = Math.max(...wait) + lasts;
    const stroke = (path: Path2D, style: string, thick: number) => { ctx.strokeStyle = style; ctx.lineWidth = thick / view.scale; ctx.stroke(path); };
    const key = chosen.join();
    for (const [name, lift] of lifts.current) { lift.from = lift.now; lift.to = name === key ? 1 : 0; if (!lift.now && !lift.to) lifts.current.delete(name); }
    if (key && !lifts.current.has(key)) lifts.current.set(key, { ids: chosen, from: 0, to: 1, now: 0 });
    const paint = (time: number, rising: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height); ctx.lineJoin = "round";
      const zoomed = () => ctx.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.x, ratio * view.y);
      zoomed();
      // Rings around the border, like the ones an alert makes.
      for (const [thick, style] of [[62, "#151516"], [60, C.black], [36, "#1a1a1c"], [34, C.black], [14, "#222225"], [12, C.black]] as const) stroke(a.outline, style, thick * unit);
      ctx.fillStyle = "#101011"; ctx.fill(a.outline);
      shapes.forEach((s, i) => {
        const t = ease(Math.min(1, Math.max(0, (time - wait[i]) / lasts)));
        now.size[i] = size[i] + (bySize[i] - size[i]) * t;
        for (let c = 0; c < 3; c++) now.tone[i * 3 + c] = tone[i * 3 + c] + (byTone[i][c] - tone[i * 3 + c]) * t;
        const [r, g, b] = [0, 1, 2].map((c) => Math.round(now.tone[i * 3 + c]));
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.05 + now.size[i] * 0.2).toFixed(3)})`; ctx.fill(s.path);
      });
      if (level === "municipality") { stroke(a.lines, "#ffffff14", 1); if (near.times > 1.6) for (const s of shapes) stroke(s.path, "#ffffff0f", 0.8); } else for (const s of shapes) stroke(s.path, "#0b0b0c", 2.4);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      shapes.forEach((s, i) => {
        const [r, g, b] = [0, 1, 2].map((c) => Math.round(now.tone[i * 3 + c])), radius = pitch * (0.17 + now.size[i] * 0.3);
        ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.beginPath();
        for (const p of dots.get(i) ?? []) { ctx.moveTo(p.x + radius, p.y); ctx.arc(p.x, p.y, radius, 0, 7); }
        ctx.fill();
      });
      zoomed();
      stroke(a.outline, "#ffffff3d", 1);
      // The chosen place comes forward, a little, and the one before goes back.
      const t = Math.min(1, rising / LIFT);
      for (const lift of [...lifts.current.values()].sort((m, n) => m.to - n.to)) {
        lift.now = lift.from + (lift.to - lift.from) * (lift.to ? settle(t) : ease(t));
        if (lift.now < 0.01) { if (!lift.to) lift.now = 0; continue; }
        const mine = shapes.flatMap((q, i) => (lift.ids.includes(q.id) ? [i] : []));
        if (!mine.length) { lift.now = 0; continue; }
        const span: Box = [Math.min(...mine.map((i) => shapes[i].box[0])), Math.min(...mine.map((i) => shapes[i].box[1])), Math.max(...mine.map((i) => shapes[i].box[2])), Math.max(...mine.map((i) => shapes[i].box[3]))];
        const pivot: Point = mine.length === 1 ? shapes[mine[0]].centre : [(span[0] + span[2]) / 2, (span[1] + span[3]) / 2], wide = Math.max(span[2] - span[0], span[3] - span[1]) * view.scale;
        const grow = 1 + lift.now * Math.min(0.6, Math.max(0.035, (15 * unit) / wide)), [px, py] = toScreen(pivot), scale = view.scale * grow, body = new Path2D();
        for (const i of mine) body.addPath(shapes[i].path);
        ctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * (px - pivot[0] * scale), ratio * (py - pivot[1] * scale));
        ctx.save(); ctx.shadowColor = "rgba(0,0,0,.95)"; ctx.shadowBlur = 26 * unit * ratio * lift.now; ctx.shadowOffsetY = 9 * unit * ratio * lift.now; ctx.fillStyle = "#1c1c1f"; ctx.fill(body); ctx.restore();
        // The line goes under the fill, so that only its outer half shows, around all the parts together.
        ctx.strokeStyle = `rgba(242,240,235,${Math.min(1, lift.now)})`; ctx.lineWidth = (3.4 * unit) / scale; ctx.stroke(body); ctx.fillStyle = "#1c1c1f"; ctx.fill(body);
        const tint = [0, 1, 2].map((c) => Math.round(now.tone[mine[0] * 3 + c])); ctx.fillStyle = `rgba(${tint.join()},${0.12 + now.size[mine[0]] * 0.22})`; ctx.fill(body);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        for (const i of mine) {
          const [r, g, b] = [0, 1, 2].map((c) => Math.round(now.tone[i * 3 + c] + (255 - now.tone[i * 3 + c]) * 0.24 * lift.now)), radius = pitch * (0.19 + now.size[i] * 0.3) * grow;
          ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.beginPath();
          for (const p of dots.get(i) ?? []) { const x = px + (p.x - px) * grow, y = py + (p.y - py) * grow; ctx.moveTo(x + radius, y); ctx.arc(x, y, radius, 0, 7); }
          ctx.fill();
        }
      }
    };
    // Nothing to wait for when only the chosen place changed.
    const same = shapes.every((_, i) => size[i] === Math.fround(bySize[i]) && byTone[i].every((c, k) => c === tone[i * 3 + k])), until = Math.max(same ? 0 : end, still && !quick ? 1 : LIFT);
    let frame = 0; const began = performance.now();
    const step = (t: number) => { const time = t - began; paint(same ? Infinity : time, still ? LIFT : time); if (time < until) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [ready, level, color, weight, selected, view, width, height, unit, alerts, quick, near.times, toScreen, centreOf]);

  // The alerts: a glow where it started, and a wave that lights each dot it passes.
  useEffect(() => {
    const canvas = light.current, ctx = canvas?.getContext("2d");
    if (!ready || !canvas || !ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1), still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, pitch = 5.6 * unit;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    const ember = rgb(C.ember).join(","), REACH: Record<Grade, number> = { critical: 104 * unit, serious: 76 * unit, warning: 34 * unit };
    const sources = alerts.flatMap((flag, order) => {
      const at = centreOf(flag.id);
      if (!at) return [];
      const reach = REACH[flag.grade] * (flag.id === lit ? 1.35 : 1), waves = flag.id === lit || (flag.grade !== "warning" && order < WAVES);
      const around = waves ? seeds.current.map((s) => ({ x: s.x, y: s.y, far: Math.hypot(s.x - at[0], s.y - at[1]) })).filter((s) => s.far < reach) : [];
      return [{ ...flag, at, reach, around, order }];
    });
    const paint = (time: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      for (const s of sources) {
        const strong = s.id === lit ? 0.42 : s.grade === "critical" ? 0.34 : s.grade === "serious" ? 0.22 : 0.13, wide = s.reach * (s.grade === "warning" ? 1 : 0.62), glow = ctx.createRadialGradient(...s.at, 0, ...s.at, wide);
        glow.addColorStop(0, `rgba(${ember},${strong})`); glow.addColorStop(0.35, `rgba(${ember},${strong * 0.4})`); glow.addColorStop(1, `rgba(${ember},0)`);
        ctx.fillStyle = glow; ctx.fillRect(s.at[0] - wide, s.at[1] - wide, wide * 2, wide * 2);
        const every = s.grade === "critical" ? 2600 : 3800, band = 13 * unit;
        for (let wave = 0; wave < (s.around.length ? 2 : 0); wave++) {
          const t = still ? 0.45 + wave * 0.3 : (time / every + wave / 2 + s.order * 0.37) % 1, front = t * s.reach, fade = (1 - t) ** 1.3;
          for (const p of s.around) {
            const off = Math.abs(p.far - front);
            if (off > band) continue;
            const power = (1 - off / band) * fade;
            ctx.fillStyle = `rgba(255,${Math.round(96 + 90 * power)},${Math.round(62 + 90 * power)},${(power * 0.95).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(p.x, p.y, pitch * (0.2 + 0.34 * power), 0, 7); ctx.fill();
          }
        }
      }
      ctx.globalCompositeOperation = "source-over";
      // The mark of each grade, the same as in the lists.
      for (const { at: [x, y], grade } of [...sources].reverse()) {
        const disc = (r: number, style: string) => { ctx.fillStyle = style; ctx.beginPath(); ctx.arc(x, y, r * unit, 0, 7); ctx.fill(); }, ring = (r: number, thick: number, style: string) => { ctx.strokeStyle = style; ctx.lineWidth = thick * unit; ctx.beginPath(); ctx.arc(x, y, r * unit, 0, 7); ctx.stroke(); };
        disc(grade === "critical" ? 8.5 : 6.5, "#0b0b0ce6");
        if (grade === "critical") { disc(3.7, "#fff"); ring(6.6, 1.7, C.ember); } else if (grade === "serious") disc(4.4, "#f7936f"); else ring(3.7, 1.7, "#f3cdbb");
      }
    };
    let frame = 0, last = 0;
    const step = (t: number) => { if (t - last > 28) { last = t; paint(t); } frame = requestAnimationFrame(step); };
    if (still || !sources.some((s) => s.around.length)) paint(0); else frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [ready, alerts, lit, view, level, width, height, unit, centreOf]);

  // Leaning is one transform over everything, so that it costs nothing to draw.
  const target = selected ? [selected].flat() : [], at = ready && target.length ? centreOf(target[0]) : null, leaned = lean && at && near.times === 1 ? 1.06 : 1, pivot: Point = at ?? [width / 2, height / 2];
  const pointed = over && !target.includes(over) && ready ? atlas()[level].find((s) => s.id === over) : undefined;
  const find = (e: { clientX: number; clientY: number }): number | null => {
    const frame = box.current!.getBoundingClientRect(), x = pivot[0] + (e.clientX - frame.left - pivot[0]) / leaned, y = pivot[1] + (e.clientY - frame.top - pivot[1]) / leaned;
    // A mark is easier to point at than the town under it.
    const mark = alerts.find((f) => { const at = centreOf(f.id); return at && Math.hypot(at[0] - x, at[1] - y) < 9 * unit; });
    return mark?.id ?? atlas()[level].find((s) => inside(s, (x - view.x) / view.scale, (y - view.y) / view.scale))?.id ?? null;
  };
  /** Closer or further, keeping what is under the pointer where it is. */
  const closer = useCallback((by: number, at?: Point) => setNear((old) => {
    const times = Math.min(7, Math.max(1, old.times * by));
    if (times === 1) return { times: 1, x: 500, y: 480 };
    const was = old.times === 1 ? { ...old, x: 500, y: 480 } : old, middle: Point = [width / 2, top * unit + (height - (top + bottom) * unit) / 2], whole = view.scale / old.times;
    if (!at) return { times, x: was.x, y: was.y };
    const dx = (at[0] - middle[0]) / whole, dy = (at[1] - middle[1]) / whole, held = (v: number, most: number) => Math.min(most, Math.max(0, v));
    return { times, x: held(was.x + dx / old.times - dx / times, 1000), y: held(was.y + dy / old.times - dy / times, 960) };
  }), [width, height, unit, top, bottom, view.scale]);
  useEffect(() => {
    const frame = box.current;
    if (!frame || !zoom) return;
    // Where the page itself scrolls, the wheel stays with the page.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && document.documentElement.scrollHeight > window.innerHeight + 1) return;
      e.preventDefault(); const r = frame.getBoundingClientRect(); closer(Math.exp(-e.deltaY * 0.0016), [e.clientX - r.left, e.clientY - r.top]);
    };
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => frame.removeEventListener("wheel", wheel);
  }, [zoom, closer, box]);

  const names = useMemo(() => (ready && alerts.length ? callouts(tight ? alerts.filter((a) => a.grade !== "warning") : alerts, centreOf, width, height, unit, []) : []), [ready, alerts, tight, centreOf, width, height, unit]);
  return (
    <div
      ref={box} className={`map ${onSelect ? "live" : ""} ${near.times > 1 ? "close" : ""}`} role="img" aria-label={label}
      onPointerDown={(e) => { pressed.current = find(e); if (zoom && near.times > 1) { drag.current = { x: e.clientX, y: e.clientY, from: near, moved: false }; } }}
      onPointerMove={(e) => {
        const held = drag.current;
        if (held && e.buttons) {
          const dx = e.clientX - held.x, dy = e.clientY - held.y;
          if (held.moved || Math.hypot(dx, dy) > 4) { held.moved = true; setNear({ times: held.from.times, x: Math.min(1000, Math.max(0, held.from.x - dx / view.scale)), y: Math.min(960, Math.max(0, held.from.y - dy / view.scale)) }); onHover(e, null); return; }
        }
        const id = find(e); setOver(id); onHover(e, id);
      }}
      onPointerLeave={(e) => { setOver(null); drag.current = null; onHover(e, null); }}
      onClick={() => { const moved = drag.current?.moved; drag.current = null; if (moved || !onSelect) return; if (pressed.current) onSelect(pressed.current); }}
    >
      <div className="camera" style={{ transform: `scale(${leaned})`, transformOrigin: `${pivot[0]}px ${pivot[1]}px` }}>
      <canvas ref={field} /><canvas ref={light} />
      <svg className="callouts" width={width} height={height} aria-hidden>
        {pointed && <path className="pointed" d={pointed.d} transform={`translate(${view.x} ${view.y}) scale(${view.scale})`} />}
        {names.map((n) => {
          const dx = n.anchor === "start" ? 1 : -1, start = [n.at[0] + dx * 6 * unit, n.at[1] + Math.sign(n.elbow[1] - n.at[1]) * 6 * unit];
          return (
            <g key={n.id} className={`${n.grade} ${n.id === lit || target.includes(n.id) ? "lit" : ""}`}>
              <path d={`M${start[0]} ${start[1]}L${n.elbow[0]} ${n.elbow[1]}h${dx * 7 * unit}`} />
              <text x={n.text[0]} y={n.text[1]} dy="0.32em" textAnchor={n.anchor}>{n.name}{n.note && <tspan x={n.text[0]} dy="1.25em">{n.note}</tspan>}</text>
            </g>
          );
        })}
      </svg>
      </div>
      {zoom && ready && (
        <div className="zoom" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onPointerMove={(e) => { e.stopPropagation(); setOver(null); onHover(e, null); }}>
          <button type="button" aria-label="Aproximar" onClick={() => closer(1.7)} disabled={near.times >= 7}><svg viewBox="0 0 14 14" aria-hidden><path d="M7 2v10M2 7h10" /></svg></button>
          <button type="button" aria-label="Afastar" onClick={() => closer(1 / 1.7)} disabled={near.times === 1}><svg viewBox="0 0 14 14" aria-hidden><path d="M2 7h10" /></svg></button>
          {near.times > 1 && <button type="button" aria-label="Ver o estado inteiro" onClick={() => setNear({ times: 1, x: 500, y: 480 })}><svg viewBox="0 0 14 14" aria-hidden><path d="M2 5V2h3M9 2h3v3M12 9v3H9M5 12H2V9" /></svg></button>}
        </div>
      )}
    </div>
  );
});

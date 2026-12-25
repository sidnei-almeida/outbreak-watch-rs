"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Num } from "./Glyph";
import { Pin } from "./Pin";

/** The size of an element, so that charts are drawn in real pixels and their text never stretches. `unit` is the size of the text around it. */
export function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { width: number; height: number; unit: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0, unit: 1 });
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.floor(width), height: Math.floor(height), unit: parseFloat(getComputedStyle(entry.target).getPropertyValue("--u")) || 1 });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

/** Something that opens over the page, and closes on Escape or on a click outside it. */
export function usePopover<T extends HTMLElement>() {
  const [open, setOpen] = useState(false), box = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return { open, setOpen, box };
}

/** A pointer over something, moving or at rest. */
export type Where = { clientX: number; clientY: number; currentTarget: unknown };
/** Where a tip points: a mark from its top to its bottom, or beside a pointer or a column. `half` is half the width of the column. */
type Tip = { x: number; half: number; from: number; to: number; beside: boolean; body: React.ReactNode };
/** The part of a chart that a tip is about, in the pixels of the chart. */
type Mark = { x: number; wide: number };
type TipStore = { get: () => Tip | null; set: (tip: Tip | null) => void; listen: (hear: () => void) => () => void };
function tipStore(): TipStore {
  let now: Tip | null = null;
  const all = new Set<() => void>();
  return { get: () => now, set: (tip) => { if (tip !== now) { now = tip; all.forEach((hear) => hear()); } }, listen: (hear) => { all.add(hear); return () => { all.delete(hear); }; } };
}

/** A small thing, like a month or a bar, has its tip right above it. On a large one, like a map, the tip stands beside the pointer, or beside the column under it. */
function spotOf(e: Where, mark?: Mark): Omit<Tip, "body"> {
  const r = e.currentTarget instanceof Element ? e.currentTarget.getBoundingClientRect() : null;
  const half = (mark?.wide ?? 0) / 2, x = r && mark ? r.left + mark.x + half : e.clientX;
  if (!r || r.height > 90) return { x, half, from: e.clientY, to: e.clientY, beside: true };
  return { x: mark || r.width > 130 ? x : r.left + r.width / 2, half, from: r.top, to: r.bottom, beside: false };
}

/** What a mark says when it is pointed at. It lives outside the screen that uses it, so that moving the pointer draws only the tip again. */
export function useTip() {
  const [store] = useState(tipStore);
  const show = useCallback((e: Where, body: React.ReactNode, mark?: Mark) => store.set({ ...spotOf(e, mark), body }), [store]);
  const hide = useCallback(() => store.set(null), [store]);
  return { show, hide, tip: <Tooltip store={store} /> };
}

const GAP = 10, EDGE = 8, within = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
function Tooltip({ store }: { store: TipStore }) {
  const tip = useSyncExternalStore(store.listen, store.get, () => null), ref = useRef<HTMLDivElement>(null);
  // Its size depends on what it says, so it is put in place after it is drawn and before it is seen. The tail stays on the mark.
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || !tip) return;
    // A new tip opens where it belongs. Only one that is already open slides to the next mark.
    const opens = !box.dataset.way;
    if (opens) box.style.transition = "none";
    const wide = box.offsetWidth, tall = box.offsetHeight, { innerWidth: w, innerHeight: h } = window;
    let left: number, top: number, way: string;
    if (tip.beside) {
      const away = tip.half + GAP * 1.6, right = tip.x + away + wide < w - EDGE;
      way = right ? "right" : "left"; left = right ? tip.x + away : tip.x - away - wide; top = within(tip.from - tall / 2, EDGE, h - tall - EDGE);
    } else {
      const above = tip.from - GAP - tall > EDGE;
      way = above ? "above" : "below"; left = within(tip.x - wide / 2, EDGE, w - wide - EDGE); top = above ? tip.from - GAP - tall : tip.to + GAP;
    }
    box.dataset.way = way; box.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    box.style.setProperty("--at", `${tip.beside ? within(tip.from - top, 14, tall - 14) : within(tip.x - left, 14, wide - 14)}px`);
    if (opens) { void box.offsetWidth; box.style.transition = ""; }
  }, [tip]);
  if (!tip) return null;
  return <div ref={ref} className="tip" role="status">{tip.body}<svg className="tail" width="14" height="8" viewBox="0 0 14 8" aria-hidden><path d="M0 0v1h2v2h2v2h2v2h2v-2h2v-2h2v-2h2V0z" /><path d="M.5 1.5h2v2h2v2h2v2h1v-2h2v-2h2v-2h2" /></svg></div>;
}

/** A line of a tip: what it is, how much, and for some a colour and a level from 0 to 1. */
export type TipRow = [name: string, value: string, color?: string, part?: number];
/** The first line is the answer, in large lights, unless they all weigh the same. */
export function TipRows({ title, rows, even }: { title: string; rows: TipRow[]; even?: boolean }) {
  const [main, ...rest] = rows, list = even ? rows : rest;
  return (
    <>
      <strong>{title}</strong>
      {!even && <p className="main"><Num>{main[1]}</Num><span>{main[2] && <i style={{ background: main[2] }} />}{main[0]}</span></p>}
      {list.length > 0 && (
        <dl>
          {list.map(([name, value, color, part]) => (
            <div key={name}><dt>{color && part === undefined && <i style={{ background: color }} />}{name}</dt>{part !== undefined && <span className="gauge" style={{ "--steps": 14, "--part": `${(Math.max(1, Math.round(part * 14)) / 14) * 100}%`, "--lit": color } as React.CSSProperties} />}<dd>{value}</dd></div>
          ))}
        </dl>
      )}
    </>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
      <Pin on={value} />
    </div>
  );
}

export function Panel({ title, note, tools, className = "", children }: { title: string; note?: React.ReactNode; tools?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={`panel ${className}`} aria-label={title}>
      <header><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{tools && <div className="tools">{tools}</div>}</header>
      {children}
    </section>
  );
}

export function Legend({ items }: { items: { color: string; text: string; line?: boolean }[] }) {
  return <ul className="legend">{items.map((i) => <li key={i.text}><i className={i.line ? "line" : ""} style={{ background: i.color }} />{i.text}</li>)}</ul>;
}

/** A slider without the browser's own look. Arrows move one step, Page Up and Page Down four. */
export function Slider({ label, text, value, max, onChange }: { label: string; text: string; value: number; max: number; onChange: (value: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const clamp = (v: number) => Math.min(max, Math.max(0, Math.round(v)));
  const follow = (e: React.PointerEvent) => {
    const box = track.current!.getBoundingClientRect();
    onChange(clamp(((e.clientX - box.left) / box.width) * max));
  };
  return (
    <div
      ref={track} className="slider" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); follow(e); }}
      onPointerMove={(e) => { if (e.buttons) follow(e); }}
      onKeyDown={(e) => {
        const to = { ArrowLeft: value - 1, ArrowDown: value - 1, ArrowRight: value + 1, ArrowUp: value + 1, PageDown: value - 4, PageUp: value + 4, Home: 0, End: max }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        onChange(clamp(to));
      }}
    >
      <span style={{ width: `${(value / max) * 100}%` }} />
      <b style={{ left: `${(value / max) * 100}%` }} />
    </div>
  );
}

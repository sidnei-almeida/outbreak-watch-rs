"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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

type Tip = { x: number; y: number; body: React.ReactNode } | null;

export function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  const show = useCallback((e: { clientX: number; clientY: number }, body: React.ReactNode) => setTip({ x: e.clientX, y: e.clientY, body }), []);
  const hide = useCallback(() => setTip(null), []);
  return { show, hide, tip: tip && <Tooltip {...tip} /> };
}

function Tooltip({ x, y, body }: NonNullable<Tip>) {
  const right = typeof window !== "undefined" && x > window.innerWidth - 260, low = typeof window !== "undefined" && y > window.innerHeight - 200;
  return (
    <div className="tip" role="status" style={{ left: x, top: y, transform: `translate(${right ? "calc(-100% - 14px)" : "14px"}, ${low ? "calc(-100% - 10px)" : "14px"})` }}>
      {body}
    </div>
  );
}

export function TipRows({ title, rows }: { title: string; rows: [string, string, string?][] }) {
  return (
    <>
      <strong>{title}</strong>
      <dl>
        {rows.map(([name, value, color]) => (
          <div key={name}><dt>{color && <i style={{ background: color }} />}{name}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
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

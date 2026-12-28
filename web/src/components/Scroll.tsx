"use client";

import { useCallback, useEffect, useRef } from "react";

const STEP = 4;
/** What scrolls says where it is with a column of lights at its side, the same in every browser. The browser's own bar is hidden. */
function useBar(box?: React.RefObject<HTMLDivElement | null>) {
  const bar = useRef<HTMLDivElement>(null), find = useCallback(() => (box ? box.current : document.documentElement), [box]);
  useEffect(() => {
    const view = find(), el = bar.current;
    if (!view || !el) return;
    const page = view === document.documentElement, set = () => {
      const all = view.scrollHeight, seen = view.clientHeight, lights = Math.floor(el.clientHeight / STEP), many = Math.max(4, Math.round((seen / all) * lights)), from = Math.round((view.scrollTop / Math.max(1, all - seen)) * (lights - many));
      el.toggleAttribute("data-on", all > seen + 2);
      el.style.setProperty("--from", `${from * STEP}px`); el.style.setProperty("--to", `${(from + many) * STEP}px`);
    };
    const target = page ? window : view, sizes = new ResizeObserver(set), look = () => { sizes.disconnect(); sizes.observe(page ? document.body : view); for (const child of page ? [] : view.children) sizes.observe(child); };
    // What comes in later, such as the details of another place, has a height of its own.
    const comers = new MutationObserver(look);
    target.addEventListener("scroll", set, { passive: true }); look(); if (!page) comers.observe(view, { childList: true });
    set();
    return () => { target.removeEventListener("scroll", set); sizes.disconnect(); comers.disconnect(); };
  }, [find]);
  const follow = (e: React.PointerEvent) => {
    const view = find(), box = bar.current!.getBoundingClientRect();
    if (view) view.scrollTop = ((e.clientY - box.top) / box.height) * view.scrollHeight - view.clientHeight / 2;
  };
  return { ref: bar, onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); follow(e); }, onPointerMove: (e: React.PointerEvent) => { if (e.buttons) follow(e); } };
}

export function Scroll({ className = "", view, children }: { className?: string; /** For whoever needs to move it. */ view?: React.RefObject<HTMLDivElement | null>; children: React.ReactNode }) {
  const own = useRef<HTMLDivElement>(null), box = view ?? own, bar = useBar(box);
  return <div className={`scroll ${className}`}><div className="view" ref={box}>{children}</div><div className="bar" aria-hidden {...bar} /></div>;
}

/** The same for the page itself, when the screen is too short for it. */
export function PageBar() {
  return <div className="bar page-bar" aria-hidden {...useBar()} />;
}

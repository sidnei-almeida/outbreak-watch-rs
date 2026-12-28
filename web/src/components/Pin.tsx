"use client";

import { useLayoutEffect, useRef } from "react";

/** The lights that say which one of a group is on. They slide from one to the next. Until they are in place, each control shows its own. */
export function Pin({ on }: { on: string }) {
  const pin = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const mark = pin.current!, group = mark.parentElement!;
    const place = () => {
      // A group may hold a smaller one, with lights of its own.
      const item = [...group.querySelectorAll('[aria-current="page"], [aria-pressed="true"]')].find((one) => one.closest(":has(> .pin)") === group);
      if (!item) { delete group.dataset.pin; return; }
      const a = group.getBoundingClientRect(), b = item.getBoundingClientRect(), fresh = group.dataset.pin === undefined;
      if (fresh) mark.style.transition = "none";
      mark.style.width = `${b.width}px`; mark.style.height = `${b.height}px`; mark.style.translate = `${b.left - a.left + group.scrollLeft}px ${b.top - a.top + group.scrollTop}px`;
      if (fresh) { void mark.offsetWidth; mark.style.transition = ""; group.dataset.pin = ""; }
    };
    place();
    const watch = new ResizeObserver(place);
    // Its neighbours too: in another language they have other widths, and the group may keep its own.
    for (const part of [group, ...group.children]) if (part !== mark) watch.observe(part);
    return () => watch.disconnect();
  }, [on]);
  return <i ref={pin} className="pin" aria-hidden />;
}

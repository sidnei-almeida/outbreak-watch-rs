/** Where the mouse is, when it is over the page. */
let last: { clientX: number; clientY: number } | null = null;

/** Keeps an eye on the mouse. Gives back what stops it. */
export function watchMouse() {
  const move = (e: PointerEvent) => { if (e.isTrusted) last = e.pointerType === "mouse" ? { clientX: e.clientX, clientY: e.clientY } : null; }, gone = () => { last = null; }, back = (e: PointerEvent) => { move(e); again(); };
  document.addEventListener("pointermove", move, true); document.documentElement.addEventListener("pointerleave", gone); document.documentElement.addEventListener("pointerenter", back);
  return () => { document.removeEventListener("pointermove", move, true); document.documentElement.removeEventListener("pointerleave", gone); document.documentElement.removeEventListener("pointerenter", back); };
}

/** What is under a mouse at rest has changed, and the browser only tells when the mouse moves. This tells it now, so that the tip is about what is there. */
export function again() {
  requestAnimationFrame(() => requestAnimationFrame(() => { if (last) document.elementFromPoint(last.clientX, last.clientY)?.dispatchEvent(new PointerEvent("pointermove", { ...last, bubbles: true, pointerType: "mouse" })); }));
}

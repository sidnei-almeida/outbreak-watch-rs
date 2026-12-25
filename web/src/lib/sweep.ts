import { flushSync } from "react-dom";
import { again } from "./rest";

/** One light of the wave, how long it takes, and in how many steps it grows. */
const CELL = 26, LASTS = 560, STEPS = 34;
const noise = (a: number, b: number) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
/** It leaves quickly, so that a click is answered at once, and lands softly. */
const grown = (t: number) => 1 - (1 - t) ** 1.7;

/** Where the reader last pressed. A new screen spreads from there. */
let spot = { x: 0, y: 0 };
/** How many waves there were. A new one takes over from one that is still going, which then has nothing left to clear. */
let waves = 0;
/** Keeps an eye on it. Gives back what stops it. */
export function watchSpot() {
  const press = (e: PointerEvent) => { spot = { x: e.clientX, y: e.clientY }; };
  const key = () => { const r = document.activeElement?.getBoundingClientRect(); if (r?.width) spot = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  document.addEventListener("pointerdown", press, true); document.addEventListener("keydown", key, true);
  return () => { document.removeEventListener("pointerdown", press, true); document.removeEventListener("keydown", key, true); };
}

/** How far the wave has come in each row of lights, in lights. Its edge is uneven, as if they went on one by one. */
const reach = (row: number, radius: number) => { const wide = radius * radius - (row + 0.5) ** 2; return wide <= 0 ? 0 : Math.round(Math.sqrt(wide) + 2.4 * noise(row, 1) - 1.2); };
/** The part of a box that the wave has passed, as a shape made of squares. */
function passed(x: number, y: number, height: number, radius: number) {
  const right: string[] = [], left: string[] = [];
  for (let row = Math.floor(-y / CELL); row <= Math.ceil((height - y) / CELL); row++) {
    const top = y + row * CELL, a = x + reach(row, radius) * CELL, b = x - reach(row, radius) * CELL;
    right.push(`${a}px ${top}px`, `${a}px ${top + CELL}px`); left.push(`${b}px ${top}px`, `${b}px ${top + CELL}px`);
  }
  return `polygon(${[...right, ...left.reverse()].map((p) => p.replace(/\.\d+/g, "")).join(",")})`;
}

/**
 * Another screen comes in as a wave of lights from where the reader clicked, over the one before, which stays until the wave has passed.
 * Without support for it, or for who prefers less movement, the screen just changes.
 */
export function sweep(change: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const root = document.documentElement, front = document.createElement("canvas"), mine = ++waves;
  front.className = "front"; root.dataset.sweep = ""; // Also says that what is on the screen cannot be clicked yet.
  const turn = document.startViewTransition(() => { flushSync(change); document.body.append(front); });
  // The browser gives a click on what is still coming in to the page around it. A reader in a hurry skips the wave, and the click goes where it was meant to.
  const hurry = (e: MouseEvent) => {
    if (!e.isTrusted || (e.target as Element).closest("button, a, input, .sheet")) return;
    turn.skipTransition();
    // What is inside a list is there one frame after the list.
    const meant = () => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("button, a")?.click();
    turn.finished.catch(() => {}).then(() => requestAnimationFrame(() => requestAnimationFrame(meant)));
  };
  document.addEventListener("click", hurry);
  turn.ready.then(() => {
    const box = document.querySelector(".screen")!.getBoundingClientRect(), pen = front.getContext("2d")!;
    const x = spot.x - box.left, y = spot.y - box.top, low = Math.min(box.height, innerHeight - box.top), far = Math.max(...[[0, 0], [box.width, 0], [0, low], [box.width, low]].map(([a, b]) => Math.hypot(a - x, b - y))) / CELL + 3;
    front.width = innerWidth; front.height = innerHeight;
    const frames = Array.from({ length: STEPS }, (_, i) => ({ clipPath: passed(x, y, low, far * grown((i + 1) / STEPS)), offset: i / STEPS, easing: "steps(1, end)" }));
    const wave = root.animate([...frames, { clipPath: "none", offset: 1 }], { duration: LASTS, pseudoElement: "::view-transition-new(screen)" });
    root.animate({ opacity: [1, 0.35] }, { duration: LASTS, easing: "ease-in", pseudoElement: "::view-transition-old(screen)" });
    // The lights at its edge, brightest where it is going.
    pen.beginPath(); pen.rect(box.left, box.top, box.width, box.height); pen.clip();
    const draw = () => {
      const t = Number(wave.currentTime ?? LASTS) / LASTS; pen.clearRect(0, 0, front.width, front.height);
      if (t >= 1 || !front.isConnected) return;
      const step = Math.floor(t * STEPS), radius = far * grown((step + 1) / STEPS);
      for (let row = Math.floor(-y / CELL); row * CELL < low - y; row++) for (const side of [1, -1]) for (let ahead = -3; ahead < 5; ahead++) {
        const wide = reach(row, radius); if (!wide || noise(row * side + ahead * 7, step) > 0.42 - Math.abs(ahead - 0.5) * 0.07) continue;
        const v = Math.round(235 - Math.abs(ahead) * 38 - 40 * noise(row, ahead + step)); pen.fillStyle = `rgb(${v} ${v} ${v})`;
        pen.fillRect(spot.x + side * (wide + ahead) * CELL + (side > 0 ? 0 : -CELL) + CELL * 0.3, spot.y + row * CELL + CELL * 0.3, CELL * 0.4, CELL * 0.4);
      }
      requestAnimationFrame(draw);
    };
    draw();
  }).catch(() => {});
  turn.finished.catch(() => {}).finally(() => { document.removeEventListener("click", hurry); front.remove(); if (mine === waves) { delete root.dataset.sweep; again(); } });
}

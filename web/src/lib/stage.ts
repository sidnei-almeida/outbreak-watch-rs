import { atlas, lattice, shapeAt, type Box, type Point, type Ranges, type Sheet } from "./atlas";
import { C } from "./palette";
import type { Grade } from "./situation";
import type { Level } from "./types";

/** An alert on the map. */
export type Flag = { id: number; grade: Grade; name: string; /** What happened, in a few words. */ note?: string };
/** Where a name can go around its mark: how far, and to which side. */
export const WAYS = [[1, 1, -1], [1, -1, -1], [1, 1, 1], [1, -1, 1], [2, 1, -1], [2, -1, -1], [2, 1, 1], [2, -1, 1]] as const;
export const LABEL = { size: 11.5, reach: 15, gap: 11 };

type View = { scale: number; x: number; y: number };
type Paint = { level: Level; color: (id: number) => string; weight: (id: number) => number; /** For a film: colours change at once, without a wave. */ quick: boolean };
/** A place, or the regions that make up a larger one, on its way to the front or back: `up` goes from 0 to 1. */
type Lift = { shapes: number[]; box: Box; pivot: Point; up: number };
type Source = Flag & { at: Point; order: number; /** How strong it is, and how far it reaches, on the way to what they should be. */ power: number; reach: number; gone: boolean };
type Dots = { array: WebGLVertexArrayObject; count: number; at: Ranges };

const PITCH = 5.6, DEEPEST = 3, WAVES = 12, MARGIN = 34, LEAN = 1.08, DIM = 0.3, HOVER = 0.14, CLOSEST = 7, HOME = { times: 1, x: 500, y: 480 };
const REACH: Record<Grade, number> = { critical: 104, serious: 76, warning: 34 }, GLOW: Record<Grade, number> = { critical: 0.34, serious: 0.22, warning: 0.13 }, EVERY: Record<Grade, number> = { critical: 2600, serious: 3800, warning: 3800 };
const mix = (a: number, b: number, t: number) => a + (b - a) * t, held = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const ease = (t: number) => 1 - (1 - t) ** 3;
/** Part of the way between two views. The point that both show at the same place stays there all along. */
function toward(a: View, b: View, t: number): View {
  const scale = a.scale * (b.scale / a.scale) ** t, gap = b.scale - a.scale, part = Math.abs(gap) < 1e-7 ? t : (scale - a.scale) / gap;
  return { scale, x: mix(a.x, b.x, part), y: mix(a.y, b.y, part) };
}

const PLACE = `#version 300 es
precision highp float; precision highp int;
uniform vec3 cam; uniform vec2 area; uniform vec3 lift; uniform float ratio;
vec2 place(vec2 p) { return cam.yz + (lift.xy + (p - lift.xy) * lift.z) * cam.x; }
vec4 clip(vec2 s) { return vec4(s.x / area.x * 2. - 1., 1. - s.y / area.y * 2., 0., 1.); }
`, INK = `#version 300 es
precision highp float; out vec4 o;
`;
const SOURCES = {
  face: [`${PLACE} in vec3 p; uniform sampler2D tint; uniform vec3 base, foot; uniform vec4 fall; uniform vec2 body; uniform float light, power; out vec4 c;
    void main() { vec4 k = texelFetch(tint, ivec2(int(p.z), 0), 0); c = vec4(mix(mix(base, foot, dot(p.xy - fall.xy, fall.zw)), k.rgb * light, body.x + body.y * k.a), 1.) * power; gl_Position = clip(place(p.xy)); }`, `${INK} in vec4 c; void main() { o = c; }`],
  line: [`${PLACE} in vec4 p; uniform float wide; out vec3 q;
    void main() { vec2 a = place(p.xy), b = place(p.zw), d = b - a; float len = max(length(d), 1e-4), r = wide / 2. + 1.; d /= len; vec2 e = vec2(gl_VertexID < 2 ? -r : len + r, (gl_VertexID & 1) == 0 ? -r : r); q = vec3(e, len); gl_Position = clip(a + d * e.x + vec2(-d.y, d.x) * e.y); }`,
    `${INK} in vec3 q; uniform vec4 ink; uniform float wide, ratio; void main() { o = ink * clamp((wide / 2. - length(vec2(q.x - clamp(q.x, 0., q.z), q.y))) * ratio + .5, 0., 1.); }`],
  // Each dot asks how far it is from the front of every wave, so the waves cost nothing outside the graphics card.
  dots: [`${PLACE} in vec3 p; uniform sampler2D tint; uniform vec2 size; uniform float light; uniform int count; uniform vec4 source[${WAVES}]; uniform vec2 beat[${WAVES}]; uniform float band; out vec3 c; out float r;
    void main() {
      vec4 k = texelFetch(tint, ivec2(int(p.z), 0), 0); vec2 at = place(p.xy); float lit = 0.;
      for (int i = 0; i < count; i++) { float far = distance(at, source[i].xy); if (far < source[i].z) for (int w = 0; w < 2; w++) lit = max(lit, max(0., 1. - abs(far - beat[i][w] * source[i].z) / band) * pow(1. - beat[i][w], 1.3) * source[i].w); }
      r = size.x * max(.17 + k.a * .3, lit > 0. ? .2 + .34 * lit : 0.) * size.y;
      c = mix(k.rgb * light, vec3(1., .376 + .353 * lit, .243 + .353 * lit), .95 * lit);
      gl_Position = clip(at); gl_PointSize = 2. * (r * ratio + 1.);
    }`, `${INK} in vec3 c; in float r; uniform float ratio; void main() { o = vec4(c, 1.) * clamp(r * ratio - length(gl_PointCoord - .5) * 2. * (r * ratio + 1.) + .5, 0., 1.); }`],
  image: [`${PLACE} uniform vec4 frame; out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = clip(place(mix(frame.xy, frame.zw, q))); }`, `${INK} in vec2 q; uniform sampler2D picture; uniform float power; void main() { o = texture(picture, q) * power; }`],
  glow: [`${PLACE} in vec4 p; out vec3 q; void main() { vec2 e = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; q = vec3(e, p.w); gl_Position = clip(p.xy + e * p.z); }`,
    `${INK} in vec3 q; uniform vec4 ink; void main() { float d = length(q.xy); o = vec4(ink.rgb * q.z * (d < .35 ? mix(1., .4, d / .35) : .4 * max(0., (1. - d) / .65)), 0.); }`],
};
type Name = keyof typeof SOURCES;
type Program = { use: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };
type Card = { gl: WebGL2RenderingContext; programs: Record<Name, Program>; tint: WebGLTexture; rings: WebGLTexture | null; blank: WebGLVertexArrayObject; outline: Lines; divisions: Lines; glow: Lines; sheets: Map<Level, { faces: WebGLVertexArrayObject; edges: Lines }>; dots: Map<string, Dots>; lone: Dots[] };
type Lines = { array: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };

/**
 * The map, drawn by the graphics card. Nothing on it is ever wiped and made again: there is one camera, one set of dots that
 * belongs to the land, and every change is a movement from where things are to where they should be.
 */
export class Stage {
  private canvas = document.createElement("canvas");
  private card: Card | null = null;
  private flat: CanvasRenderingContext2D | null = null;
  /** Without a real graphics card nothing moves by itself. */
  private soft = false;
  private still = window.matchMedia("(prefers-reduced-motion: reduce)");
  private width = 0; private height = 0; private unit = 1; private top = 0; private bottom = 0; private ratio = 1;
  private near = HOME; private goal: View = { scale: 0, x: 0, y: 0 }; private mid = this.goal; private cam = this.goal; private lag = 80;
  private pitch = 0; private base = 1; private focus = 0; private look: Paint | null = null; private fade = { from: new Float32Array(), to: new Float32Array(), now: new Float32Array(), wait: new Float32Array(), began: 0, lasts: 0, on: false };
  private sources: Source[] = []; private lit: number | null = null;
  private lifts = new Map<string, Lift>(); private chosen: number[] = []; private over: number[] = [];
  private frame = 0; private timer = 0; private last = 0; private seen = true; private watch: IntersectionObserver;

  constructor(private host: HTMLElement, private names: SVGSVGElement, private told: (times: number) => void) {
    host.prepend(this.canvas);
    this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.rest(); this.card = null; });
    this.canvas.addEventListener("webglcontextrestored", () => { this.open(); this.wake(); });
    this.open();
    this.watch = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; if (this.seen) this.wake(); });
    this.watch.observe(host);
  }
  destroy() { this.rest(); this.watch.disconnect(); this.card?.gl.getExtension("WEBGL_lose_context")?.loseContext(); this.card = null; this.canvas.remove(); }
  private rest() { cancelAnimationFrame(this.frame); clearTimeout(this.timer); this.frame = this.timer = 0; }

  // What the page asks for.

  size(width: number, height: number, unit: number, top: number, bottom: number) {
    if (width <= 0 || height <= 0) return;
    const same = width === this.width && height === this.height && unit === this.unit, first = !this.width;
    Object.assign(this, { width, height, unit, top, bottom });
    if (same) return this.aim(110);
    this.ratio = Math.min(2, window.devicePixelRatio || 1); this.canvas.width = Math.round(width * this.ratio); this.canvas.height = Math.round(height * this.ratio);
    this.base = this.whole(); this.pitch = (PITCH * unit) / this.base;
    if (this.card) { this.card.dots.clear(); this.card.rings = null; }
    this.aim(0);
    // A new size empties the canvas, so it is filled again before anyone sees it.
    if (!first) this.draw(performance.now());
  }
  paint(look: Paint) {
    const { shapes } = atlas()[look.level], was = this.look, to = new Float32Array(shapes.length * 4), before = this.fade;
    shapes.forEach((s, i) => to.set([...rgb(look.color(s.id)).map((v) => v * 255), look.weight(s.id) * 255], i * 4));
    if (was?.level === look.level && to.every((v, i) => v === before.to[i])) { this.look = look; return; }
    let from = before.now.slice();
    // Going from towns to regions, each dot starts with the colour it already had.
    if (was?.level !== look.level) {
      from = new Float32Array(shapes.length * 4);
      shapes.forEach((s, i) => { const old = was ? shapeAt(was.level, ...s.centre) : -1; from.set(old < 0 ? [40, 40, 42, 0] : before.now.subarray(old * 4, old * 4 + 4), i * 4); });
      this.lifts.clear(); this.over = [];
    }
    this.look = look;
    const origin = this.sources.find((s) => !s.gone)?.at ?? [500, 420], calm = look.quick || this.still.matches;
    const wait = Float32Array.from(shapes, (s) => (calm ? 0 : Math.min(420, Math.hypot(s.centre[0] - origin[0], s.centre[1] - origin[1]) * this.whole() * 0.7)));
    this.fade = { from, to, now: from.slice(), wait, began: performance.now(), lasts: this.still.matches ? 1 : look.quick ? 180 : 380, on: true };
    this.wake();
  }
  choose(ids: number[]) {
    if (ids.join() === this.chosen.join()) return;
    this.chosen = ids;
    // Seen from close, a place chosen in the list comes into view.
    const pivot = this.pivot();
    if (pivot && this.near.times > 1) { const x = this.goal.x + pivot[0] * this.goal.scale, y = this.goal.y + pivot[1] * this.goal.scale; if (x < this.width * 0.1 || x > this.width * 0.9 || y < this.height * 0.1 || y > this.height * 0.9) this.near = { ...this.near, x: pivot[0], y: pivot[1] }; }
    this.aim(110);
  }
  alarm(flags: Flag[], lit: number | null) {
    this.lit = lit;
    const kept = new Map(this.sources.map((s) => [s.id, s]));
    this.sources = [
      ...flags.flatMap((flag, order): Source[] => { const at = this.centre(flag.id), old = kept.get(flag.id); kept.delete(flag.id); return at ? [{ power: 0, reach: REACH[flag.grade], ...old, ...flag, at, order, gone: false }] : []; }),
      ...[...kept.values()].map((s) => ({ ...s, gone: true })),
    ];
    this.follow(); this.arrange(); this.wake();
  }
  point(ids: number[]) { if (ids.join() !== this.over.join()) { this.over = ids; this.wake(); } }
  /** The alert or the place under a point of the screen. A mark is easier to point at than the town under it. */
  find([x, y]: Point): number | null {
    if (!this.look || !this.cam.scale) return null;
    const mark = this.sources.find((s) => !s.gone && Math.hypot(this.cam.x + s.at[0] * this.cam.scale - x, this.cam.y + s.at[1] * this.cam.scale - y) < 9 * this.unit);
    return mark?.id ?? atlas()[this.look.level].shapes[shapeAt(this.look.level, (x - this.cam.x) / this.cam.scale, (y - this.cam.y) / this.cam.scale)]?.id ?? null;
  }
  /** Closer or further. What is under the pointer stays under it. */
  closer(by: number, at?: Point) {
    const times = held(this.near.times * by, 1, CLOSEST), pivot = this.pivot();
    if (times < 1.02) this.near = HOME;
    else if (at) { const [mx, my] = this.middle(), scale = this.whole() * times; this.near = { times, x: held((at[0] - this.cam.x) / this.cam.scale + (mx - at[0]) / scale, 0, 1000), y: held((at[1] - this.cam.y) / this.cam.scale + (my - at[1]) / scale, 0, 960) }; }
    else this.near = this.near.times === 1 && pivot ? { times, x: pivot[0], y: pivot[1] } : { ...this.near, times };
    this.aim(at ? 62 : 95);
  }
  drag(dx: number, dy: number) {
    const was = this.goal;
    this.near = { ...this.near, x: held(this.near.x - dx / was.scale, 0, 1000), y: held(this.near.y - dy / was.scale, 0, 960) };
    this.goal = this.view();
    const move = (v: View) => ({ ...v, x: v.x + this.goal.x - was.x, y: v.y + this.goal.y - was.y });
    this.mid = move(this.mid); this.cam = move(this.cam); this.follow(); this.arrange(); this.wake();
  }
  home() { this.near = HOME; this.aim(110); }

  // The camera.

  private whole() { return Math.max(1e-3, Math.min((this.width - 46 * this.unit) / 1000, (this.height - (this.top + this.bottom) * this.unit) / 960)); }
  private middle(): Point { return [this.width / 2, this.top * this.unit + (this.height - (this.top + this.bottom) * this.unit) / 2]; }
  private centre(id: number): Point | null { const { municipality: m, region: r } = atlas(), s = m.shapes[m.order.get(id) ?? -1] ?? r.shapes[r.order.get(id) ?? -1]; return s?.centre ?? null; }
  private pivot(): Point | null {
    const all = this.chosen.flatMap((id) => { const at = this.centre(id); return at ? [at] : []; }), mean = (i: number) => all.reduce((sum, p) => sum + p[i], 0) / all.length;
    return all.length ? [mean(0), mean(1)] : null;
  }
  private view(): View {
    const { near } = this, scale = this.whole() * near.times, [mx, my] = this.middle(), plain = { scale, x: mx - near.x * scale, y: my - near.y * scale }, pivot = this.pivot();
    if (near.times > 1 || !pivot) return plain;
    return { scale: scale * LEAN, x: plain.x - pivot[0] * scale * (LEAN - 1), y: plain.y - pivot[1] * scale * (LEAN - 1) };
  }
  /** Sends the camera to where it should be. Its start is as soft as its end: it follows a point that follows the goal. */
  private aim(lag: number) {
    if (!this.width) return;
    this.goal = this.view(); this.lag = lag;
    if (!lag || !this.cam.scale || this.still.matches) this.cam = this.mid = this.goal;
    this.follow(); this.arrange(); this.told(this.near.times); this.wake();
  }
  /** The names and marks are drawn by the page, and go along with the camera. */
  private follow() {
    const { cam } = this;
    this.host.dataset.scale = (cam.scale / this.whole()).toFixed(2);
    for (const g of this.names.children) { const at = this.centre(Number((g as SVGGElement).dataset.id)); if (at) g.setAttribute("transform", `translate(${(cam.x + at[0] * cam.scale).toFixed(2)} ${(cam.y + at[1] * cam.scale).toFixed(2)})`); }
  }
  /** Chooses which names fit, the most serious first. One that finds no free side stays out: the list beside the map has it. */
  private arrange() {
    const { goal, unit, width, height } = this, size = LABEL.size * unit, on = this.sources.filter((s) => !s.gone), hit = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const spots = on.map(({ at }): Point => [goal.x + at[0] * goal.scale, goal.y + at[1] * goal.scale]), taken: Box[] = spots.map(([x, y]) => [x - 8 * unit, y - 8 * unit, x + 8 * unit, y + 8 * unit]);
    on.forEach((s, i) => {
      const group = this.names.querySelector(`[data-id="${s.id}"]`);
      if (!group) return;
      const ways = [...group.querySelectorAll("[data-way]")], now = ways.findIndex((g) => g.hasAttribute("data-on")), wide = Math.max(s.name.length * size * 0.6, (s.note?.length ?? 0) * size * 0.52), tall = size * (s.note ? 2.5 : 1.3);
      // On a phone only the serious ones have a name. The side a name already has is the first one tried.
      const tries = width < 480 && s.grade === "warning" ? [] : [...(now >= 0 ? [now] : []), ...WAYS.keys()];
      const way = tries.find((w) => {
        const [far, dx, dy] = WAYS[w], x = spots[i][0] + dx * (LABEL.reach * far + LABEL.gap) * unit, y = spots[i][1] + dy * LABEL.reach * far * unit, left = dx > 0 ? x : x - wide, box: Box = [left - 7 * unit, y - size * 0.8, left + wide + 7 * unit, y - size * 0.8 + tall];
        if (left < 0 || left + wide > width || box[1] < 0 || box[3] > height || taken.some((other) => hit(box, other))) return false;
        taken.push(box); return true;
      });
      ways.forEach((g, w) => g.toggleAttribute("data-on", w === way));
    });
  }

  private raise(key: string) {
    const { shapes, order } = atlas()[this.look!.level], mine = key.split(",").flatMap((id) => order.get(Number(id)) ?? []);
    if (!mine.length) return;
    const of = (i: number, pick: (...v: number[]) => number) => pick(...mine.map((s) => shapes[s].box[i])), box: Box = [of(0, Math.min), of(1, Math.min), of(2, Math.max), of(3, Math.max)];
    this.lifts.set(key, { shapes: mine, box, pivot: mine.length === 1 ? shapes[mine[0]].centre : [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], up: 0 });
  }

  // The clock. It stops when nothing moves, and the waves alone run at half the pace.

  private wake() { if (this.frame || !this.seen) return; clearTimeout(this.timer); this.timer = 0; this.frame = requestAnimationFrame(this.tick); }
  private tick = (now: number) => {
    this.frame = 0;
    if (!this.width || !this.look) return;
    const step = held(now - this.last, 1, 34), calm = this.still.matches, { cam, goal, fade } = this;
    this.last = now;
    let busy = false;
    if (cam !== goal) {
      const t = 1 - Math.exp(-step / this.lag); this.mid = toward(this.mid, goal, t); this.cam = toward(cam, this.mid, t);
      if (Math.abs(this.cam.scale / goal.scale - 1) < 2e-4 && Math.hypot(this.cam.x - goal.x, this.cam.y - goal.y) < 0.12) this.cam = this.mid = goal;
      busy = true; this.follow();
    }
    if (fade.on) {
      const time = now - fade.began; fade.on = false;
      for (let i = 0; i < fade.wait.length; i++) { const t = held((time - fade.wait[i]) / fade.lasts, 0, 1), part = ease(t); if (t < 1) fade.on = true; for (let c = i * 4; c < i * 4 + 4; c++) fade.now[c] = mix(fade.from[c], fade.to[c], part); }
      busy = true; this.tinted = false;
    }
    const t = calm ? 1 : 1 - Math.exp(-step / 130);
    for (const s of this.sources) {
      const lit = s.id === this.lit, power = s.gone ? 0 : lit ? 1.25 : 1, reach = REACH[s.grade] * (lit ? 1.35 : 1);
      if (Math.abs(power - s.power) + Math.abs(reach - s.reach) / 100 > 0.004) { s.power = mix(s.power, power, t); s.reach = mix(s.reach, reach, t); busy = true; } else { s.power = power; s.reach = reach; }
    }
    if (this.sources.some((s) => s.gone && !s.power)) this.sources = this.sources.filter((s) => !s.gone || s.power);
    const front = this.chosen.join(), under = this.over.join();
    for (const key of [front, under]) if (key && !this.lifts.has(key)) this.raise(key);
    for (const [key, lift] of this.lifts) {
      const to = key === front ? 1 : key === under ? HOVER : 0;
      if (Math.abs(lift.up - to) > 0.003) { lift.up = mix(lift.up, to, t); busy = true; } else if (to) lift.up = to; else { this.lifts.delete(key); busy = true; }
    }
    const wanted = front ? 1 : 0;
    if (Math.abs(this.focus - wanted) > 0.004) { this.focus = mix(this.focus, wanted, t); busy = true; } else this.focus = wanted;
    this.draw(now);
    if (busy) this.wake();
    else if (this.waves().length && !this.soft && !calm && this.seen) this.timer = window.setTimeout(() => { this.timer = 0; this.wake(); }, 22);
  };
  private tinted = false;
  private waves() { return this.sources.filter((s) => (s.grade !== "warning" && s.order < 10) || s.id === this.lit).slice(0, WAVES); }

  // The drawing.

  private open() {
    const wish = { alpha: true, antialias: true, premultipliedAlpha: true, depth: false, stencil: false }, ask = (more: object) => this.canvas.getContext("webgl2", { ...wish, ...more }) as WebGL2RenderingContext | null, fast = ask({ failIfMajorPerformanceCaveat: true }), gl = fast ?? ask({});
    this.soft = !fast; this.tinted = false;
    if (!gl) { this.flat = this.canvas.getContext("2d"); return; }
    const build = ([vertex, fragment]: string[]): Program => {
      const use = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const shader = gl.createShader(type)!; gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(use, shader); }
      gl.bindAttribLocation(use, 0, "p"); gl.linkProgram(use);
      if (!gl.getProgramParameter(use, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(use) ?? "shader");
      const at: Program["at"] = {};
      for (let i = 0; i < gl.getProgramParameter(use, gl.ACTIVE_UNIFORMS); i++) { const name = gl.getActiveUniform(use, i)!.name; at[name.replace("[0]", "")] = gl.getUniformLocation(use, name); }
      return { use, at };
    };
    const lines = (data: Float32Array<ArrayBuffer> | null, count = 0): Lines => { const buffer = gl.createBuffer(), array = this.list(gl, buffer, data, 4); gl.vertexAttribDivisor(0, 1); return { array, buffer, count: data ? data.length / 4 : count }; };
    const a = atlas(), sheets: Card["sheets"] = new Map();
    for (const level of ["region", "municipality"] as const) {
      const { faces, edges } = a[level] as Sheet, array = this.list(gl, gl.createBuffer(), faces.points, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces.index, gl.STATIC_DRAW);
      sheets.set(level, { faces: array, edges: lines(edges) });
    }
    const tint = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tint);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
    this.card = { gl, programs: Object.fromEntries(Object.entries(SOURCES).map(([name, s]) => [name, build(s)])) as Card["programs"], tint, rings: null, blank: gl.createVertexArray(), outline: lines(a.outline), divisions: lines(a.divisions), glow: lines(null), sheets, dots: new Map(), lone: [] };
  }
  private list(gl: WebGL2RenderingContext, buffer: WebGLBuffer, data: Float32Array<ArrayBuffer> | null, size: number) {
    const array = gl.createVertexArray(); gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
    return array;
  }
  /** The dots of one depth, made the first time the camera needs them. */
  private grid(card: Card, level: Level, depth: number): Dots {
    const key = `${level}${depth}`, old = card.dots.get(key);
    if (old) return old;
    const { points, at } = lattice(level, this.pitch, depth), made = { array: this.list(card.gl, card.gl.createBuffer(), points, 3), count: points.length / 3, at };
    card.dots.set(key, made);
    return made;
  }
  /** The smallest towns fall between the dots. Each has one of its own, until the camera is close enough for the others to reach it. */
  private single(card: Card, level: Level, depth: number): Dots {
    const key = `${level}one${depth}`, old = card.dots.get(key);
    if (old) return old;
    const none = (d: number, s: number) => !this.grid(card, level, d).at[s][1], points: number[] = [], at: Ranges = [];
    atlas()[level].shapes.forEach(({ centre }, s) => { const mine = none(0, s) && none(1, s) === (depth === 2); at.push([points.length / 3, mine ? 1 : 0]); if (mine) points.push(...centre, s); });
    const made = { array: this.list(card.gl, card.gl.createBuffer(), new Float32Array(points), 3), count: points.length / 3, at };
    card.dots.set(key, made);
    return made;
  }
  /** A picture made once with the ordinary tools, for what is soft and wide: the rings around the state, and the shadow of a place. */
  private picture(gl: WebGL2RenderingContext, box: Box, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): WebGLTexture {
    const paper = document.createElement("canvas"), ctx = paper.getContext("2d")!; paper.width = Math.ceil((box[2] - box[0]) * scale); paper.height = Math.ceil((box[3] - box[1]) * scale);
    ctx.setTransform(scale, 0, 0, scale, -box[0] * scale, -box[1] * scale); ctx.lineJoin = "round"; draw(ctx);
    const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return made;
  }

  private draw(now: number) {
    const { card, look, cam, unit, ratio, width, height, fade, base, focus } = this;
    if (!look || !cam.scale) return;
    if (!card) return this.plain();
    const { gl, programs } = card, { level } = look, { shapes, faces } = atlas()[level], sheet = card.sheets.get(level)!, margin = (MARGIN * unit) / base;
    if (gl.isContextLost()) return;
    const frame: Box = [-margin, -margin, 1000 + margin, 960 + margin];
    // Rings around the border, like the ones an alert makes.
    card.rings ??= this.picture(gl, frame, base * ratio, (ctx) => { for (const [thick, style] of [[62, "#151516"], [60, C.black], [36, "#1a1a1c"], [34, C.black], [14, "#222225"], [12, C.black]] as const) { ctx.strokeStyle = style; ctx.lineWidth = (thick * unit) / base; ctx.stroke(atlas().border); } });
    if (!this.tinted) { this.tinted = true; gl.bindTexture(gl.TEXTURE_2D, card.tint); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, shapes.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.from(fade.now, Math.round)); }

    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND);
    let lift = [0, 0, 1];
    const over = () => { gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
    const pen = (name: Name) => { const { use, at } = programs[name]; gl.useProgram(use); gl.uniform3f(at.cam, cam.scale, cam.x, cam.y); gl.uniform2f(at.area, width, height); gl.uniform3f(at.lift, lift[0], lift[1], lift[2]); if (at.ratio) gl.uniform1f(at.ratio, ratio); return at; };
    const image = (made: WebGLTexture, box: Box, power: number) => { const at = pen("image"); over(); gl.bindVertexArray(card.blank); gl.bindTexture(gl.TEXTURE_2D, made); gl.uniform4f(at.frame, ...box); gl.uniform1f(at.power, power); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    /** Light lines keep the lighter of the two colours, so that the joints between segments do not shine. */
    const line = ({ array, count }: Lines, wide: number, [r, g, b]: number[], power: number, light = true) => {
      const at = pen("line"); over(); if (light) gl.blendEquation(gl.MAX);
      gl.bindVertexArray(array); gl.uniform1f(at.wide, wide); gl.uniform4f(at.ink, r * power, g * power, b * power, power);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    };
    const face = (ground: number[], body: Point, front?: Lift) => {
      const at = pen("face"); over(); gl.bindTexture(gl.TEXTURE_2D, card.tint); gl.bindVertexArray(sheet.faces); gl.uniform3f(at.base, ground[0], ground[1], ground[2]); gl.uniform2f(at.body, ...body); gl.uniform1f(at.light, 1 - DIM * focus); gl.uniform1f(at.power, front ? front.up : 1);
      // The light on a place in front comes from above, and a little from the left.
      const [x, y, right, down] = front?.box ?? [0, 0, 1, 1], across = (right - x) * 0.35, tall = down - y, size = across * across + tall * tall;
      gl.uniform3f(at.foot, ...(front ? rgb("#8f8a82") : [ground[0], ground[1], ground[2]]) as [number, number, number]); gl.uniform4f(at.fall, x, y, across / size, tall / size);
      for (const [start, many] of front ? front.shapes.map((s) => faces.at[s]) : [[0, faces.index.length]]) gl.drawElements(gl.TRIANGLES, many, gl.UNSIGNED_INT, start * 4);
    };

    // How close the dots are to each other now, and how grown the newest ones are. All together always cover the same.
    const apart = (cam.scale * this.pitch) / (PITCH * unit), depth = held(apart <= 1 ? 1 : Math.floor(Math.log2(apart)) + 1, 1, DEEPEST), spread = apart / 2 ** (depth - 1), young = held((spread - 1.15) / 0.85, 0, 1), grown = spread < 1 ? spread : held(Math.sqrt(Math.max(1, spread * spread - 3 * young * young)), 1, 1.2);
    const waves = this.waves(), where = new Float32Array(WAVES * 4), beat = new Float32Array(WAVES * 2);
    waves.forEach((s, i) => { where.set([cam.x + s.at[0] * cam.scale, cam.y + s.at[1] * cam.scale, s.reach * unit, Math.min(1, s.power)], i * 4); for (const w of [0, 1]) beat[i * 2 + w] = this.still.matches || this.soft ? 0.45 + w * 0.3 : (now / EVERY[s.grade] + w / 2 + s.order * 0.37) % 1; });
    const seen = (s: number) => { const b = shapes[s].box; return cam.x + b[2] * cam.scale > 0 && cam.x + b[0] * cam.scale < width && cam.y + b[3] * cam.scale > 0 && cam.y + b[1] * cam.scale < height; };
    const dots = () => {
      const at = pen("dots"); over(); gl.bindTexture(gl.TEXTURE_2D, card.tint); gl.uniform1i(at.count, waves.length); gl.uniform1f(at.light, 1 - DIM * focus); gl.uniform1f(at.band, 13 * unit);
      if (at.source) gl.uniform4fv(at.source, where); if (at.beat) gl.uniform2fv(at.beat, beat);
      const put = ({ array, count, at: ranges }: Dots, grow: number, all: boolean) => {
        if (grow < 0.03 || !count) return;
        gl.bindVertexArray(array); gl.uniform2f(at.size, PITCH * unit, grow);
        if (all) return gl.drawArrays(gl.POINTS, 0, count);
        let start = 0, many = 0;
        const flush = () => { if (many) gl.drawArrays(gl.POINTS, start, many); many = 0; };
        for (const s of shapes.keys()) { const [from, n] = ranges[s]; if (!n || !seen(s)) continue; if (start + many !== from) { flush(); start = from; } many += n; }
        flush();
      };
      for (let d = 0; d < depth; d++) put(this.grid(card, level, d), grown, d < 2);
      if (young > 0) put(this.grid(card, level, depth), young, depth < 2);
      put(this.single(card, level, 1), depth > 1 ? 0 : grown * (1 - young), true); put(this.single(card, level, 2), depth > 2 ? 0 : depth > 1 ? grown * (1 - young) : grown, true);
    };

    // They belong to the whole state, and leave as the camera comes closer.
    const wide = held(1 - (cam.scale / base - 1.15) / 0.9, 0, 1); if (wide) image(card.rings, frame, wide);
    face([16 / 255, 16 / 255, 17 / 255], [0.05, 0.2]);
    const shown = held((cam.scale / base - 1.3) / 1.2, 0, 1);
    if (level === "region") line(sheet.edges, 2.4, rgb(C.black), 1, false); else { if (shown) line(sheet.edges, 0.8, rgb("#2b2b2e"), shown); line(card.divisions, 1, rgb("#252528"), 1); }
    dots();
    line(card.outline, 1, rgb("#4b4b4e"), 1);
    if (this.sources.length) {
      const at = pen("glow"), data = new Float32Array(this.sources.flatMap((s) => [cam.x + s.at[0] * cam.scale, cam.y + s.at[1] * cam.scale, s.reach * unit * (s.grade === "warning" ? 1 : 0.62), GLOW[s.grade] * s.power]));
      gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(card.glow.array); gl.bindBuffer(gl.ARRAY_BUFFER, card.glow.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.uniform4f(at.ink, ...rgb(C.ember), 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.sources.length);
    }
    // The chosen place turns from dots into one clean shape, light on dark like a button that is on, and comes a little to the front.
    for (const it of [...this.lifts.values()].sort((a, b) => a.up - b.up)) {
      lift = [...it.pivot, 1 + held((9 * unit) / (Math.max(it.box[2] - it.box[0], it.box[3] - it.box[1]) * cam.scale), 0.025, 0.3) * held((it.up - HOVER) / (1 - HOVER), 0, 1)];
      face(rgb("#f7f3ec"), [0, 0], it);
    }
  }
  /** For a browser without WebGL: the same map with whole places instead of dots. */
  private plain() {
    const { flat: ctx, look, cam, ratio, fade } = this;
    if (!ctx || !look) return;
    const { shapes } = atlas()[look.level], chosen = this.chosen;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); ctx.setTransform(ratio * cam.scale, 0, 0, ratio * cam.scale, ratio * cam.x, ratio * cam.y); ctx.lineJoin = "round";
    shapes.forEach(({ path }, i) => { const part = 0.12 + (fade.now[i * 4 + 3] / 255) * 0.6; ctx.fillStyle = `rgb(${[0, 1, 2].map((c) => Math.round(mix(20, fade.now[i * 4 + c], part))).join()})`; ctx.fill(path); });
    ctx.strokeStyle = "#0b0b0c"; ctx.lineWidth = 0.7 / cam.scale; for (const { path } of shapes) ctx.stroke(path);
    ctx.strokeStyle = C.bone; ctx.lineWidth = 2 / cam.scale; for (const s of shapes) if (chosen.includes(s.id)) ctx.stroke(s.path);
  }
}

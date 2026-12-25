import earcut from "earcut";
import map from "@/data/map.json";
import type { Level } from "./types";

export type Point = [number, number];
export type Box = [number, number, number, number];
export type Shape = { id: number; path: Path2D; parts: Point[][]; box: Box; centre: Point };
/** Where the data of each shape starts in a list, and how much of it there is. */
export type Ranges = [number, number][];
/** The shapes of a level as the graphics card wants them: triangles for the bodies, segments for the borders. */
export type Sheet = { shapes: Shape[]; order: Map<number, number>; faces: { points: Float32Array<ArrayBuffer>; index: Uint32Array<ArrayBuffer>; at: Ranges }; edges: Float32Array<ArrayBuffer> };

const read = (d: string): Point[][] => d.split("M").slice(1).map((part) => part.replace("Z", "").split("L").map((p) => p.split(",").map(Number) as Point));
const areaOf = (part: Point[]) => part.reduce((sum, [ax, ay], i) => { const [bx, by] = part[(i + 1) % part.length]; return sum + (ax * by - bx * ay) / 2; }, 0);

/** The size and the middle of a shape: of its largest part, when it has several. */
function measure(parts: Point[][]): { box: Box; centre: Point } {
  let best = { area: 0, x: 0, y: 0 };
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const points of parts) {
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

function sheetOf(from: Record<string, string>): Sheet {
  const shapes = Object.entries(from).map(([id, d]): Shape => { const parts = read(d); return { id: Number(id), path: new Path2D(d), parts, ...measure(parts) }; });
  const points: number[] = [], index: number[] = [], faces: Ranges = [], lines: number[] = [];
  shapes.forEach((shape, s) => {
    const start = index.length, areas = shape.parts.map(areaOf), way = Math.sign(areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)));
    // A part drawn the other way round is a hole in the one before it.
    const solids: Point[][][] = [];
    shape.parts.forEach((part, i) => { if (Math.sign(areas[i]) === way || !solids.length) solids.push([part]); else solids.at(-1)!.push(part); });
    for (const rings of solids) {
      const flat = rings.flat(), holes = rings.slice(0, -1).map(((n) => (ring: Point[]) => (n += ring.length))(0)), base = points.length / 3;
      for (const [x, y] of flat) points.push(x, y, s);
      for (const i of earcut(flat.flat(), holes)) index.push(base + i);
    }
    for (const part of shape.parts) part.forEach(([x, y], i) => { const [bx, by] = part[(i + 1) % part.length]; if (x !== bx || y !== by) lines.push(x, y, bx, by); });
    faces.push([start, index.length - start]);
  });
  return { shapes, order: new Map(shapes.map((s, i) => [s.id, i])), faces: { points: new Float32Array(points), index: new Uint32Array(index), at: faces }, edges: new Float32Array(lines) };
}

const segments = (d: string, closed: boolean) => new Float32Array(read(d).flatMap((part) => part.slice(closed ? 0 : 1).flatMap(([x, y], i) => [...part.at(closed ? i - 1 : i)!, x, y])));

/** The map is read once, on the first one of the visit. */
let kept: { size: Point; region: Sheet; municipality: Sheet; border: Path2D; outline: Float32Array<ArrayBuffer>; divisions: Float32Array<ArrayBuffer>; probe: CanvasRenderingContext2D } | null = null;
export const atlas = () => (kept ??= {
  size: map.size as Point, region: sheetOf(map.regions as Record<string, string>), municipality: sheetOf(map.places as Record<string, string>),
  border: new Path2D(map.outline), outline: segments(map.outline, true), divisions: segments(map.regionLines, false), probe: document.createElement("canvas").getContext("2d")!,
});

/** Which shape is at a point of the map, or -1. */
export function shapeAt(level: Level, x: number, y: number): number {
  const { probe, [level]: { shapes } } = atlas();
  return shapes.findIndex(({ box, path }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && probe.isPointInPath(path, x, y));
}

/**
 * The pixels of every shape, on one square grid that belongs to the map. Each depth halves the distance between them and
 * brings only the new ones, so that coming closer splits each pixel into four. Three numbers for each: x, y and its shape.
 */
export function lattice(level: Level, pitch: number, depth: number): { points: Float32Array<ArrayBuffer>; at: Ranges } {
  const step = pitch / 2 ** depth, found: number[] = [], at: Ranges = [];
  atlas()[level].shapes.forEach((shape, s) => {
    const start = found.length / 3, first = Math.ceil(shape.box[1] / step), rows: number[][] = Array.from({ length: Math.max(0, Math.floor(shape.box[3] / step) - first + 1) }, () => []);
    for (const part of shape.parts) part.forEach(([ax, ay], i) => {
      const [bx, by] = part[(i + 1) % part.length], low = Math.min(ay, by), high = Math.max(ay, by);
      for (let j = Math.ceil(low / step); j * step < high; j++) rows[j - first]?.push(ax + ((j * step - ay) / (by - ay)) * (bx - ax));
    });
    rows.forEach((cuts, r) => {
      const j = first + r;
      cuts.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cuts.length; c += 2) for (let i = Math.ceil(cuts[c] / step); i * step < cuts[c + 1]; i++) if (!depth || i % 2 || j % 2) found.push(i * step, j * step, s);
    });
    at.push([start, found.length / 3 - start]);
  });
  return { points: new Float32Array(found), at };
}

/** The pixels of the first depth that end a place, or a group of them: 1 when the next one to the right is of another, 2 when the one below is, 3 for both. */
export function borders(level: Level, pitch: number, group: (id: number) => number): Map<string, number> {
  const { points } = lattice(level, pitch, 0), { shapes } = atlas()[level], owner = new Map<string, number>(), out = new Map<string, number>(), key = (i: number, j: number) => `${i},${j}`;
  for (let k = 0; k < points.length; k += 3) owner.set(key(Math.round(points[k] / pitch), Math.round(points[k + 1] / pitch)), group(shapes[points[k + 2]].id));
  for (const [at, mine] of owner) {
    const [i, j] = at.split(",").map(Number), ends = (next: string) => owner.has(next) && owner.get(next) !== mine, sides = (ends(key(i + 1, j)) ? 1 : 0) + (ends(key(i, j + 1)) ? 2 : 0);
    if (sides) out.set(at, sides);
  }
  return out;
}

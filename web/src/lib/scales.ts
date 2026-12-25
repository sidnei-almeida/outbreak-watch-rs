import { rate } from "./format";
import { C } from "./palette";
import type { Disease } from "./types";

const FROM = [0, 0.01, 0.05, 0.2, 0.5];
/** Where a chance falls on the scale, from 0 to 1. Each band takes the same room, because the low ones are where most places are. */
export function onScale(chance: number): number {
  const i = FROM.findLastIndex((from) => chance >= from), to = FROM[i + 1] ?? 1;
  // Most of the state is under 1% most of the time, so what is small there takes more room.
  return (i + Math.min(1, (chance - FROM[i]) / (to - FROM[i])) ** (i ? 1 : 0.6)) / FROM.length;
}
/** The colours of chance, in 25 lights: twenty greys, from a light that is almost off to white, and red from the point where it is more likely than not. */
export const TONES = Array.from({ length: 25 }, (_, n) => { if (n > 19) return C.red as string; const v = Math.round(46 + 209 * (n / 19) ** 1.1).toString(16); return `#${v}${v}${v}`; });
/** A place that is already past the limit. */
export const OVER: string = C.red;
/** Without the red, for what is never an emergency by itself. */
export const CALM_TONES = TONES.map((c, n) => (n > 19 ? TONES[19] : c));
export const heat = (chance: number, calm = false) => (calm ? CALM_TONES : TONES)[Math.min(24, Math.floor(onScale(chance) * 25))];
/** The same colours along a line, for everything that fills up with a chance. */
const line = (tones: string[]) => `linear-gradient(90deg, ${tones.map((c, i) => `${c} ${i * 4}% ${i * 4 + 4}%`).join(", ")})`;
export const HEAT_LINE = line(TONES), CALM_LINE = line(CALM_TONES);

/** Bands of chance. The words are ours; the study's page says so. */
export const RISK = [
  { from: 0, color: TONES[2], name: "Muito baixo", text: "até 1%" },
  { from: 0.01, color: TONES[7], name: "Baixo", text: "1 a 5%" },
  { from: 0.05, color: TONES[12], name: "Moderado", text: "5 a 20%" },
  { from: 0.2, color: TONES[17], name: "Alto", text: "20 a 50%" },
  { from: 0.5, color: TONES[22], name: "Muito alto", text: "mais de 50%" },
] as const;

/** Cases per 100,000 people, in five of the same greys. */
export const INCIDENCE = [
  { from: 0, color: TONES[0], text: "0" },
  { from: 0.01, color: TONES[5], text: "até 10" },
  { from: 10, color: TONES[10], text: "10 a 30" },
  { from: 30, color: TONES[14], text: "30 a 100" },
  { from: 100, color: TONES[19], text: "mais de 100" },
] as const;

export function band<T extends { from: number }>(bands: readonly T[], value: number): T {
  return bands.findLast((b) => value >= b.from) ?? bands[0];
}

/** Steps that split the places with cases into four groups, because zika and dengue live on very different scales. */
export function rateBands(values: number[]): { from: number; color: string; text: string }[] {
  const colors = INCIDENCE.map((b) => b.color), sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [{ from: 0, color: colors[0], text: "0" }];
  const cuts = [...new Set([0.35, 0.65, 0.88].map((part) => Number(sorted[Math.floor(part * (sorted.length - 1))].toPrecision(sorted[0] >= 10 ? 2 : 1))))].sort((a, b) => a - b);
  return [
    { from: 0, color: colors[0], text: "0" }, { from: Number.MIN_VALUE, color: colors[1], text: `até ${rate(cuts[0])}` },
    ...cuts.map((cut, i) => ({ from: cut, color: colors[i + 2 + (3 - cuts.length)], text: i + 1 < cuts.length ? `${rate(cut)} a ${rate(cuts[i + 1])}` : `mais de ${rate(cut)}` })),
  ];
}

/** What a case is depends on where each disease is recorded, and what a forecast is about depends on how common it is. */
type About = { name: string; counts: string; /** One, and many. */ cases: [string, string]; event: "surto" | "alta" | "caso novo"; /** The chance that is worth an alert. Lower ones came true too seldom in the test (research/alerts.md). */ alert: number; /** The month that its seasons start in. */ season: 1 | 10; /** For diseases whose peaks would flatten every other year. */ log: boolean; /** The first year that says what is usual. */ usual?: number };
export const DISEASE: Record<Disease, About> = {
  dengue: { name: "Dengue", counts: "Notificações", cases: ["caso provável", "casos prováveis"], event: "surto", alert: 0.2, season: 10, log: true },
  covid: { name: "Covid", counts: "Internações e casos graves", cases: ["caso grave", "casos graves"], event: "alta", alert: 0.3, season: 1, log: true, /* The years of the pandemic are not. */ usual: 2023 },
  mpox: { name: "Mpox", counts: "Casos confirmados", cases: ["caso confirmado", "casos confirmados"], event: "caso novo", alert: 0.2, season: 1, log: false },
  influenza: { name: "Influenza", counts: "Internações e casos graves", cases: ["caso grave", "casos graves"], event: "alta", alert: 0.2, season: 1, log: false },
  rsv: { name: "VSR", counts: "Internações e casos graves", cases: ["caso grave", "casos graves"], event: "alta", alert: 0.2, season: 1, log: false },
  chikungunya: { name: "Chikungunya", counts: "Casos prováveis", cases: ["caso provável", "casos prováveis"], event: "alta", alert: 0.3, season: 10, log: false },
  zika: { name: "Zika", counts: "Casos prováveis", cases: ["caso provável", "casos prováveis"], event: "caso novo", alert: 0.2, season: 10, log: false },
};
/** Where a single case is what is forecast. It is news, but not an emergency, so it is never red. */
export const isCalm = (disease: Disease) => DISEASE[disease].event === "caso novo";
/** In words, what has to happen in four weeks for a forecast to come true. */
export function ruleText(disease: Disease, rule: { rate: number; cases: number }): string {
  const [one, cases] = DISEASE[disease].cases;
  if (!rule.rate) return rule.cases === 1 ? `ao menos 1 ${one} em quatro semanas` : `${rule.cases} ou mais ${cases} em quatro semanas`;
  return `${rule.rate} ou mais ${cases} por 100 mil habitantes em quatro semanas, e no mínimo ${rule.cases}`;
}

/** Alerts. The colours are only used for this, and always with a mark and words. */
export const GRADE = {
  critical: { color: C.red, name: "Grave" },
  serious: { color: C.red, name: "Alerta" },
  warning: { color: C.white, name: "Atenção" },
  /** Not an alert: the limit was passed, but the forecast does not expect that to last. */
  past: { color: "#8f8f8f", name: "Passou do limite" },
} as const;

/** Monthly counts, from none to the most, with ink that can be read on each step. */
const HEAT = ["#131313", "#262626", "#3b3b3b", "#565656", "#7d7d7d", "#b9b9b9", "#ffffff"];
/** One epidemic can be a hundred times the usual, so the steps follow how the months rank, and the last ones are only for the peaks. */
export function heatBands(values: number[]): { from: number; color: string; text: string; ink?: string }[] {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [{ from: 0, color: HEAT[0], text: "0" }];
  const cuts = [...new Set([0.3, 0.55, 0.76, 0.9, 0.97].map((part) => Number(sorted[Math.floor(part * (sorted.length - 1))].toPrecision(2))).filter((cut) => cut > 1))], steps = HEAT.slice(-cuts.length - 1);
  return [
    { from: 0, color: HEAT[0], text: "0" }, { from: 1, color: steps[0], text: cuts.length ? `até ${rate(cuts[0])}` : "1 ou mais" },
    ...cuts.map((cut, i) => ({ from: cut, color: steps[i + 1], text: i + 1 < cuts.length ? `${rate(cut)} a ${rate(cuts[i + 1])}` : `mais de ${rate(cut)}` })),
  ].map((b) => ({ ...b, ink: HEAT.indexOf(b.color) >= 5 ? C.black : undefined }));
}
/** The movement from one month to the next. */
export const MOVE = { fall: "#6b6b6b", ease: "#3a3a3a", flat: "#171717", grow: "#5e1216", rise: C.red };

export const VIRUS = {
  covid: { name: "Covid" },
  influenza: { name: "Influenza" },
  rsv: { name: "VSR" },
  "other virus": { name: "Outros vírus" },
  unspecified: { name: "Não identificado" },
} as const;

export const REASONS = {
  own_cases: "Casos no próprio lugar",
  surroundings: "Situação ao redor",
  season: "Época do ano",
  history: "Epidemias passadas",
  place: "Características do lugar",
} as const;

import { rate } from "./format";
import type { Disease } from "./types";

/** Bands of chance. The words are ours; the study's page says so. */
export const RISK = [
  { from: 0, color: "#1b2229", name: "Muito baixo", text: "até 1%" },
  { from: 0.01, color: "#46302f", name: "Baixo", text: "1 a 5%" },
  { from: 0.05, color: "#7d3d38", name: "Moderado", text: "5 a 20%" },
  { from: 0.2, color: "#bb5045", name: "Alto", text: "20 a 50%" },
  { from: 0.5, color: "#f08672", name: "Muito alto", text: "mais de 50%" },
] as const;

/** Notified cases in four weeks per 100,000 people. From 100 on, it is an outbreak. */
export const INCIDENCE = [
  { from: 0, color: "#1b2229", text: "0" },
  { from: 0.01, color: "#21384b", text: "até 10" },
  { from: 10, color: "#2c5676", text: "10 a 30" },
  { from: 30, color: "#4484b0", text: "30 a 100" },
  { from: 100, color: "#a3d0ef", text: "mais de 100" },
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
type About = { name: string; counts: string; /** One, and many. */ cases: [string, string]; event: "surto" | "alta" | "caso novo"; /** The month that its seasons start in. */ season: 1 | 10; /** For diseases whose peaks would flatten every other year. */ log: boolean; /** The first year that says what is usual. */ usual?: number };
export const DISEASE: Record<Disease, About> = {
  dengue: { name: "Dengue", counts: "Notificações", cases: ["caso provável", "casos prováveis"], event: "surto", season: 10, log: true },
  covid: { name: "Covid", counts: "Internações e casos graves", cases: ["caso grave", "casos graves"], event: "alta", season: 1, log: true, /* The years of the pandemic are not. */ usual: 2023 },
  mpox: { name: "Mpox", counts: "Casos confirmados", cases: ["caso confirmado", "casos confirmados"], event: "caso novo", season: 1, log: false },
  influenza: { name: "Influenza", counts: "Internações e casos graves", cases: ["caso grave", "casos graves"], event: "alta", season: 1, log: false },
  rsv: { name: "VSR", counts: "Internações e casos graves", cases: ["caso grave", "casos graves"], event: "alta", season: 1, log: false },
  chikungunya: { name: "Chikungunya", counts: "Casos prováveis", cases: ["caso provável", "casos prováveis"], event: "alta", season: 10, log: false },
  zika: { name: "Zika", counts: "Casos prováveis", cases: ["caso provável", "casos prováveis"], event: "caso novo", season: 10, log: false },
};
/** In words, what has to happen in four weeks for a forecast to come true. */
export function ruleText(disease: Disease, rule: { rate: number; cases: number }): string {
  const [one, cases] = DISEASE[disease].cases;
  if (!rule.rate) return rule.cases === 1 ? `ao menos 1 ${one} em quatro semanas` : `${rule.cases} ou mais ${cases} em quatro semanas`;
  return `${rule.rate} ou mais ${cases} por 100 mil habitantes em quatro semanas, e no mínimo ${rule.cases}`;
}

/** Alerts. The colours are only used for this, and always with a mark and words. */
export const GRADE = {
  critical: { color: "#dc3c3d", name: "Grave" },
  serious: { color: "#f18a59", name: "Alerta" },
  warning: { color: "#fbb315", name: "Atenção" },
} as const;

/** Monthly counts, from none to the most, with ink that can be read on each step. */
const HEAT = ["#171c22", "#1a2c3b", "#1f435d", "#285c80", "#3473a0", "#74b3e0", "#cde7f8"];
/** One epidemic can be a hundred times the usual, so the steps follow how the months rank, and the last ones are only for the peaks. */
export function heatBands(values: number[]): { from: number; color: string; text: string; ink?: string }[] {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [{ from: 0, color: HEAT[0], text: "0" }];
  const cuts = [...new Set([0.3, 0.55, 0.76, 0.9, 0.97].map((part) => Number(sorted[Math.floor(part * (sorted.length - 1))].toPrecision(2))).filter((cut) => cut > 1))], steps = HEAT.slice(-cuts.length - 1);
  return [
    { from: 0, color: HEAT[0], text: "0" }, { from: 1, color: steps[0], text: cuts.length ? `até ${rate(cuts[0])}` : "1 ou mais" },
    ...cuts.map((cut, i) => ({ from: cut, color: steps[i + 1], text: i + 1 < cuts.length ? `${rate(cut)} a ${rate(cuts[i + 1])}` : `mais de ${rate(cut)}` })),
  ].map((b) => ({ ...b, ink: HEAT.indexOf(b.color) >= 5 ? "#0a0c0f" : undefined }));
}
/** The movement from one month to the next. */
export const MOVE = { fall: "#2a628c", ease: "#1f3a50", flat: "#1b2229", grow: "#4d2b29", rise: "#a3443a" };

export const VIRUS = {
  covid: { name: "Covid", color: "#5b9fd0" },
  influenza: { name: "Influenza", color: "#d9634f" },
  rsv: { name: "VSR", color: "#3aa893" },
  "other virus": { name: "Outros vírus", color: "#b98c2f" },
  unspecified: { name: "Não identificado", color: "#3a454f" },
} as const;

export const REASONS = {
  own_cases: "Casos no próprio lugar",
  surroundings: "Situação ao redor",
  season: "Época do ano",
  history: "Epidemias passadas",
  place: "Características do lugar",
} as const;

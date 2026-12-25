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

/** What a case is depends on where each disease is recorded. */
export const DISEASE: Record<Disease, { name: string; counts: string }> = {
  dengue: { name: "Dengue", counts: "Notificações" },
  covid: { name: "Covid", counts: "Internações e casos graves" },
  mpox: { name: "Mpox", counts: "Casos confirmados" },
  influenza: { name: "Influenza", counts: "Internações e casos graves" },
  rsv: { name: "VSR", counts: "Internações e casos graves" },
  chikungunya: { name: "Chikungunya", counts: "Casos prováveis" },
  zika: { name: "Zika", counts: "Casos prováveis" },
};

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

import { count, per100k, percent } from "./format";
import { DISEASES } from "./places";
import { DISEASE } from "./scales";
import type { Base, Disease, Forecast, Level, OtherScores, Reasons, Scores, Snapshot, Tally } from "./types";

/** A place as the screens show it, for one disease. Mpox has macroregions instead of regions, with counts by year. */
export type Place = Base & {
  /** The shapes on the map that it stands for. */
  ids: number[];
  /** The names of the places inside it, so that a search for a city finds what stands for it. */
  inside?: string[];
  /** Only dengue has a forecast for a municipality. For the other diseases, this is the chance of its region. */
  chance: number | null;
  reasons: Reasons | null;
  tally: Tally;
  /** The last four nearly complete weeks are already at the level that the forecast is about. */
  already: boolean;
  years?: Record<number, number>;
};
export type AllScores = { dengue: Record<Level, Scores>; others: Record<Exclude<Disease, "dengue">, OtherScores> };

const NONE: Tally = [0, 0, 0, 0, 0];
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** What the forecast calls an outbreak or a busy month. */
export const ruleOf = (disease: Disease, scores: AllScores) => (disease === "dengue" ? { rate: 100, cases: 5 } : scores.others[disease]);

export function placesOf(data: Snapshot, disease: Disease, level: Level, scores: AllScores): Place[] {
  const { forecast, municipalities } = data.diseases[disease], rule = ruleOf(disease, scores);
  const said = (f: Forecast | undefined) => ({ chance: f?.chance ?? null, reasons: f?.reasons ?? null });
  const already = (tally: Tally, people: number) => tally[0] >= rule.cases && per100k(tally[0], people) >= rule.rate;
  if (disease === "mpox") {
    return data.mpox.map(({ macroregion, years }, i) => {
      const regions = data.regions.filter((r) => r.macroregion === macroregion), largest = regions.reduce((a, b) => (b.people > a.people ? b : a));
      return {
        id: i + 1, name: macroregion, within: `${regions.length} regiões de saúde`, region: largest.id, macroregion, people: total(regions.map((r) => r.people)), altitude: null,
        ids: [largest.id, ...regions.filter((r) => r !== largest).map((r) => r.id)], inside: [...new Set([...data.municipalities.filter((p) => p.macroregion === macroregion), ...regions].map((p) => p.name))], ...said(forecast?.region[largest.id]), tally: NONE, already: false, years,
      };
    });
  }
  if (level === "municipality") {
    return data.municipalities.map((p) => {
      const tally = municipalities[p.id] ?? NONE;
      return { ...p, ids: [p.id], ...said(forecast?.municipality ? forecast.municipality[p.id] : forecast?.region[p.region]), tally, already: disease === "dengue" && already(tally, p.people) };
    });
  }
  const members = Map.groupBy(data.municipalities, (p) => p.region);
  return data.regions.map((r) => {
    const mine = members.get(r.id)!.map((p) => municipalities[p.id]).filter(Boolean), tally = NONE.map((_, i) => total(mine.map((t) => t[i]))) as Tally;
    return { ...r, ids: [r.id], inside: members.get(r.id)!.map((p) => p.name), ...said(forecast?.region[r.id]), tally, already: already(tally, r.people) };
  });
}

/** Critical is past the limit with ten cases or more. With fewer, or when it is likely to happen, it is serious. */
export type Grade = "critical" | "serious" | "warning";
export type Alert = { key: string; disease: Disease; grade: Grade; reason: string; /** Nothing for the whole state. */ place?: Place; level: Level };
const ORDER: Record<Grade, number> = { critical: 0, serious: 1, warning: 2 };

/** A count that doubled, and is large enough for that to mean something. */
const doubled = ([now, before]: Tally) => now >= 10 && now >= 2 * before;

/** Dengue raises alerts by municipality or by region. The other diseases only have a forecast by region. */
export function alertsOf(data: Snapshot, disease: Disease, level: Level, scores: AllScores): Alert[] {
  const at: Level = disease === "dengue" ? level : "region", { event } = DISEASE[disease], out: Alert[] = [], { tally } = data.diseases[disease];
  if (doubled(tally)) out.push({ key: disease, disease, grade: "warning", level: at, reason: `Casos no estado foram de ${count(tally[1])} para ${count(tally[0])} em 4 semanas` });
  for (const place of placesOf(data, disease, at, scores)) {
    const add = (grade: Grade, reason: string) => out.push({ key: `${disease}${place.id}`, disease, grade, reason, place, level: at }), [now, before] = place.tally, chance = place.chance ?? 0;
    if (place.already && event !== "caso novo") add(now >= 10 ? "critical" : "serious", `Já em ${event}: ${count(now)} casos em 4 semanas`);
    else if (chance >= 0.5 && event !== "caso novo") add("serious", `${percent(chance)} de chance de ${event}`);
    else if (chance >= 0.2) add("warning", `${percent(chance)} de chance de ${event}`);
    else if (doubled(place.tally)) add("warning", `Casos foram de ${count(before)} para ${count(now)} em 4 semanas`);
  }
  return out.sort((a, b) => ORDER[a.grade] - ORDER[b.grade] || Number(!!a.place) - Number(!!b.place) || (b.place?.chance ?? 0) - (a.place?.chance ?? 0));
}

export const allAlerts = (data: Snapshot, scores: AllScores) => DISEASES.flatMap((d) => alertsOf(data, d, "municipality", scores));

/** How much better than always saying the average, from 0 to 1. */
export function skillOf(disease: Disease, scores: AllScores): { gain: number; name: "Boa" | "Razoável" | "Fraca" } {
  let gain: number;
  if (disease === "dengue") {
    const { all, method } = scores.dengue.region, share = all.outbreaks / all.examples;
    gain = 1 - all.methods[method].brier / (share * (1 - share));
  } else {
    const s = scores.others[disease];
    gain = 1 - s.methods.model.brier / s.always_average;
  }
  return { gain, name: gain >= 0.35 ? "Boa" : gain >= 0.15 ? "Razoável" : "Fraca" };
}

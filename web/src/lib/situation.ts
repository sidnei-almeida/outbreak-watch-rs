import { addWeeks, per100k } from "./format";
import { counted } from "./lede";
import { DISEASES } from "./places";
import { an, high, low, type Say } from "./say";
import { DISEASE, eventsOf, isCalm } from "./scales";
import type { Base, Disease, Forecast, Level, OtherScores, Reasons, Scores, Snapshot, Tally } from "./types";

/** A place as the screens show it, for one disease. Mpox has macroregions instead of regions, with counts by year. */
export type Place = Base & {
  /** The shapes on the map that it stands for. */
  ids: number[];
  /** What holds it, in as few words as possible. */
  short: string;
  /** The names of the places inside it, so that a search for a city finds what stands for it. */
  inside?: string[];
  /** Another name that a search may use. */
  also?: string;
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

export function placesOf(s: Say, data: Snapshot, disease: Disease, level: Level, scores: AllScores): Place[] {
  const { t } = s, { forecast, municipalities } = data.diseases[disease], rule = ruleOf(disease, scores);
  const said = (f: Forecast | undefined) => ({ chance: f?.chance ?? null, reasons: f?.reasons ?? null });
  const already = (tally: Tally, people: number) => tally[0] >= rule.cases && per100k(tally[0], people) >= rule.rate;
  if (disease === "mpox") {
    return data.mpox.map(({ macroregion, years }, i) => {
      const regions = data.regions.filter((r) => r.macroregion === macroregion), largest = regions.reduce((a, b) => (b.people > a.people ? b : a));
      return {
        id: i + 1, name: s.macro(macroregion), also: macroregion, within: t(`${regions.length} regiões de saúde`, `${regions.length} health regions`), short: t(`${regions.length} regiões`, `${regions.length} regions`), region: largest.id, macroregion, people: total(regions.map((r) => r.people)), altitude: null,
        ids: [largest.id, ...regions.filter((r) => r !== largest).map((r) => r.id)], inside: [...new Set([...data.municipalities.filter((p) => p.macroregion === macroregion), ...regions].map((p) => p.name))], ...said(forecast?.region[largest.id]), tally: NONE, already: false, years,
      };
    });
  }
  if (level === "municipality") {
    return data.municipalities.map((p) => {
      const tally = municipalities[p.id] ?? NONE;
      return { ...p, within: s.region(p.within), short: p.within, ids: [p.id], ...said(forecast?.municipality ? forecast.municipality[p.id] : forecast?.region[p.region]), tally, already: disease === "dengue" && already(tally, p.people) };
    });
  }
  const members = Map.groupBy(data.municipalities, (p) => p.region);
  return data.regions.map((r) => {
    const mine = members.get(r.id)!.map((p) => municipalities[p.id]).filter(Boolean), tally = NONE.map((_, i) => total(mine.map((t) => t[i]))) as Tally;
    const within = `${r.within} · ${s.macro(r.macroregion)}`;
    return { ...r, within, short: within, also: r.macroregion, ids: [r.id], inside: members.get(r.id)!.map((p) => p.name), ...said(forecast?.region[r.id]), tally, already: already(tally, r.people) };
  });
}

/**
 * An alert needs a forecast behind it. Critical is past the limit with ten cases or more, and likely to stay there. With fewer cases, or more likely than not to get there, it is serious.
 * A place past the limit with a low forecast is only noted: few of them went on (research/alerts.md).
 */
export type Grade = "critical" | "serious" | "warning" | "past";
export type Alert = {
  key: string; disease: Disease; grade: Grade; reason: string; /** The same in a few words. */ brief: string; level: Level;
  /** Nothing for the whole state. */
  place?: Place;
  /** The municipality that puts its region in alert. */
  town?: Place;
};
const ORDER: Record<Grade, number> = { critical: 0, serious: 1, warning: 2, past: 3 };
const worstFirst = (a: Alert, b: Alert) => ORDER[a.grade] - ORDER[b.grade] || Number(!!a.place) - Number(!!b.place) || (b.place?.chance ?? 0) - (a.place?.chance ?? 0);
export const isAlert = (a: Alert) => a.grade !== "past";

/** What each place of one level has to say about itself. */
function own(s: Say, data: Snapshot, disease: Disease, level: Level, scores: AllScores): Alert[] {
  const { t, percent, span } = s, { alert: enough } = DISEASE[disease], event = eventsOf(s)[disease], calm = isCalm(disease), first = addWeeks(data.diseases[disease].lastComplete, -3), [from, to] = span(first, 4).split(" – ");
  return placesOf(s, data, disease, level, scores).flatMap((place): Alert[] => {
    const say = (grade: Grade, reason: string, brief: string) => [{ key: `${disease}${place.id}`, disease, grade, reason, brief, place, level }], [now] = place.tally, chance = place.chance ?? 0, already = place.already && !calm, likely = t(`${percent(chance)} de chance`, `${percent(chance)} chance`), past = `${high(event.already)}: ${counted(s, disease, now)} ${t(`de ${from} a ${to}`, `from ${from} to ${to}`)}`;
    // The federal file can be too late for a forecast. What was counted still stands.
    if (already && place.chance === null) return say(now >= 10 ? "critical" : "serious", past, event.brief);
    if (already && chance >= enough) return say(now >= 10 ? "critical" : "serious", `${past}, ${t(`e ${likely} de continuar`, `and ${an(likely)} of continuing`)}`, `${event.brief}, ${likely}`);
    if (chance >= 0.5 && !calm) return say("serious", `${likely} ${event.of}`, likely);
    if (chance >= enough) return say("warning", `${likely} ${event.of}`, likely);
    return already ? say("past", t(`Passou do limite entre ${from} e ${to}, mas a previsão é baixa`, `Went past the limit between ${from} and ${to}, but the forecast is low`), counted(s, disease, now)) : [];
  });
}

/** The alerts of one disease from the worst one, and then what is only noted. Dengue has them by municipality or by region, and the others by region. */
export function signsOf(s: Say, data: Snapshot, disease: Disease, level: Level, scores: AllScores): Alert[] {
  const { t, count } = s, regions = own(s, data, disease, "region", scores), out: Alert[] = [], [now, before] = data.diseases[disease].tally;
  // Only the state has enough cases for this to say something. In one place, cases that doubled seldom went on.
  if (now >= 10 && now >= 2 * before) out.push({ key: disease, disease, grade: "warning", level: disease === "dengue" ? level : "region", reason: t(`Casos no estado foram de ${count(before)} para ${count(now)} em 4 semanas`, `Cases in the state went from ${count(before)} to ${count(now)} in 4 weeks`), brief: t(`de ${count(before)} para ${count(now)}`, `from ${count(before)} to ${count(now)}`) });
  if (disease !== "dengue") return [...out, ...regions].sort(worstFirst);
  // Every screen counts the same alerts: a region answers for its municipalities, and one that is in alert by itself is on their map too.
  const towns = own(s, data, disease, "municipality", scores).sort(worstFirst), worst = new Map(towns.filter(isAlert).reverse().map((a) => [a.place!.region, a]));
  if (level === "municipality") return [...out, ...towns, ...regions.filter((a) => isAlert(a) && !worst.has(a.place!.id))].sort(worstFirst);
  const said = new Map(regions.map((a) => [a.place!.id, a]));
  for (const place of placesOf(s, data, disease, "region", scores)) {
    const a = worst.get(place.id), mine = said.get(place.id);
    if (a && (!mine || ORDER[a.grade] < ORDER[mine.grade])) said.set(place.id, { ...a, key: `${disease}${place.id}`, level, place, town: a.place, reason: `${a.place!.name}: ${low(a.reason)}`, brief: `${a.place!.name}, ${a.brief}` });
  }
  return [...out, ...said.values()].sort(worstFirst);
}
/** Of every disease, each on the map that its forecast is for. */
export const allSigns = (s: Say, data: Snapshot, scores: AllScores) => DISEASES.flatMap((d) => signsOf(s, data, d, "municipality", scores));
/** What counts as an alert, and what does not. */
export const sorted = (signs: Alert[]) => ({ signs, alerts: signs.filter(isAlert), notes: signs.filter((a) => !isAlert(a)) });

/** How much better than always saying the average, from 0 to 1, and how far to trust it: 1 is weak, 2 is fair and 3 is good. */
export function skillOf(disease: Disease, scores: AllScores): { gain: number; trust: 1 | 2 | 3 } {
  let gain: number;
  if (disease === "dengue") {
    const { all, method } = scores.dengue.region, share = all.outbreaks / all.examples;
    gain = 1 - all.methods[method].brier / (share * (1 - share));
  } else {
    const s = scores.others[disease];
    gain = 1 - s.methods.model.brier / s.always_average;
  }
  return { gain, trust: gain >= 0.35 ? 3 : gain >= 0.15 ? 2 : 1 };
}

export function precisionsOf(disease: Disease, level: Level, scores: AllScores) {
  if (disease !== "dengue") { const { calendar, current, model } = scores.others[disease].methods; return { model: model.precision, calendar: calendar.precision, current: current.precision }; }
  const { all, method } = scores.dengue[level];
  return { model: all.methods[method].precision, calendar: all.methods.calendar.precision, current: all.methods.current.precision };
}

import { DISEASES } from "./places";
import { isAlert, placesOf, signsOf, type Alert, type AllScores, type Place } from "./situation";
import type { Say } from "./say";
import type { Disease, Level, Snapshot } from "./types";

/** Codes of municipalities have six digits, those of health regions five, and macroregions are counted from one. */
export const levelOf = (id: number): Level => (id >= 1e5 ? "municipality" : "region");
export const regionOf = (data: Snapshot, id: number) => (levelOf(id) === "region" ? id : data.municipalities.find((p) => p.id === id)!.region);

/** Mpox is known by macroregion. When one is chosen, its largest region stands for it, so that the choice still means something for the other diseases. */
export function groundOf(data: Snapshot, id: number): number {
  if (id >= 100) return id;
  return data.regions.filter((r) => r.macroregion === data.mpox[id - 1].macroregion).reduce((a, b) => (b.people > a.people ? b : a)).id;
}
/** Whether a click on `id` is a click on the place that is already chosen. A macroregion is the choice when it holds it. */
export const isChosen = (data: Snapshot, id: number, place: number | null) =>
  place !== null && (id < 100 ? data.regions.find((r) => r.id === regionOf(data, place))!.macroregion === data.mpox[id - 1].macroregion : id === place);
/** The chosen place among those of a screen. On the ones of mpox, it is the macroregion that holds it. */
export const placeFor = (data: Snapshot, places: Place[], id: number | null): Place | undefined =>
  id === null ? undefined : places.find((p) => p.id === id) ?? places.find((p) => p.ids.length > 1 && p.ids.includes(regionOf(data, id)));

/** The seven diseases in one place. What is only known for its region or macroregion comes from there. */
export type Local = { d: Disease; place: Place; alerts: Alert[]; /** Past the limit, with a low forecast. */ note?: Alert; /** The place is a municipality, and the chance is the one of its region. */ lent: boolean };
/** Whether the alerts of a municipality are those of its region. */
export const fromRegion = ({ place, alerts }: Local) => levelOf(place.id) === "municipality" && alerts[0]?.level === "region";
export function localsOf(s: Say, data: Snapshot, scores: AllScores, id: number): Local[] {
  const level = levelOf(id), region = regionOf(data, id);
  return DISEASES.map((d) => {
    const place = placeFor(data, placesOf(s, data, d, d === "mpox" ? "region" : level, scores), id)!;
    const signs = signsOf(s, data, d, level, scores).filter((a) => a.place && a.place.id === (d === "mpox" || a.level === level ? place.id : region)), alerts = signs.filter(isAlert);
    return { d, place, lent: level === "municipality" && d !== "dengue" && d !== "mpox", alerts, note: alerts.length ? undefined : signs[0] };
  });
}

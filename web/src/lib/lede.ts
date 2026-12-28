import { fromRegion, type Local } from "./local";
import { high, low, type Say } from "./say";
import { eventsOf, isCalm, toldOf } from "./scales";
import type { Alert } from "./situation";
import type { Disease, Tally } from "./types";

export const counted = (s: Say, disease: Disease, n: number) => { const [one, many] = toldOf(s)[disease].counted; return `${s.count(n)} ${n === 1 ? one : many}`; };

/** The state of a disease in one sentence: the count, how it moved, and where it is already high. */
export function lede(s: Say, disease: Disease, [now, before]: Tally, alerts: Alert[]): { way: -1 | 0 | 1; start: string; text: string; places: string } {
  const { t } = s, placed = alerts.filter((a) => a.place), over = placed.filter((a) => a.place!.already && !isCalm(disease));
  const [one, many] = disease === "mpox" ? t(["macrorregião", "macrorregiões"], ["macroregion", "macroregions"]) : placed.every((a) => a.level === "municipality") ? t(["cidade", "cidades"], ["town", "towns"]) : placed.every((a) => a.level === "region") ? t(["região", "regiões"], ["region", "regions"]) : t(["local", "locais"], ["place", "places"]);
  const places = over.length ? `${over.length} ${over.length === 1 ? one : many} ${eventsOf(s)[disease].already}.` : placed.length ? `${placed.length} ${placed.length === 1 ? one : many} ${t("em alerta", "on alert")}.` : t("Nenhum lugar em alerta.", "No places on alert.");
  if (!now && !before) return { way: 0, start: t("Sem casos", "No cases"), text: t("Nenhum registro nas últimas oito semanas.", "Nothing on record in the last eight weeks."), places };
  const ratio = before ? now / before : Infinity, way = ratio >= 1.1 ? 1 : ratio <= 0.9 ? -1 : 0, start = way > 0 ? t("Subindo", "Rising") : way < 0 ? t("Caindo", "Falling") : t("Estável", "Steady");
  // A percentage of a handful of cases sounds larger than it is.
  if (Math.max(now, before) < 20 || !before) return { way, start, text: `${counted(s, disease, now)} ${t(`em quatro semanas, contra ${s.count(before)} nas quatro anteriores.`, `in four weeks, against ${s.count(before)} in the four before.`)}`, places };
  const part = `${Math.round(Math.abs(ratio - 1) * 100)}%`, against = way === 0 ? t("quase o mesmo que nas quatro anteriores", "almost the same as in the four before") : ratio >= 3 ? t(`${s.times(ratio)} vezes as quatro anteriores`, `${s.times(ratio)} times the four before`) : t(`${part} ${way > 0 ? "a mais" : "a menos"} que nas quatro anteriores`, `${part} ${way > 0 ? "more" : "fewer"} than in the four before`);
  return { way, start, text: `${counted(s, disease, now)} ${t("em quatro semanas", "in four weeks")}, ${against}.`, places };
}

/** The same for one place. The count comes right before, so an alert does not say it again. Mpox is only told by macroregion and year. */
export function ledeOf(s: Say, local: Local, year: number): { way: -1 | 0 | 1; start: string; text: string; places: string } {
  const { t } = s, { d, place, alerts, note, lent } = local, first = alerts[0] ?? note, short = alerts[0] && place.already && !alerts[0].town, said = first ? `${high(short ? first.brief : first.reason)}.` : place.chance === null ? "" : `${eventsOf(s)[d].chance}: ${s.percent(place.chance)}.`;
  if (d === "mpox") { const n = counted(s, d, place.years?.[year] ?? 0); return { way: 0, start: alerts.length ? t("Em alerta", "On alert") : t("Sem alertas", "No alerts"), text: t(`${n} em ${year} na macrorregião ${place.name}.`, `${n} in ${year} in the ${place.name} macroregion.`), places: said }; }
  return { ...lede(s, d, place.tally, []), places: (first ? fromRegion(local) || lent : lent) && said ? `${t("Na região", "In its region")}, ${low(said)}` : said };
}

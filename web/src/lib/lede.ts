import { count, percent } from "./format";
import { DISEASE } from "./scales";
import { fromRegion, type Local } from "./local";
import type { Alert } from "./situation";
import type { Disease, Tally } from "./types";

const COUNTED: Record<Disease, [string, string]> = {
  dengue: ["notificação", "notificações"], covid: ["caso grave", "casos graves"], mpox: ["caso confirmado", "casos confirmados"], influenza: ["caso grave", "casos graves"],
  rsv: ["caso grave", "casos graves"], chikungunya: ["caso provável", "casos prováveis"], zika: ["caso provável", "casos prováveis"],
};
export const counted = (disease: Disease, n: number) => `${count(n)} ${COUNTED[disease][n === 1 ? 0 : 1]}`;

/** The state of a disease in one sentence: the count, how it moved, and where it is already high. */
export function lede(disease: Disease, [now, before]: Tally, alerts: Alert[]): { way: -1 | 0 | 1; start: string; text: string; places: string } {
  const placed = alerts.filter((a) => a.place), over = placed.filter((a) => a.place!.already && DISEASE[disease].event !== "caso novo");
  const [one, many] = disease === "mpox" ? ["macrorregião", "macrorregiões"] : placed.every((a) => a.level === "municipality") ? ["cidade", "cidades"] : placed.every((a) => a.level === "region") ? ["região", "regiões"] : ["local", "locais"];
  const places = over.length ? `${over.length} ${over.length === 1 ? one : many} já em ${DISEASE[disease].event}.` : placed.length ? `${placed.length} ${placed.length === 1 ? one : many} em alerta.` : "Nenhum lugar em alerta.";
  if (!now && !before) return { way: 0, start: "Sem casos", text: "Nenhum registro nas últimas oito semanas.", places };
  const ratio = before ? now / before : Infinity, way = ratio >= 1.1 ? 1 : ratio <= 0.9 ? -1 : 0, start = way > 0 ? "Subindo" : way < 0 ? "Caindo" : "Estável";
  // A percentage of a handful of cases sounds larger than it is.
  if (Math.max(now, before) < 20 || !before) return { way, start, text: `${counted(disease, now)} em quatro semanas, contra ${count(before)} nas quatro anteriores.`, places };
  const against = way === 0 ? "quase o mesmo que nas quatro anteriores" : ratio >= 3 ? `${ratio.toFixed(1).replace(".", ",").replace(",0", "")} vezes as quatro anteriores` : `${Math.round(Math.abs(ratio - 1) * 100)}% ${way > 0 ? "a mais" : "a menos"} que nas quatro anteriores`;
  return { way, start, text: `${counted(disease, now)} em quatro semanas, ${against}.`, places };
}

/** The same for one place. The count comes right before, so an alert does not say it again. Mpox is only told by macroregion and year. */
export function ledeOf(local: Local, year: number): { way: -1 | 0 | 1; start: string; text: string; places: string } {
  const { d, place, alerts, note, lent } = local, first = alerts[0] ?? note, short = alerts[0] && place.already && !alerts[0].town, said = first ? (short ? `${first.brief[0].toUpperCase()}${first.brief.slice(1)}.` : `${first.reason}.`) : place.chance === null ? "" : `Chance de ${DISEASE[d].event}: ${percent(place.chance)}.`;
  if (d === "mpox") return { way: 0, start: alerts.length ? "Em alerta" : "Sem alertas", text: `${counted(d, place.years?.[year] ?? 0)} em ${year} na macrorregião ${place.name}.`, places: said };
  return { ...lede(d, place.tally, []), places: (first ? fromRegion(local) || lent : lent) && said ? `Na região, ${said[0].toLowerCase()}${said.slice(1)}` : said };
}

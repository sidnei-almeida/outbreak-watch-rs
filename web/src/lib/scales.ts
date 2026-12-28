import { C } from "./palette";
import { each, type Say } from "./say";
import type { Disease, Reasons, Virus } from "./types";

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
export const riskOf = each(({ t }) => [
  { from: 0, color: TONES[2], name: t("Muito baixo", "Very low"), text: t("até 1%", "up to 1%") },
  { from: 0.01, color: TONES[7], name: t("Baixo", "Low"), text: t("1 a 5%", "1 to 5%") },
  { from: 0.05, color: TONES[12], name: t("Moderado", "Moderate"), text: t("5 a 20%", "5 to 20%") },
  { from: 0.2, color: TONES[17], name: t("Alto", "High"), text: t("20 a 50%", "20 to 50%") },
  { from: 0.5, color: TONES[22], name: t("Muito alto", "Very high"), text: t("mais de 50%", "over 50%") },
]);

/** Cases per 100,000 people have five of the same greys. */
const INCIDENCE = [TONES[0], TONES[5], TONES[10], TONES[14], TONES[19]];

export function band<T extends { from: number }>(bands: readonly T[], value: number): T {
  return bands.findLast((b) => value >= b.from) ?? bands[0];
}

/** Steps that split the places with cases into four groups, because zika and dengue live on very different scales. */
export function rateBands({ t, rate }: Say, values: number[]): { from: number; color: string; text: string }[] {
  const colors = INCIDENCE, sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [{ from: 0, color: colors[0], text: "0" }];
  const cuts = [...new Set([0.35, 0.65, 0.88].map((part) => Number(sorted[Math.floor(part * (sorted.length - 1))].toPrecision(sorted[0] >= 10 ? 2 : 1))))].sort((a, b) => a - b);
  return [
    { from: 0, color: colors[0], text: "0" }, { from: Number.MIN_VALUE, color: colors[1], text: `${t("até", "up to")} ${rate(cuts[0])}` },
    ...cuts.map((cut, i) => ({ from: cut, color: colors[i + 2 + (3 - cuts.length)], text: i + 1 < cuts.length ? `${rate(cut)} ${t("a", "to")} ${rate(cuts[i + 1])}` : `${t("mais de", "over")} ${rate(cut)}` })),
  ];
}

/** What a forecast is about depends on how common the disease is: a level that is high for it, or a single case. */
export type Event = "outbreak" | "surge" | "case";
type About = { event: Event; /** The chance that is worth an alert. Lower ones came true too seldom in the test (research/alerts.md). */ alert: number; /** The month that its seasons start in. */ season: 1 | 10; /** For diseases whose peaks would flatten every other year. */ log: boolean; /** The first year that says what is usual. */ usual?: number };
export const DISEASE: Record<Disease, About> = {
  dengue: { event: "outbreak", alert: 0.2, season: 10, log: true },
  covid: { event: "surge", alert: 0.3, season: 1, log: true, /* The years of the pandemic are not. */ usual: 2023 },
  mpox: { event: "case", alert: 0.2, season: 1, log: false },
  influenza: { event: "surge", alert: 0.2, season: 1, log: false },
  rsv: { event: "surge", alert: 0.2, season: 1, log: false },
  chikungunya: { event: "surge", alert: 0.3, season: 10, log: false },
  zika: { event: "case", alert: 0.2, season: 10, log: false },
};
/** Where a single case is what is forecast. It is news, but not an emergency, so it is never red. */
export const isCalm = (disease: Disease) => DISEASE[disease].event === "case";

/** What a case is depends on where each disease is recorded. `cases` is what a forecast is about, and `counted` what the counts of the weeks are: one, and many. */
type Told = { name: string; /** Where three letters have to do. */ short: string; counts: string; /** The same in two words. */ brief: string; cases: [string, string]; counted: [string, string] };
export const toldOf = each(({ t }): Record<Disease, Told> => {
  const severe = { counts: t("Internações e casos graves", "Hospital stays and severe cases"), brief: t("Casos graves", "Severe cases"), cases: t<[string, string]>(["caso grave", "casos graves"], ["severe case", "severe cases"]) }, probable = { counts: t("Casos prováveis", "Probable cases"), brief: t("Casos prováveis", "Probable cases"), cases: t<[string, string]>(["caso provável", "casos prováveis"], ["probable case", "probable cases"]) };
  const confirmed = { counts: t("Casos confirmados", "Confirmed cases"), brief: t("Casos confirmados", "Confirmed cases"), cases: t<[string, string]>(["caso confirmado", "casos confirmados"], ["confirmed case", "confirmed cases"]) }, notified = t("Notificações", "Notifications"), rsv = t("VSR", "RSV");
  const all: Record<Disease, Omit<Told, "counted"> & { counted?: [string, string] }> = {
    dengue: { name: "Dengue", short: "Den", ...probable, counts: notified, brief: notified, counted: t(["notificação", "notificações"], ["notification", "notifications"]) },
    covid: { name: "Covid", short: "Cov", ...severe }, mpox: { name: "Mpox", short: "Mpx", ...confirmed }, influenza: { name: "Influenza", short: "Inf", ...severe }, rsv: { name: rsv, short: rsv, ...severe },
    chikungunya: { name: "Chikungunya", short: "Chk", ...probable }, zika: { name: "Zika", short: "Zik", ...probable },
  };
  return Object.fromEntries(Object.entries(all).map(([d, a]) => [d, { ...a, counted: a.counted ?? a.cases }])) as Record<Disease, Told>;
});

/** The event of each disease, in every way that a sentence needs it. */
export const eventsOf = each(({ t }) => {
  const words = {
    outbreak: { one: t("surto", "outbreak"), a: t("um surto", "an outbreak"), of: t("de surto", "of an outbreak"), already: t("já em surto", "already in an outbreak"), brief: t("já em surto", "in an outbreak"), ofMany: t("dos surtos", "of the outbreaks"), had: t("Teve surto", "Had an outbreak"), none: t("Sem surto", "No outbreak"), they: t("tiveram surto", "had an outbreak") },
    surge: { one: t("alta", "surge"), a: t("uma alta", "a surge"), of: t("de alta", "of a surge"), already: t("já em alta", "already in a surge"), brief: t("já em alta", "in a surge"), ofMany: t("das altas", "of the surges"), had: t("Teve alta", "Had a surge"), none: t("Sem alta", "No surge"), they: t("tiveram alta", "had a surge") },
    case: { one: t("caso novo", "new case"), a: t("um caso novo", "a new case"), of: t("de caso novo", "of a new case"), already: t("com caso novo", "with a new case"), brief: t("com caso novo", "with a new case"), ofMany: t("dos casos novos", "of the new cases"), had: t("Teve caso", "Had a case"), none: t("Sem caso", "No case"), they: t("tiveram caso", "had a case") },
  };
  return Object.fromEntries(Object.entries(DISEASE).map(([d, { event }]) => [d, { ...words[event], chance: `${t("Chance", "Chance")} ${words[event].of}` }])) as Record<Disease, (typeof words)[Event] & { chance: string }>;
});
/** In words, what has to happen in four weeks for a forecast to come true. */
export function ruleText(s: Say, disease: Disease, rule: { rate: number; cases: number }): string {
  const { t } = s, [one, many] = toldOf(s)[disease].cases;
  if (!rule.rate) return rule.cases === 1 ? t(`ao menos 1 ${one} em quatro semanas`, `at least 1 ${one} in four weeks`) : t(`${rule.cases} ou mais ${many} em quatro semanas`, `${rule.cases} or more ${many} in four weeks`);
  return t(`${rule.rate} ou mais ${many} por 100 mil habitantes em quatro semanas, e no mínimo ${rule.cases}`, `${rule.rate} or more ${many} per 100,000 people in four weeks, and at least ${rule.cases}`);
}

/** Alerts. The colours are only used for this, and always with a mark and words. */
export const GRADE = { critical: C.red, serious: C.red, warning: C.white, /** Not an alert: the limit was passed, but the forecast does not expect that to last. */ past: "#8f8f8f" } as const;
export const gradesOf = each(({ t }): Record<keyof typeof GRADE, string> => ({ critical: t("Grave", "Critical"), serious: t("Alerta", "Serious"), warning: t("Atenção", "Warning"), past: t("Passou do limite", "Past the limit") }));

/** Monthly counts, from none to the most, with ink that can be read on each step. */
const HEAT = ["#131313", "#262626", "#3b3b3b", "#565656", "#7d7d7d", "#b9b9b9", "#ffffff"];
/** One epidemic can be a hundred times the usual, so the steps follow how the months rank, and the last ones are only for the peaks. */
export function heatBands({ t, rate }: Say, values: number[]): { from: number; color: string; text: string; ink?: string }[] {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [{ from: 0, color: HEAT[0], text: "0" }];
  const cuts = [...new Set([0.3, 0.55, 0.76, 0.9, 0.97].map((part) => Number(sorted[Math.floor(part * (sorted.length - 1))].toPrecision(2))).filter((cut) => cut > 1))], steps = HEAT.slice(-cuts.length - 1);
  return [
    { from: 0, color: HEAT[0], text: "0" }, { from: 1, color: steps[0], text: cuts.length ? `${t("até", "up to")} ${rate(cuts[0])}` : t("1 ou mais", "1 or more") },
    ...cuts.map((cut, i) => ({ from: cut, color: steps[i + 1], text: i + 1 < cuts.length ? `${rate(cut)} ${t("a", "to")} ${rate(cuts[i + 1])}` : `${t("mais de", "over")} ${rate(cut)}` })),
  ].map((b) => ({ ...b, ink: HEAT.indexOf(b.color) >= 5 ? C.black : undefined }));
}
/** The movement from one month to the next. */
export const MOVE = { fall: "#6b6b6b", ease: "#3a3a3a", flat: "#171717", grow: "#5e1216", rise: C.red };

export const virusesOf = each((s): Record<Virus, string> => { const told = toldOf(s); return { covid: told.covid.name, influenza: told.influenza.name, rsv: told.rsv.name, "other virus": s.t("Outros vírus", "Other viruses"), unspecified: s.t("Não identificado", "Not identified") }; });

export const reasonsOf = each(({ t }): Record<keyof Reasons, string> => ({
  own_cases: t("Casos no próprio lugar", "Cases in the place itself"),
  surroundings: t("Situação ao redor", "Situation around it"),
  season: t("Época do ano", "Time of year"),
  history: t("Epidemias passadas", "Past epidemics"),
  place: t("Características do lugar", "Traits of the place"),
}));

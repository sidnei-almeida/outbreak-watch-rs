import { addDays } from "./format";

/** The panel speaks two languages. Every sentence is written once, with the two side by side: t("Sem casos", "No cases"). */
export type Lang = "pt" | "en";
export const LANGS: Lang[] = ["pt", "en"];
export const isLang = (text: string | undefined): text is Lang => text === "pt" || text === "en";
/** What the choice of the reader is kept under. */
export const COOKIE = "lang";

// Written here and not asked from the browser: some of them write the same month in another way.
const LONG = {
  pt: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
/** The macroregions of health. Most of their names are only words. */
const MACRO: Record<string, string> = { Norte: "North", Sul: "South", "Centro-Oeste": "Centre-West", Metropolitana: "Metropolitan", Missioneira: "Missions", Vales: "Valleys" };
const NTH = new Intl.PluralRules("en", { type: "ordinal" }), ENDS: Record<string, string> = { one: "st", two: "nd", few: "rd", other: "th" };

function make(lang: Lang) {
  const pt = lang === "pt", t = <T,>(inPt: T, inEn: T): T => (pt ? inPt : inEn), months = LONG[lang];
  const number = (o: Intl.NumberFormatOptions) => new Intl.NumberFormat(pt ? "pt-BR" : "en-GB", o), whole = number({ maximumFractionDigits: 0 }), one = number({ minimumFractionDigits: 1, maximumFractionDigits: 1 }), upToOne = number({ maximumFractionDigits: 1 }), fine = number({ maximumSignificantDigits: 1 });
  const count = (n: number) => whole.format(n), monthName = (month: number) => months[month].slice(0, 3), shortDate = (day: string) => `${Number(day.slice(8, 10))} ${monthName(Number(day.slice(5, 7)) - 1)}`;
  return {
    lang, t, count,
    decimal: (n: number) => one.format(n),
    /** A score, from 0 to 1. */
    score: (n: number) => n.toFixed(2).replace(".", t(",", ".")),
    /** How many times larger. A whole number goes without decimals. */
    times: (n: number) => (n >= 10 ? count(n) : upToOne.format(n)),
    /** Rare diseases need the decimals that common ones do not. */
    rate: (n: number) => (n >= 100 ? count(n) : n >= 1 ? upToOne.format(n) : fine.format(n)),
    /** Below ten percent, a tenth makes a difference. */
    percent: (n: number) => (n < 0.001 ? `<${one.format(0.1)}%` : n < 0.0995 ? `${one.format(n * 100)}%` : `${whole.format(n * 100)}%`),
    /** A number on the side of a chart: short, because the exact ones are one move away. */
    brief: (n: number) => (n >= 1000 ? `${upToOne.format(Math.round(n / 100) / 10)}${t(" mil", "k")}` : String(n)),
    /** The change between two counts, or a dash when there was nothing to compare with. */
    change: (now: number, before: number) => { if (!before) return now ? t("novo", "new") : "–"; const ratio = now / before - 1; return `${Math.abs(ratio) < 0.005 ? "" : ratio > 0 ? "+" : "−"}${whole.format(Math.abs(ratio) * 100)}%`; },
    /** "jan", and in English "Jan". */
    monthName,
    monthLong: (month: number) => months[month],
    shortDate,
    longDate: (day: string) => `${shortDate(day)} ${day.slice(0, 4)}`,
    /** From the Sunday that starts the first week to the Saturday that ends the last. */
    span: (first: string, weeks: number) => `${shortDate(first)} – ${shortDate(addDays(first, weeks * 7 - 1))}`,
    list: (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ${t("e", "and")} ${names.at(-1)}` : names[0]),
    /** The label of a count that stands on its own. */
    casesFor: (n: number) => (n === 1 ? t("Caso", "Case") : t("Casos", "Cases")),
    cases: (n: number) => `${count(n)} ${n === 1 ? t("caso", "case") : t("casos", "cases")}`,
    nth: (n: number) => t(`${n}ª`, `${n}${ENDS[NTH.select(n)]}`),
    /** A health region goes by its largest city. */
    region: (name: string) => t(`Região de ${name}`, `${name} region`),
    macro: (name: string) => t(name, MACRO[name] ?? name),
  };
}
/** Everything that is said in a language: sentences, numbers and dates. */
export type Say = ReturnType<typeof make>;
const BOTH: Record<Lang, Say> = { pt: make("pt"), en: make("en") };
export const speak = (lang: Lang): Say => BOTH[lang];
/** A table of names, made once for each language. */
export function each<T>(of: (s: Say) => T): (s: Say) => T { const kept: Partial<Record<Lang, T>> = {}; return (s) => (kept[s.lang] ??= of(s)); }
/** "a 51% chance", but "an 80% chance", because of how the number is read. */
export const an = (text: string) => `${/^(8|1[18](?!\d))/.test(text) ? "an" : "a"} ${text}`;
/** To put a sentence inside another. */
export const low = (text: string) => text[0].toLowerCase() + text.slice(1), high = (text: string) => text[0].toUpperCase() + text.slice(1);

/** The language of whoever comes for the first time, from what the browser says it reads: Portuguese if it comes before English, English for everybody else.
 * What says nothing at all is not a browser but a robot that makes the preview of a link, and the panel is about a state of Brazil. */
export function heard(accepts: string | null): Lang {
  if (!accepts?.trim()) return "pt";
  const wants = accepts.split(",").map((part) => { const [tag, ...rest] = part.trim().toLowerCase().split(";"), q = rest.map((r) => r.trim()).find((r) => r.startsWith("q=")); return { lang: tag.split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1 }; });
  const best = (lang: string) => Math.max(0, ...wants.filter((w) => w.lang === lang).map((w) => w.q)), first = wants.findIndex((w) => w.lang === "pt"), other = wants.findIndex((w) => w.lang === "en");
  return best("pt") > best("en") || (best("pt") > 0 && best("pt") === best("en") && first < other) ? "pt" : "en";
}

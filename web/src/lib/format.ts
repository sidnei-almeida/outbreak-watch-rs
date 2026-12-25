const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, days: number) => new Date(time(day) + days * DAY).toISOString().slice(0, 10);
export const addWeeks = (day: string, weeks: number) => addDays(day, weeks * 7);
export const daysBetween = (from: string, to: string) => (time(to) - time(from)) / DAY;
export const weeksBetween = (from: string, to: string) => Math.round(daysBetween(from, to) / 7);

const whole = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const count = (value: number) => whole.format(value);
export const decimal = (value: number) => one.format(value);

const upToOne = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }), fine = new Intl.NumberFormat("pt-BR", { maximumSignificantDigits: 1 });
/** Rare diseases need the decimals that common ones do not. */
export const rate = (value: number) => (value >= 100 ? count(value) : value >= 1 ? upToOne.format(value) : fine.format(value));

/** Below ten percent, a tenth makes a difference. */
export function percent(value: number): string {
  if (value < 0.001) return "<0,1%";
  return value < 0.0995 ? `${one.format(value * 100)}%` : `${whole.format(value * 100)}%`;
}

/** The change between two counts, or a dash when there was nothing to compare with. */
export function change(now: number, before: number): { text: string; direction: -1 | 0 | 1 } {
  if (!before) return { text: now ? "novo" : "–", direction: now ? 1 : 0 };
  const ratio = now / before - 1;
  const direction = Math.abs(ratio) < 0.005 ? 0 : ratio > 0 ? 1 : -1;
  return { text: `${direction > 0 ? "+" : direction < 0 ? "−" : ""}${whole.format(Math.abs(ratio) * 100)}%`, direction };
}

const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthName = (month: number) => months[month];
export const shortDate = (day: string) => `${Number(day.slice(8, 10))} ${months[Number(day.slice(5, 7)) - 1]}`;
export const longDate = (day: string) => `${shortDate(day)} ${day.slice(0, 4)}`;
/** From the Sunday that starts the first week to the Saturday that ends the last. */
export const span = (first: string, weeks: number) => `${shortDate(first)} – ${shortDate(addDays(first, weeks * 7 - 1))}`;

/** The epidemiological week: the first one of a year is the first with at least four days in it. */
export function epiWeek(sunday: string): { year: number; week: number } {
  const year = Number(addDays(sunday, 3).slice(0, 4));
  const january = `${year}-01-04`;
  const first = addDays(january, -new Date(time(january)).getUTCDay());
  return { year, week: weeksBetween(first, sunday) + 1 };
}

/** Dengue seasons go from October to September and take the year they end in. */
export const seasonOf = (day: string) => Number(day.slice(0, 4)) + (Number(day.slice(5, 7)) >= 10 ? 1 : 0);
export const per100k = (cases: number, people: number) => (cases / people) * 1e5;

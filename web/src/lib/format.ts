const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, days: number) => new Date(time(day) + days * DAY).toISOString().slice(0, 10);
export const addWeeks = (day: string, weeks: number) => addDays(day, weeks * 7);
export const daysBetween = (from: string, to: string) => (time(to) - time(from)) / DAY;
export const weeksBetween = (from: string, to: string) => Math.round(daysBetween(from, to) / 7);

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

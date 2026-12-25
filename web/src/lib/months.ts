import { addDays } from "./format";

export const LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** `whole` is false for the month that is still going on, or that the records have not covered yet. */
export type Month = { key: string; cases: number; whole: boolean };

/** Calendar months from weekly counts. A week that falls in two months is shared between them by days, and the totals still add up. */
export function monthsOf(first: string, weeks: number[], lastComplete: string): Month[] {
  const sums = new Map<string, number>(), end = addDays(lastComplete, 6);
  weeks.forEach((n, i) => {
    for (let d = 0; d < 7; d++) {
      const day = addDays(first, i * 7 + d);
      if (day <= end) sums.set(day.slice(0, 7), (sums.get(day.slice(0, 7)) ?? 0) + n / 7);
    }
  });
  let run = 0, given = 0;
  return [...sums].map(([key, n]) => {
    run += n;
    const cases = Math.round(run + 1e-9) - given;
    given += cases;
    return { key, cases, whole: addDays(end, 1).slice(0, 7) > key };
  });
}

export type Turn = { up: boolean; from: Month; to: Month; months: number; /** It is still going on. */ open: boolean; /** It has not doubled or halved yet, only moved by a quarter. */ early: boolean };
/** A new direction only counts when the cases double or halve, by at least this many. */
export const LEAST = 5;
/** After this many months without a new peak or low, a movement is over. */
const QUIET = 2;

/** The rises and falls, oldest first. Small wobbles stay inside the larger movement they belong to. */
export function turnsOf(all: Month[]): Turn[] {
  // A month still going on can only grow, so it counts as soon as it has passed the one before.
  const months = all.filter((m, i) => m.whole || (i > 0 && m.cases > all[i - 1].cases)), value = (i: number) => months[i].cases, end = months.length - 1;
  // Of equal lows or peaks, the first is where a movement ends and the last is where the next one starts.
  let low = [0, 0], high = [0, 0], way = 0, from = 0;
  const found: [from: number, to: number][] = [];
  for (let i = 1; i <= end; i++) {
    if (way >= 0 && value(i) >= value(high[0])) high = [value(i) > value(high[0]) ? i : high[0], i];
    if (way <= 0 && value(i) <= value(low[0])) low = [value(i) < value(low[0]) ? i : low[0], i];
    if (way <= 0 && value(i) >= 2 * value(low[0]) && value(i) - value(low[0]) >= LEAST) {
      if (way) found.push([from, low[0]]);
      from = low[1]; way = 1; high = [i, i];
    } else if (way >= 0 && 2 * value(i) <= value(high[0]) && value(high[0]) - value(i) >= LEAST) {
      if (way) found.push([from, high[0]]);
      from = high[1]; way = -1; low = [i, i];
    }
  }
  if (!way) return [];
  const [reached, last] = way > 0 ? high : low, gap = Math.abs(value(end) - value(last));
  found.push([from, reached]);
  // Since the last peak or low, things may have started to move the other way.
  const early = gap >= 2 * LEAST && (value(end) >= 1.25 * value(last) || value(end) <= 0.8 * value(last));
  if (early) found.push([last, end]);
  return found.map(([a, b], i) => ({ up: value(b) > value(a), from: months[a], to: months[b], months: b - a, open: i === found.length - 1 && end - b <= QUIET, early: early && i === found.length - 1 }));
}

/** What the same month looked like in the five years before: the middle one, so that one epidemic does not decide it. Years before `since` do not count. */
export function usualFor(all: Month[], key: string, since = 0): number | null {
  const year = Number(key.slice(0, 4)), month = key.slice(5);
  const past = all.filter((m) => m.key.slice(5) === month && Number(m.key.slice(0, 4)) < year && Number(m.key.slice(0, 4)) >= Math.max(since, year - 5)).map((m) => m.cases).sort((a, b) => a - b);
  if (past.length < 3) return null;
  const middle = past.length >> 1;
  return past.length % 2 ? past[middle] : (past[middle - 1] + past[middle]) / 2;
}

import "server-only";
import { neon } from "@neondatabase/serverless";
import { addWeeks, per100k, weeksBetween } from "./format";
import { DISEASES } from "./places";
import type { Course, Disease, History, Level, Outlook, Place, Snapshot, Tally, Virus } from "./types";

const FIRST = "2015-01-04";
const FIRST_RESPIRATORY = "2019-01-06";
const RECENT = 26;
/** Weeks shown after the last nearly complete one: what has already arrived of them. */
const FILLING = { dengue: 2, federal: 3 };
/** The same line that the forecast is about, as in pipeline/panel.py. */
const isOutbreak = (cases: number, people: number) => cases >= 5 && per100k(cases, people) >= 100;
const VIRUSES: Virus[] = ["covid", "influenza", "rsv", "other virus", "unspecified"];

function database() {
  if (!process.env.NEON_URL) throw new Error("NEON_URL is not set: copy it to web/.env.local");
  return neon(process.env.NEON_URL);
}

/** Weeks without cases are not in the database, so they come back as zeros here. */
function fill<T>(rows: T[], first: string, length: number, week: (row: T) => string, value: (row: T) => number): number[] {
  const out = new Array<number>(length).fill(0);
  for (const row of rows) {
    const at = weeksBetween(first, week(row));
    if (at >= 0 && at < length) out[at] += value(row);
  }
  return out;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Weekly counts up to `last`, the last nearly complete week, and the few that are still filling up. */
function courseOf(rows: Record<string, unknown>[], disease: Disease, last: string): Course {
  const length = weeksBetween(FIRST_RESPIRATORY, last) + 1 + (disease === "dengue" ? FILLING.dengue : FILLING.federal), week = (r: Record<string, unknown>) => r.week as string;
  return {
    first: FIRST_RESPIRATORY, cases: fill(rows, FIRST_RESPIRATORY, length, week, (r) => r.cases as number),
    deaths: fill(rows, FIRST_RESPIRATORY, length, week, (r) => r.deaths as number),
  };
}

export async function readSnapshot(): Promise<Snapshot> {
  const sql = database();
  const [forecasts, places, recent, state, breathing, breathingRegions, mpox, load, weekly, mpoxWeekly, tallies, ends, rsv] = await sql.transaction([
    sql`select level, id, last_week::text as week, chance, from_own_cases, from_surroundings, from_season, from_history, from_place
        from forecasts where last_week = (select max(last_week) from forecasts)`,
    sql`select id, name, region_id, region, macroregion, altitude, population from municipalities order by id`,
    sql`select municipality, w.week::text, notified from dengue_weekly w join complete_weeks c on c.disease = 'dengue'
        where w.week > c.week - ${RECENT * 7}::int and w.week <= c.week`,
    sql`select week::text, sum(notified)::int as notified, sum(probable)::int as probable from dengue_weekly where week >= ${FIRST}::date group by week order by week`,
    sql`select week::text, virus, sum(cases)::int as cases, sum(deaths)::int as deaths, sum(intensive_care)::int as intensive
        from respiratory_weekly where week >= ${FIRST_RESPIRATORY}::date group by week, virus`,
    sql`select region_id, week::text, sum(cases)::int as cases, sum(deaths)::int as deaths, sum(intensive_care)::int as intensive
        from respiratory_weekly join municipalities on id = municipality
        where week > (select max(week) from respiratory_weekly) - 90 group by region_id, week`,
    sql`select macroregion, year, confirmed from mpox_yearly`,
    sql`select loaded_at::text from loads order by id desc limit 1`,
    sql`select disease, week::text, sum(cases)::int as cases, sum(deaths)::int as deaths from disease_weekly
        where week >= ${FIRST_RESPIRATORY}::date group by disease, week`,
    sql`select 'mpox' as disease, week::text, cases, deaths from mpox_weekly`,
    sql`with counted as (
          select w.*, c.week as last from disease_weekly w join complete_weeks c using (disease))
        select municipality, disease, (sum(cases) filter (where week > last - 28))::int as now,
          (sum(cases) filter (where week <= last - 28 and week > last - 56))::int as before, (sum(cases) filter (where week > last - 364))::int as year,
          (sum(cases) filter (where week <= last - 364))::int as year_before, (sum(deaths) filter (where week > last - 364))::int as deaths
        from counted where week <= last and week > last - 728 group by municipality, disease having sum(cases) > 0`,
    sql`select disease, week::text from complete_weeks`,
    sql`select region_id, chance, first_week::text as first from region_forecasts
        where disease = 'rsv' and first_week = (select max(first_week) from region_forecasts where disease = 'rsv') and first_week + 28 > current_date`,
  ], { readOnly: true });
  if (!forecasts.length) throw new Error("There is no forecast in the database: run pipeline.load");

  const lastWeek = forecasts[0].week as string;
  const complete = Object.fromEntries(ends.map((e) => [e.disease, e.week])) as Record<Disease, string>;
  if (DISEASES.some((d) => !complete[d])) throw new Error("The database does not say how far each source goes: run pipeline.load");
  const start = addWeeks(complete.dengue, 1 - RECENT);
  const recentOf = Map.groupBy(recent, (row) => row.municipality as number);
  const series = new Map(places.map((p) => [p.id as number, fill(recentOf.get(p.id) ?? [], start, RECENT, (r) => r.week, (r) => r.notified)]));
  const members = Map.groupBy(places, (p) => p.region_id as number);
  // The official names are mostly numbers, so each region also goes by its largest city.
  const regionName = new Map([...members].map(([id, list]) => [id, list.reduce((a, b) => (b.population > a.population ? b : a)).name as string]));

  /** The chance stays as it was published. The counts come from the weekly table, like on every other screen. */
  const shared = (f: Record<string, unknown>, weeks: number[], people: number) => ({
    chance: f.chance as number, already: isOutbreak(sum(weeks.slice(-4)), people), cases: sum(weeks.slice(-4)), before: sum(weeks.slice(-8, -4)), recent: weeks, people,
    reasons: {
      own_cases: f.from_own_cases as number, surroundings: f.from_surroundings as number, season: f.from_season as number,
      history: f.from_history as number, place: f.from_place as number,
    },
  });
  const place = new Map(places.map((p) => [p.id as number, p]));

  const municipalities: Place[] = forecasts.filter((f) => f.level === "municipality").map((f) => {
    const p = place.get(f.id)!, weeks = series.get(f.id)!;
    return {
      ...shared(f, weeks, p.population), id: f.id, name: p.name, within: `Região de ${regionName.get(p.region_id)}`, region: p.region_id, macroregion: p.macroregion,
      altitude: Math.round(p.altitude),
    };
  });
  const regions: Place[] = forecasts.filter((f) => f.level === "region").map((f) => {
    const list = members.get(f.id)!;
    const weeks = Array.from({ length: RECENT }, (_, i) => sum(list.map((p) => series.get(p.id)![i])));
    return {
      ...shared(f, weeks, sum(list.map((p) => p.population))), id: f.id, name: regionName.get(f.id)!, within: `R${String(f.id % 1000).padStart(2, "0")} · ${list[0].macroregion}`, region: f.id, macroregion: list[0].macroregion,
      altitude: null,
    };
  });

  const length = weeksBetween(FIRST, lastWeek) + 1;
  const lastProbable = state.filter((r) => r.probable > 0).at(-1)?.week as string;
  const lastBreath = breathing.reduce((a, r) => (r.week > a ? r.week : a), FIRST_RESPIRATORY) as string;
  const breaths = weeksBetween(FIRST_RESPIRATORY, lastBreath) + 1;
  const lastComplete = complete.covid;
  const virusOf = (name: string): Virus => (VIRUSES.includes(name as Virus) ? (name as Virus) : "unspecified");
  const outlook = (disease: Disease): Outlook => {
    const last = complete[disease];
    const course = courseOf([...weekly, ...mpoxWeekly].filter((r) => r.disease === disease), disease, last);
    const end = weeksBetween(FIRST_RESPIRATORY, last) + 1, over = (values: number[], from: number, to: number) => sum(values.slice(end - from, end - to));
    return {
      lastComplete: last, state: course,
      tally: [over(course.cases, 4, 0), over(course.cases, 8, 4), over(course.cases, 52, 0), over(course.cases, 104, 52), over(course.deaths, 52, 0)],
      municipalities: Object.fromEntries(tallies.filter((t) => t.disease === disease)
        .map((t) => [t.municipality, [t.now, t.before, t.year, t.year_before, t.deaths].map((n) => n ?? 0) as Tally])),
    };
  };
  const ago = (week: string) => weeksBetween(week, lastComplete);

  return {
    lastWeek, loadedAt: load[0]?.loaded_at, municipalities, regions,
    dengue: {
      first: FIRST, lastProbable,
      notified: fill(state, FIRST, length, (r) => r.week, (r) => r.notified),
      probable: fill(state, FIRST, length, (r) => r.week, (r) => r.probable),
    },
    respiratory: {
      first: FIRST_RESPIRATORY, lastComplete,
      byVirus: Object.fromEntries(VIRUSES.map((virus) => [
        virus, fill(breathing.filter((r) => virusOf(r.virus) === virus), FIRST_RESPIRATORY, breaths, (r) => r.week, (r) => r.cases),
      ])) as Record<Virus, number[]>,
      deaths: fill(breathing, FIRST_RESPIRATORY, breaths, (r) => r.week, (r) => r.deaths),
      intensive: fill(breathing, FIRST_RESPIRATORY, breaths, (r) => r.week, (r) => r.intensive),
      regions: [...members.keys()].map((id) => {
        const mine = breathingRegions.filter((r) => r.region_id === id);
        const last = mine.filter((r) => ago(r.week) >= 0 && ago(r.week) < 4);
        return {
          id, cases: sum(last.map((r) => r.cases)), deaths: sum(last.map((r) => r.deaths)), intensive: sum(last.map((r) => r.intensive)),
          before: sum(mine.filter((r) => ago(r.week) >= 4 && ago(r.week) < 8).map((r) => r.cases)),
        };
      }),
    },
    diseases: Object.fromEntries(DISEASES.map((d) => [d, outlook(d)])) as Snapshot["diseases"],
    rsv: { first: rsv[0]?.first ?? "", chances: Object.fromEntries(rsv.map((r) => [r.region_id, r.chance])) },
    mpox: [...new Set(places.map((p) => p.macroregion as string))].sort().map((macroregion) => ({
      macroregion, years: Object.fromEntries(mpox.filter((r) => r.macroregion === macroregion).map((r) => [r.year, r.confirmed])),
    })),
  };
}

/** One disease in one place, week by week. */
export async function readCourse(disease: Disease, level: Level, id: number): Promise<Course> {
  const [rows, ends] = await database().transaction((sql) => [
    sql`select week::text, sum(cases)::int as cases, sum(deaths)::int as deaths from disease_weekly join municipalities m on m.id = municipality
        where disease = ${disease} and week >= ${FIRST_RESPIRATORY}::date and (case when ${level} = 'region' then m.region_id else m.id end) = ${id} group by week`,
    sql`select week::text from complete_weeks where disease = ${disease}`,
  ], { readOnly: true });
  return courseOf(rows, disease, ends[0].week);
}

export async function readHistory(level: Level, id: number): Promise<History> {
  const sql = database();
  const rows = await sql`
    select week::text, sum(notified)::int as notified, sum(probable)::int as probable
    from dengue_weekly join municipalities m on m.id = municipality
    where week >= ${FIRST}::date and (case when ${level} = 'region' then m.region_id else m.id end) = ${id}
    group by week order by week`;
  const last = (await sql`select max(last_week)::text as week from forecasts`)[0].week as string;
  const length = weeksBetween(FIRST, last) + 1;
  return {
    first: FIRST,
    notified: fill(rows, FIRST, length, (r) => r.week, (r) => r.notified),
    probable: fill(rows, FIRST, length, (r) => r.week, (r) => r.probable),
  };
}

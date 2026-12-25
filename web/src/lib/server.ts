import "server-only";
import { neon } from "@neondatabase/serverless";
import { addWeeks, weeksBetween } from "./format";
import { DISEASES } from "./places";
import type { Course, Disease, Forecast, Level, Outlook, Snapshot, Tally, Virus, PlaceCourses } from "./types";

const FIRST = "2015-01-04";
const FIRST_RESPIRATORY = "2019-01-06";
/** Weeks shown after the last nearly complete one: what has already arrived of them. */
const FILLING = { dengue: 2, federal: 3 };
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
const known = (name: string): Virus => (VIRUSES.includes(name as Virus) ? (name as Virus) : "unspecified");
function courseOf(rows: Record<string, unknown>[], disease: Disease, last: string): Course {
  const first = disease === "dengue" ? FIRST : FIRST_RESPIRATORY, length = weeksBetween(first, last) + 1 + (disease === "dengue" ? FILLING.dengue : FILLING.federal), week = (r: Record<string, unknown>) => r.week as string;
  return {
    first, cases: fill(rows, first, length, week, (r) => r.cases as number), deaths: fill(rows, first, length, week, (r) => r.deaths as number),
    ...(rows.some((r) => "probable" in r) && { probable: fill(rows, first, length, week, (r) => r.probable as number) }),
  };
}

export async function readSnapshot(): Promise<Snapshot> {
  const sql = database();
  const [forecasts, places, state, breathing, mpox, load, weekly, mpoxWeekly, tallies, ends, others] = await sql.transaction([
    sql`select level, id, last_week::text as week, chance, from_own_cases, from_surroundings, from_season, from_history, from_place
        from forecasts where last_week = (select max(last_week) from forecasts)`,
    sql`select id, name, region_id, region, macroregion, altitude, population from municipalities order by id`,
    sql`select max(week)::text as week from dengue_weekly where probable > 0`,
    sql`select week::text, virus, sum(cases)::int as cases, sum(deaths)::int as deaths, sum(intensive_care)::int as intensive
        from respiratory_weekly where week >= ${FIRST_RESPIRATORY}::date group by week, virus`,
    sql`select macroregion, year, confirmed from mpox_yearly`,
    sql`select loaded_at::text from loads order by id desc limit 1`,
    sql`select disease, week::text, sum(cases)::int as cases, sum(deaths)::int as deaths from disease_weekly
        where week >= ${FIRST}::date group by disease, week`,
    sql`select 'mpox' as disease, week::text, cases, deaths from mpox_weekly`,
    sql`with counted as (
          select w.*, c.week as last from disease_weekly w join complete_weeks c using (disease))
        select municipality, disease, (sum(cases) filter (where week > last - 28))::int as now,
          (sum(cases) filter (where week <= last - 28 and week > last - 56))::int as before, (sum(cases) filter (where week > last - 364))::int as year,
          (sum(cases) filter (where week <= last - 364))::int as year_before, (sum(deaths) filter (where week > last - 364))::int as deaths
        from counted where week <= last and week > last - 728 group by municipality, disease having sum(cases) > 0`,
    sql`select disease, week::text from complete_weeks`,
    sql`select f.*, f.first_week::text as first from disease_forecasts f join (select disease, max(first_week) as newest from disease_forecasts group by disease) l
        on l.disease = f.disease and l.newest = f.first_week where f.first_week + 28 > current_date`,
  ], { readOnly: true });
  if (!forecasts.length) throw new Error("There is no forecast in the database: run pipeline.load");

  const lastWeek = forecasts[0].week as string;
  const complete = Object.fromEntries(ends.map((e) => [e.disease, e.week])) as Record<Disease, string>;
  if (DISEASES.some((d) => !complete[d])) throw new Error("The database does not say how far each source goes: run pipeline.load");
  const members = Map.groupBy(places, (p) => p.region_id as number);
  // The official names are mostly numbers, so each region also goes by its largest city.
  const regionName = new Map([...members].map(([id, list]) => [id, list.reduce((a, b) => (b.population > a.population ? b : a)).name as string]));

  const saidOf = (f: Record<string, unknown>): Forecast => ({
    chance: f.chance as number,
    reasons: {
      own_cases: f.from_own_cases as number, surroundings: f.from_surroundings as number, season: f.from_season as number,
      history: f.from_history as number, place: f.from_place as number,
    },
  });
  const municipalities = places.map((p) => ({
    id: p.id as number, name: p.name as string, within: `Região de ${regionName.get(p.region_id)}`, region: p.region_id as number, macroregion: p.macroregion as string,
    people: p.population as number, altitude: Math.round(p.altitude),
  }));
  const regions = [...members].sort(([a], [b]) => a - b).map(([id, list]) => ({
    id, name: regionName.get(id)!, within: `R${String(id % 1000).padStart(2, "0")} · ${list[0].macroregion}`, region: id, macroregion: list[0].macroregion as string,
    people: sum(list.map((p) => p.population)), altitude: null,
  }));

  const lastBreath = breathing.reduce((a, r) => (r.week > a ? r.week : a), FIRST_RESPIRATORY) as string;
  const breaths = weeksBetween(FIRST_RESPIRATORY, lastBreath) + 1;
  const lastComplete = complete.covid;
  const outlook = (disease: Disease): Outlook => {
    const last = complete[disease];
    const course: Course = courseOf([...weekly, ...mpoxWeekly].filter((r) => r.disease === disease), disease, last);
    const end = weeksBetween(course.first, last) + 1, over = (values: number[], from: number, to: number) => sum(values.slice(end - from, end - to));
    const mine = others.filter((f) => f.disease === disease), level = (name: string) => Object.fromEntries(forecasts.filter((f) => f.level === name).map((f) => [f.id, saidOf(f)]));
    return {
      lastComplete: last, state: course,
      forecast: disease === "dengue" ? { first: addWeeks(lastWeek, 1), municipality: level("municipality"), region: level("region") }
        : mine.length ? { first: mine[0].first as string, region: Object.fromEntries(mine.map((f) => [f.region_id, saidOf(f)])) } : null,
      tally: [over(course.cases, 4, 0), over(course.cases, 8, 4), over(course.cases, 52, 0), over(course.cases, 104, 52), over(course.deaths, 52, 0)],
      municipalities: Object.fromEntries(tallies.filter((t) => t.disease === disease)
        .map((t) => [t.municipality, [t.now, t.before, t.year, t.year_before, t.deaths].map((n) => n ?? 0) as Tally])),
    };
  };

  return {
    lastWeek, loadedAt: load[0]?.loaded_at, municipalities, regions,
    lastProbable: state[0].week,
    respiratory: {
      first: FIRST_RESPIRATORY, lastComplete,
      byVirus: Object.fromEntries(VIRUSES.map((virus) => [
        virus, fill(breathing.filter((r) => known(r.virus) === virus), FIRST_RESPIRATORY, breaths, (r) => r.week, (r) => r.cases),
      ])) as Record<Virus, number[]>,
      deaths: fill(breathing, FIRST_RESPIRATORY, breaths, (r) => r.week, (r) => r.deaths),
      intensive: fill(breathing, FIRST_RESPIRATORY, breaths, (r) => r.week, (r) => r.intensive),
    },
    diseases: Object.fromEntries(DISEASES.map((d) => [d, outlook(d)])) as Snapshot["diseases"],
    mpox: [...new Set(places.map((p) => p.macroregion as string))].sort().map((macroregion) => ({
      macroregion, years: Object.fromEntries(mpox.filter((r) => r.macroregion === macroregion).map((r) => [r.year, r.confirmed])),
    })),
  };
}

/** One disease in one place, week by week. */
export async function readCourse(disease: Disease, level: Level, id: number): Promise<Course> {
  const [rows, ends] = await database().transaction((sql) => [
    disease === "dengue"
      ? sql`select week::text, sum(notified)::int as cases, sum(deaths)::int as deaths, sum(probable)::int as probable from dengue_weekly join municipalities m on m.id = municipality
            where week >= ${FIRST}::date and (case when ${level} = 'region' then m.region_id else m.id end) = ${id} group by week`
      : sql`select week::text, sum(cases)::int as cases, sum(deaths)::int as deaths from disease_weekly join municipalities m on m.id = municipality
            where disease = ${disease} and (case when ${level} = 'region' then m.region_id else m.id end) = ${id} group by week`,
    sql`select week::text from complete_weeks where disease = ${disease}`,
  ], { readOnly: true });
  return courseOf(rows, disease, ends[0].week);
}

/** Every disease in one place. */
export async function readPlace(level: Level, id: number): Promise<PlaceCourses> {
  const [rows, breaths, ends] = await database().transaction((sql) => [
    sql`select disease, week::text, sum(cases)::int as cases, sum(deaths)::int as deaths from disease_weekly join municipalities m on m.id = municipality
        where week >= ${FIRST}::date and (case when ${level} = 'region' then m.region_id else m.id end) = ${id} group by disease, week`,
    sql`select virus, week > c.last - 28 as recent, sum(cases)::int as cases, sum(deaths)::int as deaths, sum(intensive_care)::int as intensive
        from respiratory_weekly join municipalities m on m.id = municipality cross join (select week as last from complete_weeks where disease = 'covid') c
        where week <= c.last and week > c.last - 56 and (case when ${level} = 'region' then m.region_id else m.id end) = ${id} group by virus, recent`,
    sql`select disease, week::text from complete_weeks`,
  ], { readOnly: true });
  const recent = breaths.filter((r) => r.recent), of = (virus: Virus, now: boolean) => sum(breaths.filter((r) => r.recent === now && known(r.virus) === virus).map((r) => r.cases));
  return {
    courses: Object.fromEntries(DISEASES.filter((d) => d !== "mpox").map((d) => [d, courseOf(rows.filter((r) => r.disease === d), d, ends.find((e) => e.disease === d)!.week)])),
    wards: { byVirus: Object.fromEntries(VIRUSES.map((v) => [v, [of(v, true), of(v, false)]])) as PlaceCourses["wards"]["byVirus"], intensive: sum(recent.map((r) => r.intensive)), deaths: sum(recent.map((r) => r.deaths)) },
  };
}

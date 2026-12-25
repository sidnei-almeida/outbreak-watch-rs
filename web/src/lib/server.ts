import "server-only";
import { neon } from "@neondatabase/serverless";
import { addWeeks, weeksBetween } from "./format";
import type { History, Level, Place, Snapshot, Virus } from "./types";

const FIRST = "2015-01-04";
const FIRST_RESPIRATORY = "2019-01-06";
const RECENT = 26;
/** Hospital records take about three weeks to be nearly complete. */
const RESPIRATORY_DELAY = 3;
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

export async function readSnapshot(): Promise<Snapshot> {
  const sql = database();
  const [forecasts, places, recent, state, breathing, breathingRegions, mpox, load] = await sql.transaction([
    sql`select level, id, last_week::text as week, chance, already, cases, from_own_cases, from_surroundings, from_season, from_history, from_place
        from forecasts where last_week = (select max(last_week) from forecasts)`,
    sql`select id, name, region_id, region, macroregion, altitude, population from municipalities order by id`,
    sql`select municipality, week::text, notified from dengue_weekly
        where week > (select max(last_week) from forecasts) - ${RECENT * 7}::int and week <= (select max(last_week) from forecasts)`,
    sql`select week::text, sum(notified)::int as notified, sum(probable)::int as probable from dengue_weekly where week >= ${FIRST}::date group by week order by week`,
    sql`select week::text, virus, sum(cases)::int as cases, sum(deaths)::int as deaths, sum(intensive_care)::int as intensive
        from respiratory_weekly where week >= ${FIRST_RESPIRATORY}::date group by week, virus`,
    sql`select region_id, week::text, sum(cases)::int as cases, sum(deaths)::int as deaths, sum(intensive_care)::int as intensive
        from respiratory_weekly join municipalities on id = municipality
        where week > (select max(week) from respiratory_weekly) - 90 group by region_id, week`,
    sql`select year, sum(confirmed)::int as confirmed from mpox_yearly group by year order by year`,
    sql`select loaded_at::text from loads order by id desc limit 1`,
  ], { readOnly: true });
  if (!forecasts.length) throw new Error("There is no forecast in the database: run pipeline.load");

  const lastWeek = forecasts[0].week as string;
  const start = addWeeks(lastWeek, 1 - RECENT);
  const recentOf = Map.groupBy(recent, (row) => row.municipality as number);
  const series = new Map(places.map((p) => [p.id as number, fill(recentOf.get(p.id) ?? [], start, RECENT, (r) => r.week, (r) => r.notified)]));
  const members = Map.groupBy(places, (p) => p.region_id as number);
  // The official names are mostly numbers, so each region also goes by its largest city.
  const regionName = new Map([...members].map(([id, list]) => [id, list.reduce((a, b) => (b.population > a.population ? b : a)).name as string]));

  const shared = (f: Record<string, unknown>) => ({
    chance: f.chance as number, already: f.already as boolean, cases: f.cases as number,
    reasons: {
      own_cases: f.from_own_cases as number, surroundings: f.from_surroundings as number, season: f.from_season as number,
      history: f.from_history as number, place: f.from_place as number,
    },
  });
  const previous = (weeks: number[]) => sum(weeks.slice(-8, -4));
  const place = new Map(places.map((p) => [p.id as number, p]));

  const municipalities: Place[] = forecasts.filter((f) => f.level === "municipality").map((f) => {
    const p = place.get(f.id)!, weeks = series.get(f.id)!;
    return {
      ...shared(f), id: f.id, name: p.name, within: `Região de ${regionName.get(p.region_id)}`, region: p.region_id,
      people: p.population, altitude: Math.round(p.altitude), before: previous(weeks), recent: weeks,
    };
  });
  const regions: Place[] = forecasts.filter((f) => f.level === "region").map((f) => {
    const list = members.get(f.id)!;
    const weeks = Array.from({ length: RECENT }, (_, i) => sum(list.map((p) => series.get(p.id)![i])));
    return {
      ...shared(f), id: f.id, name: regionName.get(f.id)!, within: `R${String(f.id % 1000).padStart(2, "0")} · ${list[0].macroregion}`, region: f.id,
      people: sum(list.map((p) => p.population)), altitude: null, before: previous(weeks), recent: weeks,
    };
  });

  const length = weeksBetween(FIRST, lastWeek) + 1;
  const lastProbable = state.filter((r) => r.probable > 0).at(-1)?.week as string;
  const lastBreath = breathing.reduce((a, r) => (r.week > a ? r.week : a), FIRST_RESPIRATORY) as string;
  const breaths = weeksBetween(FIRST_RESPIRATORY, lastBreath) + 1;
  const lastComplete = addWeeks(lastBreath, -RESPIRATORY_DELAY);
  const virusOf = (name: string): Virus => (VIRUSES.includes(name as Virus) ? (name as Virus) : "unspecified");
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
    mpox: mpox as Snapshot["mpox"],
  };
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

export type Level = "municipality" | "region";

/** What raised or lowered a chance, in log-odds against an average week and place. */
export type Reasons = { own_cases: number; surroundings: number; season: number; history: number; place: number };

export type Place = {
  id: number;
  name: string;
  /** For a municipality, its health region. For a region, its macroregion. */
  within: string;
  region: number;
  macroregion: string;
  people: number;
  altitude: number | null;
  chance: number;
  /** The last four nearly complete weeks are at outbreak level. */
  already: boolean;
  /** Cases in the last four nearly complete weeks. */
  cases: number;
  /** Cases in the four weeks before those. */
  before: number;
  reasons: Reasons;
  /** Notified cases of the last 26 nearly complete weeks. */
  recent: number[];
};

export type Virus = "covid" | "influenza" | "rsv" | "other virus" | "unspecified";

export type Snapshot = {
  /** The Sunday that starts the last week with data. */
  lastWeek: string;
  loadedAt: string;
  municipalities: Place[];
  regions: Place[];
  /** The whole state, by week, from the first Sunday of 2015. */
  dengue: { first: string; notified: number[]; probable: number[]; lastProbable: string };
  respiratory: {
    first: string;
    byVirus: Record<Virus, number[]>;
    deaths: number[];
    intensive: number[];
    /** By region, in the last four complete weeks and the four before. */
    regions: { id: number; cases: number; before: number; intensive: number; deaths: number }[];
    lastComplete: string;
  };
  diseases: Record<Disease, Outlook>;
  /** The chance of a busy month of RSV in each region, for the four weeks from `first`. */
  rsv: { first: string; chances: Record<number, number> };
  /** The only place smaller than the state where mpox is shown, and only by year. */
  mpox: { macroregion: string; years: Record<number, number> }[];
};

export type Disease = "dengue" | "covid" | "mpox" | "influenza" | "rsv" | "chikungunya" | "zika";
/** Cases in the last four complete weeks and in the four before, in the last 52 and in the 52 before, and deaths in the last 52. */
export type Tally = [now: number, before: number, year: number, yearBefore: number, deaths: number];
/** Weekly counts from `first`. They go on for a few weeks after the last complete one. */
export type Course = { first: string; cases: number[]; deaths: number[] };
export type Outlook = { lastComplete: string; state: Course; tally: Tally; /** Places without cases in two years are left out. */ municipalities: Record<number, Tally> };

export type History = { first: string; notified: number[]; probable: number[] };

export type RsvScores = { rate: number; cases: number; all: Record<"calendar" | "model", { precision: number; brier: number }>; bands: Scores["bands"] };

export type Method = "calendar" | "current" | "line" | "trees" | "both";
type Score = { brier: number; precision: number; auc: number };
type Group = { examples: number; outbreaks: number; methods: Record<Method, Score>; seasons: Record<string, { outbreaks: number } & Record<Method, Score>> };
export type Scores = {
  all: Group;
  new: Group;
  method: Method;
  bands: { from: number; to: number; said: number; happened: number; examples: number }[];
  lead: { weeks: number; warned: number; outbreaks: number }[];
};

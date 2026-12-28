export type Level = "municipality" | "region";

/** What raised or lowered a chance, in log-odds against an average week and place. */
export type Reasons = { own_cases: number; surroundings: number; season: number; history: number; place: number };

export type Base = {
  id: number;
  name: string;
  /** For a municipality, the name of its health region. For a region, its number. */
  within: string;
  region: number;
  macroregion: string;
  people: number;
  altitude: number | null;
};
export type Forecast = { chance: number; reasons: Reasons };

export type Virus = "covid" | "influenza" | "rsv" | "other virus" | "unspecified";

export type Snapshot = {
  /** The Sunday that starts the last week with data. */
  lastWeek: string;
  loadedAt: string;
  municipalities: Base[];
  regions: Base[];
  /** The week of the newest probable case of dengue in the federal file. */
  lastProbable: string;
  respiratory: {
    first: string;
    byVirus: Record<Virus, number[]>;
    deaths: number[];
    intensive: number[];
    lastComplete: string;
  };
  diseases: Record<Disease, Outlook>;
  /** The only place smaller than the state where mpox is shown, and only by year. */
  mpox: { macroregion: string; years: Record<number, number> }[];
};

export type Disease = "dengue" | "covid" | "mpox" | "influenza" | "rsv" | "chikungunya" | "zika";
/** Every disease in one place, and what the hospitals saw there in the last four complete weeks and the four before. Mpox is never told by week in a place. */
export type PlaceCourses = { courses: Partial<Record<Disease, Course>>; wards: { byVirus: Record<Virus, [now: number, before: number]>; intensive: number; deaths: number } };
/** Cases in the last four complete weeks and in the four before, in the last 52 and in the 52 before, and deaths in the last 52. */
export type Tally = [now: number, before: number, year: number, yearBefore: number, deaths: number];
/** Weekly counts from `first`. They go on for a few weeks after the last complete one. */
export type Course = { first: string; cases: number[]; deaths: number[]; /** Only for dengue in one place: the federal count of probable cases. */ probable?: number[] };
export type Outlook = {
  lastComplete: string;
  state: Course;
  tally: Tally;
  /** Places without cases in two years are left out. */
  municipalities: Record<number, Tally>;
  /** For the four weeks from `first`. Nothing when the federal file is so late that those weeks are over. */
  forecast: { first: string; region: Record<number, Forecast>; municipality?: Record<number, Forecast> } | null;
};

/** The test of a forecast by region. `always_average` is the Brier score of always saying the average. */
export type OtherScores = {
  rate: number; cases: number; examples: number; high: number; always_average: number;
  methods: Record<"calendar" | "current" | "model", { precision: number; brier: number }>; bands: Scores["bands"]; warnings: Scores["warnings"];
};

export type Method = "calendar" | "current" | "line" | "trees" | "both";
type Score = { brier: number; precision: number; auc: number };
type Group = { examples: number; outbreaks: number; methods: Record<Method, Score>; seasons: Record<string, { outbreaks: number } & Record<Method, Score>> };
export type Scores = {
  all: Group;
  new: Group;
  method: Method;
  bands: { from: number; to: number; said: number; happened: number; examples: number }[];
  /** As an alert, for each chance that could be asked for: the part of them that came true, and of the events that had one. */
  warnings: { from: number; given: number; right: number; found: number }[];
  lead: { weeks: number; warned: number; outbreaks: number }[];
};

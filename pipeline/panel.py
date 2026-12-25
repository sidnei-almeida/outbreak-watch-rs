"""Clean data -> one table per week and municipality, with what was known at the time and what came next.

Two counts of dengue meet here:
- the signal: InfoDengue's weekly notifications, which arrive within days;
- the truth: probable cases in the federal records, which arrive within weeks and leave out discarded suspicions.

A past week is never shown as it looks today. Late records are held back with the delays measured in the federal
records, so a model tested on 2022 sees 2022's incomplete weeks.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import polars as pl

from pipeline.clean import CLEAN, week_of
from pipeline.places import distances
from pipeline.sources import FIRST_YEAR, RAW

FIRST_WEEK = date(FIRST_YEAR, 1, 3)
WEEK = timedelta(days=7)
# Weeks ahead that the forecast adds up.
AHEAD = 4
# The Ministry of Health calls 100 cases a month per 100,000 people a medium incidence. Tiny towns also need five cases.
OUTBREAK_RATE = 100
OUTBREAK_CASES = 5
# Records typed later than this many weeks after the first symptom count as never late, only complete.
MAX_DELAY = 12
# In 2010 the records were typed in all at once, months later.
FIRST_SEASON_ON_TIME = 2015
SEED = 7
# Kilometres that mean "nowhere near".
FAR = 1000
# People added to every town at the rate of its state, and cases added to its network at the pull of bigger, closer cities.
STEADY = 5000
FLOW_PRIOR = 20


@dataclass
class Series:
    weeks: list[date]
    places: pl.DataFrame
    signal: np.ndarray  # notifications, by municipality and week of first symptom
    truth: np.ndarray  # probable cases, the same way
    population: np.ndarray
    trips: np.ndarray  # one row per home, place of infection and week, with the number of cases
    last_signal: int  # the last week that the signal covers
    last_truth: int  # the last week whose probable cases are settled


def week_index(day: date) -> int:
    return (day - FIRST_WEEK).days // 7


def grid(data: pl.DataFrame, places: pl.DataFrame, weeks: int, value: str) -> np.ndarray:
    row = {code: i for i, code in enumerate(places["id"])}
    out = np.zeros((places.height, weeks))
    for code, week, count in data.select("municipality", "week", value).iter_rows():
        if code in row and 0 <= (w := week_index(week)) < weeks:
            out[row[code], w] += count
    return out


def notifications() -> pl.DataFrame:
    parts = []
    for path in sorted((RAW / "alerts").glob("*/*.csv")):
        part = pl.read_csv(path, columns=["data_iniSE", "casos"], schema_overrides={"casos": pl.Float64})
        parts.append(part.select(municipality=pl.lit(int(path.stem) // 10, pl.Int32),
                                 week=pl.col("data_iniSE").cast(pl.String).str.to_date(), cases="casos"))
    return pl.concat(parts).unique(["municipality", "week"])


def records(state: int | None = None, folder: Path = CLEAN / "dengue") -> pl.DataFrame:
    return pl.concat([pl.read_parquet(path) for path in sorted(folder.glob("*.parquet"))]).filter(
        pl.lit(True) if state is None else pl.col("municipality") // 10_000 == state
    ).with_columns(week=week_of("onset"))


def load() -> Series:
    places = pl.read_parquet(CLEAN / "municipalities.parquet")
    alerts, cases = notifications(), records()
    last_signal = week_index(alerts.filter(pl.col("cases") > 0)["week"].max())
    # The federal file is published weeks after it is made. The last date typed in tells when that was.
    made = cases["entered"].max()
    weeks = [FIRST_WEEK + i * WEEK for i in range(last_signal + AHEAD + 1)]
    probable = cases.filter(pl.col("result") != "discarded").group_by("municipality", "week").agg(cases=pl.len())
    people = pl.read_parquet(CLEAN / "population.parquet").pivot("year", index="municipality", values="population").sort("municipality")
    by_year = {int(year): people[year].to_numpy() for year in people.columns if year != "municipality"}
    row = {code: i for i, code in enumerate(places["id"])}
    trips = (
        cases.filter((pl.col("result") != "discarded") & pl.col("infected_at").is_in(list(row)) & pl.col("municipality").is_in(list(row)))
        .group_by("municipality", "infected_at", "week").agg(cases=pl.len())
        .select(pl.col("municipality", "infected_at").replace_strict(row, return_dtype=pl.Int64),
                (pl.col("week") - FIRST_WEEK).dt.total_days() // 7, pl.col("cases").cast(pl.Int64))
        .filter(pl.col("week") >= 0).sort("municipality", "infected_at", "week").to_numpy()
    )
    return Series(
        weeks, places, grid(alerts, places, len(weeks), "cases"), grid(probable, places, len(weeks), "cases"),
        np.stack([by_year[week.year] for week in weeks], axis=1).astype(float), trips, last_signal, week_index(made) - MAX_DELAY,
    )


def reported_share(cases: pl.DataFrame) -> dict[int, np.ndarray]:
    """For each season, the share of a week's cases already typed in after 0, 1, 2... more weeks.

    The median municipality-week counts, so one city that sends a whole year at once does not decide it."""
    late = (
        cases.filter(pl.col("entered").is_not_null() & (pl.col("result") != "discarded"))
        .with_columns(delay=((week_of("entered") - pl.col("week")).dt.total_days() // 7).clip(0, MAX_DELAY), season=season("week"))
    )
    shares = {}
    for (year,), part in late.group_by("season"):
        counts = part.pivot("delay", index=["municipality", "week"], values="onset", aggregate_function="len", sort_columns=True).fill_null(0)
        table = np.zeros((counts.height, MAX_DELAY + 1))
        for name in counts.columns[2:]:
            table[:, int(name)] = counts[name].to_numpy()
        table = table[table.sum(axis=1) >= 10]
        if len(table) >= 20 and year >= FIRST_SEASON_ON_TIME:
            shares[year] = np.median(table.cumsum(axis=1) / table.sum(axis=1, keepdims=True), axis=0)
    return shares


def season(column: str) -> pl.Expr:
    """Dengue seasons go from October to September and take the year they end in."""
    return pl.col(column).dt.year() + (pl.col(column).dt.month() >= 10).cast(pl.Int32)


def season_of(day: date) -> int:
    return day.year + (day.month >= 10)


def as_seen(series: Series, shares: dict[int, np.ndarray], depth: int = MAX_DELAY) -> np.ndarray:
    """What each week showed, `age` weeks before it: an array by municipality, week of the forecast, and age.

    Cases are held back one by one, by chance, as they would have been. The order in which a week's cases arrive is
    drawn once, so a count never goes down as the weeks pass."""
    rng = np.random.default_rng(SEED)
    typical = np.median(list(shares.values()), axis=0)
    places, weeks = series.signal.shape
    seen = np.zeros((places, weeks, depth))
    for w in range(series.last_signal + 1):
        share = shares.get(season_of(series.weeks[w]), typical)
        left, before = series.signal[:, w].astype(int), np.zeros(places, int)
        previous = 0.0
        for age in range(depth):
            chance = 1.0 if previous >= 1 else np.clip((share[age] - previous) / (1 - previous), 0, 1)
            arrived = rng.binomial(left, chance)
            before, left, previous = before + arrived, left - arrived, max(share[age], previous)
            if w + age < weeks:
                seen[:, w + age, age] = before
    # The newest weeks are already incomplete in the source, so nothing more is held back from them.
    for w in range(max(0, series.last_signal - depth + 1), series.last_signal + 1):
        seen[:, series.last_signal, series.last_signal - w] = series.signal[:, w]
    return seen


def rolling(values: np.ndarray, weeks: int) -> np.ndarray:
    """The sum of the last `weeks` columns, up to and including each one."""
    total = np.cumsum(np.pad(values, ((0, 0), (weeks, 0))), axis=1)
    return total[:, weeks:] - total[:, :-weeks]


def features(series: Series, seen: np.ndarray, shares: dict[int, np.ndarray]) -> dict[str, np.ndarray]:
    places, weeks = series.signal.shape
    people = series.population
    typical = np.median(list(shares.values()), axis=0)

    def rate(cases: np.ndarray, base: np.ndarray = people) -> np.ndarray:
        return np.log1p(cases / base * 1e5)

    now = {span: seen[:, :, :span].sum(axis=2) for span in (2, 4, 8, 12)}
    # The newest weeks, filled up to what they should reach.
    expected = (seen[:, :, 1:5] / typical[1:5]).sum(axis=2)
    recent, before = (seen[:, :, 1:3] / typical[1:3]).sum(axis=2), (seen[:, :, 3:5] / typical[3:5]).sum(axis=2)
    out = {
        "last_2": rate(now[2]), "last_4": rate(now[4]), "last_8": rate(now[8]), "last_12": rate(now[12]),
        "expected_4": rate(expected), "growth": np.log((recent + 1) / (before + 1)), "cases_4": np.log1p(now[4]),
    }

    # What happens around. Each place's own cases stay out of the averages.
    order = {code: i for i, code in enumerate(series.places["id"])}
    touch = np.zeros((places, places))
    for a, b in pl.read_parquet(CLEAN / "neighbours.parquet").iter_rows():
        touch[order[a], order[b]] = 1
    region = series.places["region_id"].to_numpy()
    same = (region[:, None] == region).astype(float) - np.eye(places)
    away = distances(series.places)
    # Bigger and closer cities send more people, and with them the virus.
    pull = 1 / np.maximum(away, 10) ** 2 * (1 - np.eye(places))
    for name, matrix in (("neighbours", touch), ("region", same)):
        out[f"{name}_4"] = rate(matrix @ expected, np.maximum(matrix @ people, 1))
        out[f"{name}_growth"] = np.log((matrix @ recent + 1) / (matrix @ before + 1))
        out[f"{name}_active"] = matrix @ (now[4] > 0) / np.maximum(matrix.sum(axis=1), 1)[:, None]
    out["visitors"] = np.log1p(pull @ expected)
    state = series.places["state"].to_numpy()
    whole = (state[:, None] == state).astype(float)
    out["state_4"] = rate(whole @ expected, whole @ people)
    out["state_growth"] = np.log((whole @ recent + 1) / (whole @ before + 1))

    # Who gives dengue to whom, learned from where past patients caught it.
    out |= flow_features(series, expected, recent, before, pull)

    # The front of the epidemic: how close it is, and how much of the surroundings it has taken.
    burning = is_outbreak(expected, people)
    reach = np.where(np.eye(places, dtype=bool), np.inf, away)
    out["front_distance"] = np.log(np.stack([
        np.minimum(reach[:, burning[:, w]].min(axis=1, initial=np.inf), FAR) for w in range(weeks)], axis=1))
    for km in (50, 100, 200):
        inside = (reach <= km).astype(float)
        out[f"within_{km}"] = rate(inside @ expected, np.maximum(inside @ people, 1))
        out[f"burning_{km}"] = inside @ burning / np.maximum(inside.sum(axis=1), 1)[:, None]

    # A tiny town's rate jumps with a single case, so it leans on the rate around it until it has cases of its own.
    around = (whole @ expected) / (whole @ people)
    out["steady_rate"] = np.log1p((expected + around * STEADY) / (people + STEADY) * 1e5)
    # How far from its own normal: the same weeks of the five years before.
    usual = np.zeros_like(expected)
    for year in range(1, 6):
        shift = 52 * year
        usual[:, shift:] += rolling(series.signal, 4)[:, :-shift] / 5
    out["above_normal"] = np.log((expected + 1) / (usual + 1))
    out["weeks_in_a_row"] = streak(seen[:, :, 1] > 0)
    start = np.array([(week - date(season_of(week) - 1, 10, 1)).days // 7 for week in series.weeks]).clip(0)
    total = np.cumsum(np.pad(series.signal, ((0, 0), (1, 0))), axis=1)
    index = np.arange(weeks)
    # Settled weeks of this season, then the newest ones as they were seen.
    out["season_so_far"] = rate(np.maximum(total[:, np.maximum(index - 11, 0)] - total[:, np.maximum(index - start, 0)], 0) + now[12])

    # Past epidemics: they left people immune, and they show where the mosquito lives.
    settled = np.zeros_like(series.signal)
    settled[:, MAX_DELAY:] = series.signal[:, :-MAX_DELAY]
    out["last_year"] = rate(rolling(settled, 52))
    out["last_3_years"] = rate(rolling(settled, 156))
    out["worst_month"] = rate(np.maximum.accumulate(rolling(settled, 4), axis=1))
    active = np.cumsum(settled > 0, axis=1)
    out["weeks_with_cases"] = active / np.arange(1, weeks + 1)

    out |= climate_features(series)
    for name in ("altitude", "latitude", "longitude"):
        out[name] = np.repeat(series.places[name].to_numpy()[:, None], weeks, axis=1)
    out["people"] = np.log(people)
    out["density"] = np.log(people / series.places["area"].to_numpy()[:, None])
    angle = np.array([2 * np.pi * day.timetuple().tm_yday / 365.25 for day in series.weeks])
    out["season_sin"], out["season_cos"] = (np.broadcast_to(f(angle), (places, weeks)) for f in (np.sin, np.cos))
    return out


def streak(active: np.ndarray) -> np.ndarray:
    """For how many weeks in a row it has been true, counting this one."""
    out = np.zeros(active.shape)
    for w in range(active.shape[1]):
        out[:, w] = (out[:, w - 1] + 1 if w else 1) * active[:, w]
    return out


def flow_features(series: Series, expected: np.ndarray, recent: np.ndarray, before: np.ndarray, pull: np.ndarray) -> dict[str, np.ndarray]:
    """Each season uses the infections of earlier ones. Towns with few known cases lean on size and distance."""
    places, weeks = series.signal.shape
    guess = pull * series.population[:, -1]
    guess /= guess.sum(axis=1, keepdims=True)
    out = {name: np.zeros((places, weeks)) for name in ("flow_4", "flow_growth", "local_share", "past_local")}
    seasons = np.array([season_of(week) for week in series.weeks])
    for year in np.unique(seasons):
        here = seasons == year
        # Investigations end weeks after the notification, so the last three months before the season stay out.
        home, place, week, count = series.trips.T
        settled = week < np.flatnonzero(here)[0] - MAX_DELAY
        known = np.zeros((places, places))
        np.add.at(known, (home[settled], place[settled]), count[settled])
        local = np.diag(known).copy()
        away = known - np.diag(local)
        share = (away + guess * FLOW_PRIOR) / (away.sum(axis=1, keepdims=True) + FLOW_PRIOR)
        base = np.maximum(share @ series.population[:, here], 1)
        out["flow_4"][:, here] = np.log1p(share @ (expected[:, here] / series.population[:, here]) * 1e5)
        out["flow_growth"][:, here] = np.log((share @ recent[:, here] + 1) / (share @ before[:, here] + 1))
        out["local_share"][:, here] = ((local + 1) / (local + away.sum(axis=1) + 2))[:, None]
        out["past_local"][:, here] = np.log1p(local[:, None] / base * 1e5)
    return out


def climate_features(series: Series) -> dict[str, np.ndarray]:
    places, weeks = series.signal.shape
    data = pl.read_parquet(CLEAN / "climate.parquet")
    out = {}
    fields = {}
    first = min(week_index(data["week"].min()), 0)
    for name in ("temperature", "minimum", "humidity", "rain"):
        table = data.pivot("week", index="municipality", values=name, sort_columns=True).sort("municipality")
        values = np.full((places, weeks - first), np.nan)
        for column in table.columns[1:]:
            w = week_index(date.fromisoformat(column)) - first
            if w < weeks - first:
                values[:, w] = table[column].to_numpy()
        fields[name] = values
    for name, spans in (("temperature", (4, 12)), ("minimum", (4,)), ("humidity", (4,)), ("rain", (4, 12))):
        values = fields[name]
        # NASA takes days to publish, so the newest known week stands in for a missing one.
        for w in range(1, values.shape[1]):
            gap = np.isnan(values[:, w])
            values[gap, w] = values[gap, w - 1]
        for span in spans:
            out[f"{name}_{span}"] = (rolling(values, span) / span)[:, -first:]
    # How warm it usually is in the weeks to come: the average of the same weeks in earlier years.
    warm = fields["temperature"]
    usual = np.full((places, weeks), np.nan)
    for w in range(weeks):
        past = [warm[:, w - first + AHEAD - 52 * k - 3:w - first + AHEAD - 52 * k + 1].mean(axis=1)
                for k in range(1, 11) if w - first + AHEAD - 52 * k - 3 >= 0]
        if past:
            usual[:, w] = np.mean(past, axis=0)
    out["usual_temperature"] = usual
    out["warmer_than_usual"] = out["temperature_4"] - usual
    ocean = pl.read_parquet(CLEAN / "ocean.parquet")
    known = pl.DataFrame({"day": [day + WEEK for day in series.weeks]}).join_asof(ocean, left_on="day", right_on="known_on")
    out["el_nino"] = np.broadcast_to(known["oni"].to_numpy(), (places, weeks))
    return out


def targets(series: Series) -> tuple[np.ndarray, np.ndarray]:
    """Probable cases in the next four weeks, and whether they made an outbreak."""
    ahead = np.zeros_like(series.truth)
    ahead[:, :-AHEAD] = rolling(series.truth, AHEAD)[:, AHEAD:]
    return ahead, is_outbreak(ahead, series.population)


def is_outbreak(cases: np.ndarray, people: np.ndarray) -> np.ndarray:
    return (cases >= OUTBREAK_CASES) & (cases / people * 1e5 >= OUTBREAK_RATE)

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
from pipeline.sources import FIRST_YEAR, alert_folders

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
# A week only counts as published when InfoDengue has it for this share of the towns.
MIN_COVERED = 0.95
MAX_CLIMATE_DELAY = 6


@dataclass
class Series:
    weeks: list[date]
    places: pl.DataFrame
    signal: np.ndarray  # notifications, by municipality and week of first symptom
    truth: np.ndarray  # probable cases, the same way
    population: np.ndarray
    touch: np.ndarray  # 1 where two places share a border
    climate: dict[str, np.ndarray]  # weekly, starting `early` weeks before the first one
    early: int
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
    """Other folders may hold what earlier years looked like before they were complete, so only the current two are read."""
    parts = []
    for path in [path for folder in alert_folders() for path in sorted(folder.glob("*.csv"))]:
        part = pl.read_csv(path, columns=["data_iniSE", "casos"], schema_overrides={"casos": pl.Float64})
        parts.append(part.select(municipality=pl.lit(int(path.stem) // 10, pl.Int32),
                                 week=pl.col("data_iniSE").cast(pl.String).str.to_date(), cases="casos"))
    return pl.concat(parts).unique(["municipality", "week"], keep="last", maintain_order=True)


def last_published(alerts: pl.DataFrame, places: pl.DataFrame) -> date:
    """The newest week that is there for nearly every town. A forecast is never remade, so it must not start from half a week."""
    here = alerts.filter(pl.col("municipality").is_in(places["id"].cast(pl.Int32).implode()))
    weeks = here.group_by("week").agg(towns=pl.len(), cases=pl.col("cases").sum())
    return weeks.filter((pl.col("towns") >= MIN_COVERED * places.height) & (pl.col("cases") > 0))["week"].max()


def records(folder: Path = CLEAN / "dengue") -> pl.DataFrame:
    return pl.concat([pl.read_parquet(path) for path in sorted(folder.glob("*.parquet"))]).with_columns(week=week_of("onset"))


def load() -> Series:
    places = pl.read_parquet(CLEAN / "municipalities.parquet")
    alerts, cases = notifications(), records()
    last_signal = week_index(last_published(alerts, places))
    # The federal file is published weeks after it is made. The last date typed in tells when that was.
    made = cases["entered"].max()
    weeks = [FIRST_WEEK + i * WEEK for i in range(last_signal + AHEAD + 1)]
    probable = cases.filter(pl.col("result") != "discarded").group_by("municipality", "week").agg(cases=pl.len())
    people = pl.read_parquet(CLEAN / "population.parquet").pivot("year", index="municipality", values="population").sort("municipality")
    by_year = {int(year): people[year].to_numpy() for year in people.columns if year != "municipality"}
    order = {code: i for i, code in enumerate(places["id"])}
    touch = np.zeros((places.height, places.height))
    for a, b in pl.read_parquet(CLEAN / "neighbours.parquet").iter_rows():
        touch[order[a], order[b]] = 1
    climate, early = climate_table(places.height, len(weeks), last_signal)
    return Series(
        weeks, places, grid(alerts, places, len(weeks), "cases"), grid(probable, places, len(weeks), "cases"),
        np.stack([by_year[week.year] for week in weeks], axis=1).astype(float), touch, climate, early, last_signal, week_index(made) - MAX_DELAY,
    )


def climate_table(places: int, weeks: int, last: int) -> tuple[dict[str, np.ndarray], int]:
    data = pl.read_parquet(CLEAN / "climate.parquet")
    first, newest = min(week_index(data["week"].min()), 0), week_index(data["week"].max())
    # A few missing weeks are filled in below. More than that means that a file did not come.
    if newest < last - MAX_CLIMATE_DELAY:
        raise ValueError(f"the climate stops {last - newest} weeks before the cases")
    out = {}
    for name in ("temperature", "minimum", "humidity", "rain"):
        table = data.pivot("week", index="municipality", values=name, sort_columns=True).sort("municipality")
        values = np.full((places, weeks - first), np.nan)
        for column in table.columns[1:]:
            w = week_index(date.fromisoformat(column)) - first
            if w < weeks - first:
                values[:, w] = table[column].to_numpy()
        # NASA takes days to publish, so the newest known week stands in for a missing one.
        for w in range(1, values.shape[1]):
            gap = np.isnan(values[:, w])
            values[gap, w] = values[gap, w - 1]
        # One hole at the start would spread to every later week through the running sums.
        if np.isnan(values).any():
            raise ValueError(f"{name}: some municipalities have no climate in the first week")
        out[name] = values
    return out, -first


def by_region(series: Series) -> Series:
    """The same series for the 30 health regions. What is not a count is an average weighted by people."""
    codes = np.unique(series.places["region_id"].to_numpy())
    member = (series.places["region_id"].to_numpy() == codes[:, None]).astype(float)
    people = member * series.population[:, series.last_signal]
    weight = people / people.sum(axis=1, keepdims=True)
    first = series.places.unique("region_id", keep="first").sort("region_id")
    macro = first["macroregion"].rank("dense").cast(pl.Int64)
    places = pl.DataFrame({
        "id": codes, "name": first["region"], "region_id": macro, "macroregion": first["macroregion"],
        **{name: weight @ series.places[name].to_numpy() for name in ("latitude", "longitude", "altitude")},
        "area": member @ series.places["area"].to_numpy(),
    })
    touch = ((member @ series.touch @ member.T) > 0) * (1 - np.eye(len(codes)))
    return Series(
        series.weeks, places, member @ series.signal, member @ series.truth, member @ series.population, touch,
        {name: weight @ values for name, values in series.climate.items()}, series.early, series.last_signal, series.last_truth,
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
    touch = series.touch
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
    out["state_4"] = np.broadcast_to(rate(expected.sum(axis=0), people.sum(axis=0)), (places, weeks))
    out["state_growth"] = np.broadcast_to(np.log((recent.sum(axis=0) + 1) / (before.sum(axis=0) + 1)), (places, weeks))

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


def climate_features(series: Series) -> dict[str, np.ndarray]:
    places, weeks = series.signal.shape
    out, fields, first = {}, series.climate, -series.early
    for name, spans in (("temperature", (4, 12)), ("minimum", (4,)), ("humidity", (4,)), ("rain", (4, 12))):
        values = fields[name]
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

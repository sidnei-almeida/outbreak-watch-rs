"""What the models of every disease but dengue look at, for all health regions of Brazil.

Rio Grande do Sul has too few epidemics to learn from alone, so the models may also learn from the other 26 states and,
where the files allow, from 2012 on. Forecasts are only made for Rio Grande do Sul, whose areas always come first.

Everything about a week uses only what a file held at the end of that week.
"""

import csv
import io
import zipfile
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import polars as pl

from pipeline.clean import CLEAN, newest
from pipeline.panel import AHEAD, MAX_DELAY, WEEK
from pipeline.sources import FIRST_FILES, RAW, STATE

START = date(2012, 1, 1)
# Weeks between the last one in the file and the first one of the forecast.
GAP = 3
FOLDERS = {"covid": "respiratory", "influenza": "respiratory", "rsv": "respiratory", "mpox": "mpox", "chikungunya": "chikungunya", "zika": "zika"}
# Where the examples begin. The years before mpox arrived teach what a state without it looks like. Zika's epidemic of 2016
# was unlike anything since, and learning from it made the forecasts worse.
FIRST_YEAR = {"covid": 2020, "influenza": FIRST_FILES["respiratory"], "rsv": FIRST_FILES["respiratory"], "mpox": 2019, "zika": 2019,
              "chikungunya": FIRST_FILES["chikungunya"]}
# Influenza and RSV all but vanished in these years, so they say nothing about a usual one.
PANDEMIC = (2020, 2021)
EARTH = 6371
# A neighbour this many kilometres away weighs about a third.
REACH = 120
NEIGHBOURHOODS = {"south": (41, 42, 43), "southeast": (31, 32, 33, 35), "north": tuple(range(11, 30))}


def index_of(week: date) -> int:
    return (week - START).days // 7


def week_at(index: int) -> date:
    return START + int(index) * WEEK


@dataclass
class Areas:
    """Health regions, or macroregions for mpox, which has too few cases to say anything about a smaller place."""

    ids: list[int]
    here: int  # the first ones, in Rio Grande do Sul
    people: np.ndarray
    states: np.ndarray
    around: dict[str, np.ndarray]  # how much each area weighs in the surroundings of another
    capital: np.ndarray  # the biggest area of each one's state, where waves often arrive first
    towns: pl.DataFrame = field(repr=False)
    regions: list[list[int]] = field(repr=False)


def arrange(ids: list[int], people: np.ndarray, states: np.ndarray, macroregions: np.ndarray, latitude: np.ndarray, longitude: np.ndarray,
            towns: pl.DataFrame, regions: list[list[int]]) -> Areas:
    up, along = np.radians(latitude), np.radians(longitude)
    cosine = np.sin(up)[:, None] * np.sin(up) + np.cos(up)[:, None] * np.cos(up) * np.cos(along[:, None] - along)
    near = np.exp(-EARTH * np.arccos(np.clip(cosine, -1, 1)) / REACH)
    np.fill_diagonal(near, 0)
    around = {"state_": states[:, None] == states, "macroregion_": macroregions[:, None] == macroregions, "near_": near}
    return Areas(ids, int((states == STATE).sum()), people, states, {name: weights.astype(np.float32) for name, weights in around.items()},
                 np.array([np.where(states == state, people, 0).argmax() for state in states]), towns, regions)


def areas(disease: str, year: int) -> Areas:
    with zipfile.ZipFile(RAW / "places/health-regions.csv.zip") as archive:
        rows = list(csv.DictReader(io.StringIO(archive.read(archive.namelist()[0]).decode("utf-8-sig", "replace")), delimiter=";"))
    with (RAW / "places/towns.csv").open(encoding="utf-8-sig") as file:
        spot = {int(row["codigo_ibge"]) // 10: (float(row["latitude"]), float(row["longitude"])) for row in csv.DictReader(file)}
    towns = pl.DataFrame([{
        "municipality": int(row["cod_municipio"]), "state": int(row["co_uf"]), "region": int(row["cod_regiao_de_saude"]),
        "macroregion": int(row["cod_macrorregiao_de_saude"]), "census": int(row["populacao_ibge_2022"] or 0),
        "latitude": spot[int(row["cod_municipio"])][0], "longitude": spot[int(row["cod_municipio"])][1],
    } for row in rows if int(row["cod_municipio"]) in spot]).with_columns(pl.col("municipality").cast(pl.Int32))
    estimate = pl.read_parquet(CLEAN / "population.parquet").filter(pl.col("year") == year).select(pl.col("municipality").cast(pl.Int32), "population")
    towns = towns.join(estimate, on="municipality", how="left").with_columns(
        people=pl.coalesce("population", "census").cast(pl.Float64), area=pl.col("macroregion" if disease == "mpox" else "region"))
    middle = {axis: (pl.col(axis) * pl.col("people")).sum() / pl.col("people").sum() for axis in ("latitude", "longitude")}
    table = towns.group_by("area").agg(pl.col("people").sum(), pl.col("state", "macroregion").first(), regions=pl.col("region").unique().sort(), **middle)
    table = table.sort(pl.col("state") != STATE, "area")
    return arrange(table["area"].to_list(), *(table[name].to_numpy() for name in ("people", "state", "macroregion", "latitude", "longitude")),
                   towns.select("municipality", "area"), table["regions"].to_list())


def counts(cases: pl.DataFrame, places: Areas, weeks: int) -> np.ndarray:
    """Cases by area, week of first symptom, and how many weeks later the file could know of them, added up."""
    out = np.zeros((len(places.ids), weeks, MAX_DELAY + 1), np.float32)
    index = pl.DataFrame({"area": places.ids, "row": range(len(places.ids))}, schema_overrides={"area": places.towns.schema["area"]})
    found = (cases.join(places.towns, on="municipality").join(index, on="area")
             .with_columns(at=(pl.col("week") - START).dt.total_days() // 7, delay=pl.col("delay").clip(0, MAX_DELAY))
             .filter(pl.col("at").is_between(0, weeks - 1)).group_by("row", "at", "delay").agg(pl.col("cases").sum()))
    out[tuple(found[name].to_numpy() for name in ("row", "at", "delay"))] = found["cases"].to_numpy()
    return out.cumsum(axis=2)


def held(cases: np.ndarray, last: int) -> np.ndarray:
    """What the file held for each week on the last day of week `last`."""
    weeks = np.arange(last + 1)
    return cases[:, weeks, np.minimum(last - weeks, MAX_DELAY)]


def country(name: str) -> pl.DataFrame:
    return pl.concat([pl.read_parquet(path) for path in sorted((CLEAN / "country" / name).glob("*.parquet"))])


def tables(disease: str, places: Areas, weeks: int) -> dict[str, np.ndarray]:
    """`truth` is what is forecast. `own` also has what the laboratory found before the case was closed."""
    cases = country(FOLDERS[disease])

    def count(some: pl.DataFrame) -> np.ndarray:
        return counts(some, places, weeks)

    if FOLDERS[disease] == "respiratory":
        named, found = pl.col("virus") == disease, pl.col(disease)
        return {"truth": count(cases.filter(named)), "own": count(cases.filter(named | found)), "respiratory": count(cases),
                "young": count(cases.filter(pl.col("age") != "older")), "tested": count(cases.filter("tested")), "positive": count(cases.filter(found))}
    truth = count(cases)
    if disease == "mpox":
        return {"truth": truth, "own": truth}
    # The same mosquito carries all three.
    other = {"chikungunya": "zika", "zika": "chikungunya"}[disease]
    return {"truth": truth, "own": truth, "dengue": count(country("dengue")), "other": count(country(other))}


def rate(cases: np.ndarray, people: np.ndarray) -> np.ndarray:
    return np.log1p(cases / np.maximum(people, 1) * 1e5)


def growth(now: np.ndarray, before: np.ndarray) -> np.ndarray:
    return np.log((now + 2) / (before + 2))


def is_high(cases: np.ndarray, people: np.ndarray, limit: tuple[float, int], times: float = 1) -> np.ndarray:
    """A busy month: at least so many per 100,000 people, and at least so many."""
    per_people, at_least = limit
    return (cases >= at_least * times) & (cases / np.maximum(people, 1) * 1e5 >= per_people * times)


def completed(own: np.ndarray, seen: np.ndarray, state: np.ndarray, last: int) -> np.ndarray:
    """The last weeks as they will be once every record is in, from how fast each state's records arrived in the year before."""
    past = own[:, max(0, last - 65):max(1, last - MAX_DELAY)].sum(axis=1)
    whole = past[:, -1]
    # Where a state has few cases, the whole country's pace counts for more.
    pace = past.sum(axis=0) / max(1, whole.sum())
    share = np.clip((state @ past + 40 * pace) / (state @ whole + 40)[:, None], 0.05, 1)
    late = np.arange(MAX_DELAY, -1, -1)
    return seen[:, -len(late):] / share[:, late]


def signals(cube: dict[str, np.ndarray], places: Areas, last: int, limit: tuple[float, int], first_year: int, skip: tuple[int, ...] = ()) -> dict:
    """One value for each area, from nothing newer than week `last`."""
    people, state = places.people, places.around["state_"]
    everywhere = {"": None} | places.around
    seen = {name: held(table, last) for name, table in cube.items() if name != "truth"}
    own, out = seen["own"], {}

    def total(table: np.ndarray, newest: int, oldest: int) -> np.ndarray:
        return table[:, max(0, last + 1 - oldest):last + 1 - newest].sum(axis=1)

    def add(name: str, cases: np.ndarray, where: tuple[str, ...]) -> None:
        for place in where:
            weights = everywhere.get(place)
            if place == "brazil_":
                out[place + name] = np.full(len(people), rate(cases.sum(), people.sum()))
            else:
                out[place + name] = rate(cases, people) if weights is None else rate(weights @ cases, weights @ people)

    # The newest weeks are still filling up, so the four before them are also looked at on their own.
    spans = {"last_2": (0, 2), "last_4": (0, 4), "settled_4": (2, 6), "before_4": (6, 10)}
    part = {name: total(own, *span) for name, span in spans.items()}
    year = total(own, 0, 52)
    for name, cases in part.items():
        add(name, cases, ("", "macroregion_", "state_", "brazil_"))
    add("last_12", total(own, 0, 12), ("",))
    add("last_104", total(own, 0, 104), ("",))
    add("last_52", year, ("", "state_", "near_", "brazil_"))
    for place in ("", "state_", "brazil_"):
        out[place + "rise"] = out[place + "settled_4"] - out[place + "before_4"]
    silent = own[:, ::-1] > 0
    out["silence"] = np.minimum(np.where(silent.any(axis=1), silent.argmax(axis=1), 99), 60)

    # The same weeks in the earlier years, with a week to spare on each side.
    target = last + GAP + 1
    earlier = [target - round(365.25 * back / 7) for back in range(1, 16)]
    earlier = [first for first in earlier if first > 0 and week_at(first).year >= first_year and week_at(first).year not in skip] or [target - 52]
    past = np.array([own[:, max(0, first - 1):first + AHEAD + 1].sum(axis=1) * AHEAD / (AHEAD + 2) for first in earlier])
    usual = past.mean(axis=0)
    add("usual", usual, ("", "macroregion_", "state_"))
    add("last_year", past[0], ("",))
    busy = np.array([is_high(cube["truth"][:, max(0, first - 1):first + AHEAD + 1, -1].sum(axis=1) * AHEAD / (AHEAD + 2), people, limit) for first in earlier])
    out["busy_years"] = (busy.sum(axis=0) + 0.3) / (len(busy) + 1)
    out["macroregion_busy_years"] = places.around["macroregion_"] @ busy.mean(axis=0) / places.around["macroregion_"].sum(axis=1)
    # The part of a year's cases that falls in these weeks, and what it makes of the size of the last year.
    around_it = np.array([own[:, max(0, first - 26):first + 26].sum(axis=1) for first in earlier])
    for place, weights in (("state_", state), ("macroregion_", places.around["macroregion_"]), ("brazil_", np.ones_like(state))):
        share = ((weights @ past.T).sum(axis=1) + 1 / 13) / ((weights @ around_it.T).sum(axis=1) + 1)
        out[place + "season"] = np.log(share)
    share = np.exp(out["state_season"])
    out["expected"] = rate(share * year, people)
    out["macroregion_expected"] = rate(share * (places.around["macroregion_"] @ year), places.around["macroregion_"] @ people)
    lately = [first - GAP - 1 for first in earlier]
    before = np.mean([own[:, max(0, week - 5):max(0, week - 1)].sum(axis=1) for week in lately], axis=0)
    out["against_usual"] = out["state_settled_4"] - rate(state @ before, state @ people)

    # The wave: the newest weeks without the delay, how fast they grow, and how far the state is from its last peak and trough.
    whole = completed(cube["own"], own, state, last)
    now_2, now_4, before_2, before_4 = (whole[:, span].sum(axis=1) for span in (slice(-2, None), slice(-4, None), slice(-4, -2), slice(-8, -4)))
    for place in ("", "state_", "macroregion_", "near_"):
        add("whole_2", now_2, (place,))
        add("whole_4", now_4, (place,))
        gather = everywhere[place]
        two, four = ((now_2, before_2), (now_4, before_4)) if gather is None else ((gather @ now_2, gather @ before_2), (gather @ now_4, gather @ before_4))
        out[place + "growth_2"], out[place + "growth_4"] = growth(*two), growth(*four)
    out["brazil_growth_2"] = np.full(len(people), growth(now_2.sum(), before_2.sum()))
    out["brazil_growth_4"] = np.full(len(people), growth(now_4.sum(), before_4.sum()))
    out["capital_whole_4"] = rate(now_4[places.capital], people[places.capital])
    out["capital_growth_4"] = growth(now_4[places.capital], before_4[places.capital])
    run = np.lib.stride_tricks.sliding_window_view(state @ own[:, -58:], 4, axis=1).sum(axis=2)[:, :-2]
    out["from_peak"] = np.log((run[:, -1] + 3) / (run.max(axis=1) + 3))
    out["since_peak"] = run.shape[1] - 1 - run.argmax(axis=1)
    out["from_trough"] = np.log((run[:, -1] + 3) / (run[:, -26:].min(axis=1) + 3))

    # For rare diseases: the part of the state's cases that usually falls here, times how many the state has.
    lived = total(own, 0, 156)
    part_here = (lived + 5 * people / (state @ people)) / (state @ lived + 5)
    out["risk_now"] = np.log(part_here * (state @ now_4 + 0.3))
    out["risk_year"] = np.log(part_here * (state @ year / 13 + 0.1))
    out["risk_season"] = np.log(part_here * (state @ year * share + 0.1))
    out["risk_brazil"] = np.log(now_4.sum() / people.sum() * people + 0.02)

    for name, states in NEIGHBOURHOODS.items():
        there = np.isin(places.states, states)
        now, then = (rate(part[span][there].sum(), people[there].sum()) for span in ("last_4", "before_4"))
        out[f"{name}_last_4"], out[f"{name}_rise"] = np.full(len(people), now), np.full(len(people), now - then)
    for name in ("respiratory", "young", "dengue", "other"):
        if name not in seen:
            continue
        now, then = total(seen[name], 0, 4), total(seen[name], 4, 8)
        for place in ("", "state_"):
            add(f"{name}_4", now, (place,))
            gathered = (now, then, people) if not place else (state @ now, state @ then, state @ people)
            out[f"{place}{name}_rise"] = rate(gathered[0], gathered[2]) - rate(gathered[1], gathered[2])
        if name in ("dengue", "other"):
            add(f"{name}_4", now, ("near_", "brazil_"))
            add(f"{name}_12", total(seen[name], 0, 12), ("",))
            add(f"{name}_52", total(seen[name], 0, 52), ("",))
    if "tested" in seen:
        for name, span in (("positive", (1, 5)), ("positive_before", (5, 9))):
            yes, tests = total(seen["positive"], *span), total(seen["tested"], *span)
            out[f"state_{name}"] = (state @ yes + 0.5) / (state @ tests + 5)
            out[f"brazil_{name}"] = np.full(len(people), (yes.sum() + 0.5) / (tests.sum() + 5))

    middle = week_at(target) + timedelta(days=7 * AHEAD / 2)
    angle = 2 * np.pi * middle.timetuple().tm_yday / 365.25
    for name, value in {"sin": np.sin(angle), "cos": np.cos(angle), "sin_2": np.sin(2 * angle), "cos_2": np.cos(2 * angle)}.items():
        out[name] = np.full(len(people), value)
    out["people"] = np.log(np.maximum(people, 1))
    return out


def group_of(name: str) -> str:
    """The question that a signal answers, in the words of the dashboard."""
    if name == "people":
        return "place"
    if name in ("sin", "cos", "sin_2", "cos_2") or name.endswith("_season") and name != "risk_season" or name in ("state_usual", "macroregion_usual"):
        return "season"
    if name in ("last_2", "last_4", "settled_4", "before_4", "last_12", "rise", "silence", "whole_2", "whole_4", "growth_2", "growth_4"):
        return "own_cases"
    if name in ("usual", "last_year", "last_52", "last_104", "expected", "busy_years", "risk_year", "risk_season"):
        return "history"
    return "surroundings"


@dataclass
class Table:
    """Every signal for every area and week, and what came after."""

    disease: str
    places: Areas
    names: list[str]
    x: np.ndarray  # area, week, signal
    weeks: np.ndarray
    last: int  # the newest week that the federal file covers whole
    ahead: np.ndarray  # cases in the four weeks after the gap; unknown while they are not over

    def columns(self, names: tuple[str, ...] | None) -> list[int]:
        return [self.names.index(name) for name in names] if names else list(range(len(self.names)))


def build(disease: str, limit: tuple[float, int]) -> Table:
    folder = FOLDERS[disease]
    end = newest(folder)
    last, first_year = index_of(end + timedelta(days=1)) - 1, FIRST_YEAR[disease]
    places = areas(disease, end.year)
    cube = tables(disease, places, last + 1)
    # A year of history comes before the first example.
    weeks = np.arange(max(60, index_of(date(first_year, 1, 1)) + 26), last + 1)
    skip = PANDEMIC if disease in ("influenza", "rsv") else ()
    made = [signals(cube, places, int(week), limit, first_year, skip) for week in weeks]
    truth, ahead = cube["truth"][:, :, -1], np.full((len(places.ids), len(weeks)), np.nan, np.float32)
    for i, week in enumerate(weeks):
        if week + GAP + AHEAD <= last:
            ahead[:, i] = truth[:, week + GAP + 1:week + GAP + AHEAD + 1].sum(axis=1)
    names = list(made[0])
    x = np.stack([np.stack([row[name] for name in names], axis=1) for row in made], axis=1).astype(np.float32)
    return Table(disease, places, names, x, weeks, last, ahead)


if __name__ == "__main__":
    for path in sorted(Path(CLEAN / "country").glob("*")):
        print(path.name, country(path.name)["cases"].sum())

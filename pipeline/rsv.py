"""The chance of a busy month of RSV, the virus behind most bronchiolitis, in each health region.

Only severe cases are counted, and the federal file ends about three weeks before it can be read. So the forecast uses
what a file held on its last day, and is about the four weeks that come after that gap. Like dengue's, it is tested on
years that the model has not seen, with each past file as incomplete as it was.

Influenza, covid and chikungunya were tried the same way and did not do clearly better than simple rules.
"""

import json
import sys
from datetime import date, timedelta
from itertools import pairwise
from pathlib import Path

import numpy as np
import polars as pl
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler

from pipeline.clean import CLEAN, newest, week_of
from pipeline.forecast import RESULTS
from pipeline.panel import AHEAD, MAX_DELAY, WEEK

FIRST_WEEK = date(2019, 1, 6)
# Weeks between the last one in the file and the first one of the forecast.
GAP = 3
# Severe cases in four weeks per 100,000 people. There is no official line, so this one is ours.
HIGH_RATE = 3
HIGH_CASES = 5
# A year of history comes before the first example.
FIRST_EXAMPLE = 60
FIRST_TEST_YEAR = 2023
# After the pandemic the virus came back stronger, so an example loses two thirds of its weight every two years.
MEMORY = 104
BANDS = (0, 0.05, 0.2, 0.4, 0.6, 0.8, 1.01)


def index_of(week: date) -> int:
    return (week - FIRST_WEEK).days // 7


def counts(cases: pl.DataFrame, regions: list[int], weeks: int) -> np.ndarray:
    """Cases by region, week of first symptom, and how many weeks later the file could know of them, added up."""
    out = np.zeros((len(regions), weeks, MAX_DELAY + 1))
    known = cases.with_columns(week=week_of("onset"), known=pl.coalesce("entered", "notified")).with_columns(
        delay=((week_of("known") - pl.col("week")).dt.total_days() // 7).clip(0, MAX_DELAY))
    row = {region: i for i, region in enumerate(regions)}
    for region, week, delay, n in known.group_by("region_id", "week", "delay").len().iter_rows():
        if 0 <= (w := index_of(week)) < weeks:
            out[row[region], w, delay] = n
    return out.cumsum(axis=2)


def held(cases: np.ndarray, last: int) -> np.ndarray:
    """What the file held for each week on the last day of week `last`."""
    weeks = np.arange(last + 1)
    return cases[:, weeks, np.minimum(last - weeks, MAX_DELAY)]


def features(rsv: np.ndarray, every: np.ndarray, people: np.ndarray, macro: np.ndarray, last: int) -> dict[str, np.ndarray]:
    """One row for each region, from nothing newer than week `last`."""
    seen, all_seen = held(rsv, last), held(every, last)
    same = (macro[:, None] == macro).astype(float)
    whole = np.ones_like(same)

    def rate(values: np.ndarray, over: np.ndarray | None = None) -> np.ndarray:
        cases, base = (values, people) if over is None else (over @ values, over @ people)
        return np.log1p(cases / base * 1e5)

    # The two newest weeks are still filling up, so the four before them are also looked at on their own.
    spans = {"last_2": (0, 2), "last_4": (0, 4), "settled_4": (2, 6), "before_4": (6, 10)}
    part = {name: seen[:, last + 1 - end:last + 1 - start].sum(axis=1) for name, (start, end) in spans.items()}
    target = last + GAP + 1
    # The same time of the year, in every earlier year, with a week to spare on each side.
    past = [seen[:, max(0, first - 1):first + AHEAD + 1].sum(axis=1) * AHEAD / (AHEAD + 2) for first in range(target - 52, 0, -52)]
    usual = np.mean(past, axis=0) if past else np.zeros(len(people))
    middle = FIRST_WEEK + (target + AHEAD / 2) * WEEK
    angle = 2 * np.pi * middle.timetuple().tm_yday / 365.25
    breathing = all_seen[:, last - 3:last + 1].sum(axis=1)
    flat = np.ones(len(people))
    return {
        **{name: rate(values) for name, values in part.items()}, "last_52": rate(seen[:, max(0, last - 51):last + 1].sum(axis=1)),
        **{f"macroregion_{name}": rate(part[name], same) for name in ("last_4", "settled_4", "before_4")},
        **{f"state_{name}": rate(values, whole) for name, values in part.items()},
        "usual": rate(usual), "state_usual": rate(usual, whole), "last_year": rate(past[0]) if past else 0 * flat,
        "breathing": rate(breathing), "state_breathing": rate(breathing, whole),
        "sin": np.sin(angle) * flat, "cos": np.cos(angle) * flat, "sin_2": np.sin(2 * angle) * flat, "cos_2": np.cos(2 * angle) * flat,
        "people": np.log(people),
    }


CALENDAR = ["usual", "state_usual", "sin", "cos", "sin_2", "cos_2", "people"]


def fit(x: np.ndarray, y: np.ndarray, age: np.ndarray) -> Pipeline:
    model = make_pipeline(StandardScaler(), LogisticRegression(alpha=10, max_iter=1000))
    return model.fit(x, y, logisticregression__sample_weight=np.exp(-age / MEMORY))


def load() -> dict:
    """`last` is the newest week that the federal file covers whole."""
    places = pl.read_parquet(CLEAN / "municipalities.parquet").select(pl.col("id").cast(pl.Int32).alias("municipality"), "region_id", "macroregion")
    end = newest("respiratory")
    last = index_of(end + timedelta(days=1)) - 1
    population = pl.read_parquet(CLEAN / "population.parquet").filter(pl.col("year") == end.year)
    regions = places.join(population.with_columns(pl.col("municipality").cast(pl.Int32)), on="municipality").group_by("region_id").agg(
        pl.col("population").sum(), pl.col("macroregion").first()).sort("region_id")
    people, macro = regions["population"].to_numpy().astype(float), regions["macroregion"].to_numpy()
    cases = pl.concat([pl.read_parquet(path) for path in sorted((CLEAN / "respiratory").glob("*.parquet"))]).join(places, on="municipality")
    ids = regions["region_id"].to_list()
    rsv, every = (counts(part, ids, last + 1) for part in (cases.filter(pl.col("virus") == "rsv"), cases))
    tables = [features(rsv, every, people, macro, week) for week in range(FIRST_EXAMPLE, last + 1)]
    x = np.stack([np.column_stack(list(table.values())) for table in tables], axis=1)
    truth = rsv[:, :, -1]
    # Four whole weeks after the gap. Where they are not over, there is no answer yet.
    ahead = np.full((len(ids), len(tables)), np.nan)
    for i, week in enumerate(range(FIRST_EXAMPLE, last + 1)):
        if week + GAP + AHEAD <= last:
            ahead[:, i] = truth[:, week + GAP + 1:week + GAP + AHEAD + 1].sum(axis=1)
    high = (ahead >= HIGH_CASES) & (ahead / people[:, None] * 1e5 >= HIGH_RATE)
    return {"regions": ids, "x": x, "high": high, "names": list(tables[0]), "weeks": np.arange(FIRST_EXAMPLE, last + 1), "last": last}


def answered(data: dict, before: int) -> np.ndarray:
    """Examples whose four weeks were over, with nearly every record in, by the end of week `before`."""
    return data["weeks"] + GAP + AHEAD + 4 <= before


def predict(data: dict, now: np.ndarray, train: np.ndarray, start: int, names: list[str] | None = None) -> np.ndarray:
    use = [data["names"].index(name) for name in names or data["names"]]
    x, y = data["x"][:, train][:, :, use], data["high"][:, train]
    age = np.broadcast_to(start - data["weeks"][train], y.shape)
    model = fit(x.reshape(-1, len(use)), y.reshape(-1), age.reshape(-1))
    return model.predict_proba(data["x"][:, now][:, :, use].reshape(-1, len(use)))[:, 1]


def current(data: dict) -> pl.DataFrame:
    chance = predict(data, data["weeks"] == data["last"], answered(data, data["last"]), data["last"])
    first = FIRST_WEEK + (data["last"] + GAP + 1) * WEEK
    return pl.DataFrame({"disease": "rsv", "region_id": data["regions"], "first_week": first, "chance": chance.round(4)})


def backtest(data: dict) -> dict:
    """Each year is predicted by a model trained only on what was known when it started."""
    parts, years = [], range(FIRST_TEST_YEAR, (FIRST_WEEK + data["last"] * WEEK).year + 1)
    for year in years:
        start = index_of(date(year, 1, 1)) + 1
        test = (data["weeks"] >= start) & (data["weeks"] < start + 52) & answered(data, data["last"])
        if test.any():
            train = answered(data, start)
            y = data["high"][:, test].reshape(-1)
            parts.append((year, y, predict(data, test, train, start, CALENDAR), predict(data, test, train, start)))

    def score(y: np.ndarray, calendar: np.ndarray, model: np.ndarray) -> dict:
        return {"examples": len(y), "high": int(y.sum()), **{
            name: {"precision": round(average_precision_score(y, p), 3), "brier": round(brier_score_loss(y, p), 4)}
            for name, p in (("calendar", calendar), ("model", model))}}

    y, calendar, model = (np.concatenate([part[i] for part in parts]) for i in (1, 2, 3))
    bands = []
    for low, high in pairwise(BANDS):
        if (here := (model >= low) & (model < high)).any():
            bands.append({"from": low, "to": min(high, 1), "said": round(float(model[here].mean()), 3),
                          "happened": round(float(y[here].mean()), 3), "examples": int(here.sum())})
    return {"rate": HIGH_RATE, "cases": HIGH_CASES, "all": score(y, calendar, model), "years": {year: score(*rest) for year, *rest in parts}, "bands": bands}


def main(what: str = "") -> None:
    data = load()
    forecast = current(data)
    forecast.write_parquet(CLEAN / "forecast-rsv.parquet")
    print(forecast.sort("chance", descending=True).head(5))
    if what == "test":
        result = backtest(data)
        print(json.dumps(result, indent=1))
        for path in (RESULTS / "rsv.json", Path("web/src/data/scores-rsv.json")):
            path.write_text(json.dumps(result, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:2])

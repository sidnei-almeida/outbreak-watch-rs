"""The chance of a busy month of each disease other than dengue, by health region.

Dengue has weekly notifications and its own model, in forecast.py. The other diseases only have the federal files, which
end about three weeks before they can be read. So a forecast uses what a file held on its last day, and is about the four
weeks that come after that gap. Every method is tested on years it has not seen, with each past file as incomplete as it was.

The diseases are too different for one recipe. Each one uses the features, the memory and the restraint that did best in
the test, out of eighteen combinations. As they were chosen on the years they are scored on, the scores flatter them a little.
"""

import json
import sys
from dataclasses import dataclass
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
from pipeline.forecast import GROUPS, RESULTS, SITE_FILES
from pipeline.panel import AHEAD, MAX_DELAY, WEEK

FIRST_WEEK = date(2019, 1, 6)
# Weeks between the last one in the file and the first one of the forecast.
GAP = 3
# A year of history comes before the first example.
FIRST_EXAMPLE = 60
FIRST_TEST_YEAR = 2023
BANDS = (0, 0.05, 0.2, 0.4, 0.6, 0.8, 1.01)

CALENDAR = ["usual", "state_usual", "sin", "cos", "sin_2", "cos_2", "people"]
CURRENT = ["last_2", "last_4", "settled_4", "last_52", "macroregion_last_4", "state_last_4", "state_settled_4", "state_before_4", "people"]


@dataclass(frozen=True)
class Spec:
    """A busy month has at least `cases` in four weeks, and at least `rate` per 100,000 people."""

    rate: float
    cases: int
    features: list[str] | None  # None is all of them
    memory: int  # after this many weeks, an example weighs about a third
    ridge: float
    folder: str = "respiratory"
    # Mpox has too few cases to say anything about a place smaller than a macroregion.
    area: str = "region_id"


SPECS = {
    "covid": Spec(1, 3, CURRENT, 26, 10),
    "mpox": Spec(0, 1, CALENDAR, 104, 10, "mpox", "macroregion"),
    "influenza": Spec(3, 5, CALENDAR, 104, 100),
    "rsv": Spec(3, 5, None, 52, 100),
    "chikungunya": Spec(0, 3, None, 104, 10, "chikungunya"),
    "zika": Spec(0, 1, None, 26, 100, "zika"),
}


def index_of(week: date) -> int:
    return (week - FIRST_WEEK).days // 7


def counts(cases: pl.DataFrame, areas: list, weeks: int) -> np.ndarray:
    """Cases by area, week of first symptom, and how many weeks later the file could know of them, added up."""
    out = np.zeros((len(areas), weeks, MAX_DELAY + 1))
    known = cases.with_columns(week=week_of("onset"), known=pl.coalesce("entered", "notified")).with_columns(
        delay=((week_of("known") - pl.col("week")).dt.total_days() // 7).clip(0, MAX_DELAY))
    row = {area: i for i, area in enumerate(areas)}
    for area, week, delay, n in known.group_by("area", "week", "delay").len().iter_rows():
        if 0 <= (w := index_of(week)) < weeks:
            out[row[area], w, delay] = n
    return out.cumsum(axis=2)


def held(cases: np.ndarray, last: int) -> np.ndarray:
    """What the file held for each week on the last day of week `last`."""
    weeks = np.arange(last + 1)
    return cases[:, weeks, np.minimum(last - weeks, MAX_DELAY)]


def features(cases: np.ndarray, company: np.ndarray, people: np.ndarray, macro: np.ndarray, last: int) -> dict[str, np.ndarray]:
    """One row for each area, from nothing newer than week `last`. `company` is what travels with the disease."""
    seen, around = held(cases, last), held(company, last)
    same = (macro[:, None] == macro).astype(float)
    whole = np.ones_like(same)

    def rate(values: np.ndarray, over: np.ndarray | None = None) -> np.ndarray:
        total, base = (values, people) if over is None else (over @ values, over @ people)
        return np.log1p(total / base * 1e5)

    # The two newest weeks are still filling up, so the four before them are also looked at on their own.
    spans = {"last_2": (0, 2), "last_4": (0, 4), "settled_4": (2, 6), "before_4": (6, 10)}
    part = {name: seen[:, last + 1 - end:last + 1 - start].sum(axis=1) for name, (start, end) in spans.items()}
    target = last + GAP + 1
    # The same time of the year, in every earlier year, with a week to spare on each side.
    past = [seen[:, max(0, first - 1):first + AHEAD + 1].sum(axis=1) * AHEAD / (AHEAD + 2) for first in range(target - 52, 0, -52)]
    usual = np.mean(past, axis=0) if past else np.zeros(len(people))
    middle = FIRST_WEEK + (target + AHEAD / 2) * WEEK
    angle = 2 * np.pi * middle.timetuple().tm_yday / 365.25
    company_4 = around[:, last - 3:last + 1].sum(axis=1)
    flat = np.ones(len(people))
    return {
        **{name: rate(values) for name, values in part.items()}, "last_52": rate(seen[:, max(0, last - 51):last + 1].sum(axis=1)),
        **{f"macroregion_{name}": rate(part[name], same) for name in ("last_4", "settled_4", "before_4")},
        **{f"state_{name}": rate(values, whole) for name, values in part.items()},
        "usual": rate(usual), "state_usual": rate(usual, whole), "last_year": rate(past[0]) if past else 0 * flat,
        "company": rate(company_4), "state_company": rate(company_4, whole),
        "sin": np.sin(angle) * flat, "cos": np.cos(angle) * flat, "sin_2": np.sin(2 * angle) * flat, "cos_2": np.cos(2 * angle) * flat,
        "people": np.log(people),
    }


def group_of(name: str) -> str:
    """The question that a feature answers, in the words of the dashboard."""
    if name.startswith("macroregion") or name in ("company", "state_last_2", "state_last_4", "state_settled_4", "state_before_4", "state_company"):
        return "surroundings"
    if name in ("sin", "cos", "sin_2", "cos_2", "state_usual"):
        return "season"
    if name in ("usual", "last_year", "last_52"):
        return "history"
    return "place" if name == "people" else "own_cases"


def fit(x: np.ndarray, y: np.ndarray, age: np.ndarray, memory: int, ridge: float) -> Pipeline:
    model = make_pipeline(StandardScaler(), LogisticRegression(alpha=ridge, max_iter=1000))
    return model.fit(x, y, logisticregression__sample_weight=np.exp(-age / memory))


def every(folder: str) -> pl.DataFrame:
    return pl.concat([pl.read_parquet(path) for path in sorted((CLEAN / folder).glob("*.parquet"))])


def load(disease: str) -> dict:
    """`last` is the newest week that the federal file covers whole."""
    spec, end = SPECS[disease], newest(SPECS[disease].folder)
    last = index_of(end + timedelta(days=1)) - 1
    places = pl.read_parquet(CLEAN / "municipalities.parquet").select(pl.col("id").cast(pl.Int32).alias("municipality"), "region_id", "macroregion")
    population = pl.read_parquet(CLEAN / "population.parquet").filter(pl.col("year") == end.year).with_columns(pl.col("municipality").cast(pl.Int32))
    areas = places.join(population, on="municipality").group_by(area=spec.area).agg(
        pl.col("population").sum(), pl.col("macroregion").first().alias("macro"), regions=pl.col("region_id").unique().sort()).sort("area")
    cases = company = every(spec.folder)
    if spec.folder == "respiratory":
        cases = cases.filter(pl.col("virus") == disease)
    elif disease == "mpox":
        cases = company = cases.filter(pl.col("result") == "1")
    else:
        # The same mosquito carries dengue, which is far more common.
        company = every("dengue").filter((pl.col("result") != "discarded") & (pl.col("onset") >= FIRST_WEEK))
    ids, people, macro = areas["area"].to_list(), areas["population"].to_numpy().astype(float), areas["macro"].to_numpy()
    key = places.select("municipality", area=spec.area)
    table, around = (counts(part.select("municipality", "onset", "notified", "entered").join(key, on="municipality"), ids, last + 1) for part in (cases, company))
    weeks = np.arange(FIRST_EXAMPLE, last + 1)
    made = [features(table, around, people, macro, week) for week in weeks]
    truth = table[:, :, -1]
    # Four whole weeks after the gap. Where they are not over, there is no answer yet.
    ahead = np.full((len(ids), len(weeks)), np.nan)
    for i, week in enumerate(weeks):
        if week + GAP + AHEAD <= last:
            ahead[:, i] = truth[:, week + GAP + 1:week + GAP + AHEAD + 1].sum(axis=1)
    return {
        "spec": spec, "regions": areas["regions"].to_list(), "x": np.stack([np.column_stack(list(row.values())) for row in made], axis=1),
        "names": list(made[0]), "weeks": weeks, "last": last, "high": (ahead >= spec.cases) & (ahead / people[:, None] * 1e5 >= spec.rate),
    }


def answered(data: dict, before: int) -> np.ndarray:
    """Examples whose four weeks were over, with nearly every record in, by the end of week `before`."""
    return data["weeks"] + GAP + AHEAD + 4 <= before


def predict(data: dict, now: np.ndarray, start: int, names: list[str] | None, memory: int, ridge: float) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Chances for the weeks in `now`, from what was known at `start`, and what moved each one, in log-odds."""
    train, names = answered(data, start), names or data["names"]
    use = [data["names"].index(name) for name in names]
    x, y = data["x"][:, train][:, :, use].reshape(-1, len(use)), data["high"][:, train]
    age = np.broadcast_to(start - data["weeks"][train], y.shape)
    model = fit(x, y.reshape(-1), age.reshape(-1), memory, ridge)
    wanted = data["x"][:, now][:, :, use].reshape(-1, len(use))
    parts = (model[0].transform(wanted) - model[0].transform(x).mean(axis=0)) * model[-1].coef_[0]
    groups = np.array([group_of(name) for name in names])
    return model.predict_proba(wanted)[:, 1], {f"from_{group}": parts[:, groups == group].sum(axis=1).round(3) for group in GROUPS}


def current(disease: str, data: dict) -> pl.DataFrame:
    spec = data["spec"]
    chance, reasons = predict(data, data["weeks"] == data["last"], data["last"], spec.features, spec.memory, spec.ridge)
    first = FIRST_WEEK + (int(data["last"]) + GAP + 1) * WEEK
    table = pl.DataFrame({"disease": disease, "region_id": data["regions"], "first_week": first, "chance": chance.round(4), **reasons})
    return table.explode("region_id").sort("region_id")


def backtest(data: dict) -> tuple[dict, dict]:
    """Each year is predicted by a model trained only on what was known when it started."""
    spec, parts = data["spec"], []
    methods = {"calendar": (CALENDAR, 104, 10), "current": (CURRENT, 104, 10), "model": (spec.features, spec.memory, spec.ridge)}
    for year in range(FIRST_TEST_YEAR, (FIRST_WEEK + int(data["last"]) * WEEK).year + 1):
        start = index_of(date(year, 1, 1)) + 1
        test = (data["weeks"] >= start) & (data["weeks"] < index_of(date(year + 1, 1, 1)) + 1) & answered(data, data["last"])
        if test.any():
            parts.append({"weeks": data["weeks"][test], "truth": data["high"][:, test],
                          **{name: predict(data, test, start, *how)[0].reshape(-1, test.sum()) for name, how in methods.items()}})
    whole = {name: np.concatenate([part[name] for part in parts], axis=-1) for name in parts[0]}
    y, model = whole["truth"].reshape(-1), whole["model"].reshape(-1)
    bands = []
    for low, high in pairwise(BANDS):
        if (here := (model >= low) & (model < high)).any():
            bands.append({"from": low, "to": min(high, 1), "said": round(float(model[here].mean()), 3),
                          "happened": round(float(y[here].mean()), 3), "examples": int(here.sum())})
    share = float(y.mean())
    summary = {
        "rate": spec.rate, "cases": spec.cases, "examples": len(y), "high": int(y.sum()), "always_average": round(share * (1 - share), 4),
        "methods": {name: {"precision": round(average_precision_score(y, whole[name].reshape(-1)), 3),
                           "brier": round(brier_score_loss(y, whole[name].reshape(-1)), 4)} for name in methods},
        "bands": bands,
    }
    return summary, whole


def write_replay(disease: str, data: dict, whole: dict) -> None:
    """The test week by week, for the dashboard: one byte of chance and one of truth for each region."""
    rows = [(region, i) for i, regions in enumerate(data["regions"]) for region in regions]
    at = [i for _, i in rows]
    chance = np.round(whole["model"][at] * 250).astype(np.uint8)
    (SITE_FILES / f"replay-{disease}.bin").write_bytes(chance.T.tobytes() + whole["truth"][at].astype(np.uint8).T.tobytes())
    (SITE_FILES / f"replay-{disease}.json").write_text(json.dumps({
        "ids": [region for region, _ in rows], "weeks": [(FIRST_WEEK + int(week) * WEEK).isoformat() for week in whole["weeks"]],
    }, separators=(",", ":")))


def main(what: str = "") -> None:
    forecasts, scores = [], {}
    for disease in SPECS:
        data = load(disease)
        forecasts.append(current(disease, data))
        best = forecasts[-1].sort("chance", descending=True).row(0, named=True)
        print(f"{disease}: up to {best['chance']:.1%}, in region {best['region_id']}, from {best['first_week']}")
        if what == "test":
            scores[disease], whole = backtest(data)
            write_replay(disease, data, whole)
            print("   ", {name: score["precision"] for name, score in scores[disease]["methods"].items()})
    pl.concat(forecasts).write_parquet(CLEAN / "forecast-others.parquet")
    if what == "test":
        for path in (RESULTS / "others.json", Path("web/src/data/scores-others.json")):
            path.write_text(json.dumps(scores, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:2])

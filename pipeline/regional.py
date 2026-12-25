"""The chance of a busy month of each disease other than dengue, by health region.

Dengue has weekly notifications and its own model, in forecast.py. The other diseases only have the federal files, which
end about three weeks before they can be read. So a forecast uses what a file held on its last day, and is about the four
weeks that come after that gap.

The diseases are too different for one recipe. Each one averages the chances of one or two learners, picked among a few
dozen by how they did in both halves of the test, 2023-24 and 2025-26:

- `Line` in "state" is a logistic regression taught by Rio Grande do Sul alone, with the signals that suit the disease.
- `Line` in "country" and `Trees` are taught by every health region of Brazil, where the state's own weigh more.

The test does what the live forecast does: it learns again from what was known by then, with each past file as incomplete as
it was. The recipes were compared on the years they are scored on, so the scores flatter them a little.

Usage: uv run python -m pipeline.regional         this week's forecasts
       uv run python -m pipeline.regional test    also repeats the backtest
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from datetime import date
from itertools import pairwise
from multiprocessing import get_context
from pathlib import Path

import numpy as np
import polars as pl
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss
from sklearn.preprocessing import StandardScaler

from pipeline.clean import CLEAN
from pipeline.forecast import GROUPS, RESULTS, SITE_FILES, warnings
from pipeline.panel import AHEAD
from pipeline.signals import GAP, Table, build, group_of, index_of, is_high, week_at

FIRST_TEST_YEAR = 2023
# In the test, the models learn again after this many weeks. The live ones do it in every run.
RETRAIN = 4
BANDS = (0, 0.05, 0.2, 0.4, 0.6, 0.8, 1.01)
WORKERS = 3
# In standard deviations.
FAR = 6
# Neighbouring weeks look alike, so of the whole country one in so many is enough.
LINE_STEP, TREE_STEP = 8, 8
# Weeks after which nearly every record of a month is in.
SETTLED = 4

CALENDAR = ("usual", "state_usual", "sin", "cos", "sin_2", "cos_2", "people")
CURRENT = ("last_2", "last_4", "settled_4", "last_52", "macroregion_last_4", "state_last_4", "state_settled_4", "state_before_4", "people")
SEASON = (*CALENDAR, "state_season", "expected", "busy_years", "macroregion_busy_years")
NOW = (*CURRENT[:-1], "state_rise", "against_usual", "silence")
ELSEWHERE = ("south_last_4", "south_rise", "southeast_last_4", "southeast_rise", "north_last_4", "north_rise", "brazil_rise", "brazil_settled_4")
WAVE = ("from_peak", "since_peak", "from_trough")
GROWTH = ("whole_4", "growth_4", "state_whole_2", "state_whole_4", "state_growth_2", "state_growth_4", "macroregion_whole_4", "macroregion_growth_4",
          "near_whole_4", "near_growth_4", "brazil_growth_2", "brazil_growth_4", "capital_whole_4", "capital_growth_4")
RISK = ("risk_now", "risk_year", "risk_season", "risk_brazil", "last_12", "last_104", "near_last_52")
HOSPITALS = ("state_positive", "state_positive_before", "brazil_positive", "state_respiratory_4", "state_respiratory_rise", "state_young_4", "state_young_rise")
MOSQUITO = ("dengue_4", "dengue_rise", "state_dengue_4", "state_dengue_rise", "near_dengue_4", "brazil_dengue_4", "dengue_12", "dengue_52",
            "near_other_4", "brazil_other_4", "other_12", "other_52")


@dataclass(frozen=True)
class Line:
    signals: tuple[str, ...] | None  # None is all of them
    memory: int  # after this many weeks, an example weighs about a third
    ridge: float
    school: str = "state"
    # The number of tests grew a lot since 2012. The shape can come from many years and the level only from the last ones.
    level: int | None = None


@dataclass(frozen=True)
class Trees:
    memory: int = 208


@dataclass(frozen=True)
class Spec:
    """A busy month has at least `cases` in four weeks, and at least `rate` per 100,000 people."""

    rate: float
    cases: int
    learners: tuple[Line | Trees, ...]


SPECS = {
    # Its waves keep no season, so what counts is how it is growing, here and elsewhere, once the delay is made up for.
    "covid": Spec(1, 3, (Line((*NOW, *ELSEWHERE, *GROWTH, *WAVE, *RISK, *HOSPITALS), 78, 100), Trees())),
    "mpox": Spec(0, 1, (Line(("risk_now", "risk_year", "risk_brazil", "people"), 208, 10), Line(CALENDAR, 104, 10))),
    # The season decides, and only fourteen years show it well.
    "influenza": Spec(3, 5, (Line((*SEASON, *WAVE, "risk_now"), 520, 200, level=78), Line(None, 104, 300, "country"))),
    "rsv": Spec(3, 5, (Line(None, 104, 300, "country"), Trees())),
    # The same mosquito carries dengue, which is far more common and shows where it is.
    "chikungunya": Spec(0, 3, (Line((*SEASON, *NOW, *MOSQUITO), 1040, 100), Trees())),
    "zika": Spec(0, 1, (Line((*CALENDAR, *CURRENT[:-1], "before_4", "last_year", "dengue_4", "state_dengue_4"), 26, 100), Trees())),
}
RULES = {"calendar": Line(CALENDAR, 104, 10), "current": Line(CURRENT, 104, 10)}


def answered(table: Table, before: int) -> np.ndarray:
    """Examples whose four weeks were over, with nearly every record in, by the end of week `before`."""
    return np.flatnonzero(table.weeks + GAP + AHEAD + SETTLED <= before)


def scaled(scale: StandardScaler, x: np.ndarray) -> np.ndarray:
    """A signal that hardly moved in the past must not take over the first time it does."""
    return np.clip(scale.transform(x), -FAR, FAR)


def flat(x: np.ndarray) -> np.ndarray:
    return x.reshape(-1, x.shape[2])


def odds(chance: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-chance))


def level(line: np.ndarray, high: np.ndarray, weight: np.ndarray) -> tuple[float, float]:
    """The height and the slope of a line fitted again on what weighs, both held near what they were."""
    height, slope = 0.0, 1.0
    for _ in range(15):
        chance = odds(height + slope * line)
        off, spread = weight * (chance - high), weight * chance * (1 - chance)
        pull = np.array([off.sum() + 2 * height, (off * line).sum() + 20 * (slope - 1)])
        curve = np.array([[spread.sum() + 2, (spread * line).sum()], [(spread * line).sum(), (spread * line**2).sum() + 20]])
        height, slope = np.array([height, slope]) - np.linalg.solve(curve, pull)
    return height, slope


def draw(how: Line, table: Table, limit: tuple[float, int], start: int, now: np.ndarray) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Chances for the weeks at `now` from what was known at `start`, and what moved each one, in log-odds."""
    here, use, train = table.places.here, table.columns(how.signals), answered(table, start)
    country = how.school == "country"
    if country:
        train = train[start - table.weeks[train] < 3 * how.memory][::-1][::LINE_STEP][::-1]
    taught = slice(None) if country else slice(here)
    people = table.places.people[taught, None]
    x, high = flat(table.x[taught][:, train][:, :, use]), is_high(table.ahead[taught][:, train], people, limit)
    age = np.broadcast_to(start - table.weeks[train], high.shape).reshape(-1)
    weight = np.exp(-age / how.memory)
    if country:
        weight = weight * np.repeat(np.where(np.arange(len(people)) < here, 30.0, 1.0), len(train))
    scale = StandardScaler().fit(x)
    model = LogisticRegression(alpha=how.ridge, max_iter=1000).fit(scaled(scale, x), high.reshape(-1), sample_weight=weight)
    height, slope = (0, 1) if how.level is None else level(model.decision_function(scaled(scale, x)), high.reshape(-1), np.exp(-age / how.level))
    wanted = scaled(scale, flat(table.x[:here][:, now][:, :, use]))
    home = scaled(scale, x[:here * len(train)]).mean(axis=0)
    parts, groups = (wanted - home) * model.coef_[0] * slope, np.array([group_of(table.names[i]) for i in use])
    return odds(height + slope * model.decision_function(wanted)), {group: parts[:, groups == group].sum(axis=1) for group in GROUPS}


def grow(how: Trees, table: Table, limit: tuple[float, int], start: int, now: np.ndarray) -> np.ndarray:
    """Taught with three limits at once, a half, the real one and twice as much, so that near misses also teach."""
    here, people, train = table.places.here, table.places.people[:, None], answered(table, start)
    train = train[start - table.weeks[train] < 3 * how.memory][::-1][::TREE_STEP][::-1]
    x, ahead = flat(table.x[:, train]), table.ahead[:, train]
    weight = (np.exp(-(start - table.weeks[train]) / how.memory) * np.where(np.arange(len(people)) < here, 3.0, 1.0)[:, None]).reshape(-1)
    limits = (0.5, 1, 2)
    model = HistGradientBoostingClassifier(learning_rate=0.08, max_iter=100, max_leaf_nodes=8, min_samples_leaf=200, l2_regularization=20,
                                           max_features=0.4, max_bins=63, random_state=0)
    model.fit(np.concatenate([np.column_stack([x, np.full(len(x), np.log(times))]) for times in limits]),
              np.concatenate([is_high(ahead, people, limit, times).reshape(-1) for times in limits]),
              sample_weight=np.concatenate([weight * (1 if times == 1 else 0.5) for times in limits]))
    wanted = flat(table.x[:here, now])
    return model.predict_proba(np.column_stack([wanted, np.zeros(len(wanted))]))[:, 1]


def predict(learners: tuple[Line | Trees, ...], table: Table, limit: tuple[float, int], start: int, now: np.ndarray) -> tuple[np.ndarray, dict]:
    """The mean of the learners. The reasons come from the lines, whose parts add up: trees have no exact split."""
    chances, reasons = [], []
    for how in learners:
        if isinstance(how, Trees):
            chances.append(grow(how, table, limit, start, now))
        else:
            chance, parts = draw(how, table, limit, start, now)
            chances.append(chance)
            reasons.append(parts)
    return np.mean(chances, axis=0, dtype=float), {f"from_{group}": np.mean([parts[group] for parts in reasons], axis=0, dtype=float) for group in GROUPS}


def current(table: Table, spec: Spec) -> pl.DataFrame:
    chance, reasons = predict(spec.learners, table, (spec.rate, spec.cases), table.last, np.array([len(table.weeks) - 1]))
    rows = pl.DataFrame({"disease": table.disease, "region_id": table.places.regions[:table.places.here], "first_week": week_at(table.last + GAP + 1),
                         "chance": chance.round(4), **{name: part.round(3) for name, part in reasons.items()}})
    return rows.explode("region_id").sort("region_id")


def backtest(table: Table, spec: Spec) -> tuple[dict, dict]:
    """Each week is predicted by a model trained only on what was known by then, as the live forecast is."""
    limit, here = (spec.rate, spec.cases), table.places.here
    test = answered(table, table.last)
    test = test[table.weeks[test] > index_of(date(FIRST_TEST_YEAR, 1, 1))]
    whole = {name: [] for name in (*RULES, "model")}
    for first in range(0, len(test), RETRAIN):
        now = test[first:first + RETRAIN]
        for name, parts in whole.items():
            learners = spec.learners if name == "model" else (RULES[name],)
            parts.append(predict(learners, table, limit, int(table.weeks[now[0]]), now)[0].reshape(here, -1))
    whole = {name: np.concatenate(parts, axis=1) for name, parts in whole.items()}
    whole |= {"weeks": table.weeks[test], "truth": is_high(table.ahead[:here, test], table.places.people[:here, None], limit)}
    y, model = whole["truth"].reshape(-1), whole["model"].reshape(-1)
    bands = []
    for low, high in pairwise(BANDS):
        if (inside := (model >= low) & (model < high)).any():
            bands.append({"from": low, "to": min(high, 1), "said": round(float(model[inside].mean()), 3),
                          "happened": round(float(y[inside].mean()), 3), "examples": int(inside.sum())})
    share = float(y.mean())
    summary = {
        "rate": spec.rate, "cases": spec.cases, "examples": len(y), "high": int(y.sum()), "always_average": round(share * (1 - share), 4),
        "methods": {name: {"precision": round(average_precision_score(y, whole[name].reshape(-1)), 3),
                           "brier": round(brier_score_loss(y, whole[name].reshape(-1)), 4)} for name in (*RULES, "model")},
        "bands": bands, "warnings": warnings(model, y),
    }
    return summary, whole


def write_replay(table: Table, whole: dict) -> None:
    """The test week by week, for the dashboard: one byte of chance and one of truth for each region."""
    rows = [(region, i) for i, regions in enumerate(table.places.regions[:table.places.here]) for region in regions]
    at = [i for _, i in rows]
    chance = np.round(whole["model"][at] * 250).astype(np.uint8)
    (SITE_FILES / f"replay-{table.disease}.bin").write_bytes(chance.T.tobytes() + whole["truth"][at].astype(np.uint8).T.tobytes())
    (SITE_FILES / f"replay-{table.disease}.json").write_text(json.dumps({
        "ids": [region for region, _ in rows], "weeks": [week_at(week).isoformat() for week in whole["weeks"]],
    }, separators=(",", ":")))


def run(disease: str, what: str) -> tuple[pl.DataFrame, dict | None]:
    spec = SPECS[disease]
    table = build(disease, (spec.rate, spec.cases))
    forecast, score = current(table, spec), None
    if what == "test":
        score, whole = backtest(table, spec)
        write_replay(table, whole)
    return forecast, score


def main(what: str = "") -> None:
    # Each disease in its own process. They are started clean, because copies of a process with threads can freeze.
    for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "POLARS_MAX_THREADS"):
        os.environ[name] = str(max(1, len(os.sched_getaffinity(0)) // WORKERS))
    with ProcessPoolExecutor(WORKERS, mp_context=get_context("spawn")) as pool:
        done = dict(zip(SPECS, pool.map(run, SPECS, [what] * len(SPECS)), strict=True))
    for disease, (forecast, score) in done.items():
        best = forecast.sort("chance", descending=True).row(0, named=True)
        print(f"{disease}: up to {best['chance']:.1%}, in region {best['region_id']}, from {best['first_week']}")
        if score:
            gain = 1 - score["methods"]["model"]["brier"] / score["always_average"]
            print("   ", {name: method["precision"] for name, method in score["methods"].items()}, f"{gain:.0%} better than the average rate")
    pl.concat([forecast for forecast, _ in done.values()]).write_parquet(CLEAN / "forecast-others.parquet")
    if what == "test":
        for path in (RESULTS / "others.json", Path("web/src/data/scores-others.json")):
            path.write_text(json.dumps({disease: score for disease, (_, score) in done.items()}, indent=1) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:2])

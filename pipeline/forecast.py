"""The chance of a dengue outbreak in each municipality over the next four weeks.

The backtest is rolling-origin: each season, from October to September, is predicted by models trained only on
earlier ones, seeing each week as incomplete as it was. The model has to beat two simple rules to be worth showing.

Usage: uv run python -m pipeline.forecast         this week's forecast
       uv run python -m pipeline.forecast test    also repeats the backtest
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import polars as pl
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from pipeline.clean import CLEAN
from pipeline.panel import AHEAD, MAX_DELAY, as_seen, features, is_outbreak, load, records, reported_share, season_of, targets
from pipeline.sources import STATE

RESULTS = Path("research/results")
# Three years of history come before the first example.
FIRST_EXAMPLE = 156
TEST_SEASONS = range(2019, 2027)
CALENDAR = ["season_sin", "season_cos", "usual_temperature"]
# Tried and dropped. With few big epidemics to learn from, this year's weather and the ocean made the forecast
# slightly worse in most seasons. Altitude and the usual temperature already say where and when it is warm enough.
LEFT_OUT = ["el_nino", "temperature_4", "temperature_12", "minimum_4", "humidity_4", "rain_4", "rain_12", "warmer_than_usual"]
CURRENT = ["expected_4", "last_4", "cases_4", "people"]


def trees() -> HistGradientBoostingClassifier:
    return HistGradientBoostingClassifier(
        learning_rate=0.04, max_iter=250, max_leaf_nodes=15, min_samples_leaf=300, l2_regularization=10,
        max_features=0.4, random_state=0,
    )


def line() -> object:
    return make_pipeline(StandardScaler(), LogisticRegression(alpha=20, max_iter=500))


def dataset() -> dict:
    series = load()
    shares = reported_share(records(STATE))
    table = features(series, as_seen(series, shares), shares)
    ahead, outbreak = targets(series)
    names = list(table)
    x = np.stack([table[name] for name in names], axis=2).astype(np.float32)
    seasons = np.array([season_of(week) for week in series.weeks])
    already = is_outbreak(np.expm1(table["cases_4"]), series.population)
    home = series.places["state"].to_numpy() == STATE
    return {"series": series, "home": home, "last_truth": series.last_truth, "x": x, "names": names,
            "used": [name for name in names if name not in LEFT_OUT], "ahead": ahead, "outbreak": outbreak, "seasons": seasons, "already": already}


def rows(data: dict, weeks: np.ndarray, places: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    """One row per municipality and week. The models learn from the three states."""
    x, y = data["x"][:, weeks], data["outbreak"][:, weeks]
    if places is not None:
        x, y = x[places], y[places]
    return x.reshape(-1, x.shape[2]), y.reshape(-1)


def test_season(data: dict, season: int, simple: bool = True) -> dict:
    """The predictions of every method for one season."""
    index = np.arange(len(data["seasons"]))
    test = index[(data["seasons"] == season) & (index + AHEAD <= data["last_truth"])]
    # The last examples need their four weeks to be over, and their records to have arrived.
    train = index[(index >= FIRST_EXAMPLE) & (index < test[0] - AHEAD - MAX_DELAY)]
    learn = data["home"] if data.get("only_home") else None
    home = np.flatnonzero(data["home"])
    (x, y), (x_test, y_test) = rows(data, train, learn), rows(data, test, data["home"])
    columns = {"calendar": CALENDAR, "current": CURRENT, "line": data["used"], "trees": data["used"]}
    out = {"season": np.full(len(y_test), season), "outbreak": y_test, "already": data["already"][home][:, test].reshape(-1),
           "municipality": np.repeat(home, len(test)), "week": np.tile(test, len(home))}
    for name, used in columns.items():
        if name in ("calendar", "current") and not simple:
            continue
        use = [data["names"].index(column) for column in used]
        model = trees() if name == "trees" else line()
        out[name] = model.fit(x[:, use], y).predict_proba(x_test[:, use])[:, 1]
    out["both"] = (out["trees"] + out["line"]) / 2
    return out


METHODS = ["calendar", "current", "line", "trees", "both"]
WORKERS = 4


def _run(folder: str, season: int) -> dict:
    data = {path.stem: np.load(path, mmap_mode="r") for path in Path(folder).glob("*.npy")}
    data["names"], data["used"] = data["names"].tolist(), data["used"].tolist()
    return test_season(data, season)


def backtest(data: dict, seasons=TEST_SEASONS) -> dict:
    """Each season in its own process. They are started clean, because copies of a process with threads can freeze."""
    os.environ["OMP_NUM_THREADS"] = str(max(1, (os.cpu_count() or 4) // WORKERS))
    with TemporaryDirectory() as folder:
        for name in ("x", "outbreak", "seasons", "already", "last_truth", "names", "used", "home", "only_home"):
            np.save(f"{folder}/{name}.npy", np.asarray(data.get(name, False)))
        with ProcessPoolExecutor(WORKERS, mp_context=get_context("spawn")) as pool:
            parts = list(pool.map(_run, [folder] * len(seasons), seasons))
    return {key: np.concatenate([part[key] for part in parts]) for key in parts[0]}


def current(data: dict) -> pl.DataFrame:
    """The chance for the four weeks after the last one with data, from models trained on everything before it."""
    series = data["series"]
    index = np.arange(len(data["seasons"]))
    x, y = rows(data, index[(index >= FIRST_EXAMPLE) & (index + AHEAD <= series.last_truth)])
    use = [data["names"].index(name) for name in data["used"]]
    home, last = data["home"], series.last_signal
    now = data["x"][home, last][:, use]
    chance = np.mean([model.fit(x[:, use], y).predict_proba(now)[:, 1] for model in (trees(), line())], axis=0)
    return pl.DataFrame({
        "municipality": series.places["id"].filter(pl.Series(home)), "last_week": [series.weeks[last]] * len(chance),
        "chance": chance.round(4), "already": data["already"][home, last],
        "cases": series.signal[home, last - AHEAD + 1:last + 1].sum(axis=1).astype(int),
        "population": series.population[home, last].astype(int),
    })


def scores(y: np.ndarray, p: np.ndarray) -> dict:
    return {"brier": brier_score_loss(y, p), "precision": average_precision_score(y, p), "auc": roc_auc_score(y, p)}


def report(result: dict) -> dict:
    out = {}
    for group, keep in (("all", np.ones(len(result["outbreak"]), bool)), ("new", ~result["already"])):
        y = result["outbreak"][keep]
        out[group] = {"examples": len(y), "outbreaks": int(y.sum()),
                      "methods": {name: scores(y, result[name][keep]) for name in METHODS}, "seasons": {}}
        for season in np.unique(result["season"]):
            here = keep & (result["season"] == season)
            if (count := int(result["outbreak"][here].sum())) >= 10:
                out[group]["seasons"][int(season)] = {
                    "outbreaks": count, **{name: scores(result["outbreak"][here], result[name][here]) for name in METHODS}}
    return out


def show(summary: dict) -> None:
    for group, part in summary.items():
        print(f"\n{group}: {part['outbreaks']} outbreaks in {part['examples']} municipality-weeks")
        print("            " + "".join(f"{name:>20}" for name in METHODS))
        for metric in ("brier", "precision", "auc"):
            print(f"{metric:<12}" + "".join(f"{part['methods'][name][metric]:>20.4f}" for name in METHODS))
        for season, line_ in part["seasons"].items():
            print(f"{season} ({line_['outbreaks']:>4}) " + "".join(
                f"{line_[name]['brier']:>11.4f} {line_[name]['precision']:>8.3f}" for name in METHODS))


def main(what: str = "") -> None:
    data = dataset()
    forecast = current(data)
    forecast.write_parquet(CLEAN / "forecast.parquet")
    names = data["series"].places.select(municipality="id", name="name")
    print(forecast.join(names, on="municipality").sort("chance", descending=True).head(12))
    if what != "test":
        return
    summary = report(backtest(data))
    show(summary)
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "dengue.json").write_text(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:2])

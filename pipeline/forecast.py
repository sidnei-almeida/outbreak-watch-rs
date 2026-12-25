"""The chance of a dengue outbreak in each municipality and health region over the next four weeks.

The backtest is rolling-origin: each season, from October to September, is predicted by models trained only on
earlier ones, seeing each week as incomplete as it was. The model has to beat two simple rules to be worth showing.

Usage: uv run python -m pipeline.forecast         this week's forecast
       uv run python -m pipeline.forecast test    also repeats the backtest
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from itertools import pairwise
from multiprocessing import get_context
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import polars as pl
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler

from pipeline.clean import CLEAN
from pipeline.panel import (
    AHEAD,
    MAX_DELAY,
    Series,
    as_seen,
    by_region,
    features,
    is_outbreak,
    load,
    records,
    reported_share,
    season_of,
    targets,
)

RESULTS = Path("research/results")
SITE_FILES = Path("web/public/data")
BANDS = (0, 0.02, 0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1.01)
# The dashboard picks one of these for each disease (research/alerts.md).
ALERT_CUTS = (0.2, 0.3)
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


def line() -> Pipeline:
    return make_pipeline(StandardScaler(), LogisticRegression(alpha=20, max_iter=500))


def dataset(series: Series) -> dict:
    shares = reported_share(records())
    table = features(series, as_seen(series, shares), shares)
    ahead, outbreak = targets(series)
    names = list(table)
    x = np.stack([table[name] for name in names], axis=2).astype(np.float32)
    seasons = np.array([season_of(week) for week in series.weeks])
    already = is_outbreak(np.expm1(table["cases_4"]), series.population)
    return {"series": series, "last_truth": series.last_truth, "x": x, "names": names,
            "used": [name for name in names if name not in LEFT_OUT], "ahead": ahead, "outbreak": outbreak, "seasons": seasons, "already": already}


def rows(data: dict, weeks: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    return data["x"][:, weeks].reshape(-1, data["x"].shape[2]), data["outbreak"][:, weeks].reshape(-1)


def test_season(data: dict, season: int) -> dict:
    """The predictions of every method for one season."""
    index = np.arange(len(data["seasons"]))
    test = index[(data["seasons"] == season) & (index + AHEAD <= data["last_truth"])]
    # The last examples need their four weeks to be over, and their records to have arrived.
    train = index[(index >= FIRST_EXAMPLE) & (index < test[0] - AHEAD - MAX_DELAY)]
    (x, y), (x_test, y_test) = rows(data, train), rows(data, test)
    columns = {"calendar": CALENDAR, "current": CURRENT, "line": data["used"], "trees": data["used"]}
    out = {"season": np.full(len(y_test), season), "outbreak": y_test, "already": data["already"][:, test].reshape(-1),
           "municipality": np.repeat(np.arange(data["x"].shape[0]), len(test)), "week": np.tile(test, data["x"].shape[0])}
    for name, used in columns.items():
        use = [data["names"].index(column) for column in used]
        model = trees() if name == "trees" else line()
        out[name] = model.fit(x[:, use], y).predict_proba(x_test[:, use])[:, 1]
    out["both"] = (out["trees"] + out["line"]) / 2
    return out


# Regions have too few examples for the trees, and the line alone was clearly better there.
LEVELS = {"municipalities": "both", "regions": "line"}
GROUPS = ["own_cases", "surroundings", "season", "history", "place"]
METHODS = ["calendar", "current", "line", "trees", "both"]
WORKERS = 4


def _run(folder: str, season: int) -> dict:
    data = {path.stem: np.load(path, mmap_mode="r") for path in Path(folder).glob("*.npy")}
    data["names"], data["used"] = data["names"].tolist(), data["used"].tolist()
    return test_season(data, season)


def backtest(data: dict, seasons=TEST_SEASONS) -> dict:
    """Each season in its own process. They are started clean, because copies of a process with threads can freeze."""
    os.environ["OMP_NUM_THREADS"] = str(max(1, len(os.sched_getaffinity(0)) // WORKERS))
    with TemporaryDirectory() as folder:
        for name in ("x", "outbreak", "seasons", "already", "last_truth", "names", "used"):
            np.save(f"{folder}/{name}.npy", np.asarray(data[name]))
        with ProcessPoolExecutor(WORKERS, mp_context=get_context("spawn")) as pool:
            parts = list(pool.map(_run, [folder] * len(seasons), seasons))
    return {key: np.concatenate([part[key] for part in parts]) for key in parts[0]}


def group_of(name: str) -> str:
    """The question that a feature answers, in the words of the dashboard."""
    if name.startswith(("neighbours", "region", "state", "visitors")):
        return "surroundings"
    if name in CALENDAR:
        return "season"
    if name in ("last_year", "last_3_years", "worst_month", "weeks_with_cases"):
        return "history"
    return "place" if name in ("altitude", "latitude", "longitude", "people", "density") else "own_cases"


def reasons(model: Pipeline, names: list[str], past: np.ndarray, now: np.ndarray) -> dict[str, np.ndarray]:
    """How much each group moves the chance, in log-odds, against the average week and place it learned from.

    It explains the line, whose parts add up. The trees agree with it on most places, but have no exact split."""
    scaler, line_ = model[0], model[-1]
    parts = (scaler.transform(now) - scaler.transform(past).mean(axis=0)) * line_.coef_[0]
    groups = np.array([group_of(name) for name in names])
    return {f"from_{group}": parts[:, groups == group].sum(axis=1).astype(float).round(3) for group in GROUPS}


def current(data: dict, method: str) -> pl.DataFrame:
    """The chance for the four weeks after the last one with data, from models trained on everything before it."""
    series, last = data["series"], data["series"].last_signal
    index = np.arange(len(data["seasons"]))
    x, y = rows(data, index[(index >= FIRST_EXAMPLE) & (index + AHEAD <= series.last_truth)])
    use = [data["names"].index(name) for name in data["used"]]
    past, now = x[:, use], data["x"][:, last][:, use]
    fitted = {"line": line().fit(past, y)}
    if method == "both":
        fitted["trees"] = trees().fit(past, y)
    chance = np.mean([model.predict_proba(now)[:, 1] for model in fitted.values()], axis=0)
    return pl.DataFrame({
        "id": series.places["id"], "last_week": [series.weeks[last]] * len(chance),
        "chance": chance.astype(float).round(4), "already": data["already"][:, last],
        "cases": series.signal[:, last - AHEAD + 1:last + 1].sum(axis=1).astype(int),
        **reasons(fitted["line"], data["used"], past, now),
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


def bands(result: dict, method: str) -> list[dict]:
    """What happened after each range of chances. Honest chances come true as often as they say."""
    chance, truth = result[method], result["outbreak"]
    out = []
    for low, high in pairwise(BANDS):
        here = (chance >= low) & (chance < high)
        if here.any():
            out.append({"from": low, "to": min(high, 1), "said": round(float(chance[here].mean()), 4),
                        "happened": round(float(truth[here].mean()), 4), "examples": int(here.sum())})
    return out


def warnings(chance: np.ndarray, truth: np.ndarray) -> list[dict]:
    """How the forecast does as an alert, for each chance that could be asked for: how many came true, and how many events had one."""
    out = []
    for cut in ALERT_CUTS:
        given = chance >= cut
        out.append({"from": cut, "given": int(given.sum()), "right": round(float(truth[given].mean()), 3), "found": round(float(truth[given].sum() / truth.sum()), 3)})
    return out


def lead_times(result: dict, method: str, series: Series, chance: float = 0.1) -> list[dict]:
    """Of each place's first outbreak of a season, the share that had a warning at least so many weeks before.

    A week in which the place already looked like it was in an outbreak is not a warning."""
    weeks, places = np.unique(result["week"]), np.unique(result["municipality"])
    shape = (len(places), len(weeks))
    order = np.lexsort((result["week"], result["municipality"]))
    said, truth, already = (result[name][order].reshape(shape) for name in (method, "outbreak", "already"))
    seasons = result["season"][order].reshape(shape)[0]
    position = {week: i for i, week in enumerate(weeks)}
    warned = {4: [], 3: [], 2: [], 1: []}
    for season in np.unique(seasons):
        here = np.flatnonzero(seasons == season)
        for row, place in enumerate(places):
            if not truth[row, here].any():
                continue
            first = here[np.argmax(truth[row, here])]
            if already[row, here[0]:first + 1].any():
                continue
            week = weeks[first]
            months = [series.truth[place, w - AHEAD + 1:w + 1].sum() for w in range(week + 1, week + AHEAD + 1)]
            reached = week + 1 + int(np.argmax(is_outbreak(np.array(months), series.population[place, week])))
            seen = False
            for lead, hits in warned.items():
                at = position.get(reached - lead)
                if at is not None and seasons[at] == season and not already[row, at] and said[row, at] >= chance:
                    seen = True
                hits.append(seen)
    return [{"weeks": lead, "warned": round(float(np.mean(hits)), 3), "outbreaks": len(hits)} for lead, hits in warned.items()]


def write_replay(result: dict, method: str, series: Series) -> None:
    """The backtest week by week, for the dashboard: one byte of chance and one of truth for each municipality."""
    order = np.lexsort((result["week"], result["municipality"]))
    weeks = np.unique(result["week"])
    shape = (len(result["week"]) // len(weeks), len(weeks))
    chance = np.round(result[method][order].reshape(shape) * 250).astype(np.uint8)
    truth = result["outbreak"][order].reshape(shape).astype(np.uint8)
    SITE_FILES.mkdir(parents=True, exist_ok=True)
    (SITE_FILES / "replay.bin").write_bytes(chance.T.tobytes() + truth.T.tobytes())
    (SITE_FILES / "replay.json").write_text(json.dumps({
        "ids": series.places["id"].to_list(), "weeks": [series.weeks[w].isoformat() for w in weeks],
    }, separators=(",", ":")))


def show(summary: dict) -> None:
    for group, part in summary.items():
        print(f"\n{group}: {part['outbreaks']} outbreaks in {part['examples']} weeks of one place")
        print("            " + "".join(f"{name:>20}" for name in METHODS))
        for metric in ("brier", "precision", "auc"):
            print(f"{metric:<12}" + "".join(f"{part['methods'][name][metric]:>20.4f}" for name in METHODS))
        for season, line_ in part["seasons"].items():
            print(f"{season} ({line_['outbreaks']:>4}) " + "".join(
                f"{line_[name]['brier']:>11.4f} {line_[name]['precision']:>8.3f}" for name in METHODS))


def main(what: str = "") -> None:
    series = load()
    for level, method in LEVELS.items():
        data = dataset(series if level == "municipalities" else by_region(series))
        forecast = current(data, method)
        forecast.write_parquet(CLEAN / f"forecast-{level}.parquet")
        print(forecast.join(data["series"].places.select("id", "name"), on="id").sort("chance", descending=True)
              .select("name", "chance", "already", "cases").head(6))
        if what == "test":
            result = backtest(data)
            summary = report(result)
            show(summary)
            summary |= {"method": method, "bands": bands(result, method), "warnings": warnings(result[method], result["outbreak"]), "lead": lead_times(result, method, data["series"])}
            if level == "municipalities":
                write_replay(result, method, data["series"])
            RESULTS.mkdir(parents=True, exist_ok=True)
            (RESULTS / f"dengue-{level}.json").write_text(json.dumps(summary, indent=1))
            # The dashboard is built from its own folder, so it keeps a copy.
            (Path("web/src/data") / f"scores-{level}.json").write_text(json.dumps(summary, separators=(",", ":")))


if __name__ == "__main__":
    main(*sys.argv[1:2])

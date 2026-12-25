"""The forecast must never see the future. These tests change it and check that nothing moves."""

from datetime import date

import numpy as np
import polars as pl
import pytest

from pipeline import panel
from pipeline.clean import CLEAN, valid_dates, week_of

WEEKS = 220
NOW = 200


@pytest.fixture
def series(tmp_path, monkeypatch):
    rng = np.random.default_rng(1)
    places = pl.DataFrame({
        "id": [1, 2, 3, 4], "state": [43, 43, 43, 42], "region_id": [1, 1, 2, 2], "latitude": [-29.0, -29.2, -30.0, -30.1],
        "longitude": [-51.0, -51.1, -52.0, -52.2], "altitude": [10.0, 700.0, 50.0, 90.0], "area": [100.0, 900.0, 300.0, 50.0],
    })
    pl.DataFrame({"municipality": [1, 2, 3, 4], "neighbour": [2, 1, 4, 3]}).write_parquet(tmp_path / "neighbours.parquet")
    weeks = [panel.FIRST_WEEK + i * panel.WEEK for i in range(WEEKS)]
    pl.DataFrame([
        (code, week, *rng.normal(20, 5, 4)) for code in (1, 2, 3, 4) for week in weeks
    ], schema=["municipality", "week", "temperature", "minimum", "humidity", "rain"], orient="row").write_parquet(tmp_path / "climate.parquet")
    pl.DataFrame({"known_on": [date(2009, 1, 10), date(2012, 1, 10)], "oni": [0.5, -1.0]}).write_parquet(tmp_path / "ocean.parquet")
    monkeypatch.setattr(panel, "CLEAN", tmp_path)
    counts = rng.poisson(20, (4, WEEKS)).astype(float)
    trips = np.array([[0, 1, week, 3] for week in range(WEEKS)] + [[0, 0, week, 5] for week in range(WEEKS)])
    return panel.Series(weeks, places, counts, counts.copy(), np.full((4, WEEKS), 1e5), trips, WEEKS - 1, WEEKS - 13)


SHARES = {2012: np.array([0.2, 0.8, 0.95] + [1.0] * 10)}


def table(series):
    return panel.features(series, panel.as_seen(series, SHARES), SHARES)


def test_features_do_not_see_later_weeks(series):
    before = table(series)
    series.signal[:, NOW + 1:] = 9999
    series.truth[:] = 9999
    after = table(series)
    for name in before:
        np.testing.assert_allclose(before[name][:, :NOW + 1], after[name][:, :NOW + 1], err_msg=name)


def test_infection_routes_of_the_season_stay_hidden(series):
    before = table(series)
    start = next(i for i, week in enumerate(series.weeks) if panel.season_of(week) == panel.season_of(series.weeks[NOW]))
    series.trips = np.vstack([series.trips, [[2, 3, week, 500] for week in range(start - panel.MAX_DELAY, WEEKS)]])
    after = table(series)
    for name in ("flow_4", "flow_growth", "local_share", "past_local"):
        np.testing.assert_allclose(before[name][:, :NOW + 1], after[name][:, :NOW + 1], err_msg=name)


def test_streak_counts_weeks_in_a_row():
    assert panel.streak(np.array([[True, True, False, True]])).tolist() == [[1, 2, 0, 1]]


def test_climate_does_not_see_later_weeks(series):
    before = panel.climate_features(series)
    data = pl.read_parquet(panel.CLEAN / "climate.parquet")
    later = pl.col("week") > series.weeks[NOW]
    data.with_columns(pl.when(later).then(99.0).otherwise(pl.col(c)).alias(c) for c in ("temperature", "minimum", "humidity", "rain")
                      ).write_parquet(panel.CLEAN / "climate.parquet")
    after = panel.climate_features(series)
    for name in before:
        np.testing.assert_allclose(before[name][:, :NOW + 1], after[name][:, :NOW + 1], err_msg=name)


def test_newest_week_is_seen_incomplete_and_fills_up(series):
    seen = panel.as_seen(series, SHARES)
    # Up to where the source itself is still incomplete.
    first, second = seen[:, 50:200, 0].sum(), seen[:, 51:201, 1].sum()
    total = series.signal[:, 50:200].sum()
    assert 0.15 < first / total < 0.25
    assert 0.75 < second / total < 0.85
    assert (seen[:, 51:201, 1] >= seen[:, 50:200, 0]).all()


def test_target_is_the_next_four_weeks(series):
    ahead, _ = panel.targets(series)
    np.testing.assert_allclose(ahead[:, 100], series.truth[:, 101:105].sum(axis=1))


def test_outbreak_needs_both_the_rate_and_the_cases():
    cases, people = np.array([4, 5, 99, 100]), np.array([1000, 1000, 1e5, 1e5])
    assert panel.is_outbreak(cases, people).tolist() == [False, True, False, True]


def test_weeks_start_on_sunday():
    days = pl.DataFrame({"day": [date(2026, 12, 19), date(2026, 12, 20), date(2026, 12, 21)]})
    assert days.select(week_of("day")).to_series().to_list() == [date(2026, 12, 13), date(2026, 12, 20), date(2026, 12, 20)]


def test_impossible_first_symptoms_use_the_notification():
    rows = pl.LazyFrame({
        "onset": [date(202, 3, 28), date(2024, 3, 1), date(2024, 3, 9)],
        "notified": [date(2020, 3, 30), date(2024, 3, 5), date(2024, 3, 5)],
        "entered": [date(2020, 4, 1), date(2024, 3, 6), date(2024, 3, 6)],
    })
    assert valid_dates(rows).collect()["onset"].to_list() == [date(2020, 3, 30), date(2024, 3, 1), date(2024, 3, 5)]


assert CLEAN  # the real folder stays untouched: `series` points the panel elsewhere

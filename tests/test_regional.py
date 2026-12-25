"""The forecasts by region must only use what the federal file held at the time."""

from datetime import date

import numpy as np
import polars as pl

from pipeline import regional
from pipeline.panel import MAX_DELAY

WEEKS, LAST = 150, 120
PEOPLE, MACRO = np.array([1e5, 2e5, 3e5]), np.array(["A", "A", "B"])


def arrivals(rng) -> np.ndarray:
    return rng.poisson(2, (3, WEEKS, MAX_DELAY + 1)).astype(float)


def test_features_do_not_see_records_that_came_later():
    rng = np.random.default_rng(3)
    new, every = arrivals(rng), arrivals(rng)
    before = regional.features(new.cumsum(axis=2), every.cumsum(axis=2), PEOPLE, MACRO, LAST)
    for table in (new, every):
        for delay in range(MAX_DELAY + 1):
            table[:, LAST - delay + 1:, delay] = 999
    after = regional.features(new.cumsum(axis=2), every.cumsum(axis=2), PEOPLE, MACRO, LAST)
    for name in before:
        np.testing.assert_allclose(before[name], after[name], err_msg=name)


def test_a_case_counts_from_the_week_the_file_could_know_it():
    cases = pl.DataFrame({
        "area": [7, 7], "onset": [date(2019, 3, 5)] * 2, "notified": [date(2019, 3, 6)] * 2, "entered": [date(2019, 3, 20), None],
    })
    week = regional.index_of(date(2019, 3, 3))
    table = regional.counts(cases, [7], 60)
    assert [regional.held(table, week + later)[0, week] for later in (0, 1, 2, 3)] == [1, 1, 2, 2]


def test_what_moved_a_chance_adds_up():
    names = [name for spec in regional.SPECS.values() for name in spec.features or []]
    assert {regional.group_of(name) for name in names} <= set(regional.GROUPS)


def test_training_only_uses_months_that_are_over():
    data = {"weeks": np.arange(60, 200)}
    used = data["weeks"][regional.answered(data, 150)]
    assert used.max() + regional.GAP + regional.AHEAD < 150

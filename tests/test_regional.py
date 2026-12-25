"""The forecasts by region must only use what the federal file held at the time."""

from datetime import date

import numpy as np
import polars as pl
import pytest

from pipeline import regional, signals
from pipeline.panel import MAX_DELAY

WEEKS, LAST = 420, 400
LIMIT = (1, 3)
PEOPLE = np.array([1e5, 2e5, 3e5, 5e5])


@pytest.fixture
def places() -> signals.Areas:
    towns = pl.DataFrame({"municipality": [1, 2, 3, 4], "area": [10, 20, 30, 40]}, schema_overrides={"municipality": pl.Int32})
    return signals.arrange([10, 20, 30, 40], PEOPLE, np.array([43, 43, 43, 41]), np.array([1, 1, 2, 3]), np.array([-29.0, -29.5, -31.0, -25.0]),
                           np.array([-51.0, -51.5, -53.0, -49.0]), towns, [[10], [20], [30], [40]])


def arrivals(rng) -> np.ndarray:
    return rng.poisson(1, (4, WEEKS, MAX_DELAY + 1)).astype(np.float32)


@pytest.mark.parametrize("others", [("respiratory", "young", "tested", "positive"), ("dengue", "other"), ()])
def test_signals_do_not_see_records_that_came_later(places, others):
    rng = np.random.default_rng(3)
    new = {name: arrivals(rng) for name in ("own", *others)}

    def look() -> dict:
        cube = {name: table.cumsum(axis=2) for name, table in new.items()}
        return signals.signals(cube | {"truth": cube["own"]}, places, LAST, LIMIT, 2012)

    before = look()
    for table in new.values():
        for delay in range(MAX_DELAY + 1):
            table[:, LAST - delay + 1:, delay] = 999
    after = look()
    for name in before:
        np.testing.assert_allclose(before[name], after[name], rtol=1e-5, err_msg=name)


def test_every_signal_of_a_recipe_exists_and_has_a_group(places):
    rng = np.random.default_rng(4)
    others = {"respiratory": ("respiratory", "young", "tested", "positive"), "chikungunya": ("dengue", "other"), "zika": ("dengue", "other"), "mpox": ()}
    for disease, spec in regional.SPECS.items():
        cube = {name: arrivals(rng).cumsum(axis=2) for name in ("truth", "own", *others[signals.FOLDERS[disease]])}
        made = signals.signals(cube, places, LAST, LIMIT, 2012)
        for how in (*spec.learners, *regional.RULES.values()):
            assert set(getattr(how, "signals", None) or ()) <= set(made), disease
        assert {signals.group_of(name) for name in made} <= set(regional.GROUPS)


def test_a_case_counts_from_the_week_the_file_could_know_it(places):
    week = signals.index_of(date(2019, 3, 3))
    cases = pl.DataFrame({"municipality": [2, 2], "week": [date(2019, 3, 3)] * 2, "delay": [0, 2], "cases": [1, 1]}, schema_overrides={"municipality": pl.Int32})
    table = signals.counts(cases, places, week + 20)
    assert [signals.held(table, week + later)[1, week] for later in (0, 1, 2, 3)] == [1, 1, 2, 2]


def test_the_delay_is_made_up_for(places):
    """Half of the records come two weeks late, so the newest weeks are worth twice what the file holds."""
    new = np.zeros((4, WEEKS, MAX_DELAY + 1), np.float32)
    new[:, :, 0] = new[:, :, 2] = 10
    table = new.cumsum(axis=2)
    whole = signals.completed(table, signals.held(table, LAST), places.around["state_"], LAST)
    np.testing.assert_allclose(whole, 20, rtol=1e-4)


def table_of(places, seed: int = 5) -> signals.Table:
    rng = np.random.default_rng(seed)
    weeks = np.arange(60, LAST + 1)
    x = rng.normal(size=(4, len(weeks), 3)).astype(np.float32)
    ahead = np.where(weeks + signals.GAP + signals.AHEAD <= LAST, np.exp(1 + x[:, :, 0]), np.nan).astype(np.float32)
    return signals.Table("covid", places, ["usual", "last_4", "sin"], x, weeks, LAST, ahead)


def test_training_only_uses_months_that_are_over(places):
    table = table_of(places)
    used = table.weeks[regional.answered(table, 150)]
    assert used.max() + signals.GAP + signals.AHEAD < 150


@pytest.mark.parametrize("how", [regional.Line(None, 104, 10), regional.Line(None, 520, 10, level=78), regional.Line(None, 104, 10, "country"), regional.Trees()])
def test_a_forecast_ignores_answers_that_came_later(places, how):
    table, now = table_of(places), np.array([300])
    start = int(table.weeks[300])
    before = regional.predict((how, regional.Line(None, 104, 10)), table, LIMIT, start, now)[0]
    later = table.weeks + signals.GAP + signals.AHEAD > start
    table.ahead[:, later] = 999
    table.x[:, 301:] = 0
    np.testing.assert_array_equal(before, regional.predict((how, regional.Line(None, 104, 10)), table, LIMIT, start, now)[0])


def test_what_moved_a_chance_adds_up(places):
    table, now = table_of(places), np.array([300, 301])
    chance, parts = regional.draw(regional.Line(None, 104, 10), table, LIMIT, int(table.weeks[300]), now)
    odds = np.log(chance / (1 - chance)) - sum(parts.values())
    np.testing.assert_allclose(odds, odds[0], atol=1e-4)

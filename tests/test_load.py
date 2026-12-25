"""The last complete week must be the same one that the view complete_weeks gives."""

from datetime import date, timedelta

from pipeline.load import last_complete


def test_last_complete_week_starts_on_a_sunday_and_ended_three_weeks_before():
    assert last_complete(date(2026, 12, 9)) == date(2026, 11, 8)
    for day in range(400):
        newest = date(2026, 1, 1) + timedelta(day)
        week = last_complete(newest)
        assert week.isoweekday() == 7
        assert timedelta(21) <= newest - (week + timedelta(6)) < timedelta(28)

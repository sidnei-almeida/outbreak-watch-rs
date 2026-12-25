"""Public servers fail, publish late and publish by halves. None of that may stop the update or spoil what is there."""

import io
import os
import urllib.error
from datetime import date

import polars as pl
import pytest

from pipeline import panel, sources


def refusal(code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("http://example.test", code, "no", None, None)


class Answer(io.BytesIO):
    def __init__(self, body: bytes, expected: int):
        super().__init__(body)
        self.headers = {"Content-Length": str(expected)}


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(sources, "WAIT", 0)


def test_a_file_cut_in_the_middle_is_asked_for_again(tmp_path, monkeypatch):
    answers = [Answer(b"half", 8), ConnectionResetError(), Answer(b"complete", 8)]

    def urlopen(*_, **__):
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(sources.urllib.request, "urlopen", urlopen)
    sources.download("http://example.test/file", tmp_path / "file")
    assert (tmp_path / "file").read_bytes() == b"complete"
    assert not answers


def test_a_wrong_address_is_not_asked_for_again(monkeypatch):
    asked = []

    def urlopen(*_, **__):
        asked.append(1)
        raise refusal(404)

    monkeypatch.setattr(sources.urllib.request, "urlopen", urlopen)
    with pytest.raises(urllib.error.HTTPError):
        sources.fetch("http://example.test")
    assert len(asked) == 1


@pytest.mark.parametrize("today, warned", [(date(2027, 1, 1), False), (date(2027, 6, 1), True)])
def test_a_new_year_without_files_does_not_stop_the_others(monkeypatch, capsys, today, warned):
    monkeypatch.setattr(sources, "TODAY", today)
    monkeypatch.setattr(sources, "exists", lambda url: "27" not in url.rsplit("/", 1)[1])
    for name in ("dengue", "chikungunya", "zika", "mpox"):
        paths = [job[2].name for job in sources.GROUPS[name]()]
        assert paths[-1] == "2026.csv.zip", name
    assert ("::warning::" in capsys.readouterr().out) == warned


def test_places_come_first(monkeypatch):
    order = []
    monkeypatch.setattr(sources, "GROUPS", {"alerts": lambda: order.append("alerts") or [], "places": lambda: order.append("places") or []})
    monkeypatch.setattr(sources, "elevations", lambda *_: "kept")
    sources.main([])
    assert order == ["places", "alerts"]


def test_last_years_copy_does_not_replace_newer_counts(tmp_path, monkeypatch):
    monkeypatch.setattr(sources, "RAW", tmp_path)
    monkeypatch.setattr(sources, "TODAY", date(2027, 1, 8))
    for folder, cases in (("recent-2026", 3), ("settled-2025", 1), ("recent-2027", 40)):
        (tmp_path / "alerts" / folder).mkdir(parents=True)
        (tmp_path / "alerts" / folder / "4305108.csv").write_text(f"data_iniSE,casos\n2026-12-20,{cases}\n")
    assert panel.notifications().rows() == [(430510, date(2026, 12, 20), 40.0)]


def test_a_week_that_few_towns_have_is_not_published_yet():
    places = pl.DataFrame({"id": list(range(100))})
    whole, half = date(2026, 12, 13), date(2026, 12, 20)
    rows = [(town, whole, 1.0) for town in range(100)] + [(town, half, 5.0) for town in range(60)]
    # Another state's towns do not make up for ours.
    rows += [(town, half, 5.0) for town in range(1000, 1100)]
    alerts = pl.DataFrame(rows, schema={"municipality": pl.Int32, "week": pl.Date, "cases": pl.Float64}, orient="row")
    assert panel.last_published(alerts, places) == whole


def test_a_failed_download_keeps_the_copy_that_was_there(tmp_path, monkeypatch):
    """Asking for this year's climate used to delete it first, and the forecast went on without it."""
    monkeypatch.setattr(sources, "RAW", tmp_path)
    old = tmp_path / f"climate/{sources.TODAY.year}-T2M.csv"
    old.parent.mkdir()
    old.write_text("old")
    os.utime(old, (0, 0))
    jobs = {path: (action, url) for action, url, path in sources.climate()}
    assert old.read_text() == "old"

    def urlopen(*_, **__):
        raise ConnectionResetError

    monkeypatch.setattr(sources.urllib.request, "urlopen", urlopen)
    action, url = jobs[old]
    with pytest.raises(OSError):
        action(url, old)
    assert old.read_text() == "old"

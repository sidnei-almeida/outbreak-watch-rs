import zipfile
from datetime import date

import polars as pl
import pytest

from pipeline import clean
from pipeline.clean import breathing, mpox_year, newest, note_newest, probable, save, tally


def records(rows: list[tuple]) -> pl.LazyFrame:
    columns = ["CLASSI_FIN", "ID_MN_RESI", "DT_SIN_PRI", "DT_NOTIFIC", "EVOLUCAO"]
    return pl.LazyFrame(rows, schema=dict.fromkeys(columns, pl.String), orient="row")


def test_probable_cases_of_the_state():
    found = probable(records([
        ("10", "430510", "2026-11-09", "2026-11-12", "2"),  # confirmed, died
        (None, "430510", "2026-11-14", "2026-11-20", None),  # still open, so probable
        ("5", "430510", "2026-11-09", "2026-11-12", "1"),  # discarded
        ("8", "431490", "1939-11-09", "2026-11-15", "1"),  # impossible first symptom: the notification counts
        ("10", "330455", "2026-11-09", "2026-11-12", "1"),  # another state
        ("10", None, "2026-11-09", "2026-11-12", "1"),  # nobody knows where
    ]), "5").collect()
    assert found.select("municipality", "onset", "died").rows() == [
        (430510, date(2026, 11, 9), True), (430510, date(2026, 11, 14), None), (431490, date(2026, 11, 15), False),
    ]


def test_mpox_with_an_impossible_first_symptom_counts_when_it_was_notified(tmp_path, monkeypatch):
    monkeypatch.setattr(clean, "CLEAN", tmp_path)
    columns = ["ID_MN_RESI", "CLASSI_FIN", "EVOLUCAO", "DT_SIN_PRI", "DT_NOTIFIC"]
    rows = pl.DataFrame([("430510", "1", "2", "2024-01-25", "2025-02-03"), ("430510", "1", "2", "2025-02-01", "2025-02-03")], schema=columns, orient="row")
    with zipfile.ZipFile(tmp_path / "2025.csv.zip", "w") as archive:
        archive.writestr("mpox.csv", rows.write_csv(separator=";"))
    mpox_year(tmp_path / "2025.csv.zip", tmp_path / "2025.parquet")
    assert sorted(pl.read_parquet(tmp_path / "2025.parquet")["onset"]) == [date(2025, 2, 1), date(2025, 2, 3)]


def test_the_newest_day_ignores_mistyped_dates(tmp_path, monkeypatch):
    monkeypatch.setattr(clean, "CLEAN", tmp_path)
    monkeypatch.setattr(clean, "TODAY", date(2026, 12, 25))
    (tmp_path / "zika").mkdir()
    days = ["2026-12-05"] * 3 + ["2026-12-19", "2026-12-24", "2062-12-05", None]
    note_newest(pl.LazyFrame({"DT_NOTIFIC": days}, schema={"DT_NOTIFIC": pl.String}), tmp_path / "zika/2026.parquet")
    (tmp_path / "zika/2025.newest").write_text("2025-12-30")
    assert newest("zika") == date(2026, 12, 5)


def test_a_failed_step_keeps_the_file_that_was_there(tmp_path):
    target = tmp_path / "2026.parquet"
    save(pl.LazyFrame({"n": [1]}), target)
    with pytest.raises(pl.exceptions.PolarsError):
        save(pl.LazyFrame({"n": ["x"]}).select(pl.col("n").cast(pl.Int32)), target)
    assert pl.read_parquet(target)["n"].to_list() == [1]


def test_respiratory_records_from_before_2019_are_read_like_the_new_ones(tmp_path):
    columns = ["ID_MN_RESI", "DT_SIN_PRI", "DT_NOTIFIC", "DT_DIGITA", "NU_IDADE_N", "CLASSI_FIN", "RES_VSR", "RES_FLUA", "RES_FLUB", "PCR_ETIOL", "PCR_RES"]
    rows = pl.DataFrame([
        ("430510", "05/07/2016", "06/07/2016", "20/07/2016", "3002", "2", "1", "2", "2", None, None),  # two months old, RSV
        ("430510", "05/07/2016", "06/07/2016", "06/07/2016", "4071", "1", "2", "1", "2", None, None),  # 71 years old, influenza
        ("350010", "05/07/2016", "06/07/2016", None, "4003", "4", None, None, None, None, None),  # three years old, no test
    ], schema=columns, orient="row")
    rows.write_csv(tmp_path / "2016.csv", separator=";")
    tally(breathing(tmp_path / "2016.csv"), tmp_path / "2016.parquet")
    found = pl.read_parquet(tmp_path / "2016.parquet").sort("municipality", "virus", descending=[True, True])
    assert found.select("municipality", "week", "delay", "virus", "age", "tested", "cases").rows() == [
        (430510, date(2016, 7, 3), 2, "rsv", "baby", True, 1), (430510, date(2016, 7, 3), 0, "influenza", "older", True, 1),
        (350010, date(2016, 7, 3), 0, "unspecified", "child", False, 1),
    ]

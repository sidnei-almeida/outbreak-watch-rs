from datetime import date

import polars as pl

from pipeline.clean import probable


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

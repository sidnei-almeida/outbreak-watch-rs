"""Clean Parquet -> Postgres, writing only the rows that changed.

No single case goes to the database, only counts: the raw records stay on the machine that cleaned them.

Usage: uv run --env-file .env python -m pipeline.load

With NEW_RECIPE=true, after a model changed, its forecasts for the weeks still ahead take the place of the ones written before.
"""

import os
from datetime import date, timedelta
from pathlib import Path

import polars as pl
import psycopg

from pipeline.clean import CLEAN, newest, week_of
from pipeline.panel import MAX_DELAY, WEEK, notifications, records
from pipeline.sources import TODAY

SCHEMA = Path(__file__).with_name("schema.sql")
KEYS = {
    "municipalities": ["id"], "dengue_weekly": ["municipality", "week"],
    "dengue_first_looks": ["seen_on", "municipality", "week"], "forecasts": ["level", "id", "last_week"],
    "respiratory_weekly": ["municipality", "week", "virus"], "mpox_yearly": ["macroregion", "year"], "mpox_weekly": ["week"],
    "counted_weekly": ["municipality", "week", "disease"], "sources": ["disease"],
    "disease_forecasts": ["disease", "region_id", "first_week"],
}
# These are kept as they were first written.
DIARIES = {"dengue_first_looks", "forecasts", "disease_forecasts"}
# Fewer cases than this share of the last load means a broken source, not a correction.
MIN_KEPT = 0.95


def every(name: str) -> pl.DataFrame:
    return pl.concat([pl.read_parquet(path) for path in sorted((CLEAN / name).glob("*.parquet"))])


def last_complete(newest: date) -> date:
    """The start of the last nearly complete week of a federal file, as in the view complete_weeks."""
    day = newest - timedelta(27)
    return day - timedelta(day.isoweekday() % 7)


def tables() -> dict[str, pl.DataFrame]:
    places = pl.read_parquet(CLEAN / "municipalities.parquet")
    people = pl.read_parquet(CLEAN / "population.parquet").filter(pl.col("year") == TODAY.year)
    places = places.join(people.select(pl.col("municipality").cast(pl.Int64).alias("id"), "population"), on="id")
    known = places["id"].cast(pl.Int32).implode()

    alerts = notifications().filter((pl.col("cases") > 0) & pl.col("municipality").is_in(known)).with_columns(pl.col("cases").cast(pl.Int32))
    probable = records().filter(pl.col("result") != "discarded").group_by("municipality", "week").agg(
        probable=pl.len().cast(pl.Int32), deaths=pl.col("died").fill_null(False).sum().cast(pl.Int32))
    weekly = (
        alerts.rename({"cases": "notified"}).join(probable, on=["municipality", "week"], how="full", coalesce=True)
        .with_columns(pl.col("notified", "probable", "deaths").fill_null(0)).filter(pl.col("municipality").is_in(known))
    )
    last = alerts["week"].max()
    looks = alerts.filter(pl.col("week") > last - MAX_DELAY * WEEK).select(
        seen_on=pl.lit(TODAY), municipality="municipality", week="week", notified="cases")
    breathing = (
        every("respiratory").filter(pl.col("municipality").is_in(known))
        .group_by("municipality", week_of("onset").alias("week"), "virus")
        .agg(cases=pl.len(), intensive_care=pl.col("intensive_care").sum(), deaths=pl.col("died").sum())
    )
    # In the federal dictionary, 1 is a case confirmed by the laboratory.
    confirmed = every("mpox").filter(pl.col("result") == "1")
    # Up to the same week as every other count on the dashboard.
    mpox = (
        confirmed.filter(pl.col("onset") < last_complete(newest("mpox")) + WEEK).join(places.select(pl.col("id").cast(pl.Int32).alias("municipality"), "macroregion"), on="municipality")
        .group_by("macroregion", year=pl.col("onset").dt.year()).agg(confirmed=pl.len())
    )
    counted = pl.concat([
        every(disease).filter(pl.col("municipality").is_in(known)).group_by("municipality", week_of("onset").alias("week"))
        .agg(cases=pl.len(), deaths=pl.col("died").fill_null(False).sum()).with_columns(disease=pl.lit(disease))
        for disease in ("chikungunya", "zika")
    ])
    return {
        "municipalities": places, "dengue_weekly": weekly, "dengue_first_looks": looks,
        "forecasts": pl.concat([
            pl.read_parquet(CLEAN / f"forecast-{name}.parquet").select(pl.lit(level).alias("level"), pl.all())
            for name, level in (("municipalities", "municipality"), ("regions", "region"))
        ]),
        "disease_forecasts": pl.read_parquet(CLEAN / "forecast-others.parquet"),
        "respiratory_weekly": breathing, "mpox_yearly": mpox,
        "mpox_weekly": confirmed.group_by(week_of("onset").alias("week")).agg(cases=pl.len(), deaths=pl.col("died").fill_null(False).sum()),
        "counted_weekly": counted,
        "sources": pl.DataFrame([
            {"disease": disease, "newest": newest(folder)}
            for folder, diseases in {"respiratory": ("covid", "influenza", "rsv"), "chikungunya": ("chikungunya",), "zika": ("zika",), "mpox": ("mpox",)}.items()
            for disease in diseases
        ]),
    }


def stage(cursor: psycopg.Cursor, table: str, data: pl.DataFrame) -> None:
    cursor.execute(f"create temp table new_{table} (like {table} including defaults) on commit drop")
    with cursor.copy(f"copy new_{table} ({', '.join(data.columns)}) from stdin (format csv)") as copy:
        for part in data.iter_slices(50_000):
            copy.write(part.write_csv(include_header=False))
    cursor.execute(f"analyze new_{table}")


def upsert(cursor: psycopg.Cursor, table: str, data: pl.DataFrame, keep: bool) -> int:
    keys, columns = KEYS[table], ", ".join(data.columns)
    values = [column for column in data.columns if column not in keys]
    action = "nothing" if keep else (
        f"update set {', '.join(f'{c} = excluded.{c}' for c in values)} "
        # A diary says when each of its lines was written.
        f"{', made_at = now()' if table in DIARIES else ''} where ({', '.join(f'{table}.{c}' for c in values)}) is distinct from ({', '.join(f'excluded.{c}' for c in values)})"
    )
    cursor.execute(f"insert into {table} ({columns}) select {columns} from new_{table} on conflict ({', '.join(keys)}) do {action}")
    return cursor.rowcount


def delete_missing(cursor: psycopg.Cursor, table: str) -> int:
    same = " and ".join(f"n.{key} = {table}.{key}" for key in KEYS[table])
    cursor.execute(f"delete from {table} where not exists (select from new_{table} n where {same})")
    return cursor.rowcount


def totals(cursor: psycopg.Cursor) -> dict[str, int]:
    cursor.execute("""
        select 'probable dengue', sum(probable) from dengue_weekly
        union all select 'respiratory', sum(cases) from respiratory_weekly
        union all select 'mpox', sum(cases) from mpox_weekly
        union all select disease, sum(cases) from disease_weekly group by disease""")
    return {name: cases or 0 for name, cases in cursor}


def write(connection: psycopg.Connection, data: dict[str, pl.DataFrame], new_recipe: bool = False) -> dict[str, int]:
    """One transaction: readers see the old data or the new data, never a mix."""
    # On its own, because changing a table locks its readers out until the transaction ends.
    with connection.transaction():
        connection.execute(SCHEMA.read_text())
    with connection.transaction(), connection.cursor() as cursor:
        before = totals(cursor)
        changed = {}
        for table, frame in data.items():
            stage(cursor, table, frame)
            changed[table] = upsert(cursor, table, frame, table in DIARIES and not (new_recipe and table == "disease_forecasts"))
        for table in reversed(data):
            if table not in DIARIES and table != "municipalities":
                delete_missing(cursor, table)
        after = totals(cursor)
        for name, old in before.items():
            if (new := after.get(name, 0)) < old * MIN_KEPT:
                raise ValueError(f"{name} would fall from {old} to {new} cases, so nothing was changed")
        cursor.execute("insert into loads (last_week, changed) values (%s, %s)", (data["forecasts"]["last_week"][0], sum(changed.values())))
    return changed


def main() -> None:
    data = tables()
    with psycopg.connect(os.environ["NEON_URL"]) as connection:
        print("written:", write(connection, data, os.environ.get("NEW_RECIPE") == "true"))
        size = connection.execute("select pg_size_pretty(pg_database_size(current_database()))").fetchone()[0]
        print("database size:", size)


if __name__ == "__main__":
    main()

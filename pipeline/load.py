"""Clean Parquet -> Postgres, writing only the rows that changed.

No single case goes to the database, only counts: the raw records stay on the machine that cleaned them.

Usage: uv run --env-file .env python -m pipeline.load
"""

import os
from pathlib import Path

import polars as pl
import psycopg

from pipeline.clean import CLEAN, week_of
from pipeline.panel import MAX_DELAY, WEEK, notifications, records
from pipeline.sources import TODAY

SCHEMA = Path(__file__).with_name("schema.sql")
KEYS = {
    "municipalities": ["id"], "dengue_weekly": ["municipality", "week"],
    "dengue_first_looks": ["seen_on", "municipality", "week"], "forecasts": ["level", "id", "last_week"],
    "respiratory_weekly": ["municipality", "week", "virus"], "mpox_yearly": ["macroregion", "year"], "mpox_weekly": ["week"],
    "counted_weekly": ["municipality", "week", "disease"],
}
# These are kept as they were first written.
DIARIES = {"dengue_first_looks", "forecasts"}
# Fewer cases than this share of the last load means a broken source, not a correction.
MIN_KEPT = 0.95


def every(name: str) -> pl.DataFrame:
    return pl.concat([pl.read_parquet(path) for path in sorted((CLEAN / name).glob("*.parquet"))])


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
    newest = alerts["week"].max()
    looks = alerts.filter(pl.col("week") > newest - MAX_DELAY * WEEK).select(
        seen_on=pl.lit(TODAY), municipality="municipality", week="week", notified="cases")
    breathing = (
        every("respiratory").filter(pl.col("municipality").is_in(known))
        .group_by("municipality", week_of("onset").alias("week"), "virus")
        .agg(cases=pl.len(), intensive_care=pl.col("intensive_care").sum(), deaths=pl.col("died").sum())
    )
    # In the federal dictionary, 1 is a case confirmed by the laboratory.
    confirmed = every("mpox").filter(pl.col("result") == "1")
    mpox = (
        confirmed.join(places.select(pl.col("id").cast(pl.Int32).alias("municipality"), "macroregion"), on="municipality")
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
        "respiratory_weekly": breathing, "mpox_yearly": mpox,
        "mpox_weekly": confirmed.group_by(week_of("onset").alias("week")).agg(cases=pl.len(), deaths=pl.col("died").fill_null(False).sum()),
        "counted_weekly": counted,
    }


def stage(cursor: psycopg.Cursor, table: str, data: pl.DataFrame) -> None:
    cursor.execute(f"create temp table new_{table} (like {table} including defaults) on commit drop")
    with cursor.copy(f"copy new_{table} ({', '.join(data.columns)}) from stdin (format csv)") as copy:
        for part in data.iter_slices(50_000):
            copy.write(part.write_csv(include_header=False))
    cursor.execute(f"analyze new_{table}")


def upsert(cursor: psycopg.Cursor, table: str, data: pl.DataFrame) -> int:
    keys, columns = KEYS[table], ", ".join(data.columns)
    values = [column for column in data.columns if column not in keys]
    action = "nothing" if table in DIARIES else (
        f"update set {', '.join(f'{c} = excluded.{c}' for c in values)} "
        f"where ({', '.join(f'{table}.{c}' for c in values)}) is distinct from ({', '.join(f'excluded.{c}' for c in values)})"
    )
    cursor.execute(f"insert into {table} ({columns}) select {columns} from new_{table} on conflict ({', '.join(keys)}) do {action}")
    return cursor.rowcount


def delete_missing(cursor: psycopg.Cursor, table: str) -> int:
    same = " and ".join(f"n.{key} = {table}.{key}" for key in KEYS[table])
    cursor.execute(f"delete from {table} where not exists (select from new_{table} n where {same})")
    return cursor.rowcount


def total(cursor: psycopg.Cursor) -> tuple[int, int]:
    cursor.execute("select (select coalesce(sum(notified), 0) from dengue_weekly), (select coalesce(sum(cases), 0) from respiratory_weekly)")
    return cursor.fetchone()


def write(connection: psycopg.Connection, data: dict[str, pl.DataFrame]) -> dict[str, int]:
    """One transaction: readers see the old data or the new data, never a mix."""
    with connection.transaction(), connection.cursor() as cursor:
        cursor.execute(SCHEMA.read_text())
        before = total(cursor)
        changed = {}
        for table, frame in data.items():
            stage(cursor, table, frame)
            changed[table] = upsert(cursor, table, frame)
        for table in reversed(data):
            if table not in DIARIES and table != "municipalities":
                delete_missing(cursor, table)
        after = total(cursor)
        for name, old, new in zip(("dengue", "respiratory"), before, after, strict=True):
            if new < old * MIN_KEPT:
                raise ValueError(f"{name} would fall from {old} to {new} cases, so nothing was changed")
        cursor.execute("insert into loads (last_week, changed) values (%s, %s)", (data["forecasts"]["last_week"][0], sum(changed.values())))
    return changed


def main() -> None:
    data = tables()
    with psycopg.connect(os.environ["NEON_URL"]) as connection:
        print("written:", write(connection, data))
        size = connection.execute("select pg_size_pretty(pg_database_size(current_database()))").fetchone()[0]
        print("database size:", size)


if __name__ == "__main__":
    main()

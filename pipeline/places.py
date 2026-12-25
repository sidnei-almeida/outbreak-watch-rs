"""The 1,191 municipalities of the South Region: population, altitude, health region, neighbours, and the weekly climate of each one.

Usage: uv run python -m pipeline.places
"""

import csv
import io
import json
import zipfile
from collections import defaultdict

import numpy as np
import polars as pl

from pipeline.clean import CLEAN, week_of
from pipeline.sources import CLIMATE, FIRST_YEAR, RAW, STATES, TODAY

FOLDER = RAW / "places"
MUNICIPALITIES = 1191
EARTH = 6371
MISSING = -999


def regions() -> dict[int, tuple[int, str, str]]:
    with zipfile.ZipFile(FOLDER / "health-regions.csv.zip") as archive:
        text = archive.read(archive.namelist()[0]).decode("utf-8-sig", "replace")
    return {
        int(row["cod_municipio"]): (int(row["cod_regiao_de_saude"]), row["regiao_de_saude"].title(), row["macrorregiao_de_saude"].title())
        for row in csv.DictReader(io.StringIO(text), delimiter=";") if int(row["co_uf"]) in STATES
    }


def municipalities() -> pl.DataFrame:
    """Health records use the code without its last digit, so that is the key here too."""
    names = {row["id"]: row["nome"] for row in json.loads((FOLDER / "south-municipalities.json").read_text())}
    with (FOLDER / "towns.csv").open(encoding="utf-8-sig") as file:
        towns = {int(row["codigo_ibge"]): row for row in csv.DictReader(file) if int(row["codigo_uf"]) in STATES}
    altitude = json.loads((FOLDER / "south-elevations.json").read_text())
    census = {item["id"]: {int(s["localidade"]["id"]): s["serie"]["2022"] for s in item["resultados"][0]["series"]}
              for item in json.loads((FOLDER / "south-census.json").read_text())}
    region = regions()
    data = pl.DataFrame([
        {
            "id": code // 10, "ibge": code, "name": name, "state": code // 100_000,
            "region_id": region[code // 10][0], "region": region[code // 10][1], "macroregion": region[code // 10][2],
            "latitude": float(towns[code]["latitude"]), "longitude": float(towns[code]["longitude"]),
            "altitude": float(altitude[str(code)]), "area": float(census["6318"][code]),
        }
        for code, name in names.items()
    ]).sort("id")
    if data.height != MUNICIPALITIES:
        raise ValueError(f"{data.height} municipalities instead of {MUNICIPALITIES}")
    return data


def population() -> pl.DataFrame:
    """One value per year. The estimates made between two censuses drifted, so only the solid years count: the first
    one after the 2010 census, the 2022 census and those after it. The years in between follow a straight line."""
    series = json.loads((FOLDER / "south-population.json").read_text())[0]["resultados"][0]["series"]
    census = {s["localidade"]["id"]: int(s["serie"]["2022"])
              for s in json.loads((FOLDER / "south-census.json").read_text())[0]["resultados"][0]["series"]}
    years = np.arange(FIRST_YEAR, TODAY.year + 2)
    rows = []
    for item in series:
        code = item["localidade"]["id"]
        known = {int(year): int(value) for year, value in item["serie"].items() if value.isdigit()}
        # Five municipalities were only created in 2013.
        first = min(year for year in known if year >= 2011)
        solid = {first: known[first], 2022: census[code]} | {y: v for y, v in known.items() if y > 2022}
        values = np.interp(years, sorted(solid), [solid[y] for y in sorted(solid)])
        rows += [(int(code) // 10, int(year), round(value)) for year, value in zip(years, values, strict=True)]
    return pl.DataFrame(rows, schema=["municipality", "year", "population"], orient="row").with_columns(
        pl.col("municipality").cast(pl.Int32), pl.col("year").cast(pl.Int32))


def neighbours() -> pl.DataFrame:
    """Two municipalities are neighbours when their borders share at least two points of the same map."""
    owners = defaultdict(set)
    for feature in json.loads((FOLDER / "south-borders.geojson").read_text())["features"]:
        shape, code = feature["geometry"], int(feature["properties"]["codarea"]) // 10
        polygons = shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]
        for x, y in (point for polygon in polygons for ring in polygon for point in ring):
            owners[(round(x, 4), round(y, 4))].add(code)
    shared = defaultdict(int)
    for codes in owners.values():
        for a in codes:
            for b in codes - {a}:
                shared[(a, b)] += 1
    pairs = sorted(pair for pair, points in shared.items() if points >= 2)
    return pl.DataFrame(pairs, schema={"municipality": pl.Int32, "neighbour": pl.Int32}, orient="row")


def distances(data: pl.DataFrame) -> np.ndarray:
    """Kilometres between every two towns, in the order of `data`."""
    lat, lon = np.radians(data["latitude"].to_numpy()), np.radians(data["longitude"].to_numpy())
    half = np.sin((lat[:, None] - lat) / 2) ** 2 + np.cos(lat[:, None]) * np.cos(lat) * np.sin((lon[:, None] - lon) / 2) ** 2
    return 2 * EARTH * np.arcsin(np.sqrt(half))


def climate(data: pl.DataFrame) -> pl.DataFrame:
    """The weekly climate of each town, from the four nearest points of NASA's grid, closer ones weighing more."""
    weekly = None
    for variable in CLIMATE:
        # The header has as many lines as the file needs, so the table starts at its own first line.
        days = pl.concat([
            pl.read_csv(io.StringIO(path.read_text().split("-END HEADER-\n")[1]), schema_overrides={variable: pl.Float64})
            for path in sorted((RAW / "climate").glob(f"*-{variable}.csv"))
        ]).unique(["LAT", "LON", "YEAR", "DOY"]).filter(pl.col(variable) > MISSING + 1)
        days = days.with_columns(day=pl.date("YEAR", 1, 1) + pl.duration(days=pl.col("DOY") - 1))
        # A week with one or two missing days is still a fair average. With more, it is left out.
        weeks = days.group_by("LAT", "LON", week=week_of("day")).agg(pl.mean(variable), n=pl.len()).filter(pl.col("n") >= 5).drop("n")
        weekly = weeks if weekly is None else weekly.join(weeks, on=["LAT", "LON", "week"], how="inner")
    points = weekly.select("LAT", "LON").unique().sort("LAT", "LON")
    grid = points.to_numpy()
    near = []
    for code, lat, lon in data.select("id", "latitude", "longitude").iter_rows():
        away = np.hypot(grid[:, 0] - lat, (grid[:, 1] - lon) * np.cos(np.radians(lat)))
        best = np.argsort(away)[:4]
        weight = 1 / (away[best] + 0.05) ** 2
        near += [(code, *grid[i], w) for i, w in zip(best, weight / weight.sum(), strict=True)]
    weights = pl.DataFrame(near, schema=["municipality", "LAT", "LON", "weight"], orient="row")
    return (
        weights.join(weekly, on=["LAT", "LON"])
        .group_by("municipality", "week")
        .agg((pl.col(variable) * pl.col("weight")).sum() / pl.col("weight").sum() for variable in CLIMATE)
        .select(pl.col("municipality").cast(pl.Int32), "week", temperature="T2M", minimum="T2M_MIN", humidity="RH2M",
                rain=pl.col("PRECTOTCORR") * 7)
        .sort("municipality", "week")
    )


def ocean() -> pl.DataFrame:
    """The Oceanic Niño Index. Each value covers three months and comes out early in the month after them."""
    seasons = ["DJF", "JFM", "FMA", "MAM", "AMJ", "MJJ", "JJA", "JAS", "ASO", "SON", "OND", "NDJ"]
    rows = [line.split() for line in (RAW / "climate/oni.txt").read_text().splitlines()[1:] if line.strip()]
    # The season's year is the one of its middle month, so its last month is one after the season's own number.
    return pl.DataFrame(
        [(int(year) * 12 + seasons.index(season) + 1, float(anomaly)) for season, year, _, anomaly in rows],
        schema={"last_month": pl.Int32, "oni": pl.Float64}, orient="row",
    ).select(
        # Safe from the tenth day of the next month on.
        known_on=pl.date((pl.col("last_month") + 1) // 12, (pl.col("last_month") + 1) % 12 + 1, 10), oni="oni",
    ).sort("known_on")


def main() -> None:
    CLEAN.mkdir(parents=True, exist_ok=True)
    data = municipalities()
    tables = {"municipalities": data, "population": population(), "neighbours": neighbours(), "climate": climate(data), "ocean": ocean()}
    for name, table in tables.items():
        table.write_parquet(CLEAN / f"{name}.parquet")
        print(f"{name}: {table.height} rows")


if __name__ == "__main__":
    main()

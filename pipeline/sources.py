"""Downloads the raw public files, in parallel, keeping what has not changed.

Usage: uv run python -m pipeline.sources [dengue] [alerts] [respiratory] [mpox] [climate] [places]
       Without names, it downloads everything.
"""

import csv
import json
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from email.utils import parsedate_to_datetime
from itertools import product
from pathlib import Path

RAW = Path("data/raw")
BUCKET = "https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br"
PORTAL = "https://dadosabertos.saude.gov.br/dataset"
IBGE = "https://servicodados.ibge.gov.br/api"
ALERTS = "https://info.dengue.mat.br/api/alertcity"
POWER = "https://power.larc.nasa.gov/api/temporal/daily/regional"
TODAY = date.today()
# The forecast is for Rio Grande do Sul. Santa Catarina and Paraná are there to learn from: they had more and earlier
# epidemics, and dengue often enters the state through their border.
STATE = 43
STATES = (43, 42, 41)
FIRST_YEAR = 2010
# The three states with a margin, in two boxes because NASA answers at most ten degrees at a time.
BOXES = {
    "": {"latitude-min": -34, "latitude-max": -26.5, "longitude-min": -58, "longitude-max": -49},
    "north-": {"latitude-min": -29.5, "latitude-max": -22, "longitude-min": -55, "longitude-max": -47.5},
}
CLIMATE = ("T2M", "T2M_MIN", "RH2M", "PRECTOTCORR")
# Health portals turn away clients that do not look like a browser.
HEADERS = {"User-Agent": "Mozilla/5.0"}


def fetch(url: str, headers: dict | None = None, method: str = "GET", tries: int = 4):
    for attempt in range(1, tries + 1):
        try:
            request = urllib.request.Request(url, headers=HEADERS | (headers or {}), method=method)
            return urllib.request.urlopen(request, timeout=180)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            # A wrong address does not get better with time.
            refused = isinstance(error, urllib.error.HTTPError) and error.code in (400, 403, 404, 422)
            if refused or attempt == tries:
                raise
            time.sleep(5 * attempt)


def download(url: str, path: Path) -> str:
    """Skips a file whose size and date match the server's. Never leaves half a file behind."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        with fetch(url, method="HEAD") as head:
            size, changed = head.headers.get("Content-Length"), head.headers.get("Last-Modified")
        same_size = size is None or int(size) == path.stat().st_size
        local = datetime.fromtimestamp(path.stat().st_mtime, UTC)
        if same_size and changed and parsedate_to_datetime(changed) <= local:
            return f"kept        {path.name}"
    part = path.with_name(path.name + ".part")
    with fetch(url) as response, part.open("wb") as file:
        expected = response.headers.get("Content-Length")
        while block := response.read(1 << 20):
            file.write(block)
    if expected and part.stat().st_size != int(expected):
        raise OSError(f"{path.name}: got {part.stat().st_size} of {expected} bytes")
    part.replace(path)
    return f"downloaded  {path.name}"


def once(url: str, path: Path) -> str:
    """For answers that never change once they exist."""
    if path.exists():
        return f"kept        {path.name}"
    return download(url, path)


def dengue() -> list[tuple]:
    return [
        (download, f"{BUCKET}/SINAN/Dengue/csv/DENGBR{year % 100:02d}.csv.zip", RAW / f"dengue/{year}.csv.zip")
        for year in range(FIRST_YEAR, TODAY.year + 1)
    ]


def alerts() -> list[tuple]:
    """InfoDengue's weekly count for each municipality. It hears of cases weeks before the federal file does.

    Settled years are asked for once. The last two change as late records arrive."""
    split = TODAY.year - 2
    codes = [item["id"] for item in json.loads((RAW / "places/south-municipalities.json").read_text())]
    jobs = []
    for code in codes:
        for name, first, last in (("settled", FIRST_YEAR, split), ("recent", split + 1, TODAY.year)):
            url = f"{ALERTS}?geocode={code}&disease=dengue&format=csv&ew_start=1&ew_end=53&ey_start={first}&ey_end={last}"
            path = RAW / f"alerts/{name}-{last}/{code}.csv"
            if name == "recent" and path.exists() and time.time() - path.stat().st_mtime > 12 * 3600:
                path.unlink()
            jobs.append((once, url, path))
    return jobs


def respiratory() -> list[tuple]:
    """The file names carry their date, so the current ones are read from the portal's page."""
    with fetch(f"{PORTAL}/srag-2019-a-2026") as response:
        page = response.read().decode("utf-8", "ignore")
    found = sorted(set(re.findall(r"https://[^\"\\ ]+?/SRAG/(\d{4})/(INFLUD\d\d-\d\d-\d\d-\d{4})\.parquet", page)))
    if not found:
        raise ValueError("the portal's page no longer lists the respiratory files")
    return [(download, f"{BUCKET}/SRAG/{year}/{name}.parquet", RAW / f"respiratory/{year}.parquet") for year, name in found]


def mpox() -> list[tuple]:
    return [
        (download, f"{BUCKET}/mpox/csv/MPX_{year}_OPENDATASUS.csv.zip", RAW / f"mpox/{year}.csv.zip")
        for year in range(2022, TODAY.year + 1)
    ]


def climate() -> list[tuple]:
    """One file per year and variable. The current year comes whole each time: NASA fills the last days late."""
    jobs = []
    for (prefix, limits), year, variable in product(BOXES.items(), range(FIRST_YEAR - 1, TODAY.year + 1), CLIMATE):
            box = "&".join(f"{key}={value}" for key, value in limits.items())
            end = min(date(year, 12, 31), TODAY)
            url = f"{POWER}?parameters={variable}&community=AG&{box}&start={year}0101&end={end:%Y%m%d}&format=CSV"
            path = RAW / f"climate/{prefix}{year}-{variable}.csv"
            settled = (TODAY - end).days > 90
            if not settled:
                path.unlink(missing_ok=True)
            jobs.append((once, url, path))
    return jobs


def elevations(url: str, path: Path) -> str:
    """The altitude of each town, a hundred at a time."""
    if path.exists():
        return f"kept        {path.name}"
    with (RAW / "places/towns.csv").open(encoding="utf-8-sig") as file:
        towns = [row for row in csv.DictReader(file) if int(row["codigo_uf"]) in STATES]
    found = {}
    for start in range(0, len(towns), 100):
        part = towns[start:start + 100]
        points = [",".join(row[axis] for row in part) for axis in ("latitude", "longitude")]
        with fetch(f"{url}?latitude={points[0]}&longitude={points[1]}") as response:
            found |= dict(zip((row["codigo_ibge"] for row in part), json.load(response)["elevation"], strict=True))
    path.write_text(json.dumps(found))
    return f"downloaded  {path.name}"


def places() -> list[tuple]:
    folder = RAW / "places"
    states = ",".join(map(str, STATES))
    shapes = "formato=application/vnd.geo%2Bjson&intrarregiao=municipio&qualidade"
    return [
        (once, f"{IBGE}/v1/localidades/estados/{states.replace(',', '%7C')}/municipios", folder / "south-municipalities.json"),
        # 4 is Brazil's South Region, which is these three states.
        (once, f"{IBGE}/v3/malhas/regioes/4?{shapes}=maxima", folder / "south-borders.geojson"),
        (once, f"{IBGE}/v3/malhas/estados/{STATE}?{shapes}=minima", folder / "borders-light.geojson"),
        (once, f"{IBGE}/v3/agregados/6579/periodos/all/variaveis/9324?localidades=N6[N3[{states}]]", folder / "south-population.json"),
        (once, f"{IBGE}/v3/agregados/4714/periodos/2022/variaveis/93|6318|614?localidades=N6[N3[{states}]]", folder / "south-census.json"),
        (once, f"{BUCKET}/dbgeral/macroregiao_de_saude_csv.zip", folder / "health-regions.csv.zip"),
        # The coordinates of each town, not of the middle of its territory.
        (once, "https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv", folder / "towns.csv"),
        (download, "https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt", RAW / "climate/oni.txt"),
    ]


GROUPS = {"dengue": dengue, "alerts": alerts, "respiratory": respiratory, "mpox": mpox, "climate": climate, "places": places}


def run(job: tuple) -> str:
    action, url, path = job
    return action(url, path)


def main(names: list[str]) -> None:
    if unknown := set(names) - set(GROUPS):
        raise SystemExit(f"unknown source: {', '.join(unknown)}")
    jobs = [job for name in names or GROUPS for job in GROUPS[name]()]
    # NASA asks for few requests at a time, so four is the limit for everything.
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(run, jobs))
    if not names or "places" in names:
        # It needs the list of towns, so it comes after the others.
        results.append(elevations("https://api.open-meteo.com/v1/elevation", RAW / "places/south-elevations.json"))
    kept = sum(result.startswith("kept") for result in results)
    print(json.dumps({"files": len(results), "kept": kept, "downloaded": len(results) - kept}))


if __name__ == "__main__":
    main(sys.argv[1:])

"""Downloads the raw public files, in parallel, keeping what has not changed.

Usage: uv run python -m pipeline.sources [dengue] [chikungunya] [zika] [alerts] [respiratory] [mpox] [climate] [places]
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
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from pathlib import Path

RAW = Path("data/raw")
BUCKET = "https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br"
# Severe respiratory cases from before 2019, in an older form.
OLDER = "https://d26692udehoye.cloudfront.net/SRAG"
KNOWN_FILES = Path(__file__).with_name("respiratory-files.json")
PORTAL = "https://dadosabertos.saude.gov.br/dataset"
IBGE = "https://servicodados.ibge.gov.br/api"
ALERTS = "https://info.dengue.mat.br/api/alertcity"
POWER = "https://power.larc.nasa.gov/api/temporal/daily/regional"
TODAY = date.today()
STATE = 43
FIRST_YEAR = 2010
# The first year of each disease in the federal files. The older ones only teach the models: the dashboard starts later.
FIRST_FILES = {"chikungunya": 2014, "zika": 2015, "mpox": 2022, "respiratory": 2012}
# Until this month, nobody expects the Ministry to have created the new year's files. Later than that, the run says so.
NEW_YEAR_GRACE = 3
# The state's bounding box, with a margin for the climate grid.
BOX = {"latitude-min": -34, "latitude-max": -26.5, "longitude-min": -58, "longitude-max": -49}
CLIMATE = ("T2M", "T2M_MIN", "RH2M", "PRECTOTCORR")
# Health portals turn away clients that do not look like a browser.
HEADERS = {"User-Agent": "Mozilla/5.0"}
# Seconds before asking again, longer each time.
WAIT = 5
# An answer that still changes is good for this long.
FRESH_HOURS = 12


def patiently(action, tries: int = 4):
    """Public servers drop connections, at the start or in the middle of a file, so everything is asked for again."""
    for attempt in range(1, tries + 1):
        try:
            return action()
        except (OSError, HTTPException) as error:
            # A wrong address does not get better with time.
            refused = isinstance(error, urllib.error.HTTPError) and error.code in (400, 403, 404, 422)
            if refused or attempt == tries:
                raise
            time.sleep(WAIT * attempt)


def fetch(url: str, headers: dict | None = None, method: str = "GET", tries: int = 4):
    request = urllib.request.Request(url, headers=HEADERS | (headers or {}), method=method)
    return patiently(lambda: urllib.request.urlopen(request, timeout=180), tries)


def download(url: str, path: Path) -> str:
    """Skips a file whose size and date match the server's. Never leaves half a file behind."""
    if path.exists():
        with fetch(url, method="HEAD") as head:
            size, changed = head.headers.get("Content-Length"), head.headers.get("Last-Modified")
        same_size = size is None or int(size) == path.stat().st_size
        local = datetime.fromtimestamp(path.stat().st_mtime, UTC)
        if same_size and changed and parsedate_to_datetime(changed) <= local:
            return f"kept        {path.name}"
    return replace(url, path)


def replace(url: str, path: Path) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")

    def transfer() -> None:
        with fetch(url, tries=1) as response, part.open("wb") as file:
            expected = response.headers.get("Content-Length")
            while block := response.read(1 << 20):
                file.write(block)
        if expected and part.stat().st_size != int(expected):
            raise OSError(f"{path.name}: got {part.stat().st_size} of {expected} bytes")

    patiently(transfer)
    part.replace(path)
    return f"downloaded  {path.name}"


def once(url: str, path: Path) -> str:
    """For answers that never change once they exist."""
    if path.exists():
        return f"kept        {path.name}"
    return download(url, path)


def again(url: str, path: Path) -> str:
    """For answers that still change. The old copy stays until the new one is whole."""
    if path.exists() and time.time() - path.stat().st_mtime < FRESH_HOURS * 3600:
        return f"kept        {path.name}"
    return replace(url, path)


def exists(url: str) -> bool:
    try:
        with fetch(url, method="HEAD"):
            return True
    except urllib.error.HTTPError as error:
        if error.code in (403, 404):
            return False
        raise


def yearly(folder: str, first: int, address) -> list[tuple]:
    """One file per year. A new year's file only appears some weeks into the year, and one late disease must not stop the others."""
    years = list(range(first, TODAY.year + 1))
    if not exists(address(TODAY.year)):
        years.pop()
        if TODAY.month > NEW_YEAR_GRACE:
            print(f"::warning::{folder}: there is still no file for {TODAY.year}")
    return [(download, address(year), RAW / f"{folder}/{year}.csv.zip") for year in years]


def dengue() -> list[tuple]:
    return yearly("dengue", FIRST_YEAR, lambda year: f"{BUCKET}/SINAN/Dengue/csv/DENGBR{year % 100:02d}.csv.zip")


def chikungunya() -> list[tuple]:
    return yearly("chikungunya", FIRST_FILES["chikungunya"], lambda year: f"{BUCKET}/SINAN/Chikungunya/csv/CHIKBR{year % 100:02d}.csv.zip")


def zika() -> list[tuple]:
    return yearly("zika", FIRST_FILES["zika"], lambda year: f"{BUCKET}/SINAN/Zikavirus/csv/ZIKABR{year % 100:02d}.csv.zip")


def alert_folders() -> tuple[Path, Path]:
    """Settled years are asked for once. The last two change as late records arrive."""
    return RAW / f"alerts/settled-{TODAY.year - 2}", RAW / f"alerts/recent-{TODAY.year}"


def alerts() -> list[tuple]:
    """InfoDengue's weekly count for each municipality. It hears of cases weeks before the federal file does."""
    (settled, recent), split = alert_folders(), TODAY.year - 2
    codes = [item["id"] for item in json.loads((RAW / "places/municipalities.json").read_text())]
    jobs = []
    for code in codes:
        for folder, first, last in ((settled, FIRST_YEAR, split), (recent, split + 1, TODAY.year)):
            url = f"{ALERTS}?geocode={code}&disease=dengue&format=csv&ew_start=1&ew_end=53&ey_start={first}&ey_end={last}"
            jobs.append((again if folder == recent else once, url, folder / f"{code}.csv"))
    return jobs


def respiratory_files() -> dict[str, str]:
    """The name of each year's file, which carries the date it was made.

    The Ministry's portal lists them, but does not answer GitHub's machines. The files themselves are on public
    storage that does, so there the search starts from the last names seen and looks for newer dates."""
    known = json.loads(KNOWN_FILES.read_text())
    try:
        with fetch(f"{PORTAL}/srag-2019-a-2026", tries=1) as response:
            page = response.read().decode("utf-8", "ignore")
        listed = dict(re.findall(r"/SRAG/(\d{4})/(INFLUD\d\d-\d\d-\d\d-\d{4})\.parquet", page))
    except (urllib.error.URLError, TimeoutError, ConnectionError):
        listed = {}
    if listed:
        if listed != known:
            KNOWN_FILES.write_text(json.dumps(dict(sorted(listed.items())), indent=1) + "\n")
        return listed
    # Only the last two years still change. A new year has no known name yet.
    for year in (TODAY.year - 1, TODAY.year):
        last = known.get(str(year))
        since = datetime.strptime(last[-10:], "%d-%m-%Y").date() if last else date(year, 1, 1)
        names = [f"INFLUD{year % 100}-{TODAY - timedelta(days=back):%d-%m-%Y}" for back in range((TODAY - since).days)]
        with ThreadPoolExecutor(4) as pool:
            found = pool.map(exists, [f"{BUCKET}/SRAG/{year}/{name}.parquet" for name in names])
            known |= {str(year): name for name, there in list(zip(names, found, strict=True))[::-1] if there}
    return known


def respiratory() -> list[tuple]:
    older = [(once, f"{OLDER}/{'2009-2012' if year < 2013 else '2013-2018'}/INFLUD{year % 100}.csv", RAW / f"respiratory/{year}.csv")
             for year in range(FIRST_FILES["respiratory"], 2019)]
    return older + [
        (download, f"{BUCKET}/SRAG/{year}/{name}.parquet", RAW / f"respiratory/{year}.parquet")
        for year, name in sorted(respiratory_files().items())
    ]


def mpox() -> list[tuple]:
    return yearly("mpox", FIRST_FILES["mpox"], lambda year: f"{BUCKET}/mpox/csv/MPX_{year}_OPENDATASUS.csv.zip")


def climate() -> list[tuple]:
    """One file per year and variable. The current year comes whole each time: NASA fills the last days late."""
    box = "&".join(f"{key}={value}" for key, value in BOX.items())
    jobs = []
    for year in range(FIRST_YEAR - 1, TODAY.year + 1):
        end = min(date(year, 12, 31), TODAY)
        for variable in CLIMATE:
            url = f"{POWER}?parameters={variable}&community=AG&{box}&start={year}0101&end={end:%Y%m%d}&format=CSV"
            jobs.append((once if (TODAY - end).days > 90 else again, url, RAW / f"climate/{year}-{variable}.csv"))
    return jobs


def elevations(url: str, path: Path) -> str:
    """The altitude of each town, a hundred at a time."""
    if path.exists():
        return f"kept        {path.name}"
    with (RAW / "places/towns.csv").open(encoding="utf-8-sig") as file:
        towns = [row for row in csv.DictReader(file) if row["codigo_uf"] == str(STATE)]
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
    return [
        (once, f"{IBGE}/v1/localidades/estados/{STATE}/municipios", folder / "municipalities.json"),
        (once, f"{IBGE}/v3/malhas/estados/{STATE}?formato=application/vnd.geo%2Bjson&qualidade=maxima&intrarregiao=municipio",
         folder / "borders.geojson"),
        (once, f"{IBGE}/v3/malhas/estados/{STATE}?formato=application/vnd.geo%2Bjson&qualidade=intermediaria&intrarregiao=municipio",
         folder / "borders-mid.geojson"),
        (once, f"{IBGE}/v3/agregados/6579/periodos/all/variaveis/9324?localidades=N6[N3[{STATE}]]", folder / "population.json"),
        (once, f"{IBGE}/v3/agregados/4714/periodos/2022/variaveis/93|6318|614?localidades=N6[N3[{STATE}]]", folder / "census.json"),
        (once, f"{BUCKET}/dbgeral/macroregiao_de_saude_csv.zip", folder / "health-regions.csv.zip"),
        # The coordinates of each town, not of the middle of its territory.
        (once, "https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv", folder / "towns.csv"),
        (download, "https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt", RAW / "climate/oni.txt"),
    ]


GROUPS = {"dengue": dengue, "chikungunya": chikungunya, "zika": zika, "alerts": alerts, "respiratory": respiratory, "mpox": mpox, "climate": climate, "places": places}


def run(job: tuple) -> str:
    action, url, path = job
    return action(url, path)


def main(names: list[str]) -> None:
    if unknown := set(names) - set(GROUPS):
        raise SystemExit(f"unknown source: {', '.join(unknown)}")
    # The list of towns comes first, because the other groups are asked for town by town.
    names = sorted(names or GROUPS, key=lambda name: name != "places")
    results = []
    for group in (names[:1], names[1:]) if names[0] == "places" else (names,):
        jobs = [job for name in group for job in GROUPS[name]()]
        # NASA asks for few requests at a time, so four is the limit for everything.
        with ThreadPoolExecutor(4) as pool:
            results += pool.map(run, jobs)
    if "places" in names:
        results.append(elevations("https://api.open-meteo.com/v1/elevation", RAW / "places/elevations.json"))
    kept = sum(result.startswith("kept") for result in results)
    print(json.dumps({"files": len(results), "kept": kept, "downloaded": len(results) - kept}))


if __name__ == "__main__":
    main(sys.argv[1:])

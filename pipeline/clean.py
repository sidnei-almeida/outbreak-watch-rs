"""Raw files -> tidy Parquet for Rio Grande do Sul.

Each case keeps two dates: when the symptoms began and when the record was typed into the system.
With both, `pipeline.forecast` can see the past as it looked at the time, before late records arrived.
The rest of the country is only counted, by town and week, for the models that learn from it.
Weeks are epidemiological: from Sunday to Saturday, named by their Sunday.

Usage: uv run python -m pipeline.clean [dengue] [chikungunya] [zika] [respiratory] [mpox]
"""

import shutil
import sys
import tempfile
import zipfile
from datetime import date
from functools import partial
from pathlib import Path

import polars as pl

from pipeline.sources import RAW, STATE, TODAY

CLEAN = Path("data/clean")
STATE_CODE = str(STATE)
# Days between the first symptom and the notification. Longer waits are mistakes in the year.
MAX_WAIT = 180
DENGUE_CLASS = {"10": "confirmed", "11": "confirmed", "12": "confirmed", "5": "discarded", "8": "inconclusive",
                # Until 2013, the classes were dengue, dengue with complications and two kinds of haemorrhagic fever.
                "1": "confirmed", "2": "confirmed", "3": "confirmed", "4": "confirmed"}
# The dashboard starts here. Older years are only counted, to teach the models.
SHOWN_SINCE = {"chikungunya": 2019, "zika": 2019, "respiratory": 2019}
# Dengue teaches the models of the diseases that share its mosquito, which begin in 2014.
COUNTED_SINCE = {"dengue": 2014}
VIRUS = {"1": "influenza", "2": "other virus", "3": "other agent", "4": "unspecified", "5": "covid"}


def week_of(column: str) -> pl.Expr:
    day = pl.col(column)
    return day - pl.duration(days=day.dt.weekday() % 7)


def as_date(column: str) -> pl.Expr:
    text = pl.col(column).cast(pl.String).str.slice(0, 10)
    return pl.coalesce(text.str.to_date(form, strict=False) for form in ("%Y-%m-%d", "%Y%m%d", "%d/%m/%Y"))


def code(column: str) -> pl.Expr:
    """'5', '5.0' and Decimal 5 are the same answer."""
    return pl.col(column).cast(pl.String).str.strip_chars().str.replace(r"\.0+$", "").replace("", None)


def valid_dates(data: pl.LazyFrame) -> pl.LazyFrame:
    """A first symptom in 1939 or after the notification is a typing mistake: the notification's date replaces it."""
    wait = (pl.col("notified") - pl.col("onset")).dt.total_days()
    return (
        data.with_columns(onset=pl.when(wait.is_between(0, MAX_WAIT)).then("onset").otherwise("notified"))
        .filter(pl.col("onset").is_not_null())
        .with_columns(entered=pl.when(pl.col("entered") >= pl.col("notified")).then("entered"))
    )


def fresh(source: Path, target: Path) -> bool:
    newest = max(source.stat().st_mtime, Path(__file__).stat().st_mtime)
    return target.exists() and target.stat().st_mtime > newest


def unzip(source: Path, folder: str) -> Path:
    """To disk, because a year of the whole country can take 2 GB."""
    with zipfile.ZipFile(source) as archive:
        name = next(n for n in archive.namelist() if n.lower().endswith(".csv"))
        target = Path(folder) / "data.csv"
        with archive.open(name) as packed, target.open("wb") as file:
            shutil.copyfileobj(packed, file, 1 << 22)
    return target


def scan(path: Path) -> pl.LazyFrame:
    with path.open("rb") as file:
        header = file.readline().decode("latin-1")
    separator = ";" if header.count(";") > header.count(",") else ","
    data = pl.scan_csv(path, separator=separator, infer_schema=False, encoding="utf8-lossy", truncate_ragged_lines=True)
    return data.rename(str.upper)


def save(cases: pl.LazyFrame, target: Path) -> None:
    """All or nothing: half a file would look finished to the next run."""
    part = target.with_name(target.name + ".part")
    cases.collect(engine="streaming").write_parquet(part)
    part.replace(target)


def note_newest(data: pl.LazyFrame, target: Path) -> None:
    """The last day that a file covers, from the whole country, because the state alone can go weeks without a case.

    The two newest notifications are passed over, in case their dates are mistyped."""
    days = data.select(day=as_date("DT_NOTIFIC")).filter(pl.col("day") <= TODAY).select(pl.col("day").top_k(3).min())
    if day := days.collect(engine="streaming").item():
        target.with_suffix(".newest").write_text(str(day))


def newest(name: str) -> date:
    return max(date.fromisoformat(path.read_text()) for path in (CLEAN / name).glob("*.newest"))


def dengue_year(source: Path, target: Path) -> None:
    with tempfile.TemporaryDirectory(dir=CLEAN) as folder:
        data = scan(unzip(source, folder))
        # The date of typing only exists in the newest years.
        entered = as_date("DT_DIGITA") if "DT_DIGITA" in data.collect_schema() else pl.lit(None, pl.Date)
        cases = data.filter(code("ID_MN_RESI").str.starts_with(STATE_CODE)).select(
            municipality=code("ID_MN_RESI").str.slice(0, 6).cast(pl.Int32),
            onset=as_date("DT_SIN_PRI"), notified=as_date("DT_NOTIFIC"), entered=entered,
            result=code("CLASSI_FIN").replace_strict(DENGUE_CLASS, default="open"),
            by_laboratory=code("CRITERIO") == "1",
            serotype=code("SOROTIPO").cast(pl.Int8, strict=False),
            died=code("EVOLUCAO") == "2",
        )
        save(valid_dates(cases), target)


def counted_year(discarded: str, source: Path, target: Path) -> None:
    """Chikungunya and zika. Like the Ministry, a probable case is any that was not discarded."""
    with tempfile.TemporaryDirectory(dir=CLEAN) as folder:
        data = scan(unzip(source, folder))
        note_newest(data, target)
        save(probable(data, discarded), target)


def probable(data: pl.LazyFrame, discarded: str) -> pl.LazyFrame:
    here = code("ID_MN_RESI").str.starts_with(STATE_CODE)
    return valid_dates(data.filter(here & (code("CLASSI_FIN").fill_null("") != discarded)).select(
        municipality=code("ID_MN_RESI").str.slice(0, 6).cast(pl.Int32),
        onset=as_date("DT_SIN_PRI"), notified=as_date("DT_NOTIFIC"), died=code("EVOLUCAO") == "2",
        entered=as_date("DT_DIGITA") if "DT_DIGITA" in data.collect_schema() else pl.lit(None, pl.Date),
    ))


def respiratory_year(source: Path, target: Path) -> None:
    data = pl.scan_parquet(source)
    rsv = pl.any_horizontal(code("PCR_VSR") == "1", code("AN_VSR") == "1").fill_null(False)
    virus = code("CLASSI_FIN").replace_strict(VIRUS, default="open")
    cases = data.filter(code("CO_MUN_RES").str.starts_with(STATE_CODE)).select(
        municipality=code("CO_MUN_RES").str.slice(0, 6).cast(pl.Int32),
        # A record only says which virus it was after the laboratory answers.
        onset=as_date("DT_SIN_PRI"), notified=as_date("DT_NOTIFIC"), entered=pl.max_horizontal(as_date("DT_DIGITA"), as_date("DT_PCR")),
        virus=pl.when((virus == "other virus") & rsv).then(pl.lit("rsv")).otherwise(virus),
        age=pl.when(code("TP_IDADE") == "3").then(pl.col("NU_IDADE_N").cast(pl.Int16, strict=False)).otherwise(0),
        intensive_care=code("UTI") == "1", died=code("EVOLUCAO") == "2",
    )
    note_newest(data, target)
    save(valid_dates(cases), target)


def mpox_year(source: Path, target: Path) -> None:
    with tempfile.TemporaryDirectory(dir=CLEAN) as folder:
        data = scan(unzip(source, folder))
        cases = data.filter(code("ID_MN_RESI").str.starts_with(STATE_CODE)).select(
            municipality=code("ID_MN_RESI").str.slice(0, 6).cast(pl.Int32),
            onset=as_date("DT_SIN_PRI"), notified=as_date("DT_NOTIFIC"), entered=pl.lit(None, pl.Date),
            result=pl.col("CLASSI_FIN").str.strip_chars(), died=code("EVOLUCAO") == "1",
        )
        note_newest(data, target)
        save(valid_dates(cases), target)


def sinan(data: pl.LazyFrame, keep: pl.Expr) -> pl.LazyFrame:
    """Notified cases of the whole country."""
    return data.filter(keep).select(
        municipality=code("ID_MN_RESI").str.slice(0, 6).cast(pl.Int32, strict=False), onset=as_date("DT_SIN_PRI"), notified=as_date("DT_NOTIFIC"),
        entered=as_date("DT_DIGITA") if "DT_DIGITA" in data.collect_schema() else pl.lit(None, pl.Date))


def age_group(unit: pl.Expr, age: pl.Expr, months: str, years: str) -> pl.Expr:
    baby = (unit < months) | ((unit == months) & (age < 6))
    child = (unit == months) | ((unit == years) & (age < 5))
    return pl.when(baby.fill_null(False)).then(pl.lit("baby")).when(child.fill_null(False)).then(pl.lit("child")).otherwise(pl.lit("older"))


def breathing(source: Path) -> pl.LazyFrame:
    """Severe respiratory cases of the whole country: the virus on record, those the laboratory found, and the age."""
    if source.suffix == ".parquet":
        data = pl.scan_parquet(source)
        found = {"covid": pl.any_horizontal(code("PCR_SARS2") == "1", code("AN_SARS2") == "1"),
                 "influenza": pl.any_horizontal(code("POS_PCRFLU") == "1", code("POS_AN_FLU") == "1"),
                 "rsv": pl.any_horizontal(code("PCR_VSR") == "1", code("AN_VSR") == "1")}
        tested = pl.any_horizontal(code("PCR_RESUL").is_in(["1", "2"]), code("RES_AN").is_in(["1", "2"]))
        entered, home = pl.max_horizontal(as_date("DT_DIGITA"), as_date("DT_PCR")), "CO_MUN_RES"
        age = age_group(code("TP_IDADE"), pl.col("NU_IDADE_N").cast(pl.Int16, strict=False), "2", "3")
    else:
        # Before 2019, the first digit of the age was its unit: 1 hours, 2 days, 3 months, 4 years.
        data = scan(source)
        found = {"covid": pl.lit(False), "rsv": code("RES_VSR") == "1",
                 "influenza": pl.any_horizontal(code("RES_FLUA") == "1", code("RES_FLUB") == "1", code("PCR_ETIOL").is_in(["1", "2", "3", "4"]))}
        tested = pl.any_horizontal(code("RES_VSR").is_in(["1", "2"]), code("RES_FLUA").is_in(["1", "2"]), code("PCR_RES").is_in(["1", "2", "3"]))
        entered, home = as_date("DT_DIGITA"), "ID_MN_RESI"
        age = age_group(code("NU_IDADE_N").str.slice(0, 1), code("NU_IDADE_N").str.slice(1).cast(pl.Int16, strict=False), "3", "4")
    found = {virus: answer.fill_null(False) for virus, answer in found.items()}
    virus = code("CLASSI_FIN").replace_strict(VIRUS, default="open")
    unnamed = virus == "other virus" if source.suffix == ".parquet" else virus != "influenza"
    return data.select(
        municipality=code(home).str.slice(0, 6).cast(pl.Int32, strict=False), onset=as_date("DT_SIN_PRI"), notified=as_date("DT_NOTIFIC"), entered=entered,
        virus=pl.when(unnamed & found["rsv"]).then(pl.lit("rsv")).otherwise(virus), age=age, tested=tested.fill_null(False), **found)


def tally(cases: pl.LazyFrame, target: Path) -> None:
    """Cases by town and week, and how many weeks later the file could know of them."""
    known = valid_dates(cases).with_columns(week=week_of("onset"), known=pl.coalesce("entered", "notified"))
    delay = ((week_of("known") - pl.col("week")).dt.total_days() // 7).clip(0).cast(pl.Int16)
    also = [name for name in ("virus", "covid", "influenza", "rsv", "age", "tested") if name in cases.collect_schema()]
    save(known.group_by("municipality", "week", *also, delay=delay).agg(cases=pl.len()), target)


def country(name: str, source: Path, target: Path) -> None:
    if name == "respiratory":
        return tally(breathing(source), target)
    with tempfile.TemporaryDirectory(dir=CLEAN) as folder:
        discarded = {"dengue": "5", "chikungunya": "5", "zika": "2"}.get(name)
        keep = code("CLASSI_FIN") == "1" if name == "mpox" else code("CLASSI_FIN").fill_null("") != discarded
        tally(sinan(scan(unzip(source, folder)), keep), target)


STEPS = {"dengue": (dengue_year, "csv.zip"), "chikungunya": (partial(counted_year, "5"), "csv.zip"), "zika": (partial(counted_year, "2"), "csv.zip"),
         "respiratory": (respiratory_year, "parquet"), "mpox": (mpox_year, "csv.zip")}


def clean(name: str) -> None:
    step, extension = STEPS[name]
    folder, whole = CLEAN / name, CLEAN / "country" / name
    for made in (folder, whole):
        made.mkdir(parents=True, exist_ok=True)
    for source in sorted([*(RAW / name).glob(f"*.{extension}"), *(RAW / name).glob("*.csv")]):
        year = source.name.split(".")[0]
        if int(year) >= COUNTED_SINCE.get(name, 0) and not fresh(source, target := whole / f"{year}.parquet"):
            country(name, source, target)
        if int(year) < SHOWN_SINCE.get(name, 0):
            continue
        if not fresh(source, target := folder / f"{year}.parquet"):
            step(source, target)
        print(f"{name} {year}: {pl.scan_parquet(target).select(pl.len()).collect().item()} cases", flush=True)


def main(names: list[str]) -> None:
    if unknown := set(names) - set(STEPS):
        raise SystemExit(f"unknown source: {', '.join(unknown)}")
    for name in names or STEPS:
        clean(name)


if __name__ == "__main__":
    main(sys.argv[1:])

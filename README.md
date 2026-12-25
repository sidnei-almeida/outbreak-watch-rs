# Outbreak Watch RS

Where the next dengue outbreaks may appear in Rio Grande do Sul, Brazil: the chance for each of its 497 municipalities and 30 health regions over the next four weeks, from open public health data. RSV has a smaller forecast by region. Covid, mpox, influenza, chikungunya and zika are counted beside them.

This is an independent study, not an official health alert.

![Every disease in the state](docs/overview.png)

![The dengue forecast](docs/dashboard.png)

## What counts as a case

| Disease | Cases | Source | Delay |
|---|---|---|---|
| Dengue | Notified | InfoDengue | About a week |
| Chikungunya, zika | Probable: all that were not discarded | Ministry of Health | Three weeks |
| Covid, influenza, RSV | Severe, mostly in hospital | Ministry of Health | Three weeks |
| Mpox | Confirmed by a laboratory | Ministry of Health | Three weeks |

Mpox is shown by macroregion and year, and by week only for the whole state. With so few cases, anything finer could point to a person.

## What counts as an outbreak

At least 100 probable cases per 100,000 people in four weeks, and at least five cases. The first number is where the Ministry of Health starts calling an incidence medium.

## How well it works

Each season, October to September, was predicted by a model trained only on the seasons before it, with the newest weeks as incomplete as they were at the time. Average precision, from 0 to 1:

| | Simple rule: current cases | Model |
|---|---|---|
| Municipalities, all outbreaks | 0.61 | 0.75 |
| Municipalities, only new outbreaks | 0.08 | 0.30 |
| Health regions, all outbreaks | 0.69 | 0.83 |
| Health regions, only new outbreaks | 0.17 | 0.44 |

Share of a season's first outbreaks that had a chance of 10% or more beforehand:

| | 4 weeks before | 3 | 2 | 1 |
|---|---|---|---|---|
| Health regions | 58% | 67% | 85% | 93% |
| Municipalities | 38% | 49% | 62% | 75% |

In a small town an outbreak can be six cases with none before them, so regions are easier to predict than municipalities. Regional chances between 15% and 70% run somewhat high. This week's weather, El Niño, and data from the two neighbouring states were tested and did not help ([notes](research/south-region.md)).

RSV, the virus behind most bronchiolitis, has a smaller forecast: the chance that a health region has 3 or more severe cases per 100,000 people in four weeks. Tested on 2023 to 2026, its average precision was 0.73, against 0.64 for the time of the year alone. The gain came from 2025 and 2026; in the two years before, they were about even. Influenza, covid and chikungunya were tried the same way and did not clearly beat simple rules, and mpox and zika have too few cases in the state to learn from.

The replay screen puts every past forecast beside what happened:

![The replay of February 2024](docs/replay.png)

## How it runs

- `pipeline/` downloads the sources, cleans them, trains the models and loads weekly counts into Postgres. GitHub Actions runs it on Tuesdays and Fridays. Forecasts already published are never rewritten.
- `web/` is the dashboard, in Next.js. It reads the database once an hour at most.
- Individual health records stay in `data/`, outside the repository and the database. Only counts by week and municipality are stored.

```sh
uv sync
cp .env.example .env                  # NEON_URL, a Postgres connection string
uv run python -m pipeline.sources     # about 1.6 GB on the first run
uv run python -m pipeline.clean
uv run python -m pipeline.places
uv run python -m pipeline.forecast    # add "test" to repeat the backtest
uv run python -m pipeline.rsv         # the same
uv run --env-file .env python -m pipeline.load

cd web
npm ci
cp ../.env .env.local
npm run dev
```

`npm run map` redraws the map from the official borders.

## Sources

[InfoDengue](https://info.dengue.mat.br) for the weekly notifications. [Ministry of Health](https://dadosabertos.saude.gov.br) for dengue, chikungunya, zika, severe respiratory and mpox records. [IBGE](https://servicodados.ibge.gov.br/api/docs) for population and borders. [NASA POWER](https://power.larc.nasa.gov) for climate, [NOAA](https://www.cpc.ncep.noaa.gov) for El Niño, [Open-Meteo](https://open-meteo.com) for altitude.

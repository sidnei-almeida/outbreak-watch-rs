# Outbreak Watch RS

Where the next outbreaks may appear in Rio Grande do Sul, Brazil, from open public health data. Seven diseases, each with a forecast for four weeks, alerts on the map, and every month since the first record: dengue by municipality (497) and health region (30), and covid, mpox, influenza, RSV, chikungunya and zika by region.

This is an independent study, not an official health alert.

![Dengue now: the map as a panel of lights, with waves leaving the alerts, and every place in a block](docs/dashboard.png)

![Covid month by month, each light worth the same number of cases](docs/history.png)

## What counts as a case

| Disease | Cases | Source | Delay |
|---|---|---|---|
| Dengue | Notified | InfoDengue | About a week |
| Chikungunya, zika | Probable: all that were not discarded | Ministry of Health | Three weeks |
| Covid, influenza, RSV | Severe, mostly in hospital | Ministry of Health | Three weeks |
| Mpox | Confirmed by a laboratory | Ministry of Health | Three weeks |

Mpox is shown by macroregion and year, and by week only for the whole state. With so few cases, anything finer could point to a person.

## What counts as an outbreak

For dengue, at least 100 probable cases per 100,000 people in four weeks, and at least five cases. The first number is where the Ministry of Health starts calling an incidence medium. The other diseases have no official limit, so theirs, in the second table below, are choices of this study.

An alert is critical when a place is already past its limit with ten cases or more. It is serious when it is past the limit with fewer, or has a chance of 50% or more. It is a warning from a chance of 20%, or when ten cases or more are at least double the four weeks before. Mpox and zika, where the limit is a single case, never go above a warning.

## How well it works

### Dengue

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

### The other diseases

One model for each, by health region (mpox by macroregion), tested on 2023 to 2026. The federal files are three weeks behind, so these forecasts start after that gap.

| Disease | Limit in four weeks | Time of year alone | Current cases alone | Model | Better than the average rate |
|---|---|---|---|---|---|
| RSV | 3 per 100,000, at least 5 | 0.62 | 0.67 | 0.75 | 45% |
| Influenza | 3 per 100,000, at least 5 | 0.60 | 0.36 | 0.60 | 29% |
| Mpox | 1 case | 0.43 | 0.30 | 0.43 | 20% |
| Chikungunya | 3 cases | 0.20 | 0.28 | 0.42 | 16% |
| Covid | 1 per 100,000, at least 3 | 0.54 | 0.56 | 0.53 | 8% |
| Zika | 1 case | 0.19 | 0.10 | 0.17 | 6% |

The last column compares the errors with always giving the average rate, which scores 0%; dengue by region scores 61%. Each week was predicted by a model trained only on what was known by then, retrained every week as the live forecast is. For influenza, mpox and zika the model is no better than the time of year alone. For covid no method does well, since its waves come at a different time each year, and its chances run far too high: those of 5% to 20% came true 1.5% of the time. The dashboard calls the forecasts for covid and zika weak. Each recipe was chosen among 36 on these same years, so the real scores are probably a little lower.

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
uv run python -m pipeline.regional    # the same, for the other diseases
uv run --env-file .env python -m pipeline.load

cd web
npm ci
cp ../.env .env.local
npm run dev
```

`npm run map` redraws the map from the official borders. The brand (logo, colours, type, controls and the parts of the charts) is on the page `/marca`, with the logo files in `web/public/brand` and `brand`.

## Sources

[InfoDengue](https://info.dengue.mat.br) for the weekly notifications. [Ministry of Health](https://dadosabertos.saude.gov.br) for dengue, chikungunya, zika, severe respiratory and mpox records. [IBGE](https://servicodados.ibge.gov.br/api/docs) for population and borders. [NASA POWER](https://power.larc.nasa.gov) for climate, [NOAA](https://www.cpc.ncep.noaa.gov) for El Niño, [Open-Meteo](https://open-meteo.com) for altitude.

<img src="docs/banner.webp" alt="Rio Grande do Sul as a relief woven from white threads, with a single peak lit in amber" width="100%">

# Outbreak Watch RS

Where the next outbreaks may appear in Rio Grande do Sul, Brazil, from open public health data. Seven diseases, each with a forecast for four weeks, alerts on the map, and every month since the first record: dengue by municipality (497) and health region (30), and covid, mpox, influenza, RSV, chikungunya and zika by region.

Live at [outbreak-watch-rs.vercel.app](https://outbreak-watch-rs.vercel.app), in Portuguese. This is an independent study, not an official health alert.

![The seven diseases side by side: a map of the regions with more than one alert, one line for each disease, and every region as a tile](docs/general.png)

Choosing a town or region filters every chart, number and list, and the choice follows from one disease to the next.

![Covid now: the map as a panel of lights, with waves leaving the alerts, and every place in a block](docs/dashboard.png)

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

Every alert needs a forecast behind it. It is critical when a place is already past its limit with ten cases or more and is likely to stay there, which means a chance of 20% or more (30% for covid and chikungunya). It is serious when the same happens with fewer cases, or when the chance is 50% or more. It is a warning from that same 20% or 30%, or when the cases of the whole state double. Mpox and zika, where the limit is a single case, never go above a warning and are never red.

A place past its limit with a lower chance only gets a grey note, outside the count. In past dengue seasons, 6 in 100 of those had an outbreak in the weeks ahead. How the rules were chosen is in [research/alerts.md](research/alerts.md).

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

By health region (mpox by macroregion), tested on 2023 to 2026. The federal files are three weeks behind, so these forecasts start after that gap.

| Disease | Limit in four weeks | Time of year alone | Current cases alone | Model | Better than the average rate |
|---|---|---|---|---|---|
| RSV | 3 per 100,000, at least 5 | 0.61 | 0.68 | 0.78 | 50% |
| Influenza | 3 per 100,000, at least 5 | 0.62 | 0.37 | 0.66 | 35% |
| Chikungunya | 3 cases | 0.24 | 0.29 | 0.51 | 27% |
| Covid | 1 per 100,000, at least 3 | 0.54 | 0.54 | 0.65 | 27% |
| Mpox | 1 case | 0.43 | 0.28 | 0.48 | 24% |
| Zika | 1 case | 0.20 | 0.10 | 0.20 | 9% |

The last column compares the errors with always giving the average rate, which scores 0%; dengue by region scores 61%.

Each disease has its own recipe, because they behave too differently for one:

- **RSV** and **influenza** learn from every health region of Brazil and from 14 years of severe cases. For influenza the season decides.
- **Covid** keeps no season, so its model looks at how fast it grows, here, next door and in the country, once the reporting delay is made up for.
- **Chikungunya** follows dengue, which shares its mosquito and is far more common.
- **Mpox** starts from the population of each place and from how many cases the state and the country have now.
- **Zika** is so rare here that the forecast adds little to the time of year. The dashboard calls it weak.

Each week was predicted by models trained only on what was known by then. The recipes were chosen on these same years, so the real scores are probably a little lower. The weather and El Niño were tested on all of them and did not help. [What was tried](research/other-diseases.md), with the sources.

The replay screen puts every past forecast beside what happened:

![The replay of the 2023/24 season, what the forecast said beside what happened](docs/replay.png)

The method page explains each disease in the same six steps, from its sources to where it fails:

![How covid is forecast: its sources by year, what the model looks at, and how often its alerts came true](docs/method.png)

## How it runs

- `pipeline/` downloads the sources, cleans them, trains the models and loads weekly counts into Postgres. GitHub Actions runs it on Tuesdays and Fridays. Forecasts already published are never rewritten.
- `web/` is the dashboard, in Next.js. It reads the database once an hour at most. `vercel deploy --prod`, from the root of the repository, publishes it.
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

`npm run map` redraws the map from the official borders. The logo files are in `brand`.

## Sources

[InfoDengue](https://info.dengue.mat.br) for the weekly notifications. [Ministry of Health](https://dadosabertos.saude.gov.br) for dengue, chikungunya, zika, severe respiratory and mpox records. [IBGE](https://servicodados.ibge.gov.br/api/docs) for population and borders. [NASA POWER](https://power.larc.nasa.gov) for climate, [NOAA](https://www.cpc.ncep.noaa.gov) for El Niño, [Open-Meteo](https://open-meteo.com) for altitude.

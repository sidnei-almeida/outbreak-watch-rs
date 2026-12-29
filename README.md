<div align="center">

<img src="docs/banner.webp" alt="Rio Grande do Sul as a relief woven from white threads, with a single peak lit in amber" width="100%">

<br><br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
  <img src="docs/logo-light.png" alt="Outbreak Watch" width="300">
</picture>

<br>

**Where the next outbreaks may appear in Rio Grande do Sul, Brazil, from open public health data.**

[![Dashboard](https://img.shields.io/badge/dashboard-live-d71921?style=flat-square&labelColor=000000)](https://outbreak-watch-rs.vercel.app)
[![Tests](https://img.shields.io/github/actions/workflow/status/sidnei-almeida/outbreak-watch-rs/tests.yml?branch=main&style=flat-square&label=tests&labelColor=000000&color=d71921)](https://github.com/sidnei-almeida/outbreak-watch-rs/actions/workflows/tests.yml)
[![Python](https://img.shields.io/badge/python-3.12+-d71921?style=flat-square&labelColor=000000)](pyproject.toml)
[![Next.js](https://img.shields.io/badge/next.js-16-d71921?style=flat-square&labelColor=000000)](web)
[![License](https://img.shields.io/badge/license-MIT-d71921?style=flat-square&labelColor=000000)](LICENSE)

[**Open the dashboard**](https://outbreak-watch-rs.vercel.app) · [Screens](#screens) · [Results](#how-well-it-works) · [Models](#one-recipe-for-each-disease) · [How it works](#how-it-works) · [Run it](#run-it)

</div>

---

Brazil publishes its disease records openly, but each one lives in a different file, arrives weeks late and says only what has already happened. Outbreak Watch RS brings seven diseases together for one state and answers the question that comes next: **where is it likely to rise in the next four weeks?**

| 7 | 497 | 4 weeks | 74% |
|:---:|:---:|:---:|:---:|
| diseases, each with its own model | municipalities, in 30 health regions | ahead, in every forecast | of dengue outbreaks by municipality had an alert, and 62% of the alerts came true |

<a href="https://outbreak-watch-rs.vercel.app"><img src="docs/general.png" alt="The seven diseases side by side: a map of the regions with more than one alert, one line for each disease, and every region as a tile" width="100%"></a>

> This is an independent study, not an official health alert. The dashboard speaks English and Portuguese, and opens in the language of the browser.

## Screens

Choosing a town or region filters every chart, number and list, and the choice follows from one disease to the next.

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/dashboard.png"><img src="docs/dashboard.png" alt="Covid now: the map as a panel of lights, with waves leaving the alerts, and every place in a block"></a><br><b>Now.</b> The map, the alerts, and why each place has the chance it has</td>
    <td width="50%" valign="top"><a href="docs/history.png"><img src="docs/history.png" alt="Covid month by month, each light worth the same number of cases"></a><br><b>History.</b> Every month since the first record, with each rise and fall</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/replay.png"><img src="docs/replay.png" alt="The 2023/24 dengue season, what the forecast said beside what happened"></a><br><b>Replay.</b> Every past forecast beside what really happened</td>
    <td width="50%" valign="top"><a href="docs/method.png"><img src="docs/method.png" alt="How covid is forecast: its sources by year, what the model looks at, and how often its alerts came true"></a><br><b>Method.</b> Sources, model, results and failures of each disease</td>
  </tr>
</table>

## How well it works

Every past week was predicted by a model that knew **only what was known at the time**, with the newest weeks as incomplete as they were then. Dengue is tested on the seasons since 2018/19, the others on 2023 to 2026.

| Disease | Forecast by | Best simple rule | Model | Alerts that came true | Events that had an alert |
|:--|:--|:--:|:--:|:--:|:--:|
| **Dengue** | Health region | 0.69 | **0.83** | 58% | 85% |
| **Dengue** | Municipality | 0.61 | **0.75** | 62% | 74% |
| **RSV** | Health region | 0.68 | **0.78** | 59% | 86% |
| **Influenza** | Health region | 0.62 | **0.66** | 55% | 72% |
| **Covid** | Health region | 0.54 | **0.65** | 54% | 83% |
| **Chikungunya** | Health region | 0.29 | **0.51** | 51% | 44% |
| **Mpox** | Macroregion | 0.43 | **0.48** | 47% | 60% |
| **Zika** | Health region | 0.20 | 0.20 | 30% | 27% |

The two middle columns are average precision, from 0 to 1. The simple rule is the better of two: only the time of year, or only the current cases. Zika is so rare in the state that its model adds nothing to the calendar, and the dashboard calls that forecast weak.

<details>
<summary><b>How early dengue is seen</b></summary>
<br>

Share of a season's first outbreaks that had a chance of 10% or more beforehand:

| | 4 weeks before | 3 | 2 | 1 |
|:--|:--:|:--:|:--:|:--:|
| Health regions | 58% | 67% | 85% | 93% |
| Municipalities | 38% | 49% | 62% | 75% |

In a small town an outbreak can be six cases with none before them, so regions are easier to predict. Outbreaks that are new, in places that were not in one already, are the hardest part: average precision is 0.44 by region and 0.30 by municipality, against 0.17 and 0.08 for the current cases alone.

</details>

<details>
<summary><b>What counts as an outbreak</b></summary>
<br>

| Disease | Limit, in four weeks |
|:--|:--|
| Dengue | 100 probable cases per 100,000 people, and at least 5 cases |
| RSV, influenza | 3 severe cases per 100,000 people, and at least 5 cases |
| Covid | 1 severe case per 100,000 people, and at least 3 cases |
| Chikungunya | 3 probable cases |
| Mpox, zika | 1 case |

The rate for dengue is where the Ministry of Health starts calling an incidence medium. The other diseases have no official limit, so theirs are choices of this study.

</details>

<details>
<summary><b>Known limits</b></summary>
<br>

- The recipes of the six diseases other than dengue were chosen on the same years they are tested on, so their real scores are probably a little lower.
- Dengue chances by region run somewhat high between 15% and 70%.
- Covid keeps no season, and its severe cases fall year after year.
- No model knows about vaccination or mosquito control. Pregnant women have been vaccinated against RSV since December 2025, and severe cases in babies under six months fell from 1,245 to 290 between the first halves of 2025 and 2026. The model only learns that from the counts.

</details>

## One recipe for each disease

The diseases behave too differently for a single model. Each one got the version that did best in the test.

| Disease | What drives the forecast | Model | Learns from |
|:--|:--|:--|:--|
| **Dengue** | Cases here and next door, the season, altitude and the usual temperature | Logistic regression by region; averaged with gradient boosting by municipality | The state, since 2010 |
| **Covid** | How fast it grows here, around and in the country, and the distance from the last peak | Logistic regression + gradient boosting | Brazil, since 2020 |
| **RSV** | The virus behaves alike everywhere, so the whole country teaches | Logistic regression + gradient boosting | Brazil, since 2012 |
| **Influenza** | The season decides, and only many winters show it well | Two logistic regressions, one of the state and one of the country | Brazil, since 2012 |
| **Chikungunya** | Dengue, which shares its mosquito and is far more common | Logistic regression + gradient boosting | Brazil, since 2014 |
| **Mpox** | The population of each place, and the cases that the state and the country have now | Two logistic regressions | The state, with cases since 2022 |
| **Zika** | The country, dengue and the season | Logistic regression + gradient boosting | Brazil, since 2019 |

**What was tried, and what stayed**

| Experiment | Result | Decision |
|:--|:--|:--|
| Learning from every health region of Brazil | Better for RSV, chikungunya, covid and zika | Kept |
| Making up for the reporting delay | It shows how fast covid really grows. With the rest of its new recipe, its gain over the average rate went from 8% to 27% | Kept |
| Dengue as a sign of the mosquito | Better for chikungunya | Kept |
| Weather of the week and El Niño | No gain in any disease: the season already carries it | Dropped |
| Santa Catarina and Paraná as extra teachers for dengue | A gain on 2019 to 2023 that vanished on 2024 to 2026 | Dropped |

The full notes are in [other diseases](research/other-diseases.md), [neighbouring states](research/south-region.md) and [alerts](research/alerts.md).

## When a forecast becomes an alert

An alert needs a forecast behind it. Being past the limit is not enough: in past dengue seasons, only 6 in 100 places past it with a chance under 20% had an outbreak in the weeks ahead.

| | Level | Rule |
|:-:|:--|:--|
| 🟥 | **Critical** | Past the limit with 10 cases or more, and a chance of 20% or more of staying there |
| 🟥 | **Serious** | The same with fewer cases, or a chance of 50% or more |
| ⬜ | **Warning** | A chance of 20% or more, or cases that doubled in the whole state |
| ▫️ | **Note** | Past the limit, but with a lower chance. It is not counted as an alert |

Covid and chikungunya ask for 30% instead of 20%, because they were right too seldom below it. Mpox and zika are never red: their limit is a single case.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/how-dark.png">
  <img src="docs/how-light.png" alt="InfoDengue, the Ministry of Health, IBGE, NASA, NOAA and Open-Meteo are downloaded by sources.py and cleaned by clean.py and places.py. The dengue forecast is made by forecast.py and the other six by regional.py. load.py writes them to Postgres on Neon, which the Next.js dashboard reads." width="100%">
</picture>

- **Fresh twice a week.** A [scheduled job](.github/workflows/update-data.yml) downloads, cleans, trains and loads everything on Tuesdays and Fridays. The dashboard reads the database at most once an hour, with no new deploy.
- **Forecasts are never rewritten.** What was published for a week stays as it was, so it can be judged later.
- **Late data is treated as late.** The newest weeks are still filling up. They stay out of the counts on the screen, and the forecast uses them with their usual delay made up for.
- **Only counts are published.** Individual records never enter the database or this repository. Mpox, with so few cases, is shown by macroregion and year, and by week only for the whole state.
- **Nothing is paid for.** GitHub Actions, Neon and Vercel, all on their free plans.

### The interface

The look follows a dot-matrix language: greys for what was counted, red only for danger, yellow only for what the reader chose. The map is drawn in WebGL as a panel of lights, and every chart was drawn for this project.

## Run it

Requires [uv](https://docs.astral.sh/uv/), Node.js 22 or later, and a Postgres database.

```bash
uv sync
cp .env.example .env                  # NEON_URL, a Postgres connection string
uv run python -m pipeline.sources     # about 1.6 GB on the first run
uv run python -m pipeline.clean
uv run python -m pipeline.places
uv run python -m pipeline.forecast    # dengue
uv run python -m pipeline.regional    # the other diseases
uv run --env-file .env python -m pipeline.load

cd web && npm ci && cp ../.env .env.local && npm run dev
```

Add `test` to `pipeline.forecast` or `pipeline.regional` to repeat the whole backtest. `uv run pytest` checks the pipeline.

<details>
<summary><b>Repository map</b></summary>
<br>

| Folder | What is in it |
|:--|:--|
| [`pipeline/`](pipeline) | Download, cleaning, forecasts and database load |
| [`research/`](research) | What was tried, how the alert rules were chosen, and the saved results |
| [`web/`](web) | The dashboard. `npm run map` redraws the map from the official borders |
| [`tests/`](tests) | Tests of the pipeline |
| [`brand/`](brand) | Logo files |

</details>

## Sources and license

| Source | What it gives | Delay |
|:--|:--|:--|
| [InfoDengue](https://info.dengue.mat.br) | Dengue notifications by municipality and week | About a week |
| [Ministry of Health](https://dadosabertos.saude.gov.br) | Records of dengue, chikungunya, zika, mpox and severe respiratory cases | Three weeks |
| [IBGE](https://servicodados.ibge.gov.br/api/docs) | Population and borders | Yearly |
| [NASA POWER](https://power.larc.nasa.gov), [NOAA](https://www.cpc.ncep.noaa.gov), [Open-Meteo](https://open-meteo.com) | Climate, El Niño and altitude | |

Dengue counts notifications; chikungunya and zika, probable cases; covid, influenza and RSV, severe cases, mostly in hospital; mpox, cases confirmed by a laboratory. This project is not affiliated with any of these institutions.

The code is available under the [MIT License](LICENSE).

<div align="center">
<br>

Made by [Sidnei Almeida](https://sidnei-almeida.github.io)

</div>

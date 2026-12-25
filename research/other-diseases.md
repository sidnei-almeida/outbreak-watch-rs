# Better forecasts for the diseases other than dengue

December 2026. The first models used one logistic regression for each disease, on the counts of Rio Grande do Sul since 2019. Dengue scored well and the others did not. These notes say what was tried, what stayed and what did not help.

## Before and after

Better than always giving the average rate, on 2023 to 2026, by the walk-forward test in `pipeline/regional.py`. In brackets, the average precision.

| Disease | Before | After |
|---|---|---|
| RSV | 46% (0.75) | 50% (0.78) |
| Influenza | 29% (0.60) | 35% (0.66) |
| Chikungunya | 16% (0.42) | 27% (0.51) |
| Covid | 8% (0.53) | 27% (0.65) |
| Mpox | 20% (0.43) | 24% (0.48) |
| Zika | 6% (0.17) | 9% (0.20) |

Every recipe beat the old one in both halves of the test, 2023-24 and 2025-26, except zika and mpox in the second half, where they tie: there were almost no zika cases, and few of mpox. Which weeks a model happens to learn from moves these numbers by up to two points, so smaller differences mean nothing.

Covid's chances used to run far too high: those between 5% and 20% came true 1.5% of the time. Now they come true 9% of the time, and chances near 50% come true 52% of the time.

## What helped

- **The whole country.** The federal files already had every state. Learning from all health regions of Brazil, with the state's own weighing more, helped RSV, chikungunya, covid and zika. In the 2023-24 season of the United States, one influenza model for all places had about 20% less error than one for each ([Flusion](https://arxiv.org/abs/2407.19054)).
- **Older years.** Severe respiratory cases since 2012 and chikungunya since 2014. The season of influenza needs them. Far fewer people were tested then, so the shape comes from all years and the level only from the last ones.
- **Making up for the delay.** The newest weeks are divided by the share of records that usually has arrived, by state. Growth measured on that is what moves covid.
- **Dengue as a sign of the mosquito**, here, next door and in the country, for chikungunya.
- **Expected risk for rare diseases**: the share of the state's cases that falls in a place, times the cases that the state and the country have now.
- **Leaving 2020 and 2021 out of the usual year** for influenza and RSV, which almost vanished in the pandemic.
- **Averaging two different models.** Small and reliable, as with [16 models of zika in Colombia](https://doi.org/10.1038/s41467-021-25695-0).

## What did not help

- **Weather.** Temperature, minimum, humidity, vapour, rain, how unusual each was, and El Niño, at lags of 0 to 12 weeks, on top of the recipe of each disease. None improved any of them by more than the noise, and most made them worse. The time of year already carries it. In [95 cities of the United States](https://doi.org/10.1371/journal.pcbi.1005844), the usual humidity of the week also did better than the observed one.
- **School holidays**, although they helped in [Australia](https://doi.org/10.64898/2026.11.15.26367964).
- **Correcting the chances with the errors of the last months.** It always came too late.
- **Trees that only learn from this state.** Too few epidemics.

## Known limits

- **RSV vaccination.** Pregnant women have been vaccinated since December 2025. In this state, severe RSV in babies under six months fell from 1,245 cases in the first half of 2025 to 290 in the first half of 2026. The models only learn it from the counts.
- **Egg traps.** [Conta Ovos](https://contaovos.com) publishes weekly counts of mosquito eggs by town, and in [Natal](https://doi.org/10.1038/s41598-022-10512-5) they warned of dengue four to six weeks ahead. Here they only begin in 2023, too short to test. Worth another look in 2027.
- **New variants of covid.** No open source has had sequences from this state since 2025.

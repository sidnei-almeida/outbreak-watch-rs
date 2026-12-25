# Learning from Santa Catarina and Paraná

Does the forecast get better with three states to learn from, routes of infection and signs of the epidemic's front?
Versions were chosen on the seasons 2019 to 2023 and confirmed once on 2024 to 2026. Only Rio Grande do Sul is scored.
Each cell is Brier score x 1000 (lower is better) / average precision (higher is better).

| Version | Chosen on 2019-2023, all | new outbreaks | Confirmed on 2024-2026, all | new outbreaks |
|:--|:--:|:--:|:--:|:--:|
| Only Rio Grande do Sul, first features | 10.42 / 0.627 | 7.41 / 0.251 | 19.22 / 0.826 | 12.24 / 0.386 |
| Three states | 9.68 / 0.678 | 7.18 / 0.281 | | |
| + routes of infection | 9.61 / 0.677 | 7.17 / 0.277 | | |
| + front of the epidemic | 9.43 / 0.685 | 7.08 / 0.295 | | |
| + front, normal level, weather and El Niño | 9.26 / 0.698 | 7.02 / 0.307 | 19.32 / 0.827 | 12.31 / 0.383 |

The gain disappears in the confirmation: once Rio Grande do Sul has epidemics of its own to learn from, its neighbours
add nothing measurable. The simple version stays, and this branch keeps the code.

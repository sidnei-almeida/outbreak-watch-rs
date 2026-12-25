# When a forecast becomes an alert

Until December 25, 2026, any place past its limit was red, whatever its forecast said, and a count that doubled was enough for a warning. That made the map tell where cases had been, not where they may be. This is how the rules were chosen again. The models and the limits did not change.

## How it was measured

Every saved forecast of the backtest was read again (dengue since October 2018, the others since 2023), with the case counts as incomplete as they were in that week, so "past the limit" means what the screen would have said then. An alert is right when the limit was passed in the four weeks of the forecast. *Right* is the share of alerts that were, *found* is the share of those events that had one, and *new* is the same for places that were not past the limit yet.

## Before and after

| Disease | Red a week | Right | Found | Warnings a week | Right | New ones found |
|---|---|---|---|---|---|---|
| Dengue, municipality | 27.5 → 13.8 | 39% → 72% | 70% → 65% | 7.7 → 4.7 | 20% → 31% | 51% → 49% |
| Dengue, region | 3.2 → 2.0 | 46% → 70% | 81% → 78% | 2.5 → 0.6 | 9% → 18% | 84% → 67% |
| Covid | 13.0 → 10.8 | 52% → 59% | 68% → 65% | 7.5 → 4.4 | 36% → 41% | 88% → 70% |
| Influenza | 7.5 → 4.4 | 38% → 58% | 56% → 51% | 2.5 → 2.3 | 44% → 48% | 73% → 73% |
| RSV | 8.5 → 5.4 | 46% → 70% | 72% → 69% | 2.6 → 2.5 | 36% → 36% | 85% → 85% |
| Chikungunya | 1.9 → 0.8 | 36% → 67% | 38% → 31% | 2.0 → 0.7 | 24% → 32% | 55% → 37% |
| Mpox | none | | | 0.8 → 0.8 | 47% → 47% | 60% → 60% |
| Zika | none | | | 1.0 → 1.0 | 30% → 30% | 27% → 27% |

## What changed, and why

- **Past the limit is not enough.** Half of the red marks for dengue had a chance under 20%, and 6% of those had an outbreak in the weeks of the forecast. They became grey notes, which are not counted.
- **Cases that double only count for the whole state.** In one municipality, 3.8% of those marks came true, about the same as in places with the same chance where nothing had doubled.
- **Covid and chikungunya need 30%.** Between 20% and 30% they were right too seldom. For covid, 40% would be right more often, but it would miss half of the new rises.
- **Mpox and zika are never red.** Their forecast is about a single case. Every past warning for mpox was for the metropolitan region.
- **A region answers for its municipalities.** For dengue, a region is also in alert when one of its towns is, so that every screen counts the same.

## Limits of this

- The recipes of the diseases other than dengue were chosen on the same years, so their real numbers can be a little lower.
- Dengue is seen through notifications, while its limit is about probable cases. There are about 1.5 notifications for each of those, so "past the limit" comes early, and more so outside the season.
- The cut-offs are round numbers on purpose. The test has few seasons, and finer ones would only fit its noise.

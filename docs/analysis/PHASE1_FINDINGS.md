# Phase 1 checkpoint: 2025 CAISO grid conditions

> **Checkpoint note.** Written at the end of Phase 1, before the grid-scale levers. Kept as a record of the analysis; the current method and numbers are in [../METHODOLOGY.md](../METHODOLOGY.md).

Built from real 2025 CAISO data with `pipeline/build_dataset.py` and `pipeline/grid_conditions.py`.
All times are Pacific prevailing time, as the hour starting (for example, 18:00 means 18:00–19:00, which CAISO calls HE19).

## Data: what was used and what was checked

| Data | Source | Status |
|---|---|---|
| Demand (published, excludes storage charging) | CAISO Today's Outlook history | 8,760 hours. 1 hour interpolated (the repeated 01:00 on 2 Nov, which CAISO lists once) |
| Solar, wind, curtailment | CAISO Production and Curtailments Data 2025 | 8,760 hours, complete at 5 minutes |
| Load including storage charging | Same file | Kept as a cross-check |
| Battery fleet output | CAISO Today's Outlook history (fuelsource) | 8,760 hours. 1 hour interpolated (same 2 Nov hour) |
| Day-ahead LMP, SP15 hub | CAISO OASIS | 8,760 hours, complete |
| Real-time LMP, SP15 hub (5 min) | CAISO OASIS | 105,120 intervals, complete |

**Three data findings that shape the method:**

1. **CAISO has two "demand" numbers, and they differ by up to 8 GW at midday.** The production file's "Load" includes battery charging. Its excess over published demand tracks the fleet's charging (correlation 0.988; median residual 231 MW, which is other storage and participating load). The dashboard uses **published demand**, so net load is the grid *before any storage acts*. Scenario A is then truly "no battery storage".
2. **Rooftop solar hides inside demand.** Published demand falls to 11 GW at spring middays (for example, 9 March, 1 pm). Utility-scale solar is counted as generation. Rooftop solar shows up as lower demand.
3. **CAISO file quirks handled:**
   - Times are local, with the 23-hour and 25-hour daylight saving days.
   - Each daily demand file ends with an extra row for the next day's midnight.
   - On the fall-back day the repeated hour is listed once.
   - The production file shows up to 92 MW of "solar" in 73 night hours, under 0.5% of peak solar. This is left as published.

## Questions 1–3

**1. When is electricity demand highest?**
- In the early evening. 96% of days peak between 16:00 and 21:00, most often at **18:00**.
- The year's peak was **43.6 GW on 21 August, at 18:00**.
- Average daily peaks run from about 25 GW in March to **37 GW in August**.

**2. When does solar create lower net load?**
- Late morning to early afternoon. On 98% of days the lowest net load falls between 10:00 and 15:00, most often at **12:00**.
- Midday utility-scale solar averages 11 GW in December and **21 GW in July**.
- Net load (before storage) was **below zero in 729 hours** and below 10 GW in 2,817 hours.
- Its lowest point was **−7.0 GW at 13:00 on 23 April**: solar and wind exceeded all demand.
- 3.77 TWh of solar and wind was curtailed. 92% of it was solar, curtailment came on 364 days, and the peak was in **March** (0.92 TWh).

**3. When does the evening net-load ramp occur?**
- As the sun sets, starting **mid-afternoon**. The steepest 3-hour rise most often starts at **16:00**: around 14:00 in winter and 16:00 from April to August.
- The median day climbs **19.3 GW in 3 hours**. The steepest climb was **25.7 GW on 5 October**, from −4.3 GW at noon.

## Featured days (picked by rule, not by hand)

| Day | Date | Rule | Key numbers |
|---|---|---|---|
| Spring surplus | Sun 18 May | Most curtailment | 77.9 GWh curtailed. Net load −3.5 GW at 11:00. 19.1 GW ramp from 16:00 |
| Summer peak | Thu 21 Aug | Highest demand | 43.6 GW at 18:00. Net-load peak about 39 GW at 19:00 |
| Steepest ramp | Sun 5 Oct | Largest 3-hour evening ramp | 25.7 GW from 15:00. Net load −4.3 GW at noon |
| Typical | Fri 21 Feb | Net-load shape closest to the 2025 median | 20.3 GW ramp from 14:00 |

"Grid stress" is defined for **hours** in Section 4 (for example, the highest net-load hours or price spikes) rather than as one featured day. The steepest-ramp day is a mild-price autumn Sunday, so calling it "stress" would mislead.

## Preview of Section 3: what the real battery fleet already does

Net load before storage, compared with net load after the real 2025 fleet's measured charging and discharging:

| | Before storage | After the real fleet | Change |
|---|---|---|---|
| Median evening 3-hour ramp | 19.3 GW | 10.3 GW | −46% |
| Year's highest net load | 39.4 GW | 32.3 GW | −7.1 GW |
| Lowest net load | −7.0 GW | −1.7 GW | +5.3 GW absorbed |

The fleet reached 10.7 GW discharging and 9.3 GW charging. This is the system-scale evidence. The 100 MW battery in Phase 2 explains the *rules* behind it at a scale one operator controls.

## Preview of Section 4: prices follow net load

- **Day-ahead price tracks net load closely** (correlation 0.87 across all 8,760 hours; real-time 0.73).
- **The average day is a price duck.** The day-ahead price is about **$10/MWh from 09:00 to 14:00** and about **$50/MWh at 19:00**. Real time follows the same shape.
- **2025 was a calm price year.** Day-ahead never went above $113/MWh, and only 2 hours exceeded $100. Real time was spikier: 5-minute prices reached **$1,061/MWh at 19:05 on 6 August**, and 54 intervals were above $200.
- **Negative prices are common:** 976 day-ahead hours and 964 real-time hours, nearly all at midday in spring.
- The narrow day-ahead spreads are likely partly the fleet's doing, since 13 GW or more of batteries buying at noon and selling at 7 pm flattens prices. This is an interpretation that this data alone cannot prove.

## Figures

- `net_load_heatmap.png`: average net load by hour and month (the duck deepens in spring, and peaks in August and September)
- `featured_days.png`: demand, solar, wind and net load on the four featured days
- `evening_ramp_by_month.png`: monthly mean and range of the evening 3-hour ramp

These are quick checkpoint charts. The dashboard draws its own in the project's visual style.

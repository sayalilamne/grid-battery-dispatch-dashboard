# Phase 2 checkpoint: battery dispatch on the 2025 CAISO grid

> **Checkpoint note.** Written at the end of Phase 2, before the grid-scale levers. Kept as a record of the analysis; the current method and numbers are in [../METHODOLOGY.md](../METHODOLOGY.md).

A 100 MW / 400 MWh battery (RTE 88%, SOC 10–90%, holding 20 MW of reserve), run hour by hour through all of 2025
with the rules in [METHODOLOGY.md](../METHODOLOGY.md). Results are from `pipeline/run_dispatch.py`. All 61 tests pass.

## Year at a glance

| | B. Price-led | C. Grid-led | What-if: too early |
|---|---|---|---|
| Average cut to the daily net-load peak | 73.5 MW | **81.0 MW** | 77.9 MW |
| Days the full 80 MW reached the peak | 323 | **356** | 331 |
| Days the peak cut was under 40 MW | 23 | **9** | 14 |
| Share of discharge in the day's 3 highest net-load hours | 71% | **84%** | 64% |
| Average cut to the evening 3-hour ramp | 105 MW | 119 MW | 137 MW |
| Charging done in renewable-surplus hours | 97.8% | **99.8%** | 99.8% |
| Curtailment avoided (upper bound / system only) | 100 / 17 GWh | **106 / 24 GWh** | 107 / 24 GWh |
| Energy delivered / equivalent full cycles | 102 GWh / 341 | 103 GWh / 342 | 103 GWh / 343 |
| Day-ahead price spread captured | **$40.0/MWh** | $37.2/MWh | $36.4/MWh |
| Same schedule valued at real-time prices | $34.2/MWh | **$34.8/MWh** | $34.1/MWh |
| Grid-stress hours with less than 20 MW reserve left (of 176) | **0** | 96 | 176 |

## Answers to the brief's questions

**4. When should a grid-scale battery charge?**
- In the midday solar surplus, when net load and prices are lowest. Both strategies do 88–89% of their charging
  between 09:00 and 16:00, most of it at 12:00–15:00.
- Nearly all of it (98–99.8%) happens while renewables are being curtailed or cover at least half of demand.
- CAISO's real fleet charges hardest a little earlier, at 10:00–12:00. With 13 GW or more competing for the
  cheapest hours, the fleet spreads out.

**5. When should it discharge?**
- Into the evening net-load peak, 17:00–22:00: 95% of price-led discharge and 99% of grid-led.
- The busiest hours are 19:00–21:00, exactly when the real fleet discharges hardest.

**6. How much stored energy is available?**
- 400 MWh nameplate, 320 MWh usable (10–90%), and **300 MWh deliverable** after losses. That is 3.0 hours at 100 MW,
  or 3.5 hours at the 80 MW it can dispatch while holding 20 MW of reserve.
- Refilling it takes 341 MWh from the grid. On a typical day the grid-led battery still holds 235 MWh above its
  minimum when the day's peak hour begins.

**7. How does battery storage reduce peak net load?**
- By delivering energy in the highest hours. Grid-led reaches the peak with its full 80 MW on 356 days and cuts
  it by 100 MW on stress days, when it releases the reserve.
- Price-led reaches the peak on 323 days, because the highest price is not always the highest net-load hour.
  They differ by more than 20 MW on 32 days, mostly November to March: winter prices can peak in the morning or
  late evening.
- **The price of the grid-led choice is small:** about $2.80/MWh less day-ahead spread, a 7% gap. At
  **real-time** prices, which follow actual grid conditions, grid-led's schedule is worth slightly *more*
  ($34.8 against $34.2).
- **System scale, measured:** CAISO's real fleet (about 13–16 GW) cut 2025's highest net load from 39.4 to 32.3 GW, and the
  median evening 3-hour ramp from 19.3 to 10.3 GW (−46%).

**8. How does battery dispatch support renewable integration?**
- It moves midday surplus into the evening. The battery absorbs about 114–116 GWh a year, almost all in surplus hours.
- That is up to **106 GWh of avoided curtailment, about 2.8% of CAISO's 3.77 TWh** in 2025, from one 100 MW
  battery. It is 24 GWh if only system-wide oversupply curtailment counts, because local congestion curtailment
  may not be reachable from one site.
- Grid-led absorbs more than price-led because it targets curtailment hours directly.

**11. What happens if the battery discharges too early?**
- It empties before the peak. On **21 August**, the year's highest-demand day, it starts at 16:00 as net load
  climbs, runs low by 19:00, the peak hour, and cuts the peak by **40 MW instead of 100 MW**.
- Over the year it misses most of the peak on 14 days, against 9 for grid-led. It has no reserve left in all 176 stress hours.
- **Trap:** discharging early *does* flatten the start of the ramp: it cuts the ramp by 137 MW against 119 for
  grid-led. But a flatter ramp that ends at the same peak doesn't help the hour that matters most.

**12. How should grid operators balance energy dispatch and reserve availability?**
- Every MW held for reserve is a MW not serving the peak. **Each 10 MW of reserve costs about 8 MW of peak reduction**:

  | Reserve held | Average peak cut, grid-led | Average peak cut, price-led |
  |---|---|---|
  | 0 MW | 97.6 MW | 89.1 MW |
  | 10 MW | 89.3 MW | 81.3 MW |
  | 20 MW | 81.0 MW | 73.5 MW |
  | 40 MW | 64.4 MW | 57.1 MW |

- Price-led never touches its reserve: it keeps 20 MW through all 176 stress hours. Grid-led releases it exactly
  when net load is highest, so it delivers 100 MW at the 21 August peak. But it then has less than 20 MW of reserve
  in 96 of those hours, including the rest of that evening.
- That is the operator's judgement call: **energy for the peak you can see, or headroom for the contingency you can't.**

## Featured days

| Day | Price-led peak cut | Grid-led peak cut | Too early | Note |
|---|---|---|---|---|
| Spring surplus, 18 May | 80 MW | 80 MW | 80 MW | All three fill entirely from curtailed solar (318 MWh) |
| Summer peak, 21 Aug | 80 MW | **100 MW** | 40 MW | Grid-led releases the reserve. Too early runs low before 19:00 |
| Steepest ramp, 5 Oct | 80 MW | 80 MW | 80 MW | Grid-led cuts the ramp by 180 MW, price-led by only 18 MW |
| Typical, 21 Feb | 80 MW | 80 MW | 80 MW | Price-led starts at 17:00, an hour before the peak, because the price rises first. Grid-led covers 18:00–21:00 |

Charts: `dispatch_summer_peak.png`, `dispatch_spring_surplus.png`, `dispatch_steepest_ramp.png`, `dispatch_typical.png`.

## Two findings worth putting on the dashboard

1. **CAISO's real fleet behaves like the price-led battery.** Its average hour-by-hour profile correlates 0.96
   with price-led and 0.87 with grid-led. That fits batteries that earn much of their income in the energy
   market. Because prices track net load closely (0.87), following prices mostly helps the grid anyway.
2. **The rules found three real operating lessons during testing.** Each first showed up as a bug:
   - Charging in an hour with a little curtailment can create a new peak if net load is already high.
   - A "flatten the peak" rule must not aim at hours before the battery has charged.
   - On winter days whose peak comes at dawn, a one-cycle battery cannot help.

## Recommended decision: no scaled-up "fleet" scenario

The plan left open whether to scale the rules up to fleet size. **Recommendation: don't.**
- The measured 2025 fleet data already shows system-scale impact, from real data.
- Scaling our rules to 13 GW would double-count that fleet.
- It would also ignore the way a 13 GW fleet moves the prices it responds to.

The dashboard will show the 100 MW battery for the rules, and the real fleet for the scale.

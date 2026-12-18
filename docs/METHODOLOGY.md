# Methodology and assumptions

How the dashboard turns 2025 CAISO data into its results.
- **Part A** is the main question: which levers keep California's evening grid within 2025's limits as new load arrives.
- **Part B** is the zoom-in: how one 100 MW / 400 MWh battery works.

The code is in `pipeline/`. `dispatch.py` and `levers.py` are the reference; the dashboard runs the same rules in `src/lib/`.
Sources are in [SOURCES.md](SOURCES.md), and the audit in [AUDIT.md](AUDIT.md).

## 1. Data and conventions

- **Period:** calendar year 2025, hourly, Pacific prevailing time.
  - 8,760 hours: 9 March has 23 and 2 November has 25.
  - Each hour is labelled by its **start**: 18:00 means 18:00–19:00, which CAISO calls HE19 (hour ending 19).
- **Demand:** CAISO's published system demand. It **excludes storage charging**.
  - CAISO's production file has a "load" that includes storage charging. Its excess over published demand tracks the fleet's charging (r = 0.99), so it is used only as a cross-check.
- **Net load = demand − solar − wind** (utility-scale solar and wind).
  - This is net load *before any storage*.
  - Rooftop solar is already netted out of demand.
- **Battery fleet:** CAISO's measured fleet output. Discharge is positive and charging negative, the same sign as CAISO's own "Batteries" column.
- **Prices:** CAISO locational marginal prices (LMP) at the SP15 trading hub. Day-ahead is hourly; real-time is 5-minute, averaged to the hour.
- **Hourly MW = MWh** in that hour: each value is the average of twelve 5-minute values.

# Part A. Grid-scale levers

## 2. Layers and targets

| Layer | Definition |
|---|---|
| Counterfactual | Net load before storage: demand − solar − wind |
| **Baseline: 2025 as it ran** | Counterfactual + the real fleet's charging − its discharging |
| **Targets** | The baseline's own limits: worst evening net-load peak **32,304 MW** (21 Aug, 7 pm), steepest 3-hour evening ramp **15,479 MW** (7 Mar) |
| New load (stress test) | +N MW of data centers. **Rigid:** flat, every hour. **Flexible:** cuts by up to 50% in any hour that would exceed the peak target |
| With the levers | The baseline + new load, after the levers below |

Why 2025's own limits? Other resources (gas, imports, hydro) covered those peaks in 2025. Holding the line means new load must not ask more of them than they already delivered. It is a reliability-neutral test, not a planning reserve margin.

**Two ramp numbers, two layers:**
- **Before batteries:** the typical (median) evening ramp was **19.3 GW** (worst 25.7 GW).
- **After the real fleet:** the typical ramp was **10.3 GW** and the worst **15.5 GW**, which is the target.

## 3. The levers, fastest first

Each lever acts on the net load the one before left.

| # | Lever | Rule | Time to deliver |
|---|---|---|---|
| 1 | **Operate smarter** | The same fleet, re-timed grid-led (see 4). Each battery day it delivers no more energy than the real fleet did that day | Months to 2 years |
| 2 | **Flexible data centers** | New data centers cut up to 50% of their load in hours over the target | At connection |
| 3 | **Shift demand (DR / TOU)** | On days over the target, move up to S MW (at most S × 4 MWh) out of the highest hours, never below the target, into that day's lowest hours before the peak. Energy-neutral | 1 to 2 years |
| 4 | **Build storage** | New 4-hour batteries: 85% round-trip efficiency (NREL ATB), 10–90% state of charge. Size solved by bisection to 50 MW: the smallest that keeps the year's peak at or below the target. If even 60 GW cannot, the gap is **energy-limited** | 3 to 5 years |

**The fleet as demonstrated in 2025:**
- **Power:** the running monthly maximum of hourly discharge, rising from 6.5 to 10.7 GW.
- **Energy:** the running maximum of daily delivery, rising from 41.5 to 47.5 GWh.
- **Round-trip efficiency:** measured at 86.5% (12,291 GWh out ÷ 14,214 GWh in).
- **Why conservative:** nameplate capacity is higher (about 15.7 GW by the end of 2025), because some capacity serves ancillary services.

## 4. Grid-led storage at scale: "fill the valley, flatten the top"

1. **Battery days** run 07:00 to 07:00, so long heat-wave evenings are not split at midnight.
2. Find the net-load **low point** in the solar window (hours starting 09:00–15:00) and the **peak** after it.
3. **Discharge** after the low point, cutting the highest hours to one flat level T (a "water-fill", found by bisection).
4. **Charge** only the energy that discharge needs, before the peak, lifting the lowest hours to one flat level.
5. **Balance:** the top is never cut below the level the valley is filled to. Charging therefore never builds a new peak.
6. **Physics:** run the plan through `simulate()`, the same function as the 100 MW battery. It enforces power, energy, efficiency and state-of-charge limits every hour.

## 5. Scenarios and what they show

| Case | Source | Gap after each step | New storage needed |
|---|---|---|---|
| **Central: +1.8 GW, rigid** | CEC 2025 IEPR forecast for CAISO, 2030 | 1,800 → operate smarter 452 → shift demand 0 MW | **None** |
| Central, flexible | same | 1,800 → 452 → flexible 0 | None (cuts in 5 hours) |
| **High: +5.1 GW, rigid** | Signed utility agreements, Dec 2025 | 5,100 → 3,752 → 2,956 → storage 0 | **7.3 GW** |
| High, flexible | same | 5,100 → 3,752 → 1,202 → 406 → 0 | **0.85 GW** (cuts in 69 hours, 0.21% of energy) |

Demand response in these cases is 1 GW for up to 4 hours (illustrative). For scale, CAISO's 2025 summer assessment models about 1.1 GW of demand response today, so this is new response on top.

**Hosting capacity:** the largest new rigid load (to 100 MW) that keeps the year's peak at or below the target.

| Levers | Hosting capacity |
|---|---|
| 2025 as it ran | 0 |
| Operate the fleet smarter | 1.3 GW |
| + 1 GW demand response | 2.1 GW |
| + any amount of 4-hour storage | 5.3 GW |
| Flexible data centers, with all levers | 7.1 GW |

**The energy limit.** Above about 5.3 GW of rigid load, no amount of 4-hour storage holds the line. On the September heat wave the evening needs more energy above the target (28.7 GWh with +6 GW) than the day has room to store below it (20.6 GWh). Batteries move energy; they cannot create it.

**Curtailment absorbed** = Σ min(curtailment, extra load vs the baseline) over all hours. It is an upper bound: it counts any extra load in a curtailed hour, the new data centers included. A system-only version (oversupply curtailment) is used on the page.

# Part B. The zoom-in: one 100 MW battery

## 6. The battery

| Parameter | Default | Basis |
|---|---|---|
| Power | 100 MW | Brief |
| Energy | 400 MWh (4 hours at full power, nameplate) | Brief. Same size as AES Alamitos, Long Beach |
| Round-trip efficiency | 88%, so √0.88 = 93.81% each way | Brief. NREL plans with 85%; the measured US fleet averaged 82% in 2019 and CAISO's fleet 86.5% in 2025. A slider covers 80–92% |
| State of charge limits | 10% to 90% | Brief |
| Initial state of charge | 50% on 1 January | Brief. After that, energy carries from day to day |
| Reserve | 20 MW for 1 hour | Illustrative |

**MW vs MWh.** MW is how fast energy can flow (the pipe). MWh is how much is stored (the tank).

| | Calculation | Result |
|---|---|---|
| Nameplate duration | 400 MWh ÷ 100 MW | 4 hours |
| Usable energy | (90% − 10%) × 400 MWh | 320 MWh |
| Delivered to the grid from a full usable tank | 320 × 0.9381 | 300 MWh = **3.0 hours** at 100 MW |
| Drawn from the grid to refill | 320 ÷ 0.9381 | 341 MWh = **3.4 hours** at 100 MW |

So a "4-hour" battery run inside 10–90% delivers full power for about 3 hours.

**Reserve.** To hold 20 MW for 1 hour, the battery keeps both:
- **energy:** at least 40 + 20 ÷ 0.9381 = 61.3 MWh, a **15.3% floor**;
- **power headroom:** energy dispatch is capped at 100 − 20 = **80 MW**. A battery already delivering 100 MW has nothing left for a contingency.

Only the grid-led operator releases the reserve, and only in **grid-stress hours**: net load in the top 2% of 2025 (30,275 MW or more). That gives 176 hours on 53 days from May to September, all between 17:00 and midnight.

**Physics, every hour** (enforced by `simulate()`, whatever the plan asks):
```
charge c and discharge d are ≥ 0, never both in one hour, each ≤ power (discharge ≤ 80 MW while the reserve is held)
E_next = E + c × 0.9381 − d ÷ 0.9381          (losses on both legs)
10% ≤ SOC ≤ 90%, and SOC ≥ 15.3% while the reserve is held
net load after battery = net load + c − d
```

## 7. Three operating approaches

**A. No battery.** Net load as measured, before any storage.

**B. Price-led.** The operator looks only at the **day-ahead LMP**, published the day before.
1. List every possible trade: buy in one hour, sell in a **later** hour. A trade is worth making only if the sale price after losses beats the purchase price: **price_sell × 0.88 > price_buy**.
2. Make the most valuable trades first, until one full battery has been bought, within the power and state-of-charge limits at every hour.
3. Energy carried in from yesterday is sold in the day's dearest hours.

**C. Grid-led.** The operator looks at **net load, curtailment, grid stress and the battery's own state of charge**. The day is anchored on solar: find the net-load low point between 09:00 and 16:00, and the evening peak after it.
1. **Charge** before the evening peak, only in hours quieter than the day's average, so charging never builds a new peak. Hours with curtailment go first, then the lowest net-load hours, until full.
2. **Hold** the energy through the afternoon.
3. **Discharge** after the low point, cutting the highest hours to one flat level, as far as the energy above the reserve allows.
4. **Release the reserve** in grid-stress hours: up to the full 100 MW, down to the 10% floor.

**What-if: discharged too early.** The grid-led battery, but discharging at full power from the first hour after the midday low in which net load rises above the day's average, until empty.

## 8. Metrics (100 MW battery)

| Metric | Definition |
|---|---|
| Peak net-load reduction | Highest net load of the day before the battery − after (MW) |
| Evening ramp | Largest 3-hour rise in net load, starting between 12:00 and 19:00 (CAISO's standard ramp metric) |
| Renewable energy absorbed | MWh charged in renewable-surplus hours: curtailment > 0, or solar + wind ≥ 50% of demand |
| Curtailment avoided | Σ min(charge, curtailment), MWh. An upper bound: local (congestion) curtailment may not be reachable from the battery's location |
| Equivalent full cycles | MWh delivered ÷ 300 MWh (one full 10% → 90% → 10% cycle) |
| Price spread captured | Average day-ahead LMP when discharging − when charging, energy-weighted. A market signal, not revenue |
| Reserve available | min(power − discharge, (E − E_min) × 0.9381), MW: what the battery could still add for one hour |

## 9. Worked examples (these are known-answer tests)

**Grid-led, one day.** RTE 81% (0.9 each way), no reserve, starting at 200 MWh (50%). Net load: 15.0 GW at 11:00 and 15.5 GW at 12:00; 29.0, 30.0, 28.5 and 27.0 GW at 18:00–21:00; 20 GW otherwise.
- **Charge** to 360 MWh: (360 − 200) ÷ 0.9 = 177.8 MWh from the grid, lowest net load first: 100 MW at 11:00 and 77.8 MW at 12:00.
- **Discharge** (360 − 40) × 0.9 = 288 MWh, cutting the top to one level T. 18:00 and 19:00 run at 100 MW, and 20:00 gives 88 MW, so T = 28.412 GW.
- **Result:** the day's peak falls from 30,000 to 29,900 MW, and the battery ends at 40 MWh (10%).

**Price-led, one day.** RTE 81%, no reserve, starting empty (10%). Price is $50/MWh except $10 at 12:00 and $100 at 19:00.
- **Best trade:** buy at $10, sell at $100: worth 100 × 0.9 − 10 ÷ 0.9 = $78.9 per MWh stored. 100 MW in at 12:00 stores 90 MWh.
- **Room left at 19:00:** 111.1 − 90 = 21.1 MWh. The next-best trade fills it: buy at $50, sell at $100. That is 23.5 MW in at 00:00, so 19:00 delivers the full 100 MW.
- **No other trade:** $50 → $50 never pays after losses (50 × 0.81 < 50).

## 10. Simplifications

- **Perfect foresight.** Each day is known in advance. Actual net load stands in for the forecast, so "operate smarter" is an upper bound.
- **One charge cycle a day.** On 7 days from January to March the net-load peak came overnight or at dawn; a battery emptied the evening before cannot shave it.
- **Not modelled:**
  - degradation;
  - ancillary-service markets;
  - transmission limits and location;
  - price response to the batteries;
  - multi-day heat waves beyond the 07:00 battery day.

## 11. Validation

- **`pytest`, 73 checks:**
  - **Data:** completeness, daylight saving, identities, units and ranges, and the storage-charging cross-check.
  - **Physics, every hour of 2025:** state-of-charge and power limits, never charging and discharging at once, the energy balance with losses, energy carried from hour to hour, and the reserve held outside stress hours. Runs for every strategy and 5 battery designs.
  - **Behaviour:**
    - price-led never trades unless the spread covers losses;
    - grid-led never raises a day's peak;
    - the fleet never exceeds its demonstrated power or daily energy;
    - demand shifting is energy-neutral;
    - more storage never raises the peak;
    - the solved storage is tight.
  - **Known answers:** the battery arithmetic and four hand-worked days, two of them in section 9.
  - **Direction of each input:** more MWh never lowers the peak cut, higher efficiency never lowers delivered energy, and a bigger reserve never raises it.
- **Browser cross-check, 8 checks:** the JavaScript port reproduces the Python results on the same rounded data, including hourly charge and discharge on the featured days.
- **Planted bugs:** nine in Python (for example charging without losses, ignoring the reserve's power headroom, charging that builds a new peak) and two in JavaScript. Each was caught.
- **Independent recompute:** the headline numbers recomputed with pandas only, and in the companion Excel workbook ([AUDIT.md](AUDIT.md), section 3).
- **Reproducible:** re-running the pipeline from the raw CAISO files regenerates every output byte for byte.

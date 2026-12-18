# Methodology and assumptions

How the dashboard turns 2025 CAISO data into battery dispatch and grid-impact results.
The code is in `pipeline/` (`dispatch.py` is the reference). Sources are in [SOURCES.md](SOURCES.md).

## 1. Data and conventions

- **Period:** calendar year 2025, hourly, Pacific prevailing time. 8,760 hours; 9 March has 23 and 2 November has 25.
  Each hour is labelled by its **start** (18:00 means 18:00–19:00, which CAISO calls HE19).
- **Demand:** CAISO's published system demand. It **excludes storage charging**. CAISO's production file has a
  "load" that includes storage charging (its excess over published demand tracks the fleet's charging, r = 0.99), so it is used only as a cross-check.
- **Net load = demand − solar − wind** (utility-scale solar and wind). This is net load *before any storage*.
  Rooftop solar is already netted out of demand.
- **Prices:** CAISO locational marginal prices (LMP) at the SP15 trading hub. Day-ahead is hourly. Real-time is
  5-minute, averaged to the hour for dispatch.
- **Hourly MW = MWh** in that hour (each value is the average of twelve 5-minute values).

## 2. The battery

| Parameter | Default | Basis |
|---|---|---|
| Power | 100 MW | Brief |
| Energy | 400 MWh (4 hours at full power, nameplate) | Brief. Same size as AES Alamitos, Long Beach |
| Round-trip efficiency | 88%, so √0.88 = 93.81% each way | Brief. NREL uses 85%, and the measured US fleet averaged 82% in 2019 |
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
- **energy:** at least 40 + 20 ÷ 0.9381 = 61.3 MWh (a **15.3% floor**), and
- **power headroom:** energy dispatch is capped at 100 − 20 = **80 MW**. A battery already delivering 100 MW has
  nothing left for a contingency.

Only the grid-led operator releases the reserve, and only in **grid-stress hours**: hours with net load in the
top 2% of 2025: 30.3 GW or more, which gives 176 hours on 53 days from May to September, all between 17:00 and midnight.

**Physics, every hour** (enforced by `simulate()`, whatever the plan asks):
```
charge c and discharge d are ≥ 0, never both in one hour, each ≤ power (discharge ≤ 80 MW while the reserve is held)
E_next = E + c × 0.9381 − d ÷ 0.9381          (losses on both legs)
10% ≤ SOC ≤ 90%, and SOC ≥ 15.3% while the reserve is held
net load after battery = net load + c − d
```

## 3. Three operating approaches

### A. No battery
Net load as measured: the 2025 grid before any storage acts. CAISO's real battery fleet is shown separately,
from its measured output, so its effect can be read straight from the data.

### B. Price-led
The operator looks only at the **day-ahead LMP**, which is published the day before.

1. List every possible trade: buy in one hour, sell in a **later** hour. A trade is worth making only if the sale
   price after losses beats the purchase price: **price_sell × 0.88 > price_buy**.
2. Make the most valuable trades first, until one full battery has been bought, within the power limits and the
   SOC limits at every hour.
3. Energy carried in from yesterday is sold in the day's dearest hours.

### C. Grid-led
The operator looks at **net load, curtailment, grid stress and the battery's own state of charge**. The day is
anchored on solar: find the net-load low point between 09:00 and 16:00, and the evening peak after it.

1. **Charge** before the evening peak, only in hours quieter than the day's average, so charging never builds a
   new peak. Hours with curtailment go first (energy otherwise thrown away), then the lowest net-load hours.
   Charging stops when the battery is full.
2. **Hold** the energy through the afternoon.
3. **Discharge** after the low point, cutting the highest net-load hours down to one flat level, as far as the
   energy above the reserve allows ("flatten the top").
4. **Release the reserve** in grid-stress hours: up to the full 100 MW, down to the 10% floor.

### What-if: discharged too early
The grid-led battery again, but it discharges at full power from the first hour after the midday low in which
net load rises above the day's average, until it is empty.

### Simplifications
- **The operator knows the whole day in advance.** Actual net load stands in for the day-ahead forecast.
  Prices are day-ahead, which are known.
- **One charge cycle a day.** On 7 days from January to March the net-load peak came overnight or at dawn
  (00:00–07:00). A battery emptied the evening before cannot shave it.
- No degradation, no ancillary-service market, no transmission limits, and the battery does not move prices.

## 4. Metrics

| Metric | Definition |
|---|---|
| Peak net-load reduction | Highest net load of the day before the battery − after (MW) |
| Evening ramp | Largest rise in net load over 3 hours, starting between 12:00 and 19:00 (CAISO's standard ramp metric) |
| Ramp reduction | Evening ramp before − after. Charging at the start of a ramp and discharging at its end both reduce it, so it can exceed 100 MW |
| Renewable energy absorbed | MWh charged in renewable-surplus hours: curtailment > 0, or solar + wind ≥ 50% of demand |
| Curtailment avoided | Σ min(charge, curtailment), in MWh. An upper bound, because local (congestion) curtailment may not be reachable from the battery's location. A system-only (oversupply) version is also given |
| Equivalent full cycles | MWh delivered ÷ 300 MWh (one full 10%→90%→10% cycle) |
| Price spread captured | Average day-ahead LMP when discharging − average when charging, energy-weighted. A market signal, not revenue |
| Reserve available | min(power − discharge, (E − E_min) × 0.9381), in MW: what the battery could still add for one hour |

## 5. Worked examples (these are the known-answer tests)

**Grid-led, one day.** RTE 81% (0.9 each way), no reserve, starting at 200 MWh (50%).
Net load: 15.0 GW at 11:00 and 15.5 GW at 12:00; 29.0, 30.0, 28.5 and 27.0 GW at 18:00–21:00; 20 GW otherwise.
- **Charge** to 360 MWh: (360 − 200) ÷ 0.9 = 177.8 MWh from the grid, lowest net load first: 100 MW at 11:00 and 77.8 MW at 12:00.
- **Discharge** (360 − 40) × 0.9 = 288 MWh, cutting the top to one level T. 18:00 and 19:00 run at 100 MW, and 20:00 gives 288 − 200 = 88 MW, so T = 28.412 GW.
- **Result:** the day's peak falls from 30,000 to 29,900 MW, and the battery ends at 40 MWh (10%).

**Price-led, one day.** RTE 81%, no reserve, starting empty (10%). Price is $50/MWh except $10 at 12:00 and $100 at 19:00.
- **Best trade:** buy at $10 and sell at $100, worth 100 × 0.9 − 10 ÷ 0.9 = $78.9 per MWh stored. 100 MW in at 12:00 stores 90 MWh.
- **Room left at 19:00:** the hour can still deliver 111.1 − 90 = 21.1 MWh of stored energy. The next-best trade fills it: buy at $50, sell at $100 ($34.4 per MWh). That is 21.1 ÷ 0.9 = 23.5 MW in at 00:00, so 19:00 delivers the full 100 MW.
- **No other trade:** $50 → $50 never pays after losses (50 × 0.81 < 50).

## 6. Validation

`pytest` runs 61 checks:
- **Data:** completeness, daylight saving, identities, units and ranges, and the storage-charging cross-check.
- **Physics, on every hour of 2025:** SOC limits, power limits, never charging and discharging at once, the energy
  balance with losses, energy carrying from hour to hour, and the reserve held outside stress hours. These run for
  every strategy and 5 battery designs (4-hour, 8-hour, 1-hour with a big reserve, a narrow SOC band at 80% RTE, and no reserve).
- **Price-led:** never buys unless a later sale covers the losses.
- **Grid-led:** never raises a day's peak, and uses its energy every day.
- **Known answers:** the battery arithmetic and the two worked examples above.
- **Direction of each input:** more MWh never lowers the peak reduction, higher RTE never lowers delivered energy,
  a bigger reserve never raises it, and discharging too early never beats grid-led on the peak.

**Do the tests have teeth?** Planted bugs were all caught, from 1 failing test up to 13:
- charging without losses
- ignoring the reserve's power headroom
- price-led ignoring losses
- the reserve energy computed with × instead of ÷
- grid-led charging at the highest net load
- charging that creates a new peak

## 7. Grid-scale levers (plan v2)

The 100 MW battery above is the zoom-in. The dashboard's main question is grid-scale: which levers keep the
CAISO evening grid within 2025's limits as new load arrives. Code: `pipeline/levers.py`. Checks: `tests/test_levers.py`.

| Layer | Definition |
|---|---|
| Counterfactual | Net load before storage (demand − solar − wind) |
| Baseline | Counterfactual + the real fleet's charging − its discharging (2025 as it ran) |
| Targets | 2025 baseline limits: worst evening net-load peak 32.3 GW; steepest 3-hour ramp (starting 12:00–19:00) 15.5 GW |
| New load | +N MW, flat every hour (rigid), or cut by up to 50% in hours that would exceed the peak target (flexible) |

**Levers, applied in this order (fastest first), each on the net load the one before left:**
1. **Operate smarter.** The fleet as demonstrated in 2025:
   - power is the running monthly maximum of hourly discharge, up to 10.7 GW;
   - energy is the running maximum of daily delivery, up to 47.5 GWh;
   - round-trip efficiency is the measured 86.5%.

   Each battery day it delivers no more energy than the real fleet did, re-timed grid-led.
2. **Flexible data centers.** See "New load" above.
3. **Shift demand.** On days over the target, move up to S MW (at most S × 4 MWh) out of the highest hours, never
   below the target. Put the same energy back into that day's lowest hours before the peak.
4. **Build storage.** New 4-hour batteries: 85% round-trip efficiency (NREL), 10–90% state of charge. The size is
   found by bisection, to 50 MW: the smallest that keeps the year's peak at or below the target. If even 60 GW
   cannot, the gap is energy-limited.

**Grid-led storage at scale ("fill the valley, flatten the top"):**
- **Battery days** run 07:00 to 07:00, so long heat-wave evenings are not split at midnight.
- **Discharge** comes after the midday low point, cutting the highest hours to one flat level.
- **Charge** only what that discharge needs, before the peak, lifting the lowest hours to one flat level.
- **Balance:** the two levels are balanced so that the valley is never filled above the top. Charging can therefore never build a new peak.
- **Physics** is the same `simulate()` as the 100 MW battery.

**Hosting capacity** is the largest N (to 100 MW) that keeps the year's peak at or below the target for a given set of levers.

**Curtailment absorbed** is Σ min(system curtailment, extra load vs baseline) over all hours. It is an upper bound,
for system-wide oversupply only.

**Validation:**
- 12 checks in `tests/test_levers.py`, including:
  - two hand-worked days
  - the fleet never exceeds its demonstrated power or daily energy
  - grid-led storage never raises a day's peak
  - demand shifting is energy-neutral
  - more storage never raises the peak
  - the solved storage is tight
- Four planted bugs were each caught.
- The browser port (`src/lib/levers.js`) is checked against Python results on the same data (`tests/js/`).

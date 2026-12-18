# Grid Operations & Battery Dispatch Dashboard: Plan

**Status:** approved 17 Dec 2026. **Stack: option A** (Python analysis + static React front end on GitHub Pages). Phase 1 in progress.
**Brief:** *Battery Storage & Grid Optimization Engine* (pasted 17 Dec 2026)
**Visual reference:** [Data Center Energy & Resource Flow dashboard](https://sayalilamne.com/data-center-energy-dashboard/)

> **Central question:** How can battery energy storage be dispatched to support grid reliability, manage net load, integrate renewable generation and respond to changing electricity market conditions?
>
> **Viewpoint:** a CAISO grid operator. **System:** one 100 MW / 400 MWh battery on the real 2025 CAISO grid.

---

## 0. One decision first: the stack

The brief asks for Python, Pandas, Plotly and Streamlit. You also want the look and cinematic motion of the data center dashboard. That dashboard is React and Vite with hand-drawn SVG charts on GitHub Pages. The two pull in different directions.

| | **A. Python analysis + static web front end** (recommended) | **B. Streamlit + Plotly, as written in the brief** |
|---|---|---|
| Data, dispatch, metrics, validation | Python and pandas, tested with pytest | Python and pandas, tested with pytest |
| Front end | Reuse the data center dashboard's scaffold: React, Vite, SVG charts, `motion.js`, the section line, the inputs bar and the CSS | Streamlit pages with a custom CSS theme (Raleway, Inter, cards, palette) and Plotly charts |
| Look and motion | Same as the data center dashboard: blur-up title, self-drawing section line, cards gliding in, KPIs counting up, plus an animated play-through of the day | Close in fonts and colours. Motion is limited to simple fades and Plotly transitions, and each change re-runs the page, which flickers |
| Live sliders for the battery | The dispatch rules (about 150 lines) also run in the browser in JS. A test checks that JS and Python agree, like the workbook cross-check last time | Native. Python simply re-runs |
| Hosting | GitHub Pages at `sayalilamne.com/grid-battery-dispatch-dashboard/`, alongside your other projects | Streamlit Community Cloud. It sleeps when idle and takes about 30 s to wake, and it sits off your domain unless it is embedded |
| Fit with the brief | Same Python analysis. Not Streamlit, and the charts are SVG rather than Plotly (Plotly is still used for analysis figures) | Exactly as written |

**Recommendation: A.** The part that shows grid understanding (the data, the rules, the metrics and the validation) is plain, readable Python in both options. Option A reuses a front end that already exists and keeps the portfolio consistent. The JS port is small, and a test checks it against the Python.

---

## 1. Dashboard layout

There are four sections, matching the brief, under a short opening. Each section opens with a one-line "what you're looking at" and a coral **finding** sentence that answers its key questions in plain words, so the whole page reads in two minutes.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Grid Operations & Battery Dispatch                          [logo]       │
│ 100 MW / 400 MWh battery on the 2025 CAISO grid                          │
│ Three-sentence executive answer                                          │
├──────────────────────────────────────────────────────────────────────────┤
│ ●──── 1 Grid conditions ──›── 2 Battery dispatch ──›── 3 Grid impact ──›── 4 Market signals ──── Method & sources │
├──────────────────────────────────────────────────────────────────────────┤
│ Inputs bar (sticky)                                                      │
│  Day: [Spring surplus ▾] [Summer peak] [Typical] [Grid stress] [pick a date] │
│  Strategy: ○ No battery  ● Price-led  ● Grid-led      ▶ Play the day       │
│  Battery: MW ▬  MWh ▬  RTE ▬  Min SOC ▬  Max SOC ▬  Initial SOC ▬  Reserve MW ▬ │
├──────────────────────────────────────────────────────────────────────────┤
│ Section content: KPI row + finding, then cards in a grid                │
└──────────────────────────────────────────────────────────────────────────┘
```

A **"Play the day"** button runs a cursor from 00:00 to 24:00 across every chart at once. The battery tank fills and drains in step with it. This is the cinematic centrepiece, and it is also the clearest way to show cause and effect.

### Section 1: Grid conditions (questions 1 to 3)
- **KPIs:** peak demand (MW, hour), minimum net load (MW, hour), largest 3-hour evening ramp (MW, window), curtailment (MWh), solar and wind share of demand.
- **Duck chart (the main card):** demand, solar, wind and net load for the selected day. The midday solar surplus and the evening ramp are shaded and labelled, wherever the data supports them.
- **Price strip** under the duck chart, sharing its time axis: day-ahead LMP for the hour.
- **Year heatmap:** average net load by hour × month for 2025. It shows the duck deepening in spring and the peaks in summer.
- **Short explainer:** how solar reshapes net load, and why utility-scale solar shows up as generation while rooftop solar shows up as lower demand.

### Section 2: Battery dispatch (questions 4 to 6, 11 and 12)
- **MW vs MWh explainer card:** the battery drawn as a tank (400 MWh, with the usable 10–90% band and the reserve floor marked) and a pipe (100 MW wide). The worked numbers are in §4.
- **State of charge:** SOC (%) and stored energy (MWh) through the day, with the min, max and reserve bands.
- **Charge and discharge bars (MW):** charging plotted below zero and discharging above, over a faint net-load line for context. Each bar is tagged with the rule that fired, such as "Charging: solar surplus", "Holding for evening peak" or "Discharging: evening ramp".
- **Reserve capacity available (MW)** each hour.
- **What-if, discharging too early:** a toggle adds a second SOC trace for a battery that starts discharging at the first afternoon rise. It runs empty before the actual peak.
- **Dispatch log:** a collapsible table with hour, action, MW, SOC and reason.

### Section 3: Grid impact (questions 7 and 8)
- Compares the three scenarios: **A. No battery** · **B. Price-led** · **C. Grid-led**.
- **KPIs per scenario:** peak net-load reduction, evening 3-hour ramp reduction, renewable energy absorbed, curtailment avoided, equivalent full cycles.
- **Net load before and after**, plus a "change in net load (MW)" view. At 100 MW, the change is invisible on a 30 GW axis (see §6).
- **Across the whole year:** the distribution of daily peak reduction for B and C. It shows when price-led and grid-led agree, and when they diverge.
- **Trade-off scatter:** one dot per day. The x-axis is peak net-load reduction (grid benefit) and the y-axis is the price spread captured (market signal). This follows the same design as last time's energy and water trade-off chart.
- **Reality check:** what CAISO's actual battery fleet did on the same day, from real 2025 data. This anchors the illustrative rules in observed behaviour.

### Section 4: Market and operating signals (questions 9 and 10)
- **Day-ahead vs real-time LMP:** hourly day-ahead steps against the 5-minute real-time line. Renewable-surplus hours (low or negative prices) and grid-stress hours are shaded.
- **LMP vs net load:** a scatter of every 2025 hour, coloured by time of day. Price broadly follows net load, but not always (morning ramps, congestion, gas prices).
- **TOU tariff ribbon:** a separate layer, clearly labelled as the retail tariff. It shows the peak, partial-peak and off-peak blocks for one California commercial tariff, aligned under the LMP chart but never on the same axis.
- **LMP vs TOU table:** who sets it, how often it changes, what it reflects, who responds to it (a front-of-meter battery for LMP, a behind-the-meter battery for TOU), and settlement.
- **Signal to action matrix:** low or negative LMP, solar surplus, evening ramp, high LMP, grid stress and reserve shortfall, each with what the operator or battery does.

### Method & sources (after the four sections)
A short version of the methodology document, the data sources with links, the assumptions labelled *published*, *representative* or *illustrative* (as last time), and the limitations.

### How the 12 key questions map to sections

| # | Question | Answered in |
|---|---|---|
| 1 | When is demand highest? | S1 KPIs, duck chart, heatmap |
| 2 | When does solar create lower net load? | S1 duck chart (shaded surplus), heatmap |
| 3 | When does the evening ramp occur? | S1 ramp KPI and shading |
| 4 | When should a grid-scale battery charge? | S2 charge bars with reasons |
| 5 | When should it discharge? | S2 discharge bars with reasons |
| 6 | How much stored energy is available? | S2 SOC and MWh, tank card |
| 7 | How does storage reduce peak net load? | S3 before and after, peak KPI |
| 8 | How does dispatch support renewable integration? | S3 absorption and curtailment KPIs |
| 9 | How do LMP and TOU differ? | S4 ribbon and table |
| 10 | How do market signals influence operations? | S4 signal to action matrix, S3 trade-off scatter |
| 11 | What if it discharges too early? | S2 what-if toggle |
| 12 | How to balance energy and reserve? | S2 reserve band and reserve-capacity line, reserve slider |

---

## 2. Data sources

**Period:** calendar year **2025**, which is complete and matches the PPA Risk Engine. The full year is loaded so the heatmap and the annual distributions use real data. The day views focus on **featured days chosen by stated rules**, not hand-picked:

| Featured day | Selection rule |
|---|---|
| Spring surplus | Day with the most curtailment (expected in March to May) |
| Summer peak | Day with the highest demand |
| Grid stress | Day with the highest evening 3-hour net-load ramp or real-time LMP (rule to be fixed in Phase 1) |
| Typical | Day closest to the 2025 median net-load shape |

| Metric | Primary source | Resolution | Notes |
|---|---|---|---|
| System demand | CAISO Today's Outlook history (`demand.csv`, "Current demand"), CAISO's published demand | 5 min | **Phase 1 finding:** the production file's "Load" *includes* battery charging (its excess over published demand tracks fleet charging, r ≈ 0.98). Published demand excludes it, so it is the clean no-storage baseline. The production load is kept as a cross-check |
| Solar, wind | Same file | 5 min | Utility-scale only. Rooftop solar appears as lower demand, which is CAISO's convention |
| Net load | Calculated: published demand − solar − wind (solar and wind from the production file) | 5 min → hourly | Net load *before any storage*. CAISO's own net-load column includes storage charging and is kept as a cross-check |
| Curtailment (solar, wind) | Same file | 5 min | Split into local (congestion) and system (oversupply) where the file allows |
| Day-ahead LMP | CAISO OASIS `PRC_LMP`, DAM, **SP15 trading hub** (`TH_SP15_GEN-APND`) | Hourly | 2025 raw files already exist in the PPA Risk Engine and can be reused with their fetch script |
| Real-time LMP | CAISO OASIS `PRC_INTVL_LMP` (5-min RTD) at the same hub, or via GridStatus | 5 min | Hourly averages for dispatch; full 5-minute line in Section 4 |
| LMP components | OASIS (energy, congestion, loss) | Hourly | Explainer only |
| Actual battery fleet output | CAISO fuel mix ("Batteries") via GridStatus `CAISO.get_fuel_mix` | 5 min | Section 3 reality check |
| TOU periods | **PG&E Schedule B-19**, Sheet 15 (verified): summer peak 4–9 pm and partial-peak 2–4 pm and 9–11 pm; winter peak 4–9 pm and super off-peak 9 am–2 pm in March to May | Time blocks | Time windows only. See `docs/SOURCES.md` |
| Industry examples | Project and agency pages (see §3) | — | Every one is cited and checked before it is used |

**Data rules from the brief, applied in Phase 1:**
- No fabricated data.
- Any metric that can't be sourced reliably is either labelled *illustrative* or dropped.
- Time is stored in UTC and shown in Pacific prevailing time. CAISO uses hour-ending labels, so the 23-hour and 25-hour daylight saving days need care.
- Each source gets a data quality report: row counts, gaps, duplicates, units (MW vs MWh, $/MWh) and plausible ranges.

---

## 3. Battery assumptions

| Parameter | Default | Configurable | Basis |
|---|---|---|---|
| Power | 100 MW | yes | Brief |
| Energy | 400 MWh (4 h) | yes | Brief. The 4-hour duration reflects California Resource Adequacy counting rules (to cite) |
| Round-trip efficiency | 88% → one-way √0.88 = 93.8% each way | yes | Brief. Compare NREL ATB and PNNL storage cost and performance figures (to cite) |
| SOC limits | 10% to 90% | yes | Brief |
| Initial SOC | 50% at 00:00 each day | yes | Brief. Each day is run on its own (see §4) |
| Reserve held | 20 MW for 1 hour (proposed) | yes | Illustrative. Stands in for an operating-reserve obligation |

**Worked numbers for the MW vs MWh explainer** (default settings):
- **MW is the pipe** (how fast energy can flow). **MWh is the tank** (how much energy is stored).
- Nameplate 400 MWh ÷ 100 MW = 4 hours. This "4-hour" rating describes the nameplate, not what can actually be delivered.
- Usable energy is 80% of 400 MWh = **320 MWh**, between 40 and 360 MWh.
- Delivered to the grid from a full usable tank: 320 × 0.938 = **300 MWh**, which is **3.0 hours** at 100 MW.
- To refill 320 MWh: 320 ÷ 0.938 = **341 MWh** drawn from the grid, which is **3.4 hours** at 100 MW.
- A 20 MW, 1-hour reserve needs 20 ÷ 0.938 = 21.3 MWh held above the minimum, which puts the reserve floor at **15.3% SOC**.

**Industry examples to verify and cite in Phase 1** (candidates, not yet confirmed):
- AES Alamitos battery, Long Beach. Reported as 100 MW / 400 MWh, which is the same size as ours.
- Vistra Moss Landing. Large 4-hour lithium-ion. The January 2025 fire is relevant context for safety and reserve.
- Terra-Gen Edwards & Sanborn. Large solar plus storage.
- CAISO's own figures on installed battery capacity and fleet behaviour.

---

## 4. Dispatch methodology

Dispatch is hourly and runs each day independently, starting at the initial SOC. It uses transparent rules and no optimizer. Every hour obeys the same physical limits:

```
charge_t, discharge_t ≥ 0, never both in the same hour, each ≤ P_max
E_{t+1} = E_t + charge_t·η_c·1h − discharge_t/η_d·1h
E_min ≤ E_t ≤ E_max      (10% and 90% of MWh)
E_t ≥ E_reserve          (reserve floor), released only in grid-stress hours (grid-led)
Net load after battery = net load + charge − discharge
```

**A. No battery.** Net load from CAISO's published demand, which excludes storage charging, minus solar and wind: the 2025 grid before any storage acts. The real fleet's effect is shown separately from its measured output, and our 100 MW battery is added on top of scenario A.

**B. Price-led.** The battery looks only at the **day-ahead LMP**, which is known the day before.
1. Rank the day's hours by price.
2. Charge in the cheapest hours and discharge in the most expensive, for enough hours to cycle the usable energy once.
3. Trade a charge and discharge pair only if `discharge price × RTE > charge price`.
4. Charging must come before discharging, and the SOC simulation enforces it.
5. Respect the same reserve floor as grid-led, so the comparison is fair.

**C. Grid-led.** The battery looks at **net load, renewables, ramp and SOC**.
1. **Charge** first in hours with curtailment, then in the lowest net-load hours of the solar window, up to the max SOC.
2. **Hold** between the solar window and the evening ramp. SOC is protected, and the reserve floor is always kept.
3. **Discharge** across the evening ramp and peak, capping net load at a level T. T is chosen so the available energy just covers the peak ("flatten the top"). With a 100 MW unit, this means the highest net-load hours, with the steepest ramp hours first.
4. **Release the reserve** only in grid-stress hours (net load in the top ~2% of the year, or a stress signal; rule fixed in Phase 1).

**What-if: discharging too early.** This is the grid-led battery, but it starts discharging at full power when net load first rises above its daily average. The test shows whether it runs empty before the peak, and how much peak and ramp support is lost.

**Simplifications, stated on the page:**
- Perfect knowledge of the day: actual net load stands in for the day-ahead forecast.
- One cycle a day.
- No degradation.
- No ancillary-service market.
- The battery doesn't move prices.

---

## 5. Metrics

| Metric | Definition |
|---|---|
| Peak net-load reduction | max(NL_A) − max(NL_after), in MW and as a percentage |
| Evening ramp | Largest 3-hour upward change in net load between 12:00 and 22:00 (CAISO's standard ramp metric). 1-hour value shown too |
| Ramp reduction | Ramp_A − Ramp_after |
| Renewable energy absorbed | MWh charged in hours with curtailment or with solar + wind ≥ a set share of demand |
| Curtailment avoided | Σ min(charge_t, curtailment_t). An upper bound, because local congestion curtailment may not be reachable from the battery's location |
| Stored energy available | E_t − E_min (MWh), and E_t − E_reserve |
| Reserve capacity available | min(P_max − discharge_t, (E_t − E_min)·η_d / 1h) in MW |
| Utilization | Equivalent full cycles (discharged MWh ÷ usable MWh), hours charging, discharging and idle, efficiency losses (MWh) |
| Price spread captured | Average discharge LMP − average charge LMP ($/MWh). Shown as a market signal, **not** as revenue |

No revenue, NPV or investment metrics, as the brief asks.

---

## 6. A scale problem to design around

CAISO's peak demand is on the order of 40 GW and its evening ramps are many GW. A 100 MW battery shifts system net load by a few tenths of a percent, which is invisible on a system-wide chart. The plan handles this honestly:

1. **Show the change, not just the totals.** Section 3 plots the "change in net load (MW)", and the KPIs give MW alongside the percentage.
2. **Use real fleet data for system-scale impact.** CAISO's actual battery fleet output in 2025 shows what storage does to net load at scale, with no modelling needed.
3. **Optional, decided after Phase 2:** scale the same rules to fleet size as an *illustrative* view, flagged clearly. It is not a forecast, and it ignores the effect of the batteries on prices.

---

## 7. Visual plan

The visual system is the data center dashboard's, reused:
- White editorial page, with Raleway for text and Inter for data.
- Thin rounded cards.
- The sticky section line with a self-drawing rule and chevrons that light up coral as you move.
- Blur-up title reveal, cards that glide in and fade behind the header, and KPIs that count up.
- `prefers-reduced-motion` respected.

**New motion for this project:**
- The duck chart draws left to right on load, and the solar area rises into it.
- "Play the day": a shared time cursor, with the tank filling and draining and the KPIs ticking as it moves.
- Switching between scenarios morphs one line into the other rather than cutting.

**Colour (to be checked with the dataviz palette validator before building):** the same red-to-blue family with a coral accent.

| Role | Proposed |
|---|---|
| Demand | ink `#111` |
| Net load | strong blue `#2166ac` |
| Solar | muted amber (new, to validate) |
| Wind | light blue `#92c5de` |
| No battery (A) | warm grey `#8b857d` |
| Price-led (B) | crimson `#b2182b` |
| Grid-led (C) | mid blue `#4393c3` |
| Charging / discharging | blue / coral |
| Findings, result numbers | coral ink `#b8452f` |

---

## 8. Validation (before any dashboard work)

**Data**
- 8,760 hours.
- The 23-hour and 25-hour daylight saving days are handled correctly.
- No gaps, or each filled gap is logged.
- Solar is about zero at night.
- The net-load identity holds against CAISO's own net-load column.
- Annual totals are close to CAISO's published 2025 figures (curtailment, peak demand).
- CAISO files agree with GridStatus.

**Dispatch invariants** (every day of 2025, for a grid of parameter values)
- SOC stays within its limits.
- |P| ≤ P_max.
- The energy balance including losses holds exactly.
- The battery never charges and discharges in the same hour.
- The reserve floor holds except in stress hours.
- Price-led only trades when the spread covers the losses.

**Known answer:** one day calculated by hand in the methodology document. The code must match it exactly.

**Direction of each input**
- More MWh never lowers the peak reduction.
- Higher RTE never lowers the energy delivered.
- A larger reserve never raises the discharge.
- The too-early case never beats grid-led on peak reduction.

**Teeth:** plant bugs, as last time, and confirm the tests catch them.

**Option A only:** the JS dispatch matches the Python to within 1e-6 on all featured days and a grid of parameter values.

---

## 9. Deliverables and repository

1. Interactive dashboard (GitHub Pages under option A, Streamlit Cloud under option B).
2. `docs/METHODOLOGY.md`: concise methodology and assumptions.
3. A clean GitHub repository. The README follows the previous project's standard: business problem, use case, methodology, data, architecture, results, validation, limitations, demo, roadmap.
4. `docs/EXECUTIVE_SUMMARY.md`: one page of operational insights. Its numbers are written only after the analysis.

```
data/raw/            CAISO and GridStatus downloads, unchanged
data/processed/      grid_2025_hourly.csv, data_quality_2025.json
pipeline/            fetch_*.py, build_dataset.py, dispatch.py, metrics.py, export.py
tests/               test_data.py, test_dispatch.py (pytest)
src/                 front end: lib/dispatch.js, components/, index.css   (option A)
public/data/         compact JSON exported by the pipeline                (option A)
docs/                PLAN.md, METHODOLOGY.md, EXECUTIVE_SUMMARY.md, images/
```

---

## 10. Phases (incremental, as the brief asks)

| Phase | Work | Checkpoint with you |
|---|---|---|
| **0. Plan** | This document | Approve the plan and choose the stack |
| **1. Grid data** | Fetch, clean and validate the 2025 data. Pick the featured days by rule. Verify the citations | A data quality report and static charts answering questions 1 to 3 |
| **2. Dispatch and metrics** | Python rules, metrics and pytest invariants. Too-early what-if. Annual runs | A results table answering questions 4 to 8, 11 and 12. Decide on the fleet view in §6 |
| **3. Dashboard** | Sections 1 to 4, inputs bar, motion, and the JS cross-check (option A) | Review on a local preview |
| **4. Docs and launch** | Methodology, executive summary, README, cover images, CI deploy | Go-live |

## 11. Out of scope

Investment or financial modelling, LP or MILP optimization, ancillary-service co-optimization, degradation economics, forecasting models, multiple nodes, and the battery moving prices.

## 12. Open items for you

1. ~~**Stack:** A or B (see §0).~~ **Decided: A.**
2. **Year:** 2025 (recommended, matches the PPA Risk Engine) or 2026 to date.
3. **Price location:** SP15 trading hub (recommended) or NP15.
4. **Reserve default:** 20 MW for 1 hour, or another figure.

# Grid Operations & Battery Dispatch – Dashboard

**CAISO grid · 44 GW peak · every hour of 2025.** A planning tool for grid operators and utility planners to keep
California's evening grid reliable as solar and new data-center demand grow: which levers close the gap, and how fast.

**Live dashboard:** https://sayalilamne.com/grid-battery-dispatch-dashboard/

[![The dashboard: the 21 August summer peak, before and after the levers](docs/images/cover.png)](https://sayalilamne.com/grid-battery-dispatch-dashboard/)

**Contents:** [Business problem](#1-business-problem) · [Use case](#2-use-case) · [Methodology](#3-methodology) · [Data sources](#4-data-sources) · [Technical architecture](#5-technical-architecture) · [Results](#6-results) · [Validation](#7-validation) · [Limitations](#8-limitations) · [Live demo](#9-live-demo) · [Future roadmap](#10-future-roadmap) · [Run it locally](#run-it-locally)

## 1. Business problem
California has too much solar at noon and not enough flexible power at 7 pm. In 2025:
- Net load (demand minus wind and solar) typically climbed **19.3 GW in 3 hours** each evening before batteries. CAISO's real battery fleet cut that to about 10.3 GW.
- **3.8 TWh** of wind and solar was curtailed.

New data-center load makes the evening harder, because every MW of flat load adds a MW to the peak.

**The decision:** which levers keep the evening grid within 2025's limits as new load arrives, in what order,
and how much new storage is really needed?

## 2. Use case
- **Grid operators and planners** (CAISO, the CPUC, utilities): which lever to pull first, and how much storage to procure.
- **Energy teams planning large new loads**, such as data centers: what flexibility is worth to the grid, and to their connection date.

## 3. Methodology
An hour-by-hour replay of the real 2025 grid. Simple, transparent rules, not an optimizer.

| Layer | What |
|---|---|
| Counterfactual | 2025 with no storage |
| **Baseline** | 2025 as it ran, with CAISO's real battery fleet |
| **Targets** | 2025's own limits: worst evening peak **32.3 GW**, steepest 3-hour ramp **15.5 GW** |
| Lever 1: operate smarter | The same fleet, delivering the same energy each day, re-timed grid-led |
| Lever 2: flexible data centers | New load that cuts use in the few hours that would break the target |
| Lever 3: shift demand | Demand response and TOU move load out of the evening |
| Lever 4: build storage | New 4-hour batteries, solved for the smallest amount that meets the target |
| Stress test | +N GW of new data-center load: the CEC's 2025 IEPR forecast for 2030 (**+1.8 GW**, central), or signed utility agreements (**+5.1 GW**, high) |
| Zoom-in | One 100 MW / 400 MWh battery: MW vs MWh, state of charge, reserve, price-led vs grid-led |

The full method is in [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## 4. Data sources
- **CAISO:**
  - Today's Outlook: demand, fuel mix and battery-fleet output.
  - Production & Curtailments 2025.
  - OASIS day-ahead and real-time LMP at SP15.
- **California Energy Commission:** 2025 IEPR data-center forecast and the utilities' signed agreements.
- **CAISO 2025 Summer Loads and Resources Assessment:** today's demand response, for scale.
- **NREL ATB and EIA:** battery round-trip efficiency.
- **PG&E Schedule B-19:** time-of-use periods.
- **Duke Nicholas Institute:** the flexible-load benchmark.

Illustrative sizes are labelled as such. Details are in [docs/SOURCES.md](docs/SOURCES.md).

## 5. Technical architecture
- **Python (`pipeline/`):** fetches and validates the data, then holds the reference battery and lever rules and the checks.
- **React and Vite front end (`src/`):** hand-drawn SVG charts. It runs the same rules live in the browser, re-running all 8,760 hours in about half a second when an input changes.
- **Deployment:** GitHub Actions runs every check, then deploys to GitHub Pages.

```
CAISO files and OASIS API ─▶ fetch_*.py ─▶ build_dataset.py (hourly, checks) ─▶ grid_conditions.py
   ─▶ run_dispatch.py (100 MW battery) + run_levers.py (levers, solved storage) ─▶ export_web.py
   ─▶ public/data/grid_2025.json ─▶ React dashboard (src/lib re-runs the rules live)
```

## 6. Results

| New load the 2025 grid can host without a higher evening peak | |
|---|---|
| Operate today's fleet smarter (no new hardware) | **1.3 GW** |
| + 1 GW of demand response | 2.1 GW |
| + any amount of 4-hour storage | 5.3 GW (energy-limited) |
| Flexible data centers, with all levers | **7.1 GW** |

- **CEC 2030 forecast (+1.8 GW):** operating the fleet smarter and 1 GW of demand response hold the evening peak with **no new storage**. Flexible data centers would cut back in just 5 hours a year. The catch: the worst 3-hour ramp ends about 0.9 GW steeper than in 2025.
- **Signed agreements (+5.1 GW):** 7.3 GW of storage if rigid, 0.85 GW if flexible. Flexible ones would cut back in 69 hours, 0.21% of their energy.
- **Beyond about 5.3 GW of rigid load,** 4-hour batteries cannot hold the line on the September heat wave. The evening needs more energy than the day has spare to store.

## 7. Validation
- **73 Python checks:**
  - data completeness, units and daylight saving
  - battery physics on every hour
  - each lever does only what it says
  - known-answer days worked by hand
  - each input moves results in the right direction
- **Planted bugs:** nine deliberate errors in the rules were each caught.
- **Browser cross-check:** the dashboard's JavaScript reproduces the Python results on the same data (8 checks).
- **Independent recompute:** the headline numbers were recomputed with pandas alone and in an Excel workbook. All match.
- **Reproducible:** re-running the pipeline from the raw CAISO files regenerates every output unchanged.

The full audit (architecture, code, maths, tests, data and front end) is in [docs/AUDIT.md](docs/AUDIT.md).

## 8. Limitations
- **Perfect foresight:** the model knows each day in advance, so "operate smarter" is an upper bound.
- **One charge cycle a day.**
- **No transmission:** no line limits or location, though 83% of 2025 curtailment was local congestion.
- **No price feedback:** prices do not react to the batteries.
- **Illustrative sizes:** the 1 GW of new demand response and 50% data-center flexibility.
- **Ramp vs peak:** peak-first scheduling can steepen the worst ramp by about 1 GW.
- **Two efficiencies:** the 100 MW zoom uses the brief's 88% round-trip efficiency; new grid storage uses NREL's 85%; the real fleet measured 86.5%.

## 9. Live demo
Start with the **Executive summary**: the results against the targets, and the baseline and assumptions behind them. Then open the dashboard and pick a day, or select one on the year map. Press **Play the day**. Then set the new data-center
load and the levers, and read the gap waterfall. **Recommendation & delivery** turns the results into a decision
memo, with who owns each lever and how long each takes.

## 10. Future roadmap
- Locate storage and flexible load where curtailment and congestion are.
- Add forecast error and a second daily cycle.
- Model multi-day heat waves and longer-duration storage.
- Add a utility-level view.

## Run it locally
```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest -q          # Python checks
npm install && npm test && npm run dev  # browser cross-check, then the dashboard
```
To rebuild the data from CAISO, run the `pipeline/` steps in this order:
1. `fetch_*.py`
2. `build_dataset.py`
3. `grid_conditions.py`
4. `run_dispatch.py`
5. `run_levers.py`
6. `export_web.py`

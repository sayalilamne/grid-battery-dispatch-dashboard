# Technical audit

**Scope:** the whole repository: data pipeline, battery and lever models, tests, data and the dashboard.
**Date:** 18 December 2026. **Method:** read every module, ran every test, recomputed the headline numbers with a
separate script that uses only pandas (not the project's code), re-ran the whole pipeline from the raw CAISO files,
checked the cited sources against the primary documents, and used the live dashboard at desktop and phone widths.

**Status key:** ✅ fixed in this audit · 🟡 open, documented · ⚪ by design (and why)

## Summary

The model is sound. Every independent recompute matched. All tests pass. The pipeline regenerates every published output from the raw files.

The audit found five things worth changing:
1. **Outdated central case (✅ fixed).** It used the CEC's June 2025 forecast (+2.3 GW). The final 2025 IEPR forecast is +1.8 GW by 2030.
2. **Ramp figures that looked contradictory (✅ fixed).** A "typical" ramp measured before batteries (19.3 GW) sat next to a "worst" ramp target measured after them (15.5 GW).
3. **No error state (✅ fixed).** If the data failed to load, the page stayed on "Loading…" forever.
4. **The evening-ramp rule is written three times (🟡 open).** Two Python versions and one JavaScript version.
5. **Two efficiency assumptions (⚪ by design).** The 100 MW battery uses 88%, new storage 85%. Both are now explained side by side.

## 1. Architecture

| Layer | Where | Notes |
|---|---|---|
| Ingestion | `pipeline/fetch_outlook.py`, `fetch_production.py`, `fetch_lmp.py` | Public CAISO files and OASIS API; retries, throttling, raw files saved unchanged |
| Cleaning and checks | `pipeline/build_dataset.py` | 5-minute → hourly, UTC keys, daylight saving, 11 quality checks written to `data_quality_2025.json` |
| Grid analysis | `pipeline/grid_conditions.py` | Ramps, featured days chosen by stated rules |
| Calculation: 100 MW battery | `pipeline/dispatch.py`, `metrics.py`, `run_dispatch.py` | Physics in one function, `simulate()`; plans can only ask, physics decides |
| Calculation: grid levers | `pipeline/levers.py`, `run_levers.py` | Reuses `simulate()` and the water-fill from `dispatch.py` |
| Solving | `levers.Grid.storage_needed`, `run_levers.hosting_capacity`, `_water_fill` | Bisection searches, not an optimizer |
| Export | `pipeline/export_web.py` | Rounded data for the browser, plus a Python reference for the JS tests |
| Visualization | `src/` (React 18 + Vite 5, hand-drawn SVG) | `src/lib/dispatch.js` and `levers.js` port the rules, so inputs re-run all 8,760 hours live |
| Validation | `tests/*.py` (pytest), `tests/js/` (node:test) | 73 + 8 checks; GitHub Actions runs both before every deploy |

**Entry points:** `npm run dev` / `npm run build` (site); `pipeline/*.py` in order (data); `pytest`, `npm test` (checks); `.github/workflows/deploy.yml` (CI and deploy).

| Finding | Status |
|---|---|
| The rules exist twice, in Python and JavaScript. That is the price of a static site that recomputes live. Drift is caught by `tests/js/crosscheck.test.js`, which compares the JS results with Python on identical rounded data, including hourly charge and discharge on the featured days and the reasons | ⚪ by design |
| The evening-ramp rule is written in three places: `grid_conditions.evening_ramp`, `levers.evening_ramps` and `src/lib/levers.js`. They agree (the same 15,479 MW target falls out of each), but a change to the 12:00–19:00 window would need three edits | 🟡 open: make `levers.py` import one shared function |
| Modules are separated by job: physics (`simulate`), plans, metrics, runners. Coupling is low. One exception: `metrics.py` imports `grid_conditions.evening_ramp`, a sensible reuse | ⚪ |

## 2. Code quality

| Finding | Status |
|---|---|
| Naming, docstrings and units are clear. Every module opens with its conventions (sign, units, timestamps) | ⚪ |
| **Hardcoded assumptions.** Scenario sizes live in `run_levers.py` (`DC_CASES`, `SHIFT_MW`, `FLEX_SHARE`) and are repeated in the front end (`App.jsx` defaults, `InputsBar.jsx` presets). All are labelled illustrative or sourced, but a change must be made in both places | 🟡 open: read the presets from `levers_summary_2025.json` |
| **Input validation.** `Battery` does not reject impossible values (for example `soc_min > soc_max`). The dashboard sliders cannot produce them, and `dispatch.run` rejects unknown strategies | 🟡 open: add a `__post_init__` check |
| **Error handling.** The fetch scripts retry and fail loudly. `build_dataset.py` raises on an ambiguous daylight-saving time rather than guessing. The dashboard had no error state | ✅ the dashboard now shows an error message if the data cannot load |
| **Configuration.** No central config file. Constants sit beside the code that uses them, with comments and sources | ⚪ acceptable at this size |
| **Dependencies.** `npm audit`: 0 vulnerabilities. Python pins ranges (`pandas>=2.1,<2.3`, `numpy<2.1`). CI uses Python 3.12, local development 3.9; both pass | 🟡 add a pip lock file if the project grows |
| **Security.** No secrets or keys. Requests send a generic User-Agent. Static site, no server, external links use `rel="noopener"` | ⚪ |

## 3. Technical and mathematical correctness

**Recomputed independently** (pandas only, from `grid_2025_hourly.csv`):

| Quantity | Published | Recomputed |
|---|---|---|
| Hours in 2025 (local) | 8,760 | 8,760 (no duplicate UTC hours; 9 Mar has 23 h, 2 Nov 25 h) |
| Net load identity: net load = demand − solar − wind | holds | max error 0.001 MW (rounding) |
| Peak target: highest baseline net load | 32,304 MW | 32,304 MW, 21 Aug 7 pm |
| Ramp target: steepest 3-hour evening rise, baseline | 15,479 MW | 15,479 MW, 7 Mar |
| Typical evening ramp before batteries (median) | 19.3 GW | 19,268 MW |
| Typical evening ramp as it ran (median) | 10.3 GW | 10,318 MW |
| Fleet round-trip efficiency | 86.47% | 12,291 GWh out ÷ 14,214 GWh in = 0.8647 |
| Curtailment | 3.8 TWh | 3.766 TWh; system 16.5%, local 83.5% |
| Grid-stress threshold (top 2% of hours) | 30,275 MW | 30,275 MW, 176 hours |
| Day-ahead price vs net load correlation | 0.87 | 0.872 |
| 100 MW battery: deliverable from 10–90% at 88% RTE | 300.2 MWh, 3.0 h | 320 × √0.88 = 300.2 MWh |

**Units, signs and time:**
- **Units:** MW are hourly means, so a value is also the MWh in that hour.
- **Battery sign:** discharge is positive, matching CAISO's own `Batteries` column.
- **Time:** every timestamp is the start of its hour, keyed in UTC. CAISO's "hour ending" convention is converted, and both daylight-saving days are handled and tested.

| Finding | Status |
|---|---|
| **Ramp figures looked contradictory.** The Overview showed a 19.3 GW "typical" ramp (net load before batteries), while the ramp target was 15.5 GW (after the real fleet). A reader sees a typical value above the worst | ✅ relabelled "before batteries", with the 10.3 GW after the fleet shown beside it |
| **Two efficiency assumptions.** The 100 MW zoom uses the brief's 88% round-trip efficiency; new grid storage uses NREL's 85%; the real fleet measured 86.5%. Each is sourced, and the zoom has a slider from 80% to 92% | ⚪ explained in the methodology |
| **Assumptions that move results most.** Perfect foresight (an upper bound for scheduling, worth up to 1.3 GW of hosting capacity); flexible share (50%); demand-response size (1 GW); battery days starting at 07:00. Each is stated on the Executive summary | ⚪ |
| **Curtailment absorbed** counts any extra load in a curtailed hour, including the new data centers themselves. It is an upper bound, and the table footnote says so | ⚪ |
| **Boundary conditions.** With no new load the gap is 0 and storage is 0. Above about 5.3 GW of rigid load storage is "Not reachable" and the page says why. Both were tested in the live dashboard | ⚪ |

## 4. Testing and validation

**Result:** `pytest` 73 passed; `npm test` 8 passed; no failures to report.

**What the tests cover:**
- Known-answer days worked by hand.
- The physics, in every hour of the year.
- Results move the right way when an input moves: more energy never cuts the peak less; a bigger reserve never delivers more.
- The levers are energy-neutral and stay within the fleet's limits.
- The solved storage is tight: 50 MW less fails the target.

These check outcomes, not implementation details.

**Planted bugs:** nine deliberate errors in the Python rules and two in the JS port were each caught.

| Gap | Status |
|---|---|
| Fetch scripts have no tests. They need the network; their outputs are checked by `test_data.py` and the data-quality report | ⚪ |
| `metrics.annual()` and `run_levers.hosting_capacity()` are tested only through their outputs (`test_outputs_tell_a_consistent_story`) | 🟡 add a small known-answer test |
| No front-end tests of the React components. The calculations they show are cross-checked; the layout was checked by hand at desktop and phone widths | 🟡 a Playwright smoke test would catch a blank page |
| **Independent cross-validation.** The companion workbook rebuilds the key numbers in Excel formulas (a 21 Aug battery day, the fleet efficiency, the targets) and matches them to Python | ✅ added with this audit |

## 5. Data integrity and reproducibility

| Dataset | Source and vintage | Checks |
|---|---|---|
| Demand, solar, wind, net load | CAISO Production and Curtailments 2025 (5-min) | Net-load identity holds to 0.001 MW; solar near zero at night |
| Curtailment, local and system | CAISO bulk file June–December 2025, covering the full year | Jan–May rows match the main file |
| Battery fleet output, demand | CAISO Today's Outlook history, daily files for 2025 | Load minus published demand tracks fleet charging (correlation above 0.95) |
| Day-ahead and real-time LMP, SP15 | CAISO OASIS `PRC_LMP` (DAM) and `PRC_INTVL_LMP` (RTM) | 105,120 real-time intervals, complete |
| Data-center forecast | CEC 2025 IEPR: +1.8 GW by 2030, +4.9 GW by 2040 (CAISO issue paper, 30 Jan 2026) | ✅ verified in the primary document; replaces +2.3 GW (June 2025) |
| Signed data-center agreements | CEC methodology memo: 5,086 MW signed, 9,587 MW active applications, 8,604 MW inquiries (Dec 2025) | ✅ verified. The CEC counts 70% of signed capacity at a 67% utilization factor in its baseline, so 5.1 GW is a high case |
| Demand response | CAISO 2025 Summer Loads and Resources Assessment: about 1.1 GW modelled in June to September, dispatchable only in evening peak hours | ✅ verified; the 1 GW lever is illustrative and comes on top of today's DR |

**Missing values:** one hour, the repeated 1 am on 2 Nov, is absent from Today's Outlook. It is interpolated and logged in the data-quality report. Nothing else is missing.

**Reproducibility:** the raw downloads (about 120 MB) are not committed. The `fetch_*.py` scripts rebuild them. I re-ran the full pipeline from the raw files during this audit (`build_dataset.py` → `export_web.py`, about 4 minutes). **Every committed output regenerated byte for byte**: `git status` showed no change to any file in `data/processed/` or `public/data/`.

The central case was then moved to +1.8 GW (`run_levers.py`, `export_web.py`) and both scripts were re-run; that change is the only difference in the outputs.

## What changed in the results (central case, +1.8 GW instead of +2.3 GW)

| | Before (+2.3 GW, June 2025) | After (+1.8 GW, 2025 IEPR) |
|---|---|---|
| Gap after operating smarter | 0.95 GW | 0.45 GW |
| New storage needed, rigid | 0.35 GW | **none** (1 GW of demand response closes it) |
| Hours flexible data centers would cut | 6 | 5 |
| High case, +5.1 GW signed | 7.3 GW rigid, 0.85 GW flexible | unchanged |
| Hosting capacity | 1.3 / 2.1 / 5.3 / 7.1 GW | unchanged (independent of the case) |

The story gets sharper, not weaker: the current forecast fits inside what the fast levers can host; the signed pipeline does not.

## 6. Front end and user experience

| Finding | Status |
|---|---|
| **Controls drive the model.** Every input re-runs all 8,760 hours in the browser (about half a second). Checked: +6 GW rigid shows "Not reachable" and the unlimited-storage bar; flexible solves at 1.85 GW | ⚪ |
| **Responsive.** At phone width, charts get a legend above them, hour labels thin out and nothing overflows | ⚪ |
| **Loading and error states.** "Loading" had no error branch | ✅ an error message, announced to screen readers |
| **Accessibility.** Charts have text labels (`role="img"`); tooltips open on focus; colours pass the colour-blind check. The year heatmap is mouse-only, but the date picker offers the same choice by keyboard | 🟡 make heatmap cells focusable |
| **Unclear metrics.** The ramp labels (see section 3), and the central case (see section 5) | ✅ |
| **Empty states.** With no new load, the waterfall and summary say "2025 sits exactly on its own target" instead of showing empty bars | ⚪ |

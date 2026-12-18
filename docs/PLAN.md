# Grid Operations & Battery Dispatch – Dashboard: Plan (v2)

**Status:** complete and live at https://sayalilamne.com/grid-battery-dispatch-dashboard/ (18 Dec 2026). v2 replaced the v1
plan of 17 Dec ([archive/PLAN_v1.md](archive/PLAN_v1.md)), lifting the question from one battery to the grid operator's decision.
The audit ([AUDIT.md](AUDIT.md)) moved the central case to the CEC's 2025 IEPR forecast (+1.8 GW by 2030).
**Stack:** Python analysis and tests. React and Vite front end reused from the data center dashboard. GitHub Pages.

## The question

> **California has too much solar at noon and not enough flexible power at 7 pm. Which levers (smarter battery
> scheduling, shifting demand, building more storage) keep the evening grid within today's limits as new
> data-center load arrives, without wasting clean energy?**

- **Viewpoint:** CAISO grid operator and planner.
- **Grid:** the CAISO balancing area, all of 2025, hourly, real data.

## Root cause (from the data)

- **Root cause: a time mismatch caused by high solar.**
  - Net load before storage was negative in 729 hours.
  - The typical evening 3-hour ramp is about 19 GW.
  - 3.77 TWh of renewable energy was curtailed.
- **Amplifier: load growth, data centers above all.** A flat 24/7 load fills the midday dip but raises the evening peak by its full size.
- **Hidden constraint:** 83% of 2025 curtailment was *local* (transmission congestion), not system-wide oversupply.
- **Why speed matters:** new resources wait years in interconnection queues, so the faster levers go first.

## Scenarios

| Layer | What | Source |
|---|---|---|
| Counterfactual: "the problem" | 2025 with no storage | Measured net load before storage |
| **Baseline: "today"** | 2025 as it ran, with CAISO's real battery fleet | Measured fleet output |
| **Targets** | Keep the grid within 2025's limits: other resources never cover a higher evening peak, or a steeper 3-hour ramp, than in 2025 | Set from the data |
| Lever 1: **operate smarter** | The same fleet, at its demonstrated power and energy, scheduled grid-led | Fleet size measured from the data |
| Lever 2: **shift demand** | Demand response and TOU move up to X GW of evening use to the same day's quietest hours | Illustrative size |
| Lever 3: **build more** | Add X GW of 4-hour batteries, scheduled grid-led | Rules sized up |
| **Stress test** | +N GW of new data-center load, **rigid** (flat 24/7) or **flexible** (cuts use in the hours that would break the target) | Illustrative size |
| **Combined: gap waterfall** | Levers stacked fastest first, each applied to what the one before left. The storage still needed is solved for | |
| **Zoom-in** | One 100 MW / 400 MWh battery, the size of AES Alamitos: MW vs MWh, state of charge, reserve, price-led vs grid-led, discharging too early | Phase 2 results |

**Battery efficiency**
- New batteries default to **85%** round-trip efficiency, the NREL ATB planning value.
- The CAISO fleet uses its own **measured 2025 ratio of energy out to energy in: 86.5%**.
- The range is 82% (EIA, measured 2019) to 88% (the brief).

## Dashboard: five stops (the same structure in every portfolio dashboard)

1. **Overview:** problem, target and answer in 3 lines, 3 headline numbers, how to use.
2. **Executive summary:** the gap to each target, plus the baseline and assumptions behind it.
3. **Dashboard:**
   - Inputs bar: featured day, lever sizes, data-center stress test, battery settings for the zoom-in.
   - **The problem:** the duck curve, counterfactual vs baseline, the year heatmap.
   - **The fix:** overlapping time series for each lever, "Play the day", and the gap waterfall.
   - **Impact vs target:** peak, ramp, curtailment, and the days still missing each target.
   - **Zoom-in on one battery:** the MW vs MWh tank, state of charge, reserve, and the too-early what-if.
   - **Market and policy signals:** LMP vs TOU, and where demand response and TOU fit as levers.
4. **Recommendation & delivery:**
   - Decision memo: problem, goals and non-goals, options, recommendation, risks.
   - What it would take: owners (CAISO market rules and FERC, CPUC, utilities, CEC, developers, large customers), time to deliver, dependencies.
5. **Method & sources:** scope, assumptions, data, validation, limitations.

## Phases

| Phase | Work | Status |
|---|---|---|
| 1 | 2025 CAISO data, quality checks, featured days | Done |
| 2 | 100 MW battery rules, metrics, tests | Done |
| 2b | Fleet size from the data, levers, stress test, waterfall, targets, tests | Done |
| 3 | Dashboard (the five stops), with a JavaScript port of the rules cross-checked against the Python | Done |
| 4 | README (the standard 10 sections), executive summary, decision memo, GitHub Pages deploy | Done |
| 5 | Audit, verified sources, study guide and workbook | Done |

## Out of scope

Revenue and investment modelling, optimization solvers, ancillary-service markets, transmission flows and
siting, forecast error, and prices reacting to batteries.

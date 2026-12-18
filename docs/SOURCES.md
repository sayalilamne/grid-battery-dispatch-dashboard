# Sources and references

Every number on the dashboard is either **measured** (CAISO data), **published** (a cited document),
**brief** (an assumption set by the project brief) or **illustrative** (my own assumption, flagged on the page).

## Data (all for calendar year 2025, Pacific prevailing time)

| Data | Source | Resolution | Used for |
|---|---|---|---|
| Demand, solar, wind, net load | CAISO, [Production and Curtailments Data 2025](https://www.caiso.com/library/production-curtailments-data) (`production-and-curtailments-data-2025.xlsx`) | 5 min, MW | Section 1. Dispatch inputs |
| Solar and wind curtailment (local and system) | CAISO, same library, `production-and-curtailments-data-june-december-2025.xlsx` (one-time bulk upload covering all of 2025) | 5 min, MW | Curtailment KPIs. Renewable absorption |
| Day-ahead LMP, SP15 trading hub | CAISO OASIS, `PRC_LMP`, market `DAM`, node `TH_SP15_GEN-APND` | Hourly, $/MWh | Price-led dispatch. Section 4 |
| Real-time LMP, SP15 trading hub | CAISO OASIS, `PRC_INTVL_LMP`, market `RTM` (5-minute real-time dispatch) | 5 min, $/MWh | Section 4 |
| Actual battery fleet output | CAISO Today's Outlook history, `fuelsource.csv` (column "Batteries") | 5 min, MW | Section 3 reality check |
| Day-ahead demand forecast | CAISO Today's Outlook history, `demand.csv` | 5 min, MW | Grid-led dispatch uses what was known the day before |

## Battery and industry references

| Claim | Source | Status |
|---|---|---|
| AES Alamitos battery, Long Beach: **100 MW / 400 MWh**, Fluence lithium-ion, commercial operation 1 Jan 2021, 20-year contract with SCE | [S&P Global, Jan 2021](https://www.spglobal.com/market-intelligence/en/news-insights/articles/2021/1/aes-energizes-100-mw-battery-peaker-in-california-considers-expansion-62305222); [Energy-Storage.news](https://www.energy-storage.news/aes-switches-on-400mwh-california-battery-project-alongside-modernised-natural-gas-plant) | Verified: the same size as the illustrative battery |
| CAISO battery capacity grew from about 500 MW (2020) to about **13,000 MW (Dec 2024)** | [CAISO Department of Market Monitoring, 2024 Special Report on Battery Storage (29 May 2025)](https://www.caiso.com/documents/2024-special-report-on-battery-storage-may-29-2025.pdf) | Verified (official) |
| About **15.7 GW** installed in CAISO at the end of 2025 (4.7 GW added in 2025) | [Modo Energy, Mar 2026](https://modoenergy.com/research/caiso-battery-fleet-2025-q4-15gw-interconnection-queue-standalone-colocated) | Third party. Use with "about" |
| Round-trip efficiency of **85%** as the representative utility-scale lithium-ion value | [NREL Annual Technology Baseline, utility-scale battery storage](https://atb.nrel.gov/electricity/2024/utility-scale_battery_storage) (value first adopted in the 2020 ATB) | Check the current ATB value before quoting |
| US utility-scale battery fleet averaged about **82%** monthly round-trip efficiency in 2019 (measured) | [EIA, Today in Energy](https://www.eia.gov/todayinenergy/detail.php?id=46756) | Verified |
| The brief's **88%** RTE is therefore slightly optimistic (new-build, AC-side). It stays the default because the brief sets it, and the slider covers 80–92% | Brief | Assumption, stated |
| California resource adequacy counts storage by what it can deliver over **four hours**. A "100 MW, 4-hour" battery may qualify for less if it cannot hold full output for four hours ("foldback") | [CPUC resource adequacy proceedings](https://docs.cpuc.ca.gov/PublishedDocs/Published/G000/M325/K127/325127824.PDF) | Context only. Wording to be checked before quoting |

## Retail tariff (TOU)

**PG&E Schedule B-19**, Medium General Demand-Metered TOU Service, Sheet 15, effective 1 Jan 2024 ([tariff PDF](https://www.pge.com/tariffs/assets/pdf/tariffbook/ELEC_SCHEDS_B-19.pdf)):

| Season | Peak | Partial-peak | Super off-peak | Off-peak |
|---|---|---|---|---|
| Summer (1 Jun to 30 Sep) | 4–9 pm, every day | 2–4 pm and 9–11 pm | none | all other hours |
| Winter (1 Oct to 31 May) | 4–9 pm, every day | none | 9 am–2 pm, March to May only | all other hours |

Only the time periods are used. The page does not quote B-19 rates, because the dashboard is not a bill or financial model.

Note: B-19 is a PG&E tariff (northern California), while the wholesale price shown is the SP15 hub (southern California). The point is the **difference in kind** between a retail tariff and a wholesale price, not one customer's bill. Both utilities use the same 4–9 pm peak.

## Grid-scale levers (plan v2, added 18 Dec 2026)

| Item | Value used | Source | Status |
|---|---|---|---|
| Data-center load growth (stress test, central case) | +2.3 GW by 2030 (+3.3 GW by 2035) | CEC forecast as cited by CAISO, [Large load page](https://www.caiso.com/generation-transmission/load/large-load), June 2025 | Check against the final 2025 IEPR ([CEC data centers](https://www.energy.ca.gov/programs-and-topics/topics/data-centers)) |
| Data-center load (stress test, high case) | 5.1 GW | Utilities' signed data-center agreements, Dec 2025 (CEC). These are requests, not forecast load | Verify in the [CEC data collection report](https://www.energy.ca.gov/sites/default/files/2026-08/Data_Center_Data_Collection_and_Forecasting_ada.pdf) |
| Flexible-load benchmark | 76 GW of new US load at 0.25% annual curtailment, 98 GW at 0.5%, 126 GW at 1% | Duke Nicholas Institute, [Rethinking Load Growth](https://nicholasinstitute.duke.edu/publications/rethinking-load-growth), Feb 2025 | Comparison only |
| Demand response size | 1 GW for up to 4 hours | Illustrative. To compare with CAISO's [2025 Summer Loads and Resources Assessment, technical appendix](https://www.caiso.com/documents/2025-summer-loads-and-resources-assessment-technical-appendix.pdf), Table 2.4 | To verify |
| Fleet round-trip efficiency | 86.5% | Measured: 2025 fleet energy out ÷ energy in (CAISO Today's Outlook) | Data |
| Fleet power and energy | Up to 10.7 GW and 47.5 GWh a day | Measured: running monthly maximum of 2025 fleet output | Data |
| CAISO 2025 peak demand | 44,434 MW, 21 Aug (instantaneous). Our hourly average is 43,639 MW | [CAISO market performance update, Oct 2025](https://www.caiso.com/documents/market-performance-update-oct-2025.pdf) | Consistent |

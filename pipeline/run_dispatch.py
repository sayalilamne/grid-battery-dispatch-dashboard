"""Run the three operating approaches (plus the "discharged too early" what-if) over all of 2025.

Reads   data/processed/grid_2025_hourly.csv, featured_days.json
Writes  data/processed/dispatch_2025.csv          hourly dispatch, every strategy (long format)
        data/processed/dispatch_daily_2025.csv    daily metrics, every strategy
        data/processed/dispatch_summary_2025.json annual summary, featured days, real-fleet comparison
        docs/analysis/dispatch_*.png              checkpoint charts
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import dispatch as D
import metrics as M
from grid_conditions import evening_ramp

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "data" / "processed"
FIG = ROOT / "docs" / "analysis"
LABEL = {"none": "A. No battery", "price": "B. Price-led", "grid": "C. Grid-led", "too_early": "What-if: discharged too early"}


def fleet_comparison(h: pd.DataFrame) -> dict:
    """What CAISO's real battery fleet did to net load in 2025 (measured, not modelled)."""
    after = h["net_load_mw"] - h["battery_fleet_mw"]
    ramps = lambda col: pd.Series([evening_ramp(pd.DataFrame({"hour_local": d["hour_local"], "net_load_mw": col.loc[d.index]}))["ramp_mw"]
                                   for _, d in h.groupby("date_local")])
    rb, ra = ramps(h["net_load_mw"]), ramps(after)
    pk_b, pk_a = h.groupby("date_local")["net_load_mw"].max(), after.groupby(h["date_local"]).max()
    return {
        "fleet_max_discharge_mw": round(float(h["battery_fleet_mw"].max())),
        "fleet_max_charge_mw": round(float(-h["battery_fleet_mw"].min())),
        "fleet_discharged_twh": round(float(h["battery_fleet_mw"].clip(lower=0).sum() / 1e6), 2),
        "fleet_charged_twh": round(float(-h["battery_fleet_mw"].clip(upper=0).sum() / 1e6), 2),
        "median_evening_ramp_before_mw": round(float(rb.median())), "median_evening_ramp_after_mw": round(float(ra.median())),
        "annual_peak_net_load_before_mw": round(float(pk_b.max())), "annual_peak_net_load_after_mw": round(float(pk_a.max())),
        "median_daily_peak_reduction_mw": round(float((pk_b - pk_a).median())),
        "min_net_load_before_mw": round(float(h["net_load_mw"].min())), "min_net_load_after_mw": round(float(after.min())),
        "fleet_mean_mw_by_hour": h.assign(f=h["battery_fleet_mw"]).groupby("hour_local")["f"].mean().round(0).to_dict(),
    }


def main() -> None:
    h = pd.read_csv(PROC / "grid_2025_hourly.csv")
    featured = json.loads((PROC / "featured_days.json").read_text())
    b = D.Battery()
    thr = D.stress_threshold(h)

    runs, dailies, summary = [], [], {"battery": {**b.__dict__, **b.describe(), "reserve_floor_mwh": b.e_reserve},
                                      "stress_threshold_mw": round(thr), "annual": {}, "featured": {}}
    for s in D.STRATEGIES:
        r = D.run(h, b, s, thr)
        dm = M.daily(h, r, b)
        runs.append(r.assign(strategy=s))
        dailies.append(dm.assign(strategy=s))
        summary["annual"][s] = M.annual(dm, b)
        for key, f in featured.items():
            m = dm[dm["date"] == f["date"]].iloc[0]
            summary["featured"].setdefault(key, {"date": f["date"]})[s] = {
                k: (round(float(m[k]), 1) if pd.notna(m[k]) else None)
                for k in ["peak_reduction_mw", "ramp_reduction_mw", "renewable_absorbed_mwh", "curtail_avoided_mwh",
                          "discharged_mwh", "equivalent_cycles", "spread_da", "share_discharge_in_top3_nl_hours", "min_reserve_in_stress_mw"]}

    run_all = pd.concat(runs, ignore_index=True)
    daily_all = pd.concat(dailies, ignore_index=True)

    # Where price-led and grid-led disagree
    p = daily_all[daily_all.strategy == "price"].set_index("date")
    g = daily_all[daily_all.strategy == "grid"].set_index("date")
    summary["price_vs_grid"] = {
        "days_grid_cuts_peak_more_by_20mw": int((g["peak_reduction_mw"] - p["peak_reduction_mw"] > 20).sum()),
        "days_price_cuts_peak_more_by_20mw": int((p["peak_reduction_mw"] - g["peak_reduction_mw"] > 20).sum()),
        "days_within_20mw": int(((g["peak_reduction_mw"] - p["peak_reduction_mw"]).abs() <= 20).sum()),
        "mean_spread_gap_da": round(float((p["spread_da"] - g["spread_da"]).mean()), 2),
    }
    summary["real_fleet_2025"] = fleet_comparison(h)

    run_all.round(3).to_csv(PROC / "dispatch_2025.csv", index=False)
    daily_all.round(3).to_csv(PROC / "dispatch_daily_2025.csv", index=False)
    (PROC / "dispatch_summary_2025.json").write_text(json.dumps(summary, indent=2, default=float))
    figures(h, run_all, featured)
    print(json.dumps({k: summary[k] for k in ["annual", "price_vs_grid", "featured", "real_fleet_2025"]}, indent=2, default=float))


COL = {"none": "#8b857d", "price": "#b2182b", "grid": "#4393c3", "too_early": "#db634c"}


def figures(h, run_all, featured):
    FIG.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({"font.size": 8.5, "axes.spines.top": False, "axes.spines.right": False})
    for key, f in featured.items():
        d = h[h["date_local"] == f["date"]]
        fig, ax = plt.subplots(3, 1, figsize=(9, 7.5), sharex=True, gridspec_kw={"height_ratios": [1.2, 1, 1]})
        x = d["hour_local"].to_numpy()
        ax[0].step(x, d["net_load_mw"] / 1000, where="post", color="#2166ac", lw=2, label="Net load (GW)")
        a2 = ax[0].twinx(); a2.step(x, d["lmp_da"], where="post", color="#8b857d", lw=1, ls="--", label="Day-ahead LMP ($/MWh)")
        a2.spines["top"].set_visible(False); ax[0].set_ylabel("Net load, GW"); a2.set_ylabel("$/MWh")
        ax[0].set_title(f"{key.replace('_', ' ').title()} · {f['date']}", loc="left")
        for s in ["price", "grid", "too_early"]:
            r = run_all[(run_all.strategy == s) & (run_all.date_local == f["date"])]
            ax[1].step(x, r["discharge_mw"] - r["charge_mw"], where="post", color=COL[s], lw=1.6, label=LABEL[s])
            ax[2].plot(x + 1, r["soc_end"] * 100, color=COL[s], lw=1.6, marker="o", ms=2.5, label=LABEL[s])
        ax[1].axhline(0, color="#999", lw=0.6); ax[1].set_ylabel("MW (+ discharge, − charge)"); ax[1].legend(fontsize=7, frameon=False, ncol=3)
        b = D.Battery()
        for lvl, txt in [(b.soc_max, "max"), (b.e_reserve / b.energy_mwh, "reserve floor"), (b.soc_min, "min")]:
            ax[2].axhline(lvl * 100, color="#bbb", lw=0.7, ls=":"); ax[2].text(24.2, lvl * 100, txt, fontsize=7, va="center", color="#777")
        ax[2].set_ylabel("State of charge, %"); ax[2].set_xticks(range(0, 25, 3)); ax[2].set_xlim(0, 24)
        fig.tight_layout(); fig.savefig(FIG / f"dispatch_{key}.png", dpi=150); plt.close(fig)


if __name__ == "__main__":
    main()

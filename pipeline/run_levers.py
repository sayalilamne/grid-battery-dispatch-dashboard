"""Run the grid-scale levers on 2025 and write the results the dashboard reads.

Outputs:
    data/processed/levers_summary_2025.json   targets, fleet size, layers, waterfalls, hosting capacity
    data/processed/levers_days_2025.csv       hourly series for the featured days, per layer
    docs/analysis/levers_*.png                checking figures
Run: .venv/bin/python pipeline/run_levers.py
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import levers as L

ROOT = Path(__file__).resolve().parents[1]
PROC, FIG = ROOT / "data" / "processed", ROOT / "docs" / "analysis"

# Illustrative sizes (sources in docs/SOURCES.md)
DC_CASES = {"cec_2030": 1800.0,       # CEC 2025 IEPR forecast: +1.8 GW of data centers in CAISO by 2030 (CAISO issue paper, Jan 2026)
            "signed_2025": 5100.0}    # utilities' signed data-center agreements, Dec 2025 (CEC). Requests, not forecast
SHIFT_MW, SHIFT_H = 1000.0, 4.0       # demand response / TOU: 1 GW for up to 4 hours. Illustrative
FLEX_SHARE = 0.5                      # a flexible data center can cut up to half its load in an hour. Illustrative
MAX_BUILD = 60_000.0                  # "any amount" of new 4-hour storage, for the feasibility check


def r0(x, nd=0):
    return None if x is None or (isinstance(x, float) and not np.isfinite(x)) else round(float(x), nd)


def waterfall(g: L.Grid, dc_mw: float, flexible: bool) -> dict:
    """Stack the levers fastest first and record the peak gap after each."""
    lv = L.Levers(dc_mw=dc_mw, dc_flexible=flexible, dc_flex_share=FLEX_SHARE, operate_smarter=True,
                  shift_mw=SHIFT_MW, shift_hours=SHIFT_H, new_storage_mw=None)
    r = g.evaluate(lv)
    st = r["stats"]
    mw = r["new_storage_mw"]
    bars = [{"step": k, "peak_mw": r0(v["peak_mw"]), "gap_mw": r0(v["peak_gap_mw"]),
             "max_ramp_mw": r0(v["max_ramp_mw"]), "days_over_peak_target": v["days_over_peak_target"]}
            for k, v in st.items()]
    out = {"dc_mw": dc_mw, "flexible": flexible, "storage_needed_mw": r0(mw), "steps": bars}
    if not np.isfinite(mw):                                  # storage alone cannot close it: show the best it can do
        pre = list(r["series"].values())[-1]
        c, d = g.new_storage(pre, MAX_BUILD)
        s = g.stats(pre + c - d)
        out["storage_limit"] = {"build_mw": MAX_BUILD, "peak_mw": r0(s["peak_mw"]), "gap_mw": r0(s["peak_gap_mw"]),
                                "days_over_peak_target": s["days_over_peak_target"]}
    fl = r["flex_cut_mw"]
    if flexible and dc_mw > 0:
        out["flex"] = {"hours_cut": int((fl > 0).sum()), "mwh_cut": r0(fl.sum()),
                       "share_of_dc_energy_pct": r0(fl.sum() / (dc_mw * len(fl)) * 100, 2)}
    sh = r["shift_mw_series"]
    out["shift"] = {"event_days": int(sum((sh[s] < -L.D.EPS).any() for _, s in g.bdays)),
                    "mwh_moved": r0(np.clip(-sh, 0, None).sum())}
    return out


def hosting_capacity(g: L.Grid, smart: bool, shift: bool, flexible: bool, storage: bool, tol=100.0) -> float:
    """Largest new data-center load (MW) that keeps the year's peak at or under 2025's, with these levers."""
    def ok(n):
        lv = L.Levers(dc_mw=n, dc_flexible=flexible, dc_flex_share=FLEX_SHARE, operate_smarter=smart,
                      shift_mw=SHIFT_MW if shift else 0.0, shift_hours=SHIFT_H,
                      new_storage_mw=MAX_BUILD if storage else 0.0)
        return g.stats(g.evaluate(lv)["final"])["peak_mw"] <= g.target_peak + 1.0
    lo, hi = 0.0, 20_000.0
    if ok(hi):
        return hi
    while hi - lo > tol:
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if ok(mid) else (lo, mid)
    return float(np.floor(lo / tol) * tol)


def main():
    h = pd.read_csv(PROC / "grid_2025_hourly.csv")
    g = L.Grid(h)
    c1, d1 = g.fleet_grid_led(g.nl0)
    smart = g.nl0 + c1 - d1
    layers = {"counterfactual": g.stats(g.nl0), "baseline": g.stats(g.nl_base), "operate_smarter": g.stats(smart)}

    summary = {
        "targets": {"peak_mw": r0(g.target_peak), "max_ramp_mw": r0(g.target_ramp),
                    "basis": "2025 as it ran, with the real battery fleet"},
        "fleet": {"rte_measured": r0(g.cap["rte"], 4), "power_mw_by_month": g.cap["power_mw"],
                  "energy_mwh_by_month": g.cap["energy_mwh"],
                  "charged_gwh": r0(np.clip(-g.fleet_net, 0, None).sum() / 1e3, 1),
                  "delivered_gwh": r0(np.clip(g.fleet_net, 0, None).sum() / 1e3, 1),
                  "smarter_delivered_gwh": r0(d1.sum() / 1e3, 1)},
        "assumptions": {"dc_cases_mw": DC_CASES, "shift_mw": SHIFT_MW, "shift_hours": SHIFT_H,
                        "flex_share": FLEX_SHARE, "new_battery_rte": L.NEW_BATTERY_RTE,
                        "new_battery_hours": L.NEW_BATTERY_HOURS},
        "layers": {k: {a: r0(b) for a, b in v.items()} for k, v in layers.items()},
        "waterfalls": {f"{name}_{'flexible' if fx else 'rigid'}": waterfall(g, mw, fx)
                       for name, mw in DC_CASES.items() for fx in (False, True)},
        "hosting_capacity_mw": {
            "today": 0.0,
            "operate_smarter": hosting_capacity(g, True, False, False, False),
            "plus_shift_demand": hosting_capacity(g, True, True, False, False),
            "plus_storage_any_amount": hosting_capacity(g, True, True, False, True),
            "flexible_dc_with_all_levers": hosting_capacity(g, True, True, True, True),
        },
    }
    (PROC / "levers_summary_2025.json").write_text(json.dumps(summary, indent=1))

    feat = json.loads((PROC / "featured_days.json").read_text())
    rows = []
    for key, f in feat.items():
        m = (h["date_local"] == f["date"]).to_numpy()
        rows.append(pd.DataFrame({"day": key, "date": f["date"], "hour": h["hour_local"][m],
                                  "demand_mw": h["demand_mw"][m], "solar_mw": h["solar_mw"][m], "wind_mw": h["wind_mw"][m],
                                  "curtail_mw": h["curtail_mw"][m], "counterfactual_mw": g.nl0[m],
                                  "baseline_mw": g.nl_base[m], "operate_smarter_mw": smart[m],
                                  "fleet_actual_mw": g.fleet_net[m], "fleet_smarter_mw": (d1 - c1)[m]}))
    pd.concat(rows).round(1).to_csv(PROC / "levers_days_2025.csv", index=False)

    fig, axes = plt.subplots(1, len(feat), figsize=(18, 4), sharey=True)
    days = pd.concat(rows)
    for ax, (key, d) in zip(axes, days.groupby("day", sort=False)):
        for col, lab, st in [("counterfactual_mw", "no storage", ":"), ("baseline_mw", "2025 as it ran", "-"),
                             ("operate_smarter_mw", "operate smarter", "--")]:
            ax.plot(d["hour"], d[col] / 1e3, st, label=lab)
        ax.axhline(g.target_peak / 1e3, color="k", lw=0.6)
        ax.set_title(f"{key} {d['date'].iloc[0]}")
        ax.set_xlabel("hour")
    axes[0].set_ylabel("net load, GW")
    axes[0].legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(FIG / "levers_featured_days.png", dpi=110)
    print(json.dumps({k: summary[k] for k in ("targets", "layers", "hosting_capacity_mw")}, indent=1))
    for k, w in summary["waterfalls"].items():
        print(k, w["storage_needed_mw"], [(s["step"], s["gap_mw"]) for s in w["steps"]], w.get("storage_limit"), w.get("flex"), w["shift"])


if __name__ == "__main__":
    main()

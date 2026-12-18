"""Export what the dashboard needs, and the Python reference results the JavaScript port is tested against.

    public/data/grid_2025.json                 hourly 2025 grid (rounded), thresholds, featured days, summaries
    tests/js/fixtures/python_reference.json    Python results on exactly the same rounded data
The dashboard runs the dispatch and lever rules live in JavaScript (src/lib). tests/js checks it against this file.
Run after build_dataset.py, grid_conditions.py, run_dispatch.py and run_levers.py:
    .venv/bin/python pipeline/export_web.py
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

import dispatch as D
import levers as L

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "data" / "processed"
OUT = ROOT / "public" / "data" / "grid_2025.json"
FIX = ROOT / "tests" / "js" / "fixtures" / "python_reference.json"

# PG&E B-19 (Sheet 15, effective 1 Jan 2024): the retail time-of-use layer, for comparison with LMP
TOU = {
    "source": "PG&E Schedule B-19, Sheet 15, effective 1 January 2024",
    "summer_months": [6, 7, 8, 9],
    "summer": {"peak": [16, 21], "partial_peak": [[14, 16], [21, 23]]},
    "winter": {"peak": [16, 21], "super_off_peak": [9, 14], "super_off_peak_months": [3, 4, 5]},
}


def rounded(h: pd.DataFrame) -> pd.DataFrame:
    """The table the dashboard sees: MW to the nearest MW, prices to the cent."""
    r = pd.DataFrame({
        "time_utc": h["time_utc"], "date_local": h["date_local"], "hour_local": h["hour_local"].astype(int),
        "net_load_mw": h["net_load_mw"].round(0), "battery_fleet_mw": h["battery_fleet_mw"].round(0),
        "demand_mw": h["demand_mw"].round(0), "solar_mw": h["solar_mw"].round(0), "wind_mw": h["wind_mw"].round(0),
        "curtail_mw": h["curtail_mw"].round(0), "curtail_system_mw": h["curtail_system_mw"].round(0),
        "lmp_da": h["lmp_da"].round(2), "lmp_rt": h["lmp_rt"].round(2),
    })
    r["month"] = r["date_local"].str[5:7].astype(int)
    return r


def ints(s):
    return [int(v) for v in s]


def main():
    h = rounded(pd.read_csv(PROC / "grid_2025_hourly.csv"))
    dates = sorted(h["date_local"].unique())
    di = {d: i for i, d in enumerate(dates)}
    stress_mw = D.stress_threshold(h)
    g = L.Grid(h)
    feat = json.loads((PROC / "featured_days.json").read_text())
    web = {
        "dates": dates,
        "hours": {
            "d": [di[d] for d in h["date_local"]], "h": ints(h["hour_local"]),
            "nl": ints(h["net_load_mw"]), "fleet": ints(h["battery_fleet_mw"]), "demand": ints(h["demand_mw"]),
            "solar": ints(h["solar_mw"]), "wind": ints(h["wind_mw"]), "cu": ints(h["curtail_mw"]),
            "cus": ints(h["curtail_system_mw"]), "lmp_da": [float(v) for v in h["lmp_da"]],
            "lmp_rt": [float(v) for v in h["lmp_rt"]],
        },
        "stress_mw": stress_mw,
        "targets": {"peak_mw": g.target_peak, "max_ramp_mw": g.target_ramp},
        "fleet": {"rte": g.cap["rte"], "power_mw": g.cap["power_mw"], "energy_mwh": g.cap["energy_mwh"]},
        "featured": feat,
        "tou": TOU,
        "grid_conditions": json.loads((PROC / "grid_conditions_2025.json").read_text()),
        "battery100": json.loads((PROC / "dispatch_summary_2025.json").read_text().replace("NaN", "null")),
        "levers": json.loads((PROC / "levers_summary_2025.json").read_text()),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(web, separators=(",", ":")))

    # ---------------- Python reference, on exactly this data
    ref = {"stress_mw": stress_mw, "targets": web["targets"], "battery100": {}, "levers": {}}
    b = D.Battery()
    feat_dates = [f["date"] for f in feat.values()]
    for s in ("price", "grid", "too_early"):
        r = D.run(h, b, s, stress_mw)
        ref["battery100"][s] = {
            "charged_mwh": float(r["charge_mw"].sum()), "discharged_mwh": float(r["discharge_mw"].sum()),
            "energy_end_mwh": float(r["energy_end_mwh"].iloc[-1]),
            "days": {d: {"charge": r.loc[r.date_local == d, "charge_mw"].round(4).tolist(),
                         "discharge": r.loc[r.date_local == d, "discharge_mw"].round(4).tolist(),
                         "reason": r.loc[r.date_local == d, "reason"].tolist()} for d in feat_dates},
        }
    alt = D.Battery(power_mw=50, energy_mwh=400, rte=0.8, soc_min=0.2, soc_max=0.8, reserve_mw=10)
    r = D.run(h, alt, "grid", stress_mw)
    ref["battery100"]["grid_alt"] = {"battery": alt.__dict__, "charged_mwh": float(r["charge_mw"].sum()),
                                     "discharged_mwh": float(r["discharge_mw"].sum())}

    c, d = g.fleet_grid_led(g.nl0)
    m = h["date_local"].isin(feat_dates).to_numpy()
    ref["levers"]["operate_smarter"] = {"charged_mwh": float(c.sum()), "discharged_mwh": float(d.sum()),
                                        "peak_mw": float((g.nl0 + c - d).max()),
                                        "featured_net": (d - c)[m].round(3).tolist()}
    nl = g.nl_base + 3000
    c3, d3 = g.new_storage(nl, 3000)
    ref["levers"]["new_storage_3000_on_base_plus_3000"] = {"charged_mwh": float(c3.sum()), "discharged_mwh": float(d3.sum()),
                                                           "peak_mw": float((nl + c3 - d3).max())}
    sh = L.shift_demand(nl, g.hours, g.bdays, 1000, 4, g.target_peak)
    ref["levers"]["shift_1000x4_on_base_plus_3000"] = {"moved_mwh": float(np.clip(-sh, 0, None).sum()),
                                                       "peak_mw": float((nl + sh).max())}
    for name, lv in {"cec_2030_rigid": L.Levers(dc_mw=2300, shift_mw=1000, shift_hours=4),
                     "signed_2025_flexible": L.Levers(dc_mw=5100, dc_flexible=True, dc_flex_share=0.5, shift_mw=1000, shift_hours=4)}.items():
        e = g.evaluate(lv)
        ref["levers"][name] = {"storage_needed_mw": e["new_storage_mw"],
                               "steps": {k: v["peak_mw"] for k, v in e["stats"].items()},
                               "final_stats": e["stats"][list(e["stats"])[-1]]}
    ref["levers"]["stats_baseline"] = g.stats(g.nl_base)
    FIX.parent.mkdir(parents=True, exist_ok=True)
    FIX.write_text(json.dumps(ref, indent=1))
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size / 1e3:.0f} kB; reference written")


if __name__ == "__main__":
    main()

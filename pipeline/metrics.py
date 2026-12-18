"""Grid-impact, renewable-integration, utilization and market metrics for one day of dispatch.

Definitions (also in docs/METHODOLOGY.md):
  peak reduction        max(net load before) - max(net load after), MW
  evening ramp          largest 3-hour net-load rise starting 12:00-19:00 (see grid_conditions.evening_ramp)
  renewable absorbed    MWh charged in renewable-surplus hours: curtailment > 0, or solar + wind >= 50% of demand
  curtailment avoided   sum over hours of min(charge, curtailment), MWh. An upper bound: local (congestion)
                        curtailment may not be reachable from the battery's location. A system-only version
                        (oversupply curtailment) is also given.
  equivalent cycles     MWh delivered / deliverable MWh of one full SOC-min-to-SOC-max cycle
  price spread captured average day-ahead price when discharging - average price when charging (energy-weighted).
                        A market signal, not revenue.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from dispatch import Battery
from grid_conditions import evening_ramp

SURPLUS_SHARE = 0.5


def _wavg(price, weight):
    w = weight.sum()
    return float((price * weight).sum() / w) if w > 1e-9 else np.nan


def day_metrics(d: pd.DataFrame, r: pd.DataFrame, b: Battery) -> dict:
    """d: one day of the hourly grid table. r: the same hours of a dispatch result (same order)."""
    nl = d["net_load_mw"].to_numpy()
    after = r["net_load_after_mw"].to_numpy()
    c, dis = r["charge_mw"].to_numpy(), r["discharge_mw"].to_numpy()
    hrs = d["hour_local"].to_numpy()
    surplus = (d["curtail_mw"].to_numpy() > 0) | ((d["solar_mw"] + d["wind_mw"]).to_numpy() >= SURPLUS_SHARE * d["demand_mw"].to_numpy())
    ramp_b = evening_ramp(pd.DataFrame({"hour_local": hrs, "net_load_mw": nl}))["ramp_mw"]
    ramp_a = evening_ramp(pd.DataFrame({"hour_local": hrs, "net_load_mw": after}))["ramp_mw"]
    top3 = np.argsort(-nl)[:3]
    peak = int(np.argmax(nl))
    stress = r["stress"].to_numpy()
    deliverable = (b.e_max - b.e_min) * b.eta
    return {
        "peak_before_mw": nl.max(), "peak_after_mw": after.max(), "peak_reduction_mw": nl.max() - after.max(),
        "ramp_before_mw": ramp_b, "ramp_after_mw": ramp_a, "ramp_reduction_mw": ramp_b - ramp_a,
        "min_before_mw": nl.min(), "min_after_mw": after.min(),
        "charged_mwh": c.sum(), "discharged_mwh": dis.sum(),
        # Losses = energy drawn - energy delivered - change in stored energy
        "losses_mwh": c.sum() - dis.sum() - (r["energy_end_mwh"].iloc[-1] - r["energy_start_mwh"].iloc[0]),
        "renewable_absorbed_mwh": c[surplus].sum(),
        "curtail_avoided_mwh": np.minimum(c, d["curtail_mw"].to_numpy()).sum(),
        "curtail_avoided_system_mwh": np.minimum(c, d["curtail_system_mw"].to_numpy()).sum(),
        "equivalent_cycles": dis.sum() / deliverable,
        "hours_charging": int((c > 1e-6).sum()), "hours_discharging": int((dis > 1e-6).sum()),
        "share_discharge_in_top3_nl_hours": dis[top3].sum() / dis.sum() if dis.sum() > 1e-6 else np.nan,
        "stored_before_peak_mwh": (r["energy_start_mwh"].iloc[peak] - b.e_min),
        "discharge_at_peak_mw": dis[peak],
        "price_charge_da": _wavg(d["lmp_da"].to_numpy(), c), "price_discharge_da": _wavg(d["lmp_da"].to_numpy(), dis),
        "price_charge_rt": _wavg(d["lmp_rt"].to_numpy(), c), "price_discharge_rt": _wavg(d["lmp_rt"].to_numpy(), dis),
        "stress_hours": int(stress.sum()),
        "min_reserve_in_stress_mw": float(r["reserve_available_mw"].to_numpy()[stress].min()) if stress.any() else np.nan,
        "stress_hours_below_reserve": int((r["reserve_available_mw"].to_numpy()[stress] < b.reserve_mw - 1e-6).sum()),
    }


def daily(h: pd.DataFrame, r: pd.DataFrame, b: Battery) -> pd.DataFrame:
    rows = []
    for (date, d), (_, rr) in zip(h.groupby("date_local", sort=True), r.groupby("date_local", sort=True)):
        rows.append({"date": date, **day_metrics(d, rr, b)})
    out = pd.DataFrame(rows)
    out["spread_da"] = out["price_discharge_da"] - out["price_charge_da"]
    out["spread_rt"] = out["price_discharge_rt"] - out["price_charge_rt"]
    return out


def annual(dm: pd.DataFrame, b: Battery) -> dict:
    """Summary of one strategy's daily metrics over the year."""
    s = lambda c: float(dm[c].sum())
    w = dm["discharged_mwh"]
    return {
        "mean_peak_reduction_mw": round(float(dm["peak_reduction_mw"].mean()), 1),
        "days_full_dispatch_power_at_peak": int((dm["peak_reduction_mw"] >= b.p_energy - 0.5).sum()),
        "days_peak_cut_under_half": int((dm["peak_reduction_mw"] < 0.5 * b.p_energy).sum()),
        "mean_ramp_reduction_mw": round(float(dm["ramp_reduction_mw"].mean()), 1),
        "charged_mwh": round(s("charged_mwh")), "discharged_mwh": round(s("discharged_mwh")), "losses_mwh": round(s("losses_mwh")),
        "renewable_absorbed_mwh": round(s("renewable_absorbed_mwh")),
        "renewable_absorbed_share_of_charging": round(s("renewable_absorbed_mwh") / s("charged_mwh"), 3) if s("charged_mwh") else None,
        "curtail_avoided_mwh": round(s("curtail_avoided_mwh")), "curtail_avoided_system_mwh": round(s("curtail_avoided_system_mwh")),
        "equivalent_cycles": round(s("equivalent_cycles"), 1),
        "share_discharge_in_top3_nl_hours": round(float((dm["share_discharge_in_top3_nl_hours"] * w).sum() / w.sum()), 3) if w.sum() else None,
        "mean_spread_da": round(float(dm["spread_da"].mean()), 2), "mean_spread_rt": round(float(dm["spread_rt"].mean()), 2),
        "stress_hours": int(dm["stress_hours"].sum()),
        "stress_hours_below_reserve": int(dm["stress_hours_below_reserve"].sum()),
    }

"""Section 1 analysis: when demand peaks, when solar lowers net load, when the evening ramp hits.
Also chooses the featured days by stated rules, so no day is hand-picked.

Reads  data/processed/grid_2025_hourly.csv
Writes data/processed/featured_days.json, data/processed/grid_conditions_2025.json, docs/analysis/*.png

Ramp convention (CAISO's standard ramp metric): the 3-hour net-load ramp starting at hour h is
NL[h+3] - NL[h]. The evening ramp of a day is the largest such rise that starts between 12:00 and 19:00,
so it ends by 22:00.
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "data" / "processed"
FIG = ROOT / "docs" / "analysis"
RAMP_HOURS = 3
RAMP_START = (12, 19)


def load() -> pd.DataFrame:
    h = pd.read_csv(PROC / "grid_2025_hourly.csv", parse_dates=["time_utc"])
    h["month"] = h["date_local"].str[5:7].astype(int)
    return h


def evening_ramp(day: pd.DataFrame) -> dict:
    """Largest 3-hour net-load rise starting 12:00-19:00 in one day (rows in time order)."""
    nl = day["net_load_mw"].to_numpy()
    hrs = day["hour_local"].to_numpy()
    best = {"ramp_mw": np.nan, "start_hour": None}
    for i in range(len(nl) - RAMP_HOURS):
        if RAMP_START[0] <= hrs[i] <= RAMP_START[1]:
            r = nl[i + RAMP_HOURS] - nl[i]
            if np.isnan(best["ramp_mw"]) or r > best["ramp_mw"]:
                best = {"ramp_mw": float(r), "start_hour": int(hrs[i])}
    return best


def daily_table(h: pd.DataFrame) -> pd.DataFrame:
    rows = []
    for date, d in h.groupby("date_local", sort=True):
        r = evening_ramp(d)
        pk, mn = d.loc[d["demand_mw"].idxmax()], d.loc[d["net_load_mw"].idxmin()]
        nlpk = d.loc[d["net_load_mw"].idxmax()]
        rows.append({
            "date": date, "month": int(d["month"].iloc[0]), "hours": len(d),
            "peak_demand_mw": pk["demand_mw"], "peak_demand_hour": int(pk["hour_local"]),
            "peak_net_load_mw": nlpk["net_load_mw"], "peak_net_load_hour": int(nlpk["hour_local"]),
            "min_net_load_mw": mn["net_load_mw"], "min_net_load_hour": int(mn["hour_local"]),
            "ramp3_mw": r["ramp_mw"], "ramp3_start_hour": r["start_hour"],
            "curtail_mwh": d["curtail_mw"].sum(), "solar_mwh": d["solar_mw"].sum(), "wind_mwh": d["wind_mw"].sum(),
            "demand_mwh": d["demand_mw"].sum(),
            "lmp_da_max": d["lmp_da"].max(), "lmp_da_min": d["lmp_da"].min(),
            "lmp_rt_max": d["lmp_rt"].max(), "lmp_rt_min": d["lmp_rt"].min(),
        })
    return pd.DataFrame(rows)


def featured_days(daily: pd.DataFrame, h: pd.DataFrame) -> dict:
    full = daily[daily["hours"] == 24]  # leave out the two daylight-saving days
    median_shape = h[h["date_local"].isin(full["date"])].pivot(index="date_local", columns="hour_local", values="net_load_mw")
    typical = ((median_shape - median_shape.median()) ** 2).sum(axis=1).idxmin()
    pick = {
        "spring_surplus": (full.loc[full["curtail_mwh"].idxmax(), "date"], "Most renewable curtailment of the year"),
        "summer_peak": (full.loc[full["peak_demand_mw"].idxmax(), "date"], "Highest demand of the year"),
        "steepest_ramp": (full.loc[full["ramp3_mw"].idxmax(), "date"], "Steepest evening 3-hour net-load ramp of the year"),
        "typical": (typical, "Net-load shape closest to the 2025 median hour by hour"),
    }
    out = {}
    for key, (date, rule) in pick.items():
        r = full[full["date"] == date].iloc[0]
        out[key] = {"date": date, "rule": rule, **{k: (round(float(r[k]), 1) if isinstance(r[k], (float, np.floating)) else r[k])
                    for k in ["peak_demand_mw", "peak_demand_hour", "min_net_load_mw", "min_net_load_hour", "ramp3_mw", "ramp3_start_hour", "curtail_mwh", "lmp_da_max", "lmp_rt_max"]}}
    return out


def summary(h: pd.DataFrame, daily: pd.DataFrame) -> dict:
    full = daily[daily["hours"] == 24]
    by_month = full.groupby("month")
    return {
        "q1_when_is_demand_highest": {
            "annual_peak": {"mw": round(daily["peak_demand_mw"].max()), "date": daily.loc[daily["peak_demand_mw"].idxmax(), "date"],
                            "hour_start": int(daily.loc[daily["peak_demand_mw"].idxmax(), "peak_demand_hour"])},
            "share_of_days_peaking_16_to_21": round(float(full["peak_demand_hour"].between(16, 20).mean()), 3),
            "most_common_peak_hour": int(full["peak_demand_hour"].mode()[0]),
            "mean_daily_peak_by_month_mw": by_month["peak_demand_mw"].mean().round(0).to_dict(),
        },
        "q2_when_does_solar_lower_net_load": {
            "most_common_min_net_load_hour": int(full["min_net_load_hour"].mode()[0]),
            "share_of_days_min_net_load_10_to_15": round(float(full["min_net_load_hour"].between(10, 14).mean()), 3),
            "mean_midday_solar_mw_by_month": h[h["hour_local"].between(10, 14)].groupby("month")["solar_mw"].mean().round(0).to_dict(),
            "hours_net_load_below_10gw": int((h["net_load_mw"] < 10000).sum()),
            "hours_net_load_negative": int((h["net_load_mw"] < 0).sum()),
        },
        "q3_when_does_the_evening_ramp_occur": {
            "most_common_ramp_start_hour": int(full["ramp3_start_hour"].mode()[0]),
            "median_ramp_mw": round(float(full["ramp3_mw"].median())),
            "max_ramp_mw": round(float(full["ramp3_mw"].max())), "max_ramp_date": full.loc[full["ramp3_mw"].idxmax(), "date"],
            "mean_ramp_by_month_mw": by_month["ramp3_mw"].mean().round(0).to_dict(),
            "mean_ramp_start_hour_by_month": by_month["ramp3_start_hour"].mean().round(1).to_dict(),
        },
        "curtailment": {
            "annual_mwh": round(float(h["curtail_mw"].sum())),
            "by_month_mwh": h.groupby("month")["curtail_mw"].sum().round(0).to_dict(),
            "days_with_curtailment": int((daily["curtail_mwh"] > 0).sum()),
        },
    }


# ---------- Checkpoint figures (quick matplotlib; the dashboard draws its own) ----------
INK, BLUE, AMBER, WIND, CORAL, GREY = "#111111", "#2166ac", "#d08c2f", "#92c5de", "#db634c", "#8b857d"


def figures(h: pd.DataFrame, featured: dict) -> None:
    FIG.mkdir(parents=True, exist_ok=True)
    plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False})

    # 1. Net load, hour x month
    grid = h.groupby(["month", "hour_local"])["net_load_mw"].mean().unstack() / 1000
    fig, ax = plt.subplots(figsize=(9, 3.6))
    im = ax.imshow(grid, aspect="auto", cmap="RdBu_r", origin="upper")
    ax.set_yticks(range(12), ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])
    ax.set_xticks(range(0, 24, 3), [f"{x:02d}:00" for x in range(0, 24, 3)])
    ax.set_title("CAISO 2025: average net load (GW) by hour and month", loc="left")
    fig.colorbar(im, ax=ax, label="GW")
    fig.tight_layout(); fig.savefig(FIG / "net_load_heatmap.png", dpi=160); plt.close(fig)

    # 2. Featured days
    fig, axes = plt.subplots(2, 2, figsize=(11, 6.5), sharey=True)
    for ax, (key, f) in zip(axes.flat, featured.items()):
        d = h[h["date_local"] == f["date"]]
        x = d["hour_local"]
        ax.fill_between(x, 0, d["solar_mw"] / 1000, color=AMBER, alpha=0.35, step="post", label="Solar")
        ax.fill_between(x, d["solar_mw"] / 1000, (d["solar_mw"] + d["wind_mw"]) / 1000, color=WIND, alpha=0.6, step="post", label="Wind")
        ax.step(x, d["demand_mw"] / 1000, where="post", color=INK, lw=1.4, label="Demand")
        ax.step(x, d["net_load_mw"] / 1000, where="post", color=BLUE, lw=2, label="Net load")
        if f["ramp3_start_hour"] is not None:
            ax.axvspan(f["ramp3_start_hour"], f["ramp3_start_hour"] + 3, color=CORAL, alpha=0.12, label="Steepest 3-h ramp")
        ax.set_title(f"{key.replace('_', ' ').title()} · {f['date']}\n{f['rule']}", loc="left", fontsize=9)
        ax.set_xticks(range(0, 25, 6)); ax.set_xlim(0, 24); ax.axhline(0, color=GREY, lw=0.6)
    axes[0, 0].set_ylabel("GW"); axes[1, 0].set_ylabel("GW"); axes[0, 0].legend(fontsize=7, frameon=False, loc="upper left")
    fig.tight_layout(); fig.savefig(FIG / "featured_days.png", dpi=160); plt.close(fig)

    # 3. Evening ramp by month
    daily = daily_table(h)
    fig, ax = plt.subplots(figsize=(9, 3))
    m = daily.groupby("month")["ramp3_mw"]
    ax.bar(m.mean().index, m.mean() / 1000, color=BLUE)
    ax.errorbar(m.mean().index, m.mean() / 1000, yerr=[(m.mean() - m.min()) / 1000, (m.max() - m.mean()) / 1000], fmt="none", ecolor=GREY, lw=0.8)
    ax.set_xticks(range(1, 13), ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"])
    ax.set_title("Largest evening 3-hour net-load ramp: monthly mean and range (GW)", loc="left")
    fig.tight_layout(); fig.savefig(FIG / "evening_ramp_by_month.png", dpi=160); plt.close(fig)


def main() -> None:
    h = load()
    daily = daily_table(h)
    featured = featured_days(daily, h)
    s = summary(h, daily)
    daily.round(2).to_csv(PROC / "daily_2025.csv", index=False)
    (PROC / "featured_days.json").write_text(json.dumps(featured, indent=2, default=int))
    (PROC / "grid_conditions_2025.json").write_text(json.dumps(s, indent=2, default=int))
    figures(h, featured)
    print(json.dumps({"featured": featured, **s}, indent=2, default=int))


if __name__ == "__main__":
    main()

"""Build the hourly 2025 CAISO grid dataset from the raw downloads, with a data quality report.

Inputs (data/raw/, see pipeline/fetch_*.py):
  production/   5-minute demand, solar, wind, net load and curtailment (MW)
  lmp/dam/      day-ahead LMP at the SP15 trading hub, hourly ($/MWh)
  lmp/rtm/      real-time LMP at the SP15 trading hub, 5-minute ($/MWh)
  outlook/      5-minute battery fleet output and day-ahead demand forecast (MW)

Outputs (data/processed/):
  grid_2025_hourly.csv      one row per operating hour, 8,760 rows
  rt_lmp_2025_5min.csv      the 5-minute real-time price, for Section 4
  data_quality_2025.json    checks, gaps and annual totals

Conventions
  * Every timestamp is the START of its interval. time_utc is the key; time_local is Pacific prevailing time.
    CAISO labels hours as "hour ending" (HE1 = 00:00-01:00). Here that hour is hour_local = 0.
  * Hourly MW is the mean of the twelve 5-minute values, so it is also the MWh in that hour.
  * demand_mw is CAISO's published system demand (Today's Outlook "Current demand"). It EXCLUDES battery charging.
    The production file's "Load" INCLUDES storage charging (kept as load_incl_storage_mw). The difference tracks
    the battery fleet's charging (checked below), so using the production load would put part of the real fleet
    inside the "no battery" baseline.
  * net_load_mw = demand - solar - wind (the brief's definition). This is net load before any storage.
    CAISO's net load column (load including storage, minus solar and wind) is kept as net_load_caiso_mw.
  * Solar, wind and curtailment come from the production file. Solar and wind are utility-scale;
    rooftop solar shows up as lower demand.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"
TZ = "America/Los_Angeles"
YEAR = 2025
NODE = "TH_SP15_GEN-APND"


def year_index() -> pd.DatetimeIndex:
    """Every operating hour of the local year, as UTC hour starts (8,760 in 2025)."""
    start = pd.Timestamp(f"{YEAR}-01-01", tz=TZ).tz_convert("UTC")
    end = pd.Timestamp(f"{YEAR + 1}-01-01", tz=TZ).tz_convert("UTC")
    return pd.date_range(start, end, freq="h", inclusive="left", name="time_utc")


def hourly_mean(s: pd.Series, min_count: int = 12) -> pd.Series:
    """Hourly mean of a 5-minute UTC series. Hours with fewer than min_count values become NaN."""
    g = s.groupby(s.index.floor("h"))
    m = g.mean()
    m[g.count() < min_count] = np.nan
    return m


# ---------- Demand, solar, wind, net load ----------
def load_production() -> pd.DataFrame:
    f = RAW / "production" / "production-and-curtailments-data-2025.xlsx"
    p = pd.read_excel(f, sheet_name="Production", usecols=["Date", "Load", "Solar", "Wind", "Net Load"])
    # Local wall-clock time in file order. The repeated 01:00 hour on 2 Nov is resolved by order ("infer").
    p.index = p["Date"].dt.tz_localize(TZ, ambiguous="infer").dt.tz_convert("UTC")
    p = p.drop(columns="Date").rename(columns={"Load": "load_incl_storage_mw", "Solar": "solar_mw", "Wind": "wind_mw", "Net Load": "net_load_caiso_mw"})
    return p


# ---------- Curtailment ----------
def load_curtailment() -> pd.DataFrame:
    # The June-December file is a one-time bulk upload that covers all of 2025 (Jan-May rows match the main file).
    f = RAW / "production" / "production-and-curtailments-data-june-december-2025.xlsx"
    c = pd.read_excel(f, sheet_name="Curtailments", usecols=["Date", "Hour", "Interval", "Wind Curtailment", "Solar Curtailment", "Reason"])
    local = (c["Date"].dt.normalize() + pd.to_timedelta(c["Hour"] - 1, unit="h") + pd.to_timedelta((c["Interval"] - 1) * 5, unit="min"))
    # Curtailment only happens in daylight, so no interval falls in the repeated or skipped night hour.
    c.index = local.dt.tz_localize(TZ, ambiguous="raise", nonexistent="raise").dt.tz_convert("UTC")
    c = c.fillna({"Wind Curtailment": 0.0, "Solar Curtailment": 0.0})
    c["total"] = c["Wind Curtailment"] + c["Solar Curtailment"]
    out = pd.DataFrame({
        "curtail_solar_mw": c.groupby(level=0)["Solar Curtailment"].sum(),
        "curtail_wind_mw": c.groupby(level=0)["Wind Curtailment"].sum(),
        "curtail_local_mw": c[c["Reason"] == "Local"].groupby(level=0)["total"].sum(),
        "curtail_system_mw": c[c["Reason"] == "System"].groupby(level=0)["total"].sum(),
    }).fillna(0.0)
    return out


# ---------- Prices ----------
def read_oasis(folder: Path, value_col: str) -> pd.DataFrame:
    frames = [pd.read_csv(f) for f in sorted(folder.glob("*.csv"))]
    df = pd.concat(frames, ignore_index=True)
    df = df[df["NODE"] == NODE]
    df["t"] = pd.to_datetime(df["INTERVALSTARTTIME_GMT"], utc=True)
    wide = df.pivot_table(index="t", columns="LMP_TYPE", values=value_col, aggfunc="first")
    return wide


def load_dam() -> pd.DataFrame:
    w = read_oasis(RAW / "lmp" / "dam", "MW")  # OASIS names the price column "MW" in PRC_LMP
    return pd.DataFrame({"lmp_da": w["LMP"], "lmp_da_energy": w["MCE"], "lmp_da_congestion": w["MCC"], "lmp_da_loss": w["MCL"]})


def load_rtm() -> pd.Series:
    w = read_oasis(RAW / "lmp" / "rtm", "VALUE")
    return w["LMP"].rename("lmp_rt")


# ---------- Battery fleet and day-ahead demand forecast ----------
def read_outlook(kind: str, cols: dict[str, str]) -> pd.DataFrame:
    frames = []
    for f in sorted((RAW / "outlook" / kind).glob(f"{kind}_*.csv")):
        day = pd.Timestamp(f.stem.split("_")[1])
        d = pd.read_csv(f, usecols=["Time", *cols])
        # demand.csv ends with an extra "00:00" row, which is the next day's midnight: drop it.
        d = d[~((d["Time"] == "00:00") & (d.index > 0))].dropna(subset=list(cols), how="all")
        local = day + pd.to_timedelta(d["Time"] + ":00")
        # Fall-back day: the file lists 01:xx once or twice. Infer by order, and keep the first where it is listed once.
        # (True = daylight time: the 01:00 hour listed once is taken as the first, daylight-time 01:00.)
        amb = "infer" if local.duplicated().any() else np.ones(len(local), dtype=bool)
        d.index = local.dt.tz_localize(TZ, ambiguous=amb, nonexistent="NaT")
        d = d[d.index.notna()]
        frames.append(d.drop(columns="Time").rename(columns=cols))
    out = pd.concat(frames)
    out.index = out.index.tz_convert("UTC")
    return out[~out.index.duplicated()]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    idx = year_index()
    q: dict = {"year": YEAR, "timezone": TZ, "hours_in_year": len(idx), "checks": [], "gaps": {}}

    prod = load_production()
    curt = load_curtailment()
    dam = load_dam()
    rt5 = load_rtm()
    fleet = read_outlook("fuelsource", {"Batteries": "battery_fleet_mw", "Solar": "outlook_solar_mw"})
    fcst = read_outlook("demand", {"Day ahead forecast": "demand_da_forecast_mw", "Current demand": "outlook_demand_mw"})

    h = pd.DataFrame(index=idx)
    for col in prod:
        h[col] = hourly_mean(prod[col])
    curt5 = curt.reindex(prod.index, fill_value=0.0)  # no row means no curtailment in that interval
    for col in curt5:
        h[col] = hourly_mean(curt5[col])
    h = h.join(dam)
    h["lmp_rt"] = hourly_mean(rt5)
    for frame in (fleet, fcst):
        for col in frame:
            h[col] = hourly_mean(frame[col], min_count=6)

    # Today's Outlook files list the repeated 01:00 hour on the fall-back day only once, so that hour is empty.
    # Fill single missing hours by straight-line interpolation and log every filled hour.
    q["filled_hours"] = {}
    for col in ["outlook_demand_mw", "demand_da_forecast_mw", "battery_fleet_mw", "outlook_solar_mw"]:
        miss = h.index[h[col].isna()]
        if len(miss):
            q["filled_hours"][col] = [str(t.tz_convert(TZ)) for t in miss]
            h[col] = h[col].interpolate(method="time", limit=2)
    h["demand_mw"] = h.pop("outlook_demand_mw")
    h["net_load_mw"] = h["demand_mw"] - h["solar_mw"] - h["wind_mw"]
    h["curtail_mw"] = h["curtail_solar_mw"] + h["curtail_wind_mw"]

    # ---------- Quality checks ----------
    def check(name, ok, detail):
        q["checks"].append({"name": name, "passed": bool(ok), "detail": detail})

    for col in h:
        n = int(h[col].isna().sum())
        if n:
            q["gaps"][col] = {"hours": n, "first": str(h.index[h[col].isna()][0])}
    core = ["demand_mw", "load_incl_storage_mw", "battery_fleet_mw", "solar_mw", "wind_mw", "net_load_mw", "lmp_da", "lmp_rt"]
    check("Every operating hour present", len(h) == 8760, f"{len(h)} hours")
    n_filled = max((len(v) for v in q["filled_hours"].values()), default=0)
    check("At most 3 hours filled by interpolation in any column", n_filled <= 3, q["filled_hours"])
    check("No gaps in demand, solar, wind, net load or prices", h[core].notna().all().all(), {c: int(h[c].isna().sum()) for c in core})
    nl_err = (h["load_incl_storage_mw"] - h["solar_mw"] - h["wind_mw"] - h["net_load_caiso_mw"]).abs().max()
    check("CAISO's net load column = its load - solar - wind", nl_err < 1.0, f"max difference {nl_err:.4f} MW")
    storage = h["load_incl_storage_mw"] - h["demand_mw"]
    fleet_charge = (-h["battery_fleet_mw"]).clip(lower=0)
    ok = storage.notna() & fleet_charge.notna()
    corr = np.corrcoef(storage[ok], fleet_charge[ok])[0, 1]
    resid = (storage - fleet_charge)[ok]
    check("Production-file load minus published demand tracks battery fleet charging", corr > 0.95,
          f"correlation {corr:.3f}; median residual {resid.median():.0f} MW (other storage and participating load)")
    local_hour = h.index.tz_convert(TZ).hour
    night = (local_hour < 4) | (local_hour >= 22)
    ns = h.loc[night, "solar_mw"].abs()
    check("Solar is about zero at night (22:00-04:00): under 0.5% of peak solar", ns.max() < 0.005 * h["solar_mw"].max(),
          f"max {ns.max():.1f} MW; {int((ns > 20).sum())} night hours above 20 MW (a known quirk of the production file)")
    # Spring midday demand falls to about 11 GW because rooftop solar is netted out of measured demand.
    check("Demand in a plausible range for CAISO (10-55 GW)", h["demand_mw"].between(10000, 55000).all(), f"{h['demand_mw'].min():.0f} to {h['demand_mw'].max():.0f} MW")
    gap = (h["demand_mw"] - (h["load_incl_storage_mw"] - fleet_charge)).abs()
    check("Published demand agrees with production-file load minus fleet charging (median < 500 MW, 99th pct < 2,000 MW)",
          gap.median() < 500 and gap.quantile(0.99) < 2000, f"median {gap.median():.0f} MW, 99th pct {gap.quantile(0.99):.0f} MW")
    check("No negative demand, wind or curtailment", (h[["demand_mw", "wind_mw", "curtail_mw"]] >= -1).all().all(), "")
    solar_err = (h["outlook_solar_mw"] - h["solar_mw"]).abs()
    check("Today's Outlook solar agrees with the production file (median gap < 2% of peak)", solar_err.median() < 0.02 * h["solar_mw"].max(), f"median {solar_err.median():.0f} MW")
    check("Real-time 5-minute prices complete (105,120 intervals)", rt5.loc[idx[0]:idx[-1] + pd.Timedelta("55min")].size == 105120, f"{rt5.size} intervals fetched")

    q["annual"] = {
        "demand_twh": round(h["demand_mw"].sum() / 1e6, 2),
        "solar_twh": round(h["solar_mw"].sum() / 1e6, 2),
        "wind_twh": round(h["wind_mw"].sum() / 1e6, 2),
        "curtailment_twh": round(h["curtail_mw"].sum() / 1e6, 3),
        "curtailment_solar_share": round(h["curtail_solar_mw"].sum() / h["curtail_mw"].sum(), 3),
        "curtailment_system_share": round(h["curtail_system_mw"].sum() / h["curtail_mw"].sum(), 3),
        "peak_demand_mw": round(h["demand_mw"].max()),
        "peak_demand_hour_local": str(h["demand_mw"].idxmax().tz_convert(TZ)),
        "min_net_load_mw": round(h["net_load_mw"].min()),
        "min_net_load_hour_local": str(h["net_load_mw"].idxmin().tz_convert(TZ)),
        "lmp_da_mean": round(h["lmp_da"].mean(), 2),
        "lmp_rt_mean": round(h["lmp_rt"].mean(), 2),
        "hours_da_negative": int((h["lmp_da"] < 0).sum()),
        "hours_rt_negative": int((h["lmp_rt"] < 0).sum()),
        "battery_fleet_max_discharge_mw": round(h["battery_fleet_mw"].max()),
        "battery_fleet_max_charge_mw": round(-h["battery_fleet_mw"].min()),
    }

    # ---------- Write ----------
    out = h.copy()
    loc = out.index.tz_convert(TZ)
    out.insert(0, "time_local", loc.strftime("%Y-%m-%d %H:%M%z"))
    out.insert(1, "date_local", loc.strftime("%Y-%m-%d"))
    out.insert(2, "hour_local", loc.hour)
    out.drop(columns=["outlook_solar_mw"]).round(3).to_csv(OUT / f"grid_{YEAR}_hourly.csv")
    rt = rt5.loc[idx[0]:idx[-1] + pd.Timedelta("55min")].round(3)
    rt.to_frame().assign(time_local=rt.index.tz_convert(TZ).strftime("%Y-%m-%d %H:%M%z")).rename_axis("time_utc").to_csv(OUT / f"rt_lmp_{YEAR}_5min.csv")
    (OUT / f"data_quality_{YEAR}.json").write_text(json.dumps(q, indent=2))

    for c in q["checks"]:
        print(("PASS " if c["passed"] else "FAIL ") + c["name"], "|", c["detail"])
    print(json.dumps(q["annual"], indent=2))
    if q["gaps"]:
        print("gaps:", q["gaps"])


if __name__ == "__main__":
    main()

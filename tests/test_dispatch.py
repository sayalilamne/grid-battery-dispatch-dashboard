"""Tests for the battery model and dispatch rules.

1. Physical invariants, every hour of 2025, every strategy, several battery designs
2. Known answers worked by hand (docs/METHODOLOGY.md shows the arithmetic)
3. Direction of each input
"""
from __future__ import annotations

import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import dispatch as D  # noqa: E402
import metrics as M  # noqa: E402

H = pd.read_csv(ROOT / "data" / "processed" / "grid_2025_hourly.csv")
TOL = 1e-6

DESIGNS = {
    "brief default": D.Battery(),
    "no reserve": D.Battery(reserve_mw=0),
    "narrow SOC, low RTE, starts empty": D.Battery(rte=0.80, soc_min=0.2, soc_max=0.8, soc_init=0.1),
    "8-hour": D.Battery(power_mw=50, energy_mwh=400),
    "1-hour, big reserve": D.Battery(power_mw=200, energy_mwh=200, reserve_mw=50),
}


@lru_cache(maxsize=None)
def year(design: str, strategy: str) -> pd.DataFrame:
    return D.run(H, DESIGNS[design], strategy)


CASES = [(d, s) for d in DESIGNS for s in ("price", "grid", "too_early")]


# ---------- 1. Physical invariants ----------
@pytest.mark.parametrize("design,strategy", CASES)
def test_physics_holds_every_hour(design, strategy):
    b, r = DESIGNS[design], year(design, strategy)
    c, d = r["charge_mw"], r["discharge_mw"]
    assert (c >= -TOL).all() and (d >= -TOL).all()
    assert (c <= b.power_mw + TOL).all() and (d <= b.power_mw + TOL).all()
    assert ((c > TOL) & (d > TOL)).sum() == 0, "never charges and discharges in the same hour"
    assert r["energy_end_mwh"].between(b.e_min - TOL, b.e_max + TOL).all()
    # energy balance, hour by hour, with losses on both legs
    expected = r["energy_start_mwh"] + c * b.eta - d / b.eta
    assert np.allclose(r["energy_end_mwh"], expected, atol=1e-6)
    # energy carries from one hour to the next and from one day to the next
    assert np.allclose(r["energy_start_mwh"].iloc[1:].to_numpy(), r["energy_end_mwh"].iloc[:-1].to_numpy())
    assert r["energy_start_mwh"].iloc[0] == pytest.approx(b.e_init)
    # net load after = before + charge - discharge
    assert np.allclose(r["net_load_after_mw"], H["net_load_mw"] + c - d)


@pytest.mark.parametrize("design,strategy", CASES)
def test_reserve_is_held_outside_stress_hours(design, strategy):
    b, r = DESIGNS[design], year(design, strategy)
    released = r["stress"] & (strategy != "price")
    held = r[~released & (r["discharge_mw"] > TOL)]
    assert (held["discharge_mw"] <= b.p_energy + TOL).all(), "power headroom kept"
    assert (held["energy_end_mwh"] >= b.e_reserve - TOL).all(), "energy floor kept"


@pytest.mark.parametrize("design", DESIGNS)
def test_price_led_only_trades_when_the_spread_covers_losses(design):
    b, r = DESIGNS[design], year(design, "price")
    r = r.assign(lmp=H["lmp_da"].to_numpy())
    for _, day in r.groupby("date_local"):
        lmp, c, d = day["lmp"].to_numpy(), day["charge_mw"].to_numpy(), day["discharge_mw"].to_numpy()
        for t in np.flatnonzero(c > TOL):
            later = np.flatnonzero(d[t + 1:] > TOL) + t + 1
            assert len(later) and (lmp[later] * b.rte > lmp[t] - TOL).any(), f"{day['date_local'].iloc[0]} h{t}"


@pytest.mark.parametrize("design", DESIGNS)
def test_grid_led_never_raises_the_daily_peak(design):
    r = year(design, "grid").assign(before=H["net_load_mw"].to_numpy())
    g = r.groupby("date_local")
    assert (g["net_load_after_mw"].max() <= g["before"].max() + TOL).all()


def test_grid_led_uses_its_energy_every_day():
    """Every day the grid-led battery has energy above the reserve, it discharges some of it."""
    r = year("brief default", "grid")
    g = r.groupby("date_local")
    assert (g["discharge_mw"].sum() > 0).all()
    assert (g["soc_end"].last() <= 0.2).mean() > 0.99


def test_no_battery_changes_nothing():
    r = D.run(H, D.Battery(), "none")
    assert (r["charge_mw"] == 0).all() and (r["discharge_mw"] == 0).all()
    assert np.allclose(r["net_load_after_mw"], H["net_load_mw"])


# ---------- 2. Known answers, worked by hand ----------
def synthetic_day(net_load=None, lmp=None, curtail=None):
    n = 24
    return pd.DataFrame({
        "time_utc": pd.date_range("2025-06-01 07:00", periods=n, freq="h", tz="UTC").astype(str),
        "date_local": "2025-06-01", "hour_local": range(n),
        "net_load_mw": net_load if net_load is not None else [20000.0] * n,
        "lmp_da": lmp if lmp is not None else [50.0] * n,
        "curtail_mw": curtail if curtail is not None else [0.0] * n,
    })


def test_battery_arithmetic():
    b = D.Battery()   # 100 MW / 400 MWh, RTE 88%, SOC 10-90%, 20 MW for 1 h
    x = b.describe()
    assert x["usable_mwh"] == pytest.approx(320)
    assert x["deliverable_mwh"] == pytest.approx(320 * 0.88 ** 0.5)          # 300.2 MWh
    assert x["hours_full_power_discharge"] == pytest.approx(3.0019, abs=1e-4)
    assert x["grid_mwh_to_refill"] == pytest.approx(341.12, abs=0.01)
    assert b.e_reserve == pytest.approx(40 + 20 / 0.88 ** 0.5)                # 61.32 MWh
    assert x["reserve_floor_soc"] == pytest.approx(0.1533, abs=1e-4)
    assert b.p_energy == 80


def test_grid_led_known_answer():
    """RTE 81% (eta 0.9), no reserve, starts at 50%. Net load: 15 GW at 11:00-12:00, peak at 18-20."""
    b = D.Battery(rte=0.81, reserve_mw=0)
    nl = [20000.0] * 24
    nl[11], nl[12] = 15000, 15500
    nl[18], nl[19], nl[20], nl[21] = 29000, 30000, 28500, 27000
    r = D.run(synthetic_day(net_load=nl), b, "grid", stress_mw=1e9)
    c, d = r["charge_mw"].to_numpy(), r["discharge_mw"].to_numpy()
    # Fill from 200 to 360 MWh: 160 / 0.9 = 177.78 MWh from the grid, lowest net load first
    assert c[11] == pytest.approx(100) and c[12] == pytest.approx(77.7778, abs=1e-3)
    # Deliver (360 - 40) x 0.9 = 288 MWh, cutting the top to one level: 100 + 100 + 88
    assert d[18] == pytest.approx(100) and d[19] == pytest.approx(100) and d[20] == pytest.approx(88, abs=1e-3)
    assert r["energy_end_mwh"].iloc[-1] == pytest.approx(40, abs=1e-6)
    assert max(r["net_load_after_mw"]) == pytest.approx(29900)


def test_price_led_known_answer():
    """RTE 81%, no reserve, starts empty (10%). Price $50 except $10 at 12:00 and $100 at 19:00."""
    b = D.Battery(rte=0.81, reserve_mw=0, soc_init=0.10)
    p = [50.0] * 24
    p[12], p[19] = 10, 100
    r = D.run(synthetic_day(lmp=p), b, "price")
    c, d = r["charge_mw"].to_numpy(), r["discharge_mw"].to_numpy()
    # Best trade: buy at $10 (12:00), sell at $100 (19:00): 100 MW in stores 90 MWh, giving 81 MW out.
    # The 19:00 hour still has room for 111.1 - 90 = 21.1 MWh, so the next-best trade fills it:
    # buy at $50 at the earliest such hour (00:00), sell at $100: 21.1 / 0.9 = 23.46 MW in.
    assert c[12] == pytest.approx(100) and c[0] == pytest.approx(23.4568, abs=1e-3)
    assert d[19] == pytest.approx(100)
    assert c.sum() == pytest.approx(123.4568, abs=1e-3) and d.sum() == pytest.approx(100)
    # $50 -> $50 never pays after losses, so nothing else trades
    assert ((c > TOL) | (d > TOL)).sum() == 3


def test_too_early_runs_out_before_the_peak():
    b = D.Battery(reserve_mw=0)
    nl = [20000.0] * 24
    nl[12] = 10000; nl[15] = 22000; nl[16] = 24000; nl[17] = 26000; nl[18] = 28000; nl[19] = 30000
    r = D.run(synthetic_day(net_load=nl), b, "too_early", stress_mw=1e9)
    d = r["discharge_mw"].to_numpy()
    assert d[15] == pytest.approx(100) and d[19] < 1          # empty by the actual peak
    g = D.run(synthetic_day(net_load=nl), b, "grid", stress_mw=1e9)
    assert g["discharge_mw"].iloc[19] == pytest.approx(100)


# ---------- 3. Direction of each input ----------
def annual(b: D.Battery, strategy="grid"):
    return M.annual(M.daily(H, D.run(H, b, strategy), b), b)


def test_more_energy_never_lowers_peak_reduction():
    small, large = annual(D.Battery(energy_mwh=200)), annual(D.Battery(energy_mwh=400))
    assert large["mean_peak_reduction_mw"] >= small["mean_peak_reduction_mw"]


def test_higher_rte_never_lowers_energy_delivered():
    assert annual(D.Battery(rte=0.92))["discharged_mwh"] >= annual(D.Battery(rte=0.80))["discharged_mwh"]


def test_bigger_reserve_never_raises_energy_delivered():
    assert annual(D.Battery(reserve_mw=40))["discharged_mwh"] <= annual(D.Battery(reserve_mw=0))["discharged_mwh"]


def test_discharging_too_early_never_beats_grid_led_on_peak():
    b = D.Battery()
    assert annual(b, "too_early")["mean_peak_reduction_mw"] <= annual(b, "grid")["mean_peak_reduction_mw"]

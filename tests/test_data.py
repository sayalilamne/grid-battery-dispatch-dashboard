"""Checks on the processed 2025 grid dataset: completeness, time handling, units and identities.

Run after pipeline/build_dataset.py:  pytest -q
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

PROC = Path(__file__).resolve().parents[1] / "data" / "processed"


@pytest.fixture(scope="module")
def h() -> pd.DataFrame:
    return pd.read_csv(PROC / "grid_2025_hourly.csv", parse_dates=["time_utc"])


def test_every_operating_hour_once(h):
    assert len(h) == 8760
    assert h["time_utc"].is_unique and h["time_utc"].is_monotonic_increasing
    assert (h["time_utc"].diff().dropna() == pd.Timedelta("1h")).all()


def test_daylight_saving_days(h):
    per_day = h.groupby("date_local").size()
    assert per_day["2025-03-09"] == 23 and per_day["2025-11-02"] == 25
    assert (per_day.drop(["2025-03-09", "2025-11-02"]) == 24).all()
    assert len(per_day) == 365


def test_no_gaps_in_core_columns(h):
    core = ["demand_mw", "load_incl_storage_mw", "solar_mw", "wind_mw", "net_load_mw", "lmp_da", "lmp_rt", "battery_fleet_mw"]
    assert h[core].notna().all().all(), h[core].isna().sum().to_dict()


def test_net_load_identity(h):
    assert np.allclose(h["net_load_mw"], h["demand_mw"] - h["solar_mw"] - h["wind_mw"], atol=0.01)
    assert np.allclose(h["net_load_caiso_mw"], h["load_incl_storage_mw"] - h["solar_mw"] - h["wind_mw"], atol=1.0)
    assert np.allclose(h["curtail_mw"], h["curtail_solar_mw"] + h["curtail_wind_mw"], atol=0.01)
    assert np.allclose(h["curtail_mw"], h["curtail_local_mw"] + h["curtail_system_mw"], atol=0.01)


def test_storage_charging_explains_the_load_gap(h):
    """The production file's load includes storage charging; published demand does not."""
    gap = h["load_incl_storage_mw"] - h["demand_mw"]
    charging = (-h["battery_fleet_mw"]).clip(lower=0)
    assert np.corrcoef(gap, charging)[0, 1] > 0.95


def test_units_and_ranges(h):
    assert h["demand_mw"].between(10_000, 55_000).all()          # CAISO system demand, MW (spring middays dip to ~11 GW)
    assert h["solar_mw"].between(-200, 25_000).all()
    assert h["wind_mw"].between(0, 8_000).all()
    assert (h[["curtail_mw", "curtail_solar_mw", "curtail_wind_mw"]] >= 0).all().all()
    assert h["lmp_da"].between(-200, 2_000).all()                # $/MWh, within CAISO bid limits
    assert h["battery_fleet_mw"].abs().max() < 20_000            # fleet is about 13-16 GW


def test_solar_follows_the_sun(h):
    midday = h[h["hour_local"].between(11, 13)]["solar_mw"].mean()
    night = h[(h["hour_local"] <= 3) | (h["hour_local"] >= 22)]["solar_mw"].abs().mean()
    assert midday > 10_000 and night < 20


def test_quality_report_all_pass():
    q = json.loads((PROC / "data_quality_2025.json").read_text())
    failed = [c["name"] for c in q["checks"] if not c["passed"]]
    assert not failed, failed

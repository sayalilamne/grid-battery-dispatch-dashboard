"""Known-answer checks for the Section 1 metrics (evening ramp, featured days)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import grid_conditions as g  # noqa: E402


def day(net_load):
    return pd.DataFrame({"hour_local": range(len(net_load)), "net_load_mw": net_load})


def test_evening_ramp_known_answer():
    nl = [20] * 24
    nl[16], nl[17], nl[18], nl[19] = 10, 15, 25, 40   # 16:00 -> 19:00 rises 30
    r = g.evening_ramp(day(nl))
    assert r == {"ramp_mw": 30.0, "start_hour": 16}


def test_morning_ramps_are_ignored():
    nl = [0] * 24
    nl[6] = -50; nl[9] = 100                            # a 150 MW morning rise, outside 12:00-19:00
    nl[13], nl[16] = 0, 10
    r = g.evening_ramp(day(nl))
    assert r["start_hour"] >= 12 and r["ramp_mw"] == 10


def test_featured_days_follow_their_rules():
    daily = pd.read_csv(ROOT / "data" / "processed" / "daily_2025.csv")
    f = json.loads((ROOT / "data" / "processed" / "featured_days.json").read_text())
    full = daily[daily["hours"] == 24]
    assert f["spring_surplus"]["date"] == full.loc[full["curtail_mwh"].idxmax(), "date"]
    assert f["summer_peak"]["date"] == full.loc[full["peak_demand_mw"].idxmax(), "date"]
    assert f["steepest_ramp"]["date"] == full.loc[full["ramp3_mw"].idxmax(), "date"]
    assert len({v["date"] for v in f.values()}) == 4

"""Checks on the grid-scale levers: physics, fairness of 'operate smarter', each lever does only what it says,
known answers, and the direction of each input."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import dispatch as D  # noqa: E402
import levers as L  # noqa: E402

TOL = 1.0  # MW


@pytest.fixture(scope="module")
def g():
    return L.Grid(pd.read_csv(ROOT / "data" / "processed" / "grid_2025_hourly.csv"))


@pytest.fixture(scope="module")
def smarter(g):
    return g.fleet_grid_led(g.nl0)


# ---------------------------------------------------------------- known answer
def test_known_answer_one_day():
    """Flat 20 MW; 10 MW at 11:00-12:00; 30 MW at 18:00-19:00. A 5 MW / 10 MWh lossless battery, starting empty,
    charges 5 MW in the two low hours and delivers 5 MW in the two high hours: 15 midday, 25 evening."""
    hours = np.arange(24)
    nl = np.full(24, 20.0); nl[[11, 12]] = 10.0; nl[[18, 19]] = 30.0
    b = D.Battery(power_mw=5, energy_mwh=10, rte=1.0, soc_min=0, soc_max=1, soc_init=0, reserve_mw=0)
    plan = L.plan_storage_day(nl, hours, b, 0.0)
    assert np.allclose(plan[[11, 12]], -5, atol=1e-6) and np.allclose(plan[[18, 19]], 5, atol=1e-6)
    assert np.allclose(np.delete(plan, [11, 12, 18, 19]), 0, atol=1e-6)


def test_known_answer_balanced():
    """A huge battery cannot push the evening below the level it lifts midday to: both meet at one level.
    Midday 10 x2 h, evening 30 x2 h, rest 20: storing 20 MWh lossless meets at 20 everywhere (15+5 each way)."""
    hours = np.arange(24)
    nl = np.full(24, 20.0); nl[[11, 12]] = 10.0; nl[[18, 19]] = 30.0
    b = D.Battery(power_mw=1000, energy_mwh=1000, rte=1.0, soc_min=0, soc_max=1, soc_init=0, reserve_mw=0)
    after = nl - L.plan_storage_day(nl, hours, b, 0.0)
    assert after.max() <= 20.0 + 1.0 + 1e-6 and after.max() >= 20.0 - 1e-6


# ---------------------------------------------------------------- the fleet
def test_fleet_capability_is_measured(g):
    cap = g.cap
    f = g.fleet_net
    assert 0.80 < cap["rte"] < 0.92                                    # measured, near NREL's 85%
    assert max(cap["power_mw"].values()) == pytest.approx(np.clip(f, 0, None).max())
    p = [cap["power_mw"][m] for m in range(1, 13)]
    assert all(a <= b for a, b in zip(p, p[1:]))                         # never shrinks


def test_operate_smarter_is_same_fleet_same_energy(g, smarter):
    c, d = smarter
    assert not ((c > TOL) & (d > TOL)).any()
    month = g.h["date_local"].str[5:7].astype(int).to_numpy()
    pmax = np.array([g.cap["power_mw"][m] for m in month])
    assert (d <= pmax + TOL).all() and (c <= pmax + TOL).all()
    for i, (_, s) in enumerate(g.bdays):                                # never more energy than the fleet gave that day
        assert d[s].sum() <= g.fleet_delivered[i] + TOL
    assert d.sum() <= c.sum() * g.cap["rte"] + 0.5 * max(g.cap["energy_mwh"].values())


def test_grid_led_never_raises_a_days_peak(g, smarter):
    c, d = smarter
    after = g.nl0 + c - d
    for _, s in g.bdays:
        assert after[s].max() <= g.nl0[s].max() + TOL


def test_charging_never_builds_a_new_peak(g, smarter):
    """Charging hours stay at or below the day's top after discharge."""
    c, d = smarter
    after = g.nl0 + c - d
    for _, s in g.bdays:
        ch = c[s] > TOL
        if ch.any():
            assert after[s][ch].max() <= after[s].max() + TOL


# ---------------------------------------------------------------- demand levers
def test_shift_demand_is_energy_neutral_and_capped(g):
    nl = g.nl_base + 3000
    ceiling = g.target_peak
    delta = L.shift_demand(nl, g.hours, g.bdays, 1000, 4, ceiling)
    assert np.abs(delta).max() <= 1000 + 1e-6
    for _, s in g.bdays:
        assert abs(delta[s].sum()) < 1e-3                               # same energy, same day
        assert np.clip(-delta[s], 0, None).sum() <= 4000 + 1e-3
        if nl[s].max() <= ceiling:
            assert np.allclose(delta[s], 0)
    cut = delta < -1e-6
    assert (nl[cut] + delta[cut] >= ceiling - 1e-6).all()               # never shaves below the ceiling
    assert (nl + delta).max() <= nl.max() + 1e-6


def test_flexible_dc_cuts_only_over_target(g):
    nl = g.nl_base + 5000
    cut = L.flexible_dc(nl, 5000, 0.5, g.target_peak)
    assert (cut <= 2500 + 1e-9).all()
    assert (cut[nl <= g.target_peak] == 0).all()
    assert ((nl - cut)[cut > 0] >= g.target_peak - 1e-6).all()


# ---------------------------------------------------------------- stack and directions
def test_baseline_layers(g):
    assert g.stats(g.nl_base)["peak_gap_mw"] == 0
    assert g.target_peak == pytest.approx(g.nl_base.max())
    r = g.evaluate(L.Levers(dc_mw=2000, operate_smarter=False, new_storage_mw=0))
    assert r["stats"]["baseline"]["peak_mw"] == pytest.approx(g.target_peak + 2000)   # rigid load adds in full


def test_more_storage_never_raises_the_peak(g):
    nl = g.nl_base + 3000
    peaks = []
    for mw in [0, 1000, 3000, 6000]:
        c, d = g.new_storage(nl, mw)
        peaks.append((nl + c - d).max())
    assert all(b <= a + TOL for a, b in zip(peaks, peaks[1:]))


def test_storage_needed_meets_target_and_is_tight(g):
    nl = g.nl_base + 2000
    mw = g.storage_needed(nl)
    c, d = g.new_storage(nl, mw)
    assert (nl + c - d).max() <= g.target_peak + TOL
    c, d = g.new_storage(nl, mw - 100)
    assert (nl + c - d).max() > g.target_peak + TOL


def test_outputs_tell_a_consistent_story():
    p = ROOT / "data" / "processed" / "levers_summary_2025.json"
    if not p.exists():
        pytest.skip("run pipeline/run_levers.py first")
    s = json.loads(p.read_text())
    hc = s["hosting_capacity_mw"]
    order = ["today", "operate_smarter", "plus_shift_demand", "plus_storage_any_amount", "flexible_dc_with_all_levers"]
    assert all(hc[a] <= hc[b] for a, b in zip(order, order[1:]))
    for w in s["waterfalls"].values():
        gaps = [st["gap_mw"] for st in w["steps"]]
        assert all(b <= a + TOL for a, b in zip(gaps, gaps[1:]))         # every lever closes, never opens, the gap
        assert gaps[0] == pytest.approx(w["dc_mw"], abs=TOL)

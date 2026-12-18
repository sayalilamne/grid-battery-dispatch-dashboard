"""Grid-scale levers: what a CAISO operator or planner can change, measured against 2025's limits.

Layers (hourly, all of 2025):
    counterfactual  net load before any storage (demand - solar - wind)
    baseline        net load as it ran: + the real fleet's charging - its discharging
    lever 1         operate smarter: the same fleet (its demonstrated power and energy), scheduled grid-led
    lever 2         shift demand: demand response / TOU moves up to S MW out of the evening, same day, energy-neutral
    lever 3         build more: X MW of new 4-hour batteries, scheduled grid-led
    stress test     + N MW of new data-center load, rigid (flat 24/7) or flexible (cuts use in hours over the target)

Targets: keep the grid within 2025's limits. Other resources never cover a higher net-load peak, or a steeper
evening 3-hour ramp, than they did in 2025 with the real fleet.

Levers stack fastest first, each on the net load the one before left:
    operate smarter (months) -> flexible data centers (part of a new connection) -> shift demand (1-2 years)
    -> build storage (years; solved for the amount still needed).
The battery physics are dispatch.simulate(), the same as for the 100 MW battery.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from math import sqrt

import numpy as np
import pandas as pd

import dispatch as D

RAMP_HOURS, RAMP_START = 3, (12, 19)       # CAISO's 3-hour ramp, starting 12:00-19:00 (as grid_conditions.py)
NEW_BATTERY_RTE = 0.85                      # NREL ATB planning value for new utility-scale lithium-ion
NEW_BATTERY_HOURS = 4.0


# ---------------------------------------------------------------------------------------------
# Day bookkeeping
# ---------------------------------------------------------------------------------------------
def day_slices(h: pd.DataFrame):
    """(date, slice) for each local day, rows in time order."""
    dates = h["date_local"].to_numpy()
    starts = np.r_[0, np.flatnonzero(dates[1:] != dates[:-1]) + 1, len(dates)]
    return [(dates[a], slice(a, b)) for a, b in zip(starts[:-1], starts[1:])]


BATTERY_DAY_START = 7   # local hour. Batteries plan morning to morning: charge at midday, discharge into the night


def battery_days(h: pd.DataFrame):
    """(label, slice) for each 'battery day', 07:00 to 06:59 the next morning. The first slice (1 Jan 00:00-06:59)
    is short. A heat-wave evening often stays high past midnight; a calendar day would split it."""
    hr = h["hour_local"].to_numpy()
    dates = h["date_local"].to_numpy()
    starts = [0] + [i for i in range(1, len(hr)) if hr[i] == BATTERY_DAY_START and hr[i - 1] != BATTERY_DAY_START]
    starts.append(len(hr))
    return [(dates[a], slice(a, b)) for a, b in zip(starts[:-1], starts[1:]) if b > a]


def evening_ramps(nl, hours, days) -> np.ndarray:
    """Largest 3-hour net-load rise starting 12:00-19:00, one value per day."""
    out = np.full(len(days), np.nan)
    for i, (_, s) in enumerate(days):
        x, hr = nl[s], hours[s]
        r = [x[t + RAMP_HOURS] - x[t] for t in range(len(x) - RAMP_HOURS) if RAMP_START[0] <= hr[t] <= RAMP_START[1]]
        out[i] = max(r) if r else np.nan
    return out


# ---------------------------------------------------------------------------------------------
# The real fleet: size measured from its 2025 output
# ---------------------------------------------------------------------------------------------
def fleet_capability(h: pd.DataFrame) -> dict:
    """Demonstrated size of CAISO's battery fleet, by month.

    power   = highest hourly discharge seen so far in the year (MW)
    energy  = most energy delivered in one day so far in the year (MWh delivered to the grid)
    rte     = energy out / energy in over the year (measured)
    'So far in the year' (a running maximum) because the fleet only grows; a month that used less had the
    capability but not the need. Conservative: nameplate power is higher, as some capacity is kept for
    ancillary services and some sits behind shared solar connections.
    """
    f = h["battery_fleet_mw"].to_numpy()
    dis, ch = np.clip(f, 0, None), np.clip(-f, 0, None)
    month = h["date_local"].str[5:7].astype(int).to_numpy()
    daily = pd.Series(dis).groupby(h["date_local"].to_numpy()).sum()
    daily_month = daily.index.str[5:7].astype(int)
    p = pd.Series(dis).groupby(month).max().cummax()
    e = daily.groupby(daily_month).max().cummax()
    return {"rte": float(dis.sum() / ch.sum()),
            "power_mw": {int(m): float(v) for m, v in p.items()},
            "energy_mwh": {int(m): float(v) for m, v in e.items()},
            "max_charge_mw": float(ch.max())}


def fleet_battery(cap: dict, month: int) -> D.Battery:
    """The fleet as one battery whose whole tank is usable: delivers cap['energy_mwh'][month] from full."""
    rte = cap["rte"]
    return D.Battery(power_mw=cap["power_mw"][month], energy_mwh=cap["energy_mwh"][month] / sqrt(rte), rte=rte,
                     soc_min=0.0, soc_max=1.0, soc_init=0.5, reserve_mw=0.0)


def new_battery(power_mw: float, rte: float = NEW_BATTERY_RTE) -> D.Battery:
    return D.Battery(power_mw=power_mw, energy_mwh=power_mw * NEW_BATTERY_HOURS, rte=rte,
                     soc_min=0.10, soc_max=0.90, soc_init=0.50, reserve_mw=0.0)


# ---------------------------------------------------------------------------------------------
# Grid-led storage at system scale: fill the valley, flatten the top
# ---------------------------------------------------------------------------------------------
def plan_storage_day(nl, hours, b: D.Battery, e_start: float, max_deliver: float | None = None):
    """One battery day's plan for a large battery (MW; > 0 discharge, < 0 charge).

    Anchored like the 100 MW grid-led rule: the low point in the solar window, and the peak after it.
    Discharge: after the low point, cutting the highest net-load hours down to one flat level ("flatten the top").
    Charge: only the energy that discharge needs, before the peak, filling the lowest net-load hours up to one
            flat level ("fill the valley").
    The two are balanced: discharge never cuts the top below the level charging fills the valley to, so charging
    can never build a new peak (beyond that point, more storage would only move the peak to midday).
    max_deliver caps the MWh delivered today.
    """
    n = len(nl)
    idx = np.arange(n)
    window = np.flatnonzero((hours >= D.SOLAR_WINDOW[0]) & (hours <= D.SOLAR_WINDOW[1]))
    trough = int(window[np.argmin(nl[window])]) if len(window) else int(np.argmin(nl))
    peak = trough + int(np.argmax(nl[trough:]))

    can_c = idx < peak
    cap_c = np.where(can_c, b.power_mw, 0.0)
    level_c = np.where(can_c, -nl, np.nan)
    c_max = D._water_fill(level_c, max(0.0, (b.e_max - e_start) / b.eta), cap_c)
    can_d = idx > trough
    level_d = np.where(can_d, nl, np.nan)
    cap_d = np.full(n, b.power_mw)
    held = max(0.0, e_start - b.e_min)                                    # stored energy above the floor

    def build(budget):
        d = D._water_fill(level_d, budget, cap_d)
        need = max(0.0, (d.sum() / b.eta - held) / b.eta)                 # grid MWh to charge for it
        c = D._water_fill(np.where(d > D.EPS, np.nan, level_c), need, cap_c)   # never both in one hour
        top = (nl - d)[can_d].max() if can_d.any() else -np.inf
        fill = (nl + c)[c > D.EPS].max() if (c > D.EPS).any() else -np.inf
        return d, c, top >= fill - 1.0

    b_max = (held + c_max.sum() * b.eta) * b.eta
    if max_deliver is not None:
        b_max = min(b_max, max_deliver)
    d, c, ok = build(b_max)
    if not ok:                                                           # largest budget that stays balanced
        lo, hi = 0.0, b_max
        for _ in range(40):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if build(mid)[2] else (lo, mid)
        d, c, _ = build(lo)
    return d - c


def run_storage(nl, hours, days, battery_for_day, e_frac0: float = 0.5, max_deliver=None):
    """Run grid-led storage over the year, battery day by battery day. battery_for_day(label) -> Battery (the
    size may change by month; the state of charge carries over as a share of the tank). max_deliver: optional
    MWh cap per battery day (same order as days). Returns charge, discharge (MW)."""
    charge, discharge = np.zeros(len(nl)), np.zeros(len(nl))
    frac = e_frac0
    for i, (date, s) in enumerate(days):
        b = battery_for_day(date)
        e0 = b.e_min + frac * (b.e_max - b.e_min)
        plan = plan_storage_day(nl[s], hours[s], b, e0, None if max_deliver is None else max_deliver[i])
        c, d, e_end, _ = D.simulate(plan, np.zeros(len(plan), bool), b, e0)
        charge[s], discharge[s] = c, d
        frac = (e_end[-1] - b.e_min) / max(b.e_max - b.e_min, D.EPS)
    return charge, discharge


# ---------------------------------------------------------------------------------------------
# Demand levers
# ---------------------------------------------------------------------------------------------
def shift_demand(nl, hours, days, shift_mw: float, max_hours: float, ceiling: float):
    """Demand response and TOU: on days when net load would go over the ceiling, move up to shift_mw of use
    out of the highest hours (at most shift_mw x max_hours MWh a day, and never below the ceiling), and put
    the same energy back into that day's lowest hours before the peak (pre-cooling, EV charging moved to
    midday). Energy-neutral within the day. Returns the change in load (MW, + added, - removed)."""
    delta = np.zeros(len(nl))
    if shift_mw <= 0 or max_hours <= 0:
        return delta
    for _, s in days:
        x = nl[s]
        if x.max() <= ceiling:
            continue
        over = np.maximum(0.0, x - ceiling)
        cut = np.minimum(over, D._water_fill(x, shift_mw * max_hours, np.full(len(x), shift_mw)))
        peak = int(np.argmax(x))
        can = np.arange(len(x)) < peak
        cap = np.where(can, np.minimum(shift_mw, np.maximum(0.0, x.mean() - x)), 0.0)
        back = D._water_fill(np.where(can, -x, np.nan), cut.sum(), cap)
        moved = min(cut.sum(), back.sum())                    # only shift what can be put back
        if cut.sum() > D.EPS:
            cut *= moved / cut.sum()
        delta[s] = back - cut
    return delta


def flexible_dc(nl, dc_mw: float, flex_share: float, ceiling: float):
    """A flexible data center cuts its use in any hour that would otherwise go over the ceiling, by up to
    flex_share of its load. Returns the cut (MW, >= 0)."""
    return np.minimum(flex_share * dc_mw, np.maximum(0.0, nl - ceiling))


# ---------------------------------------------------------------------------------------------
# Scenario stack
# ---------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class Levers:
    dc_mw: float = 0.0                 # new data-center load (stress test)
    dc_flexible: bool = False
    dc_flex_share: float = 0.5         # share of its load a flexible data center can cut in an hour
    operate_smarter: bool = True       # lever 1
    shift_mw: float = 0.0              # lever 2: demand response / TOU
    shift_hours: float = 4.0
    new_storage_mw: float | None = None   # lever 3. None = solve for the amount that meets the peak target
    new_rte: float = NEW_BATTERY_RTE


def summarize(nl, hours, days, h: pd.DataFrame, nl_ref, target_peak, target_ramp) -> dict:
    """Year metrics for one net-load series. nl_ref: baseline net load (for the curtailment estimate)."""
    peaks = np.array([nl[s].max() for _, s in days])
    ramps = evening_ramps(nl, hours, days)
    extra = np.maximum(0.0, nl - nl_ref)                      # load added in each hour vs the baseline
    cu, cu_sys = h["curtail_mw"].to_numpy(), h["curtail_system_mw"].to_numpy()
    return {
        "peak_mw": float(peaks.max()),
        "peak_gap_mw": float(max(0.0, peaks.max() - target_peak)),
        "days_over_peak_target": int((peaks > target_peak + 1).sum()),
        "max_ramp_mw": float(np.nanmax(ramps)),
        "median_ramp_mw": float(np.nanmedian(ramps)),
        "days_over_ramp_target": int((ramps > target_ramp + 1).sum()),
        "min_mw": float(nl.min()),
        "curtailment_absorbed_mwh": float(np.minimum(cu, extra).sum()),
        "system_curtailment_absorbed_mwh": float(np.minimum(cu_sys, extra).sum()),
    }


class Grid:
    """The 2025 grid and its layers; evaluates lever combinations."""

    def __init__(self, h: pd.DataFrame):
        self.h = h
        self.hours = h["hour_local"].to_numpy()
        self.days = day_slices(h)                                          # calendar days, for metrics
        self.bdays = battery_days(h)                                       # battery days, for the levers
        self.month_of = {d: int(d[5:7]) for d, _ in self.bdays}
        self.nl0 = h["net_load_mw"].to_numpy(float)                       # counterfactual: no storage
        self.fleet_net = h["battery_fleet_mw"].to_numpy(float)            # + discharge, - charge
        self.nl_base = self.nl0 - self.fleet_net                          # baseline: as 2025 ran
        self.cap = fleet_capability(h)
        self.fleet_delivered = np.array([np.clip(self.fleet_net[s], 0, None).sum() for _, s in self.bdays])
        base_ramps = evening_ramps(self.nl_base, self.hours, self.days)
        self.target_peak = float(self.nl_base.max())
        self.target_ramp = float(np.nanmax(base_ramps))

    def fleet_grid_led(self, nl):
        """Lever 1: the same fleet, delivering the same energy each battery day as it did in 2025, re-timed."""
        return run_storage(nl, self.hours, self.bdays, lambda d: fleet_battery(self.cap, self.month_of[d]),
                           max_deliver=self.fleet_delivered)

    def new_storage(self, nl, mw, rte=NEW_BATTERY_RTE):
        if mw <= 0:
            return np.zeros(len(nl)), np.zeros(len(nl))
        b = new_battery(mw, rte)
        return run_storage(nl, self.hours, self.bdays, lambda d: b)

    def stats(self, nl):
        return summarize(nl, self.hours, self.days, self.h, self.nl_base, self.target_peak, self.target_ramp)

    def evaluate(self, lv: Levers) -> dict:
        """Apply the levers in order. Returns the series after each step and the year metrics."""
        dc = np.full(len(self.nl0), lv.dc_mw)
        steps = {}
        nl = self.nl_base + dc                                             # baseline fleet, plus new load
        steps["baseline"] = nl.copy()
        if lv.operate_smarter:
            c, d = self.fleet_grid_led(self.nl0 + dc)
            nl = self.nl0 + dc + c - d
            steps["operate_smarter"] = nl.copy()
        flex = np.zeros(len(nl))
        if lv.dc_mw > 0 and lv.dc_flexible:
            flex = flexible_dc(nl, lv.dc_mw, lv.dc_flex_share, self.target_peak)
            nl = nl - flex
            steps["flexible_dc"] = nl.copy()
        shift = shift_demand(nl, self.hours, self.bdays, lv.shift_mw, lv.shift_hours, self.target_peak)
        if lv.shift_mw > 0:
            nl = nl + shift
            steps["shift_demand"] = nl.copy()
        mw = lv.new_storage_mw
        if mw is None:
            mw = self.storage_needed(nl, lv.new_rte)
        c3, d3 = self.new_storage(nl, mw, lv.new_rte)
        if mw > 0:
            nl = nl + c3 - d3
            steps["build_storage"] = nl.copy()
        return {"levers": lv, "new_storage_mw": mw, "series": steps, "final": nl,
                "flex_cut_mw": flex, "shift_mw_series": shift, "new_charge": c3, "new_discharge": d3,
                "stats": {k: self.stats(v) for k, v in steps.items()}}

    def storage_needed(self, nl, rte=NEW_BATTERY_RTE, tol_mw: float = 50.0, hi: float = 60_000.0) -> float:
        """Smallest new 4-hour battery (MW, to tol_mw) that keeps the year's peak at or under the target."""
        def ok(mw):
            c, d = self.new_storage(nl, mw, rte)
            return (nl + c - d).max() <= self.target_peak + 1.0
        if nl.max() <= self.target_peak + 1.0:
            return 0.0
        if not ok(hi):
            return float("inf")
        lo = 0.0
        while hi - lo > tol_mw:
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if ok(mid) else (mid, hi)
        return float(np.ceil(hi / tol_mw) * tol_mw)

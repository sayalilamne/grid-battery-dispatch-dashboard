"""Battery model and the three operating approaches: no battery, price-led and grid-led.

Hourly steps. Sign convention, from the grid's point of view:
    charge_mw    >= 0   power drawn from the grid (adds to net load)
    discharge_mw >= 0   power delivered to the grid (serves net load)
    net load after battery = net load + charge - discharge

Energy accounting (E = energy stored, MWh; eta = one-way efficiency = sqrt(round-trip efficiency)):
    charging c MW for 1 h stores   c * eta      MWh
    delivering d MW for 1 h uses   d / eta      MWh
    E_min <= E <= E_max  (SOC limits).
    Reserve: to hold reserve_mw for reserve_hours, the battery keeps BOTH the energy (E >= E_reserve) and the
    power headroom (discharge <= power - reserve_mw). A battery already delivering its full 100 MW has nothing
    left for a contingency. Only the grid-led operator releases the reserve, and only in grid-stress hours.

Each day the operator makes a plan (MW wanted each hour, and why). simulate() then runs the plan hour by
hour and holds every physical limit, so a plan can never break the battery: it can only be cut short.
The battery carries its energy from one day to the next. The year starts at the initial SOC.

This file is the reference. The dashboard runs the same rules in JavaScript and is tested against it.
"""
from __future__ import annotations

from dataclasses import dataclass
from math import sqrt

import numpy as np
import pandas as pd

EPS = 1e-9


@dataclass(frozen=True)
class Battery:
    power_mw: float = 100.0      # how fast energy can flow in or out (the pipe)
    energy_mwh: float = 400.0    # how much energy it holds at 100% SOC (the tank)
    rte: float = 0.88            # round-trip efficiency
    soc_min: float = 0.10
    soc_max: float = 0.90
    soc_init: float = 0.50       # state of charge at the start of the run
    reserve_mw: float = 20.0     # power held back for contingencies...
    reserve_hours: float = 1.0   # ...for this long

    @property
    def eta(self) -> float:
        return sqrt(self.rte)

    @property
    def e_min(self) -> float:
        return self.soc_min * self.energy_mwh

    @property
    def e_max(self) -> float:
        return self.soc_max * self.energy_mwh

    @property
    def e_init(self) -> float:
        return min(max(self.soc_init * self.energy_mwh, self.e_min), self.e_max)

    @property
    def p_energy(self) -> float:
        """Most power available for energy dispatch while the reserve is held."""
        return max(0.0, self.power_mw - self.reserve_mw)

    @property
    def e_reserve(self) -> float:
        """Energy floor that keeps reserve_mw available for reserve_hours."""
        return min(self.e_max, self.e_min + self.reserve_mw * self.reserve_hours / self.eta)

    def describe(self) -> dict:
        usable = self.e_max - self.e_min
        return {
            "nameplate_duration_h": self.energy_mwh / self.power_mw,
            "usable_mwh": usable,
            "deliverable_mwh": usable * self.eta,
            "hours_full_power_discharge": usable * self.eta / self.power_mw,
            "grid_mwh_to_refill": usable / self.eta,
            "hours_full_power_charge": usable / self.eta / self.power_mw,
            "reserve_floor_soc": self.e_reserve / self.energy_mwh,
        }


# ---------------------------------------------------------------------------------------------
# Physics: run a plan, holding every limit
# ---------------------------------------------------------------------------------------------
def simulate(plan_mw, stress, b: Battery, e_start: float):
    """plan_mw[t] > 0 asks to discharge, < 0 asks to charge. Returns charge, discharge, E at the end of each
    hour, and whether the plan was cut short ('full', 'reserve' or 'empty')."""
    n = len(plan_mw)
    charge, discharge, e_end = np.zeros(n), np.zeros(n), np.zeros(n)
    limited = [""] * n
    e = e_start
    for t in range(n):
        want = plan_mw[t]
        if want < -EPS:
            room = max(0.0, (b.e_max - e) / b.eta)                 # grid MW that would fill the battery
            c = min(-want, b.power_mw, room)
            if c < min(-want, b.power_mw) - 1e-6:
                limited[t] = "full"
            e += c * b.eta
            charge[t] = c
        elif want > EPS:
            release = bool(stress[t])
            floor = b.e_min if release else b.e_reserve
            p_max = b.power_mw if release else b.p_energy          # keep the reserve's power headroom
            avail = max(0.0, (e - floor) * b.eta)                  # MW it can deliver for the hour
            d = min(want, p_max, avail)
            if d < min(want, p_max) - 1e-6:
                limited[t] = "empty" if floor == b.e_min else "reserve"
            e -= d / b.eta
            discharge[t] = d
        e = min(max(e, b.e_min), b.e_max)                         # guards rounding only
        e_end[t] = e
    return charge, discharge, e_end, limited


# ---------------------------------------------------------------------------------------------
# Plans. Each returns (MW wanted per hour, reason per hour).
# ---------------------------------------------------------------------------------------------
def plan_price_led(lmp_da, b: Battery, e_start: float):
    """Look only at the day-ahead price (published the day before).

    The operator makes the most valuable trades first. A trade buys energy in one hour and sells it in a
    LATER hour, and is worth making only if the sale, after losses, beats the purchase:
        price_sell x RTE > price_buy.
    Energy carried over from yesterday (above the reserve) is sold in the day's dearest hours.
    Limits: one full battery of purchases a day, the power limits, and the battery never above SOC max or
    below the reserve floor at any point in the day.
    """
    lmp = np.asarray(lmp_da, float)
    n, eta = len(lmp), b.eta
    level = np.full(n + 1, float(e_start))                   # planned energy at the start of each hour
    cap_c = np.full(n, b.power_mw * eta)                      # MWh storable in each hour
    cap_d = np.full(n, b.p_energy / eta)                      # MWh withdrawable in each hour (reserve headroom kept)
    role = [""] * n
    budget, used = b.e_max - b.e_reserve, 0.0                 # one full battery of purchases a day
    stored_in, stored_out = np.zeros(n), np.zeros(n)
    carried = np.zeros(n, bool)

    trades = []                                               # (value per MWh stored, buy hour or -1, sell hour)
    for d in range(n):
        if lmp[d] > 0:
            trades.append((lmp[d] * eta, -1, d))              # sell energy carried from yesterday
        for c in range(d):
            value = lmp[d] * eta - lmp[c] / eta               # > 0 exactly when price_sell x RTE > price_buy
            if value > EPS:
                trades.append((value, c, d))
    trades.sort(key=lambda x: -x[0])

    for value, c, d in trades:
        if role[d] == "c" or (c >= 0 and role[c] == "d"):
            continue
        if c < 0:
            q = min(cap_d[d], level[d + 1:].min() - b.e_reserve)
        else:
            q = min(cap_d[d], cap_c[c], budget - used, b.e_max - level[c + 1:d + 1].max())
        if q <= 1e-6:
            continue
        stored_out[d] += q; cap_d[d] -= q; role[d] = "d"
        if c < 0:
            level[d + 1:] -= q; carried[d] = True
        else:
            stored_in[c] += q; cap_c[c] -= q; role[c] = "c"; used += q
            level[c + 1:d + 1] += q

    plan = -stored_in / eta + stored_out * eta
    full_cycle = used >= budget - 1e-6
    reasons = []
    for t in range(n):
        if plan[t] < -EPS:
            reasons.append(f"Charging: cheap hour (${lmp[t]:.0f}/MWh), energy sold later at a higher price")
        elif plan[t] > EPS:
            reasons.append(f"Discharging: high price (${lmp[t]:.0f}/MWh)" + (", includes energy carried from yesterday" if carried[t] else ""))
        else:
            reasons.append("Idle: a full battery is already bought and sold today" if full_cycle
                           else "Idle: no later hour pays enough to cover losses")
    return plan, reasons


def _water_fill(level, budget_mw_h, cap):
    """Discharge so the highest values are cut to one flat level T, using budget_mw_h in total.
    level: net load per hour (NaN = not allowed). cap: MW limit per hour. Returns MW per hour."""
    ok = ~np.isnan(level) & (cap > EPS)
    if budget_mw_h <= EPS or not ok.any():
        return np.zeros(len(level))
    lv = np.where(ok, level, -np.inf)
    cut = lambda T: np.where(ok, np.minimum(cap, np.maximum(0.0, lv - T)), 0.0)
    lo, hi = lv[ok].min() - cap.max(), lv[ok].max()          # at lo every allowed hour runs at full power; at hi none
    if cut(lo).sum() <= budget_mw_h:
        return cut(lo)
    for _ in range(100):                                       # bisection on the flat level T
        mid = (lo + hi) / 2
        if cut(mid).sum() > budget_mw_h:
            lo = mid
        else:
            hi = mid
    return cut(hi)


SOLAR_WINDOW = (9, 15)   # local hour starts searched for the midday net-load low point


def plan_grid_led(net_load, curtail, stress, b: Battery, e_start: float, discharge_rule: str = "peak", hours=None):
    """Look at the grid: net load, curtailment, grid stress and the battery's own state of charge.

    The day is anchored on solar: find the net-load low point in the solar window (09:00-16:00) and the
    evening peak after it. (On 7 days in 2025, all January to March, the day's highest hour came overnight or
    at dawn. A battery emptied the evening before cannot shave it with one cycle a day.)

    1. Charge before the evening peak, and only in hours quieter than the day's average (so charging
       never builds a new peak): first in hours with curtailment (energy that would otherwise be thrown away),
       then in the lowest net-load hours (the solar surplus), until full.
    2. Hold the energy until the evening.
    3. After the midday low point, discharge to flatten the top of the net-load curve: cut the
       highest hours to one flat level, as far as the energy above the reserve allows.
    4. In grid-stress hours, also release the reserve.

    discharge_rule="too_early" is the what-if: discharge at full power from the first afternoon hour
    in which net load rises above its daily average, until the energy runs out.
    """
    nl, cu, st = np.asarray(net_load, float), np.asarray(curtail, float), np.asarray(stress, bool)
    n = len(nl)
    hrs = np.arange(n) if hours is None else np.asarray(hours)
    window = np.flatnonzero((hrs >= SOLAR_WINDOW[0]) & (hrs <= SOLAR_WINDOW[1]))
    trough = int(window[np.argmin(nl[window])])                       # midday low point
    peak = trough + int(np.argmax(nl[trough:]))                       # evening peak
    plan = np.zeros(n)
    kind = [""] * n

    # 1. Charge plan
    need = max(0.0, (b.e_max - e_start) / b.eta)                     # grid MWh to fill the battery
    eligible = (np.arange(n) < peak) & (nl < nl.mean())
    order = sorted(np.flatnonzero(eligible), key=lambda t: (0 if cu[t] > 0 else 1, -cu[t], nl[t]))
    for t in order:
        if need <= EPS:
            break
        mw = min(b.power_mw, need)
        plan[t] = -mw; need -= mw
        kind[t] = "curtail" if cu[t] >= mw - EPS else ("part_curtail" if cu[t] > 0 else "surplus")
    stored = -plan.sum() * b.eta

    # 3. Discharge plan
    budget = max(0.0, (e_start + stored - b.e_reserve) * b.eta)      # MWh it can deliver above the reserve
    free = (plan >= -EPS) & (np.arange(n) > trough)                   # discharge only after the midday low
    if discharge_rule == "too_early":
        start = next((t for t in range(trough, n) if nl[t] > nl.mean()), n)
        for t in range(start, n):
            if free[t]:
                plan[t] = b.power_mw; kind[t] = "early"
    else:
        cap = np.where(free, b.p_energy, 0.0)                         # reserve headroom kept
        d = _water_fill(np.where(free, nl, np.nan), budget, cap)
        plan += d
        kind = [("peak" if d[t] > EPS else k) for t, k in enumerate(kind)]
        # 4. Reserve release in grid-stress hours
        extra = (b.e_reserve - b.e_min) * b.eta
        if st.any() and extra > EPS:
            cap2 = np.where(free & st, b.power_mw - d, 0.0)
            d2 = _water_fill(np.where(free & st, nl, np.nan), extra, cap2)
            d2[d2 < 1.0] = 0.0                                       # ignore slivers under 1 MW
            plan += d2
            kind = [(("peak+stress" if d[t] > EPS else "stress") if d2[t] > EPS else k) for t, k in enumerate(kind)]

    first_out = next((t for t in range(n) if plan[t] > EPS), n)
    words = {
        "curtail": "Charging: absorbing renewable energy that was being curtailed",
        "surplus": "Charging: one of the day's lowest net-load hours",
        "peak": "Discharging: flattening the evening net-load peak",
        "stress": "Discharging: grid stress, releasing the reserve",
        "peak+stress": "Discharging: flattening the peak; grid stress, so part of the reserve is released",
        "early": "Discharging: started as soon as net load rose above average",
    }
    reasons = []
    for t in range(n):
        if kind[t] == "part_curtail":
            reasons.append(f"Charging: low net load, including {cu[t]:.0f} MW of renewables that was being curtailed")
        elif kind[t]:
            reasons.append(words[kind[t]])
        elif t < first_out and plan[:t].min(initial=0) < -EPS:
            reasons.append("Holding: saving energy for the evening peak")
        else:
            reasons.append("Idle")
    return plan, reasons


# ---------------------------------------------------------------------------------------------
# Run a whole year
# ---------------------------------------------------------------------------------------------
STRATEGIES = ("none", "price", "grid", "too_early")


def stress_threshold(h: pd.DataFrame, pct: float = 98.0) -> float:
    """Grid-stress hours: net load (before storage) in the top 2% of the year's hours."""
    return float(np.percentile(h["net_load_mw"], pct))


def run(h: pd.DataFrame, b: Battery, strategy: str, stress_mw: float | None = None, days=None) -> pd.DataFrame:
    """Dispatch one strategy over the hourly table h (rows in time order). Energy carries from day to day.
    If days is given, only those dates are run, each starting from the initial SOC."""
    if strategy not in STRATEGIES:
        raise ValueError(strategy)
    stress_mw = stress_threshold(h) if stress_mw is None else stress_mw
    out = []
    e = b.e_init
    groups = h.groupby("date_local", sort=True)
    for date, d in groups:
        if days is not None:
            if date not in days:
                continue
            e = b.e_init
        nl = d["net_load_mw"].to_numpy()
        stress = nl >= stress_mw
        if strategy == "none":
            plan, reasons = np.zeros(len(d)), ["No battery"] * len(d)
        elif strategy == "price":
            plan, reasons = plan_price_led(d["lmp_da"].to_numpy(), b, e)
        else:
            rule = "too_early" if strategy == "too_early" else "peak"
            plan, reasons = plan_grid_led(nl, d["curtail_mw"].to_numpy(), stress, b, e, rule, d["hour_local"].to_numpy())
        # Only the grid-led operator releases the reserve in stress hours; the price-led battery always keeps it.
        release = stress if strategy in ("grid", "too_early") else np.zeros(len(d), bool)
        c, dis, e_end, limited = simulate(plan, release, b, e)
        e_start = np.concatenate([[e], e_end[:-1]])
        e = e_end[-1]
        note = {"full": " (cut short: battery full)", "reserve": " (cut short: reserve reached)", "empty": " (cut short: battery empty)"}
        out.append(pd.DataFrame({
            "time_utc": d["time_utc"].to_numpy(), "date_local": date, "hour_local": d["hour_local"].to_numpy(),
            "plan_mw": plan, "charge_mw": c, "discharge_mw": dis,
            "energy_start_mwh": e_start, "energy_end_mwh": e_end, "soc_end": e_end / b.energy_mwh,
            "stored_above_min_mwh": e_end - b.e_min,
            "reserve_available_mw": np.minimum(b.power_mw - dis, (e_end - b.e_min) * b.eta),
            "stress": stress,
            "net_load_after_mw": nl + c - dis,
            "reason": [r + note.get(l, "") if (c[t] > EPS or dis[t] > EPS or l) else r for t, (r, l) in enumerate(zip(reasons, limited))],
        }))
    return pd.concat(out, ignore_index=True)

// One battery: the three operating approaches. A line-for-line port of pipeline/dispatch.py (the reference);
// tests/js/dispatch.test.js checks it against the Python results on the same data.
// Sign convention: charge >= 0 is drawn from the grid, discharge >= 0 is delivered to it.
// Net load after battery = net load + charge - discharge. eta = sqrt(round-trip efficiency).

export const EPS = 1e-9
export const SOLAR_WINDOW = [9, 15]

export function battery(p = {}) {
  const b = { power_mw: 100, energy_mwh: 400, rte: 0.88, soc_min: 0.1, soc_max: 0.9, soc_init: 0.5, reserve_mw: 20, reserve_hours: 1, ...p }
  b.eta = Math.sqrt(b.rte)
  b.e_min = b.soc_min * b.energy_mwh
  b.e_max = b.soc_max * b.energy_mwh
  b.e_init = Math.min(Math.max(b.soc_init * b.energy_mwh, b.e_min), b.e_max)
  b.p_energy = Math.max(0, b.power_mw - b.reserve_mw)
  b.e_reserve = Math.min(b.e_max, b.e_min + (b.reserve_mw * b.reserve_hours) / b.eta)
  return b
}

export function describe(b) {
  const usable = b.e_max - b.e_min
  return {
    nameplate_duration_h: b.energy_mwh / b.power_mw, usable_mwh: usable, deliverable_mwh: usable * b.eta,
    hours_full_power_discharge: (usable * b.eta) / b.power_mw, grid_mwh_to_refill: usable / b.eta,
    hours_full_power_charge: usable / b.eta / b.power_mw, reserve_floor_soc: b.e_reserve / b.energy_mwh,
  }
}

const sum = (a) => a.reduce((s, x) => s + x, 0)

// Run a plan hour by hour, holding every limit. plan[t] > 0 discharges, < 0 charges.
export function simulate(plan, stress, b, eStart) {
  const n = plan.length, charge = new Array(n).fill(0), discharge = new Array(n).fill(0), eEnd = new Array(n).fill(0), limited = new Array(n).fill('')
  let e = eStart
  for (let t = 0; t < n; t++) {
    const want = plan[t]
    if (want < -EPS) {
      const room = Math.max(0, (b.e_max - e) / b.eta)
      const c = Math.min(-want, b.power_mw, room)
      if (c < Math.min(-want, b.power_mw) - 1e-6) limited[t] = 'full'
      e += c * b.eta; charge[t] = c
    } else if (want > EPS) {
      const release = !!stress[t]
      const floor = release ? b.e_min : b.e_reserve
      const pMax = release ? b.power_mw : b.p_energy
      const avail = Math.max(0, (e - floor) * b.eta)
      const d = Math.min(want, pMax, avail)
      if (d < Math.min(want, pMax) - 1e-6) limited[t] = floor === b.e_min ? 'empty' : 'reserve'
      e -= d / b.eta; discharge[t] = d
    }
    e = Math.min(Math.max(e, b.e_min), b.e_max)
    eEnd[t] = e
  }
  return { charge, discharge, eEnd, limited }
}

// Price-led: the most valuable buy-then-sell trades first, on the day-ahead price.
export function planPriceLed(lmp, b, eStart) {
  const n = lmp.length, eta = b.eta
  const level = new Array(n + 1).fill(eStart)
  const capC = new Array(n).fill(b.power_mw * eta), capD = new Array(n).fill(b.p_energy / eta)
  const role = new Array(n).fill('')
  const budget = b.e_max - b.e_reserve
  let used = 0
  const storedIn = new Array(n).fill(0), storedOut = new Array(n).fill(0), carried = new Array(n).fill(false)
  const trades = []
  for (let d = 0; d < n; d++) {
    if (lmp[d] > 0) trades.push([lmp[d] * eta, -1, d])
    for (let c = 0; c < d; c++) {
      const value = lmp[d] * eta - lmp[c] / eta
      if (value > EPS) trades.push([value, c, d])
    }
  }
  trades.sort((a, z) => z[0] - a[0])                                   // stable, as Python's sorted
  for (const [, c, d] of trades) {
    if (role[d] === 'c' || (c >= 0 && role[c] === 'd')) continue
    let q
    if (c < 0) {
      let mn = Infinity
      for (let k = d + 1; k <= n; k++) mn = Math.min(mn, level[k])
      q = Math.min(capD[d], mn - b.e_reserve)
    } else {
      let mx = -Infinity
      for (let k = c + 1; k <= d; k++) mx = Math.max(mx, level[k])
      q = Math.min(capD[d], capC[c], budget - used, b.e_max - mx)
    }
    if (q <= 1e-6) continue
    storedOut[d] += q; capD[d] -= q; role[d] = 'd'
    if (c < 0) { for (let k = d + 1; k <= n; k++) level[k] -= q; carried[d] = true }
    else {
      storedIn[c] += q; capC[c] -= q; role[c] = 'c'; used += q
      for (let k = c + 1; k <= d; k++) level[k] += q
    }
  }
  const plan = storedIn.map((x, t) => -x / eta + storedOut[t] * eta)
  const fullCycle = used >= budget - 1e-6
  const reasons = plan.map((p, t) => p < -EPS ? `Charging: cheap hour ($${lmp[t].toFixed(0)}/MWh), energy sold later at a higher price`
    : p > EPS ? `Discharging: high price ($${lmp[t].toFixed(0)}/MWh)` + (carried[t] ? ', includes energy carried from yesterday' : '')
      : fullCycle ? 'Idle: a full battery is already bought and sold today' : 'Idle: no later hour pays enough to cover losses')
  return { plan, reasons }
}

// Cut the highest values to one flat level T using `budget` MWh in total. level[t] = NaN: not allowed.
export function waterFill(level, budget, cap) {
  const n = level.length, out = new Array(n).fill(0)
  const ok = level.map((v, t) => !Number.isNaN(v) && cap[t] > EPS)
  if (budget <= EPS || !ok.some(Boolean)) return out
  let lo = Infinity, hi = -Infinity, capMax = -Infinity
  for (let t = 0; t < n; t++) {
    capMax = Math.max(capMax, cap[t])
    if (ok[t]) { lo = Math.min(lo, level[t]); hi = Math.max(hi, level[t]) }
  }
  lo -= capMax
  const total = (T) => { let s = 0; for (let t = 0; t < n; t++) if (ok[t]) s += Math.min(cap[t], Math.max(0, level[t] - T)); return s }
  const fill = (T) => { for (let t = 0; t < n; t++) out[t] = ok[t] ? Math.min(cap[t], Math.max(0, level[t] - T)) : 0; return out }
  if (total(lo) <= budget) return fill(lo)
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2
    if (total(mid) > budget) lo = mid; else hi = mid
  }
  return fill(hi)
}

const argmin = (a, idx) => idx.reduce((best, t) => (a[t] < a[best] ? t : best), idx[0])
const argmaxFrom = (a, from) => { let best = from; for (let t = from; t < a.length; t++) if (a[t] > a[best]) best = t; return best }

// Grid-led (rule 'peak') and the discharged-too-early what-if (rule 'too_early').
export function planGridLed(nl, cu, st, b, eStart, rule, hours) {
  const n = nl.length, mean = sum(nl) / n
  const window = []
  for (let t = 0; t < n; t++) if (hours[t] >= SOLAR_WINDOW[0] && hours[t] <= SOLAR_WINDOW[1]) window.push(t)
  const trough = argmin(nl, window), peak = argmaxFrom(nl, trough)
  const plan = new Array(n).fill(0), kind = new Array(n).fill('')

  let need = Math.max(0, (b.e_max - eStart) / b.eta)
  const order = []
  for (let t = 0; t < n; t++) if (t < peak && nl[t] < mean) order.push(t)
  order.sort((x, y) => ((cu[x] > 0 ? 0 : 1) - (cu[y] > 0 ? 0 : 1)) || (cu[y] - cu[x]) || (nl[x] - nl[y]))
  for (const t of order) {
    if (need <= EPS) break
    const mw = Math.min(b.power_mw, need)
    plan[t] = -mw; need -= mw
    kind[t] = cu[t] >= mw - EPS ? 'curtail' : cu[t] > 0 ? 'part_curtail' : 'surplus'
  }
  const stored = -sum(plan) * b.eta
  const budget = Math.max(0, (eStart + stored - b.e_reserve) * b.eta)
  const free = plan.map((p, t) => p >= -EPS && t > trough)
  if (rule === 'too_early') {
    let start = n
    for (let t = trough; t < n; t++) if (nl[t] > mean) { start = t; break }
    for (let t = start; t < n; t++) if (free[t]) { plan[t] = b.power_mw; kind[t] = 'early' }
  } else {
    const d = waterFill(nl.map((v, t) => (free[t] ? v : NaN)), budget, free.map((f) => (f ? b.p_energy : 0)))
    for (let t = 0; t < n; t++) { plan[t] += d[t]; if (d[t] > EPS) kind[t] = 'peak' }
    const extra = (b.e_reserve - b.e_min) * b.eta
    if (st.some(Boolean) && extra > EPS) {
      const ok = free.map((f, t) => f && !!st[t])
      const d2 = waterFill(nl.map((v, t) => (ok[t] ? v : NaN)), extra, ok.map((o, t) => (o ? b.power_mw - d[t] : 0)))
      for (let t = 0; t < n; t++) {
        if (d2[t] < 1) d2[t] = 0
        plan[t] += d2[t]
        if (d2[t] > EPS) kind[t] = d[t] > EPS ? 'peak+stress' : 'stress'
      }
    }
  }
  let firstOut = n
  for (let t = 0; t < n; t++) if (plan[t] > EPS) { firstOut = t; break }
  const words = {
    curtail: 'Charging: absorbing renewable energy that was being curtailed',
    surplus: "Charging: one of the day's lowest net-load hours",
    peak: 'Discharging: flattening the evening net-load peak',
    stress: 'Discharging: grid stress, releasing the reserve',
    'peak+stress': 'Discharging: flattening the peak; grid stress, so part of the reserve is released',
    early: 'Discharging: started as soon as net load rose above average',
  }
  let minSoFar = 0
  const reasons = []
  for (let t = 0; t < n; t++) {
    if (kind[t] === 'part_curtail') reasons.push(`Charging: low net load, including ${cu[t].toFixed(0)} MW of renewables that was being curtailed`)
    else if (kind[t]) reasons.push(words[kind[t]])
    else if (t < firstOut && minSoFar < -EPS) reasons.push('Holding: saving energy for the evening peak')
    else reasons.push('Idle')
    minSoFar = Math.min(minSoFar, plan[t])
  }
  return { plan, reasons }
}

// Days of the year as [start, end) row ranges, from the per-row day index.
export function daySlices(dayIndex) {
  const out = []
  let a = 0
  for (let i = 1; i <= dayIndex.length; i++) if (i === dayIndex.length || dayIndex[i] !== dayIndex[i - 1]) { out.push([a, i]); a = i }
  return out
}

const NOTE = { full: ' (cut short: battery full)', reserve: ' (cut short: reserve reached)', empty: ' (cut short: battery empty)' }

// Run one strategy ('none' | 'price' | 'grid' | 'too_early') over the year. Energy carries from day to day.
export function run(grid, b, strategy, stressMw) {
  const H = grid.hours, N = H.nl.length
  const out = { charge: new Array(N).fill(0), discharge: new Array(N).fill(0), eEnd: new Array(N).fill(0), reason: new Array(N).fill('No battery'), stress: new Array(N) }
  let e = b.e_init
  for (const [a, z] of daySlices(H.d)) {
    const nl = H.nl.slice(a, z), stress = nl.map((v) => v >= stressMw)
    for (let t = a; t < z; t++) out.stress[t] = stress[t - a]
    if (strategy === 'none') { for (let t = a; t < z; t++) out.eEnd[t] = e; continue }
    const { plan, reasons } = strategy === 'price' ? planPriceLed(H.lmp_da.slice(a, z), b, e)
      : planGridLed(nl, H.cu.slice(a, z), stress, b, e, strategy === 'too_early' ? 'too_early' : 'peak', H.h.slice(a, z))
    const release = strategy === 'grid' || strategy === 'too_early' ? stress : stress.map(() => false)
    const s = simulate(plan, release, b, e)
    for (let t = a; t < z; t++) {
      const k = t - a
      out.charge[t] = s.charge[k]; out.discharge[t] = s.discharge[k]; out.eEnd[t] = s.eEnd[k]
      out.reason[t] = s.charge[k] > EPS || s.discharge[k] > EPS || s.limited[k] ? reasons[k] + (NOTE[s.limited[k]] ?? '') : reasons[k]
    }
    e = s.eEnd[z - a - 1]
  }
  return out
}

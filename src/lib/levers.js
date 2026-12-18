// Grid-scale levers on the 2025 CAISO grid. A port of pipeline/levers.py (the reference);
// tests/js/levers.test.js checks it against the Python results on the same data.
import { EPS, SOLAR_WINDOW, battery, daySlices, simulate, waterFill } from './dispatch.js'

export const RAMP_HOURS = 3, RAMP_START = [12, 19], BATTERY_DAY_START = 7
export const NEW_BATTERY_RTE = 0.85, NEW_BATTERY_HOURS = 4

const sum = (a) => { let s = 0; for (const x of a) s += x; return s }
const max = (a) => { let m = -Infinity; for (const x of a) if (x > m) m = x; return m }

// Battery days: 07:00 to 06:59 the next morning (the first, 1 Jan 00:00-06:59, is short).
export function batteryDays(hours) {
  const starts = [0]
  for (let i = 1; i < hours.length; i++) if (hours[i] === BATTERY_DAY_START && hours[i - 1] !== BATTERY_DAY_START) starts.push(i)
  starts.push(hours.length)
  const out = []
  for (let k = 0; k < starts.length - 1; k++) if (starts[k + 1] > starts[k]) out.push([starts[k], starts[k + 1]])
  return out
}

export function eveningRamps(nl, hours, days) {
  return days.map(([a, z]) => {
    let best = NaN
    for (let t = a; t < z - RAMP_HOURS; t++) {
      if (hours[t] >= RAMP_START[0] && hours[t] <= RAMP_START[1]) {
        const r = nl[t + RAMP_HOURS] - nl[t]
        if (Number.isNaN(best) || r > best) best = r
      }
    }
    return best
  })
}

export const fleetBattery = (fleet, month) => battery({
  power_mw: fleet.power_mw[month], energy_mwh: fleet.energy_mwh[month] / Math.sqrt(fleet.rte), rte: fleet.rte,
  soc_min: 0, soc_max: 1, soc_init: 0.5, reserve_mw: 0,
})

export const newBattery = (mw, rte = NEW_BATTERY_RTE) => battery({
  power_mw: mw, energy_mwh: mw * NEW_BATTERY_HOURS, rte, soc_min: 0.1, soc_max: 0.9, soc_init: 0.5, reserve_mw: 0,
})

// Fill the valley, flatten the top, balanced so charging never builds a new peak.
export function planStorageDay(nl, hours, b, eStart, maxDeliver = null) {
  const n = nl.length
  const window = []
  for (let t = 0; t < n; t++) if (hours[t] >= SOLAR_WINDOW[0] && hours[t] <= SOLAR_WINDOW[1]) window.push(t)
  let trough
  if (window.length) { trough = window[0]; for (const t of window) if (nl[t] < nl[trough]) trough = t }
  else { trough = 0; for (let t = 0; t < n; t++) if (nl[t] < nl[trough]) trough = t }
  let peak = trough
  for (let t = trough; t < n; t++) if (nl[t] > nl[peak]) peak = t

  const canC = nl.map((_, t) => t < peak)
  const capC = canC.map((c) => (c ? b.power_mw : 0))
  const levelC = nl.map((v, t) => (canC[t] ? -v : NaN))
  const cMax = waterFill(levelC, Math.max(0, (b.e_max - eStart) / b.eta), capC).slice()
  const canD = nl.map((_, t) => t > trough)
  const levelD = nl.map((v, t) => (canD[t] ? v : NaN))
  const capD = new Array(n).fill(b.power_mw)
  const held = Math.max(0, eStart - b.e_min)

  const build = (budget) => {
    const d = waterFill(levelD, budget, capD).slice()
    const need = Math.max(0, (sum(d) / b.eta - held) / b.eta)
    const c = waterFill(levelC.map((v, t) => (d[t] > EPS ? NaN : v)), need, capC).slice()
    let top = -Infinity, fill = -Infinity
    for (let t = 0; t < n; t++) {
      if (canD[t]) top = Math.max(top, nl[t] - d[t])
      if (c[t] > EPS) fill = Math.max(fill, nl[t] + c[t])
    }
    return [d, c, top >= fill - 1]
  }
  let bMax = (held + sum(cMax) * b.eta) * b.eta
  if (maxDeliver != null) bMax = Math.min(bMax, maxDeliver)
  let [d, c, ok] = build(bMax)
  if (!ok) {
    let lo = 0, hi = bMax
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (build(mid)[2]) lo = mid; else hi = mid }
    ;[d, c] = build(lo)
  }
  return d.map((x, t) => x - c[t])
}

export function runStorage(nl, hours, days, batteryFor, maxDeliver = null, frac0 = 0.5) {
  const N = nl.length, charge = new Float64Array(N), discharge = new Float64Array(N)
  let frac = frac0
  days.forEach(([a, z], i) => {
    const b = batteryFor(a)
    const e0 = b.e_min + frac * (b.e_max - b.e_min)
    const plan = planStorageDay(nl.slice(a, z), hours.slice(a, z), b, e0, maxDeliver ? maxDeliver[i] : null)
    const s = simulate(plan, new Array(plan.length).fill(false), b, e0)
    for (let t = a; t < z; t++) { charge[t] = s.charge[t - a]; discharge[t] = s.discharge[t - a] }
    frac = (s.eEnd[z - a - 1] - b.e_min) / Math.max(b.e_max - b.e_min, EPS)
  })
  return { charge, discharge }
}

// Demand response / TOU: move up to shiftMw out of the highest hours on days over the ceiling, same energy back
// into that day's lowest hours before the peak.
export function shiftDemand(nl, hours, days, shiftMw, maxHours, ceiling) {
  const delta = new Float64Array(nl.length)
  if (shiftMw <= 0 || maxHours <= 0) return delta
  for (const [a, z] of days) {
    const x = Array.from(nl.slice(a, z)), n = x.length
    if (max(x) <= ceiling) continue
    const cutRaw = waterFill(x, shiftMw * maxHours, new Array(n).fill(shiftMw))
    const cut = x.map((v, t) => Math.min(Math.max(0, v - ceiling), cutRaw[t]))
    let peak = 0
    for (let t = 0; t < n; t++) if (x[t] > x[peak]) peak = t
    const cap = x.map((_, t) => (t < peak ? shiftMw : 0))
    const back = waterFill(x.map((v, t) => (t < peak ? -v : NaN)), sum(cut), cap)
    const total = sum(cut), moved = Math.min(total, sum(back))
    const k = total > EPS ? moved / total : 1
    for (let t = 0; t < n; t++) delta[a + t] = back[t] - cut[t] * k
  }
  return delta
}

export const flexibleDc = (nl, dcMw, share, ceiling) => nl.map((v) => Math.min(share * dcMw, Math.max(0, v - ceiling)))

export const LEVER_DEFAULTS = { dc_mw: 0, dc_flexible: false, dc_flex_share: 0.5, operate_smarter: true, shift_mw: 0, shift_hours: 4, new_storage_mw: null, new_rte: NEW_BATTERY_RTE }

export class Grid {
  constructor(data) {
    const H = data.hours
    this.data = data
    this.hours = H.h
    this.days = daySlices(H.d)
    this.bdays = batteryDays(H.h)
    this.monthOf = H.d.map((i) => +data.dates[i].slice(5, 7))
    this.nl0 = Float64Array.from(H.nl)
    this.fleetNet = Float64Array.from(H.fleet)
    this.nlBase = this.nl0.map((v, t) => v - this.fleetNet[t])
    this.fleet = data.fleet
    this.fleetDelivered = this.bdays.map(([a, z]) => { let s = 0; for (let t = a; t < z; t++) s += Math.max(0, this.fleetNet[t]); return s })
    this.targetPeak = max(this.nlBase)
    this.targetRamp = max(eveningRamps(this.nlBase, this.hours, this.days).filter((v) => !Number.isNaN(v)))
    this.cu = H.cu; this.cus = H.cus
  }

  fleetGridLed(nl) {
    return runStorage(nl, this.hours, this.bdays, (a) => fleetBattery(this.fleet, this.monthOf[a]), this.fleetDelivered)
  }

  newStorage(nl, mw, rte = NEW_BATTERY_RTE) {
    if (mw <= 0) return { charge: new Float64Array(nl.length), discharge: new Float64Array(nl.length) }
    const b = newBattery(mw, rte)
    return runStorage(nl, this.hours, this.bdays, () => b)
  }

  stats(nl) {
    const peaks = this.days.map(([a, z]) => { let m = -Infinity; for (let t = a; t < z; t++) m = Math.max(m, nl[t]); return m })
    const ramps = eveningRamps(nl, this.hours, this.days).filter((v) => !Number.isNaN(v))
    const sorted = [...ramps].sort((x, y) => x - y), mid = sorted.length / 2
    let absorbed = 0, absorbedSys = 0, mn = Infinity
    for (let t = 0; t < nl.length; t++) {
      const extra = Math.max(0, nl[t] - this.nlBase[t])
      absorbed += Math.min(this.cu[t], extra); absorbedSys += Math.min(this.cus[t], extra); mn = Math.min(mn, nl[t])
    }
    const pk = max(peaks)
    return {
      peak_mw: pk, peak_gap_mw: Math.max(0, pk - this.targetPeak),
      days_over_peak_target: peaks.filter((p) => p > this.targetPeak + 1).length,
      max_ramp_mw: max(ramps),
      median_ramp_mw: sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2,
      days_over_ramp_target: ramps.filter((r) => r > this.targetRamp + 1).length,
      min_mw: mn, curtailment_absorbed_mwh: absorbed, system_curtailment_absorbed_mwh: absorbedSys,
      daily_peaks: peaks,
    }
  }

  storageNeeded(nl, rte = NEW_BATTERY_RTE, tol = 50, hi = 60000) {
    const ok = (mw) => { const { charge: c, discharge: d } = this.newStorage(nl, mw, rte); let m = -Infinity; for (let t = 0; t < nl.length; t++) m = Math.max(m, nl[t] + c[t] - d[t]); return m <= this.targetPeak + 1 }
    if (max(nl) <= this.targetPeak + 1) return 0
    if (!ok(hi)) return Infinity
    let lo = 0
    while (hi - lo > tol) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid }
    return Math.ceil(hi / tol) * tol
  }

  // Apply the levers in order: operate smarter -> flexible data centers -> shift demand -> build storage.
  evaluate(input) {
    const lv = { ...LEVER_DEFAULTS, ...input }
    const N = this.nl0.length
    const series = {}
    let nl = this.nlBase.map((v) => v + lv.dc_mw)
    series.baseline = nl
    let fleetOut = this.fleetNet
    if (lv.operate_smarter) {
      const withDc = this.nl0.map((v) => v + lv.dc_mw)
      const { charge: c, discharge: d } = this.fleetGridLed(withDc)
      nl = withDc.map((v, t) => v + c[t] - d[t])
      fleetOut = d.map((x, t) => x - c[t])
      series.operate_smarter = nl
    }
    let flex = new Float64Array(N)
    if (lv.dc_mw > 0 && lv.dc_flexible) {
      flex = flexibleDc(nl, lv.dc_mw, lv.dc_flex_share, this.targetPeak)
      nl = nl.map((v, t) => v - flex[t])
      series.flexible_dc = nl
    }
    const shift = shiftDemand(nl, this.hours, this.bdays, lv.shift_mw, lv.shift_hours, this.targetPeak)
    if (lv.shift_mw > 0) { nl = nl.map((v, t) => v + shift[t]); series.shift_demand = nl }
    const mw = lv.new_storage_mw ?? this.storageNeeded(nl, lv.new_rte)
    let built = { charge: new Float64Array(N), discharge: new Float64Array(N) }
    if (Number.isFinite(mw) && mw > 0) {
      built = this.newStorage(nl, mw, lv.new_rte)
      nl = nl.map((v, t) => v + built.charge[t] - built.discharge[t])
      series.build_storage = nl
    }
    let limit = null
    if (!Number.isFinite(mw)) {                                     // storage alone cannot close it
      const { charge: c, discharge: d } = this.newStorage(nl, 60000, lv.new_rte)
      limit = this.stats(nl.map((v, t) => v + c[t] - d[t]))
    }
    const stats = Object.fromEntries(Object.entries(series).map(([k, v]) => [k, this.stats(v)]))
    return { levers: lv, newStorageMw: mw, series, final: nl, flex, shift, fleetOut, built, stats, limit }
  }
}

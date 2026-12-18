// Formatting, colors and small helpers shared by the charts.

export const C = {
  ink: '#111', mute: '#6b6b6b', grid: '#e2ddd6', axis: '#8b857d',
  base: '#b2182b',        // 2025 as it ran (crimson)
  sim: '#2166ac',         // with the levers (strong blue)
  ctx: '#8b857d',         // no storage: context gray
  solar: '#f4a582', wind: '#92c5de',
  charge: '#4393c3', discharge: '#db634c', accent: '#b8452f',
}

// RdBu, low (blue) to high (red), through a neutral midpoint
const RDBU = ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b']
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
export function diverging(v, lo, mid, hi) {
  const x = v <= mid ? 0.5 * Math.max(0, (v - lo) / (mid - lo)) : 0.5 + 0.5 * Math.min(1, (v - mid) / (hi - mid))
  const p = x * (RDBU.length - 1), i = Math.min(RDBU.length - 2, Math.floor(p)), f = p - i
  const a = hex(RDBU[i]), b = hex(RDBU[i + 1])
  return `rgb(${a.map((v0, k) => Math.round(v0 + (b[k] - v0) * f)).join(',')})`
}

export const gw = (mw, d = 1) => (mw / 1000).toFixed(d)
export const fmtGW = (mw, d = 1) => `${gw(mw, d)} GW`
export const fmtMW = (mw) => `${Math.round(mw).toLocaleString('en-US')} MW`
export const fmtInt = (x) => Math.round(x).toLocaleString('en-US')
export const hourLabel = (h) => (h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`)
export const dateLabel = (iso, opts = { day: 'numeric', month: 'short' }) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', opts)

export const LEVER_NAMES = {
  baseline: '2025 as it ran, plus new load',
  operate_smarter: 'Operate the fleet smarter',
  flexible_dc: 'Flexible data centers',
  shift_demand: 'Shift demand (DR / TOU)',
  build_storage: 'Build new storage',
}

// Rows of one calendar day
export function dayRows(data, date) {
  const di = data.dates.indexOf(date), out = []
  data.hours.d.forEach((d, t) => d === di && out.push(t))
  return out
}

// TOU period for an hour (PG&E B-19)
export function touPeriod(tou, month, hour) {
  if (tou.summer_months.includes(month)) {
    if (hour >= tou.summer.peak[0] && hour < tou.summer.peak[1]) return 'peak'
    if (tou.summer.partial_peak.some(([a, b]) => hour >= a && hour < b)) return 'partial_peak'
    return 'off_peak'
  }
  if (hour >= tou.winter.peak[0] && hour < tou.winter.peak[1]) return 'peak'
  if (tou.winter.super_off_peak_months.includes(month) && hour >= tou.winter.super_off_peak[0] && hour < tou.winter.super_off_peak[1]) return 'super_off_peak'
  return 'off_peak'
}

// Nice axis ticks
export function ticks(lo, hi, n = 5) {
  const span = hi - lo, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? 10 * mag
  const out = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10))
  return out
}

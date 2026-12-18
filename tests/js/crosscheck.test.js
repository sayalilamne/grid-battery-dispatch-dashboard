// The dashboard's JavaScript rules must give the Python reference results on the same data.
// Reference: tests/js/fixtures/python_reference.json, written by pipeline/export_web.py.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { battery, run } from '../../src/lib/dispatch.js'
import { Grid, shiftDemand } from '../../src/lib/levers.js'

const data = JSON.parse(readFileSync(new URL('../../public/data/grid_2025.json', import.meta.url)))
const ref = JSON.parse(readFileSync(new URL('./fixtures/python_reference.json', import.meta.url)))
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: JS ${a} vs Python ${b}`)
const sum = (a) => a.reduce((s, x) => s + x, 0)

test('stress threshold and targets match', () => {
  const g = new Grid(data)
  close(data.stress_mw, ref.stress_mw, 1e-9, 'stress')
  close(g.targetPeak, ref.targets.peak_mw, 1e-6, 'peak target')
  close(g.targetRamp, ref.targets.max_ramp_mw, 1e-6, 'ramp target')
})

for (const s of ['price', 'grid', 'too_early']) {
  test(`100 MW battery, ${s}: year totals and featured days match Python`, () => {
    const r = run(data, battery(), s, data.stress_mw)
    const R = ref.battery100[s]
    close(sum(r.charge), R.charged_mwh, 1e-3, 'charged')
    close(sum(r.discharge), R.discharged_mwh, 1e-3, 'discharged')
    close(r.eEnd.at(-1), R.energy_end_mwh, 1e-6, 'final energy')
    for (const [date, day] of Object.entries(R.days)) {
      const di = data.dates.indexOf(date)
      const rows = data.hours.d.flatMap((d, t) => (d === di ? [t] : []))
      rows.forEach((t, k) => {
        close(r.charge[t], day.charge[k], 1e-3, `${date} h${k} charge`)
        close(r.discharge[t], day.discharge[k], 1e-3, `${date} h${k} discharge`)
        assert.equal(r.reason[t], day.reason[k])
      })
    }
  })
}

test('a different battery design matches too', () => {
  const R = ref.battery100.grid_alt, p = R.battery
  const r = run(data, battery({ power_mw: p.power_mw, energy_mwh: p.energy_mwh, rte: p.rte, soc_min: p.soc_min, soc_max: p.soc_max, reserve_mw: p.reserve_mw }), 'grid', data.stress_mw)
  close(sum(r.charge), R.charged_mwh, 1e-3, 'charged')
  close(sum(r.discharge), R.discharged_mwh, 1e-3, 'discharged')
})

test('levers: operate smarter, new storage and demand shifting match', () => {
  const g = new Grid(data)
  const L = ref.levers
  const s = g.fleetGridLed(g.nl0)
  close(sum(s.charge), L.operate_smarter.charged_mwh, 1, 'smarter charged')
  close(sum(s.discharge), L.operate_smarter.discharged_mwh, 1, 'smarter discharged')
  const nl = g.nlBase.map((v) => v + 3000)
  const b = g.newStorage(nl, 3000)
  close(sum(b.discharge), L.new_storage_3000_on_base_plus_3000.discharged_mwh, 1, 'new storage discharged')
  close(Math.max(...nl.map((v, t) => v + b.charge[t] - b.discharge[t])), L.new_storage_3000_on_base_plus_3000.peak_mw, 0.5, 'new storage peak')
  const sh = shiftDemand(nl, g.hours, g.bdays, 1000, 4, g.targetPeak)
  close(sum(Array.from(sh).map((x) => Math.max(0, -x))), L.shift_1000x4_on_base_plus_3000.moved_mwh, 1e-3, 'moved')
})

for (const name of ['cec_2030_rigid', 'signed_2025_flexible']) {
  test(`waterfall ${name}: every step and the storage needed match`, () => {
    const g = new Grid(data)
    const lv = name === 'cec_2030_rigid' ? { dc_mw: 1800, shift_mw: 1000, shift_hours: 4 } : { dc_mw: 5100, dc_flexible: true, dc_flex_share: 0.5, shift_mw: 1000, shift_hours: 4 }
    const e = g.evaluate(lv)
    const R = ref.levers[name]
    assert.equal(e.newStorageMw, R.storage_needed_mw)
    for (const [k, v] of Object.entries(R.steps)) close(e.stats[k].peak_mw, v, 0.5, `${k} peak`)
    const f = e.stats[Object.keys(e.stats).at(-1)]
    for (const k of ['max_ramp_mw', 'median_ramp_mw', 'min_mw']) close(f[k], R.final_stats[k], 0.5, k)
    for (const k of ['days_over_peak_target', 'days_over_ramp_target']) assert.equal(f[k], R.final_stats[k], k)
    close(f.system_curtailment_absorbed_mwh, R.final_stats.system_curtailment_absorbed_mwh, 5, 'curtailment')
  })
}

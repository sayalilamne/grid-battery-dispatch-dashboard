import { useState } from 'react'
import { dateLabel } from '../lib/util'
import Info from './Info'

export const PRESETS = {
  today: { name: 'Today: no new load', dc_mw: 0 },
  cec: { name: 'CEC 2030 forecast: +1.8 GW', dc_mw: 1800 },
  signed: { name: 'Signed agreements: +5.1 GW', dc_mw: 5100 },
}

const presetKey = (lv) => Object.entries(PRESETS).find(([, p]) => p.dc_mw === lv.dc_mw)?.[0] ?? 'custom'

const FEATURE_NAMES = { summer_peak: 'Summer peak', spring_surplus: 'Spring surplus', steepest_ramp: 'Steepest ramp', typical: 'Typical day' }

export default function InputsBar({ data, day, setDay, lv, setLv, busy, onReset }) {
  const [open, setOpen] = useState(true)
  const set = (patch) => setLv({ ...lv, ...patch })
  const featured = Object.entries(data.featured)
  const isFeatured = featured.some(([, f]) => f.date === day)
  return (
    <section className={'inputs is-sim' + (open ? '' : ' closed')} aria-label="Scenario inputs">
      <div className="wrap inputs-in grid-inputs">
        <div className="tabs" role="group" aria-label="Scenario">
          <div className="scen"><i className="sw b" /><span>2025 as it ran<Info text={'The baseline: real CAISO demand, solar, wind and battery fleet for every hour of 2025, with no new load. It sets the targets.\nThe Executive summary lists every assumption.'} /></span><small>baseline</small></div>
          <div className="scen"><i className="sw s" /><span>With the levers<Info text={'The same 2025 hours plus the new load and levers set here. New 4-hour storage is then solved automatically.'} /></span><small>{busy ? 'updating…' : 'simulation'}</small></div>
        </div>
        {open && (
          <div className="inputs-body">
            <div className="selects five">
              <label className="select">
                <span>Quick scenario</span>
                <select value={presetKey(lv)} onChange={(e) => e.target.value !== 'custom' && set({ dc_mw: PRESETS[e.target.value].dc_mw })}>
                  {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}
                  {presetKey(lv) === 'custom' && <option value="custom">Custom: +{(lv.dc_mw / 1000).toFixed(1)} GW</option>}
                </select>
              </label>
              <label className="select main">
                <span>Day to show</span>
                <select value={isFeatured ? day : 'other'} onChange={(e) => e.target.value !== 'other' && setDay(e.target.value)}>
                  {featured.map(([k, f]) => <option key={k} value={f.date}>{FEATURE_NAMES[k] ?? k} · {dateLabel(f.date)}</option>)}
                  <option value="other">{isFeatured ? 'Another day…' : dateLabel(day)}</option>
                </select>
              </label>
              <label className="select">
                <span>Or pick a date</span>
                <input type="date" min={data.dates[0]} max={data.dates.at(-1)} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
              </label>
              <label className="select">
                <span>New data centers</span>
                <select value={lv.dc_flexible ? 'flex' : 'rigid'} onChange={(e) => set({ dc_flexible: e.target.value === 'flex' })}>
                  <option value="rigid">Rigid: flat, 24/7</option>
                  <option value="flex">Flexible: cut in stress hours</option>
                </select>
              </label>
              <label className="select">
                <span>Operate the fleet</span>
                <select value={lv.operate_smarter ? 'smart' : 'as_ran'} onChange={(e) => set({ operate_smarter: e.target.value === 'smart' })}>
                  <option value="smart">Smarter: grid-led schedule</option>
                  <option value="as_ran">As it ran in 2025</option>
                </select>
              </label>
            </div>
            <div className="sliders two">
              <Slider label="New data-center load" value={lv.dc_mw} min={0} max={8000} step={100} fmt={(v) => (v / 1000).toFixed(1) + ' GW'} onChange={(dc_mw) => set({ dc_mw })} />
              <Slider label="Demand response / TOU (4 h a day)" value={lv.shift_mw} min={0} max={3000} step={100} fmt={(v) => (v / 1000).toFixed(1) + ' GW'} onChange={(shift_mw) => set({ shift_mw })} />
              <p className="auto-note">New 4-hour storage is <b>solved</b>: the smallest amount that meets the target.</p>
            </div>
          </div>
        )}
        <div className="inputs-act">
          <button onClick={onReset}>Reset</button>
          <button onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide inputs' : 'Edit inputs'}</button>
        </div>
      </div>
    </section>
  )
}

export function Slider({ label, value, min, max, step = 1, fmt = (v) => v, onChange, disabled }) {
  const p = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <label className={'slider' + (disabled ? ' disabled' : '')}>
      <span>{label}<b>{fmt(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} style={{ '--p': p + '%' }} onChange={(e) => onChange(+e.target.value)} />
    </label>
  )
}

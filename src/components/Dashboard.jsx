import { useEffect, useMemo, useState } from 'react'
import { battery, describe, run } from '../lib/dispatch'
import { C, LEVER_NAMES, dateLabel, dayRows, fmtGW, fmtInt, hourLabel, touPeriod } from '../lib/util'
import { BatteryBars, Heatmap, HostingBars, Lines, Tank, Waterfall } from './Charts'
import { Slider } from './InputsBar'
import Info from './Info'
import Icon from './Icons'

const hi = (t) => <span className="hi">{t}</span>

export default function Dashboard({ data, grid, res, day, setDay, lv }) {
  const rows = useMemo(() => dayRows(data, day), [data, day])
  const hours = rows.map((t) => data.hours.h[t])
  const [cursor, setCursor] = useState(null)
  const play = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let i = 0
    setCursor(0)
    const id = setInterval(() => { i++; if (i >= rows.length) { clearInterval(id); setCursor(null) } else setCursor(i) }, 260)
  }
  useEffect(() => setCursor(null), [day])
  const pick = (k) => rows.map((t) => k[t])
  const xTicks = hours.map((h, i) => (h % 3 === 0 ? i : null)).filter((i) => i != null)
  const xLabel = (i) => hourLabel(hours[i])
  const tipTitle = (i) => `${dateLabel(day, { weekday: 'short', day: 'numeric', month: 'short' })}, ${hourLabel(hours[i])}`
  const gwFmt = (v) => fmtGW(v, 1)

  return (
    <>
      <section className="scene">
        <div className="scene-head"><h2><Icon name="problem" />1 · The problem: too much sun at noon, not enough at 7 pm<Info text={'Net load is demand minus utility solar and wind: what every other resource must supply.\nPress Play the day to watch it, or pick another day in the inputs or on the year map.'} /></h2>
          <p className="scene-lede">On {hi(dateLabel(day, { day: 'numeric', month: 'long' }))}, net load fell to {hi(fmtGW(Math.min(...pick(grid.nl0))))} at midday and climbed to {hi(fmtGW(Math.max(...pick(grid.nl0))))} by evening, before any storage.</p></div>
        <div className="cols g-2-1">
          <div className="card chart">
            <div className="chart-head"><h3>Demand, solar, wind and net load</h3><button className="play" onClick={play} disabled={cursor != null}>{cursor != null ? 'Playing…' : '▶ Play the day'}</button></div>
            <Lines x={rows} xLabel={xLabel} xTicks={xTicks} tipTitle={tipTitle} yFmt={gwFmt} unit="GW" cursor={cursor}
              series={[
                { key: 'solar', label: 'Utility solar', values: pick(data.hours.solar), color: C.solar, area: true, fillOpacity: 0.55, width: 1.2 },
                { key: 'wind', label: 'Wind', values: pick(data.hours.wind), color: C.wind, area: true, fillOpacity: 0.6, width: 1.2 },
                { key: 'demand', label: 'Demand', values: pick(data.hours.demand), color: C.ink, width: 1.6 },
                { key: 'nl', label: 'Net load (no storage)', values: pick(grid.nl0), color: C.base, width: 2.4 },
              ]} />
          </div>
          <div className="card facts">
            <h3>2025 in four numbers</h3>
            <dl>
              <dt>Typical evening 3-hour ramp, before batteries</dt><dd>{fmtGW(data.grid_conditions.q3_when_does_the_evening_ramp_occur.median_ramp_mw)}</dd>
              <dt>Hours with negative net load</dt><dd>{fmtInt(data.grid_conditions.q2_when_does_solar_lower_net_load.hours_net_load_negative)}</dd>
              <dt>Wind and solar curtailed</dt><dd>{(data.grid_conditions.curtailment.annual_mwh / 1e6).toFixed(2)} TWh</dd>
              <dt>Peak demand, 21 Aug 6 pm</dt><dd>{fmtGW(data.grid_conditions.q1_when_is_demand_highest.annual_peak.mw)}</dd>
            </dl>
            <p className="foot">Root cause: the timing mismatch created by high solar. New load such as data centers amplifies it. Most curtailment (83%) was local congestion, not system-wide oversupply.</p>
          </div>
        </div>
        <div className="card chart gap">
          <h3>Every hour of 2025, before storage</h3><p className="sub">Blue: midday surplus. Red: evening stress. Select any day to open it above.</p>
          <Heatmap data={data} values={grid.nl0} selected={day} onSelect={setDay} lo={-7000} mid={15000} hi={39000} />
        </div>
      </section>

      <section className="scene">
        <div className="scene-head"><h2><Icon name="answer" />2 · The fix: levers, fastest first<Info text={'Crimson is 2025 as it ran with its real battery fleet, plus any new load you set. Blue is the same day with the levers.\nThe dashed line is the target: never above 2025’s worst evening peak.'} /></h2>
          <p className="scene-lede">Operate the existing fleet smarter (months), make new data centers flexible (part of their connection agreement), shift demand (1 to 2 years), then build only the storage still needed (years).</p></div>
        <div className="card chart">
          <h3>Net load on {dateLabel(day, { day: 'numeric', month: 'long' })}: before and after the levers</h3>
          <Lines x={rows} xLabel={xLabel} xTicks={xTicks} tipTitle={tipTitle} yFmt={gwFmt} unit="GW" cursor={cursor}
            refs={[{ value: grid.targetPeak, label: 'Target ' + fmtGW(grid.targetPeak) }]}
            series={[
              { key: 'cf', label: 'No storage', values: pick(grid.nl0).map((v) => v + lv.dc_mw), color: C.ctx, dash: '4 4', width: 1.5 },
              { key: 'base', label: '2025 as it ran' + (lv.dc_mw ? ' + new load' : ''), values: pick(res.series.baseline), color: C.base, width: 2.2 },
              { key: 'sim', label: 'With the levers', values: pick(res.final), color: C.sim, width: 2.6 },
            ]} />
        </div>
        <div className="cols g-2 gap">
          <div className="card chart">
            <h3>Closing the gap</h3><p className="sub">The year’s worst evening peak above the target, GW, after each lever.</p>
            <Waterfall steps={Object.entries(res.stats).map(([k, s]) => ({ key: k, gap: s.peak_gap_mw, label: k === 'baseline' ? (lv.dc_mw ? 'Gap from new load' : 'Gap today') : LEVER_NAMES[k] }))
              .concat(res.limit ? [{ key: 'unlimited', gap: res.limit.peak_gap_mw, label: 'Unlimited 4-hour storage' }] : [])}
              limit={res.limit ? { gap: res.limit.peak_gap_mw } : null} />
            <p className="finding">{waterfallText(res)}</p>
          </div>
          <div className="card chart">
            <h3>How much new load can the grid host?</h3><p className="sub">Most new rigid data-center load the 2025 grid could add without a higher evening peak.</p>
            <HostingBars mark={lv.dc_mw || null} rows={[
              { key: 'smart', label: 'Operate the fleet smarter', mw: data.levers.hosting_capacity_mw.operate_smarter },
              { key: 'shift', label: '+ 1 GW demand response', mw: data.levers.hosting_capacity_mw.plus_shift_demand },
              { key: 'store', label: '+ any amount of 4-hour storage', mw: data.levers.hosting_capacity_mw.plus_storage_any_amount },
              { key: 'flex', label: 'Flexible data centers, all levers', mw: data.levers.hosting_capacity_mw.flexible_dc_with_all_levers },
            ]} />
            <p className="finding">Above {hi(fmtGW(data.levers.hosting_capacity_mw.plus_storage_any_amount))} of rigid load, no amount of 4-hour storage holds the line: on the September heat wave, the evening needs more energy than the day has spare to store. Batteries move energy; they cannot create it.</p>
          </div>
        </div>
      </section>

      <Impact grid={grid} res={res} data={data} />

      <BatteryZoom data={data} day={day} rows={rows} hours={hours} cursor={cursor} />

      <Signals data={data} day={day} rows={rows} hours={hours} xTicks={xTicks} xLabel={xLabel} tipTitle={tipTitle} cursor={cursor} />
    </>
  )
}

function waterfallText(res) {
  const st = Object.values(res.stats), start = st[0].peak_gap_mw
  if (start <= 1) return 'With no new load, 2025 sits exactly on its own target. Add new load in the inputs to open a gap.'
  if (!Number.isFinite(res.newStorageMw)) return <>The levers close {hi(fmtGW(start - res.limit.peak_gap_mw, 2))} of the {fmtGW(start, 2)} gap. Even unlimited 4-hour storage leaves {hi(fmtGW(res.limit.peak_gap_mw, 2))}: this needs firm capacity or flexible load.</>
  return <>The new load opens a {hi(fmtGW(start, 2))} gap. {res.newStorageMw > 0 ? <>After the faster levers, {hi(fmtGW(res.newStorageMw, 2))} of new 4-hour storage closes the rest.</> : <>The faster levers close it with {hi('no new storage')}.</>}</>
}

function flexText(res, lv) {
  if (!lv.dc_flexible || !lv.dc_mw) return null
  let hours = 0, mwh = 0
  for (const x of res.flex) if (x > 0) { hours++; mwh += x }
  const pct = (mwh / (lv.dc_mw * res.flex.length)) * 100
  return <> The flexible data centers cut back in {hi(hours + ' hours')} of the year, {hi(pct.toFixed(2) + '%')} of their energy (the Duke study benchmark is 0.25% to 1%).</>
}

export function Summary({ data, grid, res, lv }) {
  const st = Object.values(res.stats), start = st[0], end = st[st.length - 1]
  const final = end
  const storage = res.newStorageMw
  const k = [
    ['peak', 'Worst evening peak', 'other resources must cover', fmtGW(final.peak_mw), `target ${fmtGW(grid.targetPeak)}`, final.peak_mw <= grid.targetPeak + 1],
    ['gap', 'Gap to target', res.limit ? 'after the faster levers' : 'from the new load, after all levers', fmtGW(final.peak_gap_mw, 2), res.limit ? `${fmtGW(res.limit.peak_gap_mw, 2)} even with unlimited storage` : `was ${fmtGW(start.peak_gap_mw, 2)}`, final.peak_gap_mw <= 1],
    ['storage', 'New storage needed', '4-hour batteries, grid-led', Number.isFinite(storage) ? fmtGW(storage, 2) : 'Not reachable', Number.isFinite(storage) ? 'solved by the model' : 'needs firm capacity', Number.isFinite(storage)],
    ['ramp', 'Steepest evening ramp', '3 hours, worst day of the year', fmtGW(final.max_ramp_mw), `target ${fmtGW(grid.targetRamp)}`, final.max_ramp_mw <= grid.targetRamp + 1],
    ['days', 'Days over the peak target', 'out of 365', String(final.days_over_peak_target), `was ${start.days_over_peak_target}`, final.days_over_peak_target === 0],
    ['sun', 'Midday oversupply used', 'system curtailment absorbed vs 2025', `${(final.system_curtailment_absorbed_mwh / 1000).toFixed(0)} GWh`, `of ${(data.hours.cus.reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} TWh curtailed`, true],
  ]
  return (
    <>
      <div className="page-head"><h2 className="page-title">Executive summary<Info text={'The result for the inputs above, against 2025’s own limits: other resources never cover a higher evening peak, or a steeper 3-hour ramp, than they did in 2025.\nChange the new load and the levers in the inputs; the Dashboard shows how each result comes about.'} /></h2></div>
      <div className="card">
        <h3><Icon name="summary" />Results against the targets</h3>
        <div className="kpis">{k.map(([icon, name, sub, val, vs, ok]) => (
          <div className="kpi plain" key={name}><div><h3><Icon name={icon} />{name}</h3><small>{sub}</small><div className="num">{val}</div><div className="vs"><span className={ok ? 'good' : 'bad'}>{ok ? '✓ ' : '✕ '}</span>{vs}</div></div></div>
        ))}</div>
        <p className="finding">{lv.dc_mw ? <>Adding {hi(fmtGW(lv.dc_mw))} of {lv.dc_flexible ? 'flexible' : 'rigid'} data-center load: </> : <>With no new load: </>}{waterfallText(res)}{flexText(res, lv)}{lv.operate_smarter && final.max_ramp_mw > grid.targetRamp + 1 && ' Watch the ramp: peak-first scheduling stops the fleet discharging during the climb, so the worst 3-hour ramp ends a little steeper than in 2025. The operator has to choose which limit binds.'}</p>
      </div>
      <Assumptions data={data} lv={lv} />
    </>
  )
}

const LIST = (items) => <ul className="list">{items.map(([b, t], i) => <li key={i}><b>{b}</b> {t}</li>)}</ul>

// What the baseline is, what the inputs set, and what both share. The middle column follows the inputs live.
function Assumptions({ data, lv }) {
  const f = data.levers.fleet, a = data.levers.assumptions
  const maxP = Math.max(...Object.values(f.power_mw_by_month)), maxE = Math.max(...Object.values(f.energy_mwh_by_month))
  return (
    <div className="card gap">
      <h3><Icon name="assume" />Baseline and assumptions</h3>
      <p className="sub">Every result compares two runs of the same 8,760 hours. Only the middle column changes with the inputs.</p>
      <div className="assume">
        <div>
          <h4><Icon name="baseline" />Baseline: 2025 as it ran <span className="tag">real data, fixed</span></h4>
          {LIST([
            ['Grid:', 'CAISO demand, utility solar and wind, every hour of 2025.'],
            ['Battery fleet:', `CAISO’s real fleet, exactly as it ran: up to ${fmtGW(maxP)} and ${(maxE / 1000).toFixed(1)} GWh a day, ${(f.rte_measured * 100).toFixed(1)}% round-trip (measured).`],
            ['New load:', 'none.'],
            ['Sets the targets:', `worst evening peak ${fmtGW(data.targets.peak_mw)}, steepest 3-hour ramp ${fmtGW(data.targets.max_ramp_mw)}.`],
          ])}
        </div>
        <div>
          <h4><Icon name="inputs" />With the levers <span className="tag sim">your inputs, live</span></h4>
          {LIST([
            ['New data centers:', lv.dc_mw ? `${fmtGW(lv.dc_mw)}, ${lv.dc_flexible ? `flexible: cut by up to ${Math.round(a.flex_share * 100)}% in the hours that would break the target` : 'rigid: flat, every hour'}.` : 'none.'],
            ['Battery fleet:', lv.operate_smarter ? 'the same fleet and the same energy each day as in 2025, re-timed to the grid’s needs.' : 'as it ran in 2025.'],
            ['Demand response / TOU:', lv.shift_mw ? `up to ${fmtGW(lv.shift_mw)} for up to ${a.shift_hours} hours a day, moved within the same day.` : 'off.'],
            ['New storage:', `solved: the smallest amount of 4-hour batteries that meets the target, ${Math.round(a.new_battery_rte * 100)}% round-trip (NREL), charged 10–90%.`],
          ])}
        </div>
        <div>
          <h4><Icon name="assume" />Same in both <span className="tag">simplifications</span></h4>
          {LIST([
            ['Perfect foresight:', 'each day is known in advance, so smarter scheduling is an upper bound.'],
            ['One cycle a day:', 'battery days run 7 am to 7 am.'],
            ['Not modelled:', 'transmission limits and location; prices do not react to the batteries.'],
            ['Sizes:', 'the CEC’s +1.8 GW forecast (2025 IEPR) and the 5.1 GW of signed agreements are sourced; the 1 GW of new demand response (about as much again as CAISO’s 1.1 GW today) and the 50% flexibility are illustrative.'],
          ])}
        </div>
      </div>
    </div>
  )
}

function Impact({ grid, res, data }) {
  const st = res.stats
  const keys = Object.keys(st)
  const base = st.baseline.daily_peaks, fin = (res.limit ? null : st[keys.at(-1)])?.daily_peaks ?? st[keys.at(-1)].daily_peaks
  const months = data.dates.map((x, i) => (x.endsWith('-01') ? i : null)).filter((i) => i != null)
  return (
    <section className="scene">
      <div className="scene-head"><h2><Icon name="target" />3 · Impact against the targets<Info text={'Each day’s highest net load across 2025, before and after the levers. Days above the dashed line break the peak target.\nThe table shows every step of the stack.'} /></h2></div>
      <div className="card chart">
        <h3>Each day’s highest net load, 2025</h3>
        <Lines x={base} xTicks={months} xLabel={(i) => dateLabel(data.dates[i], { month: 'short' })} tipTitle={(i) => dateLabel(data.dates[i], { weekday: 'short', day: 'numeric', month: 'short' })}
          yFmt={(v) => fmtGW(v)} unit="GW" height={260} yMin={15000}
          refs={[{ value: grid.targetPeak, label: 'Target' }]}
          series={[
            { key: 'b', label: '2025 as it ran + new load', values: base, color: C.base, width: 1.4 },
            { key: 's', label: 'With the levers', values: fin, color: C.sim, width: 1.4 },
          ]} />
      </div>
      <div className="card gap">
        <h3>Every step of the stack</h3>
        <div className="table-scroll"><table className="steps-table">
          <thead><tr><th>Step</th><th>Worst peak</th><th>Gap</th><th>Days over peak target</th><th>Steepest ramp</th><th>Days over ramp target</th><th>Lowest net load</th><th>System curtailment absorbed</th></tr></thead>
          <tbody>
            {keys.map((k) => <Row key={k} name={k === 'baseline' ? '2025 as it ran + new load' : LEVER_NAMES[k]} s={st[k]} />)}
            {res.limit && <Row name="+ unlimited 4-hour storage" s={res.limit} />}
          </tbody>
        </table></div>
        <p className="foot">System curtailment absorbed: extra load (battery charging, shifted demand and the new data centers themselves) in hours when wind or solar was curtailed for system-wide oversupply, beyond what 2025 already used. An upper-bound estimate; local curtailment behind congested lines is left out.</p>
      </div>
    </section>
  )
}

const Row = ({ name, s }) => (
  <tr><th>{name}</th><td>{fmtGW(s.peak_mw)}</td><td>{fmtGW(s.peak_gap_mw, 2)}</td><td>{s.days_over_peak_target}</td><td>{fmtGW(s.max_ramp_mw)}</td><td>{s.days_over_ramp_target}</td><td>{fmtGW(s.min_mw)}</td><td>{(s.system_curtailment_absorbed_mwh / 1000).toFixed(0)} GWh</td></tr>
)

const STRATS = { price: 'Price-led', grid: 'Grid-led', too_early: 'Discharged too early' }

function BatteryZoom({ data, day, rows, hours, cursor }) {
  const [p, setP] = useState({ power_mw: 100, energy_mwh: 400, rte: 0.88, reserve_mw: 20 })
  const [strat, setStrat] = useState('grid')
  const b = useMemo(() => battery(p), [p])
  const r = useMemo(() => run(data, b, strat, data.stress_mw), [data, b, strat])
  const d = describe(b)
  const pick = (a) => rows.map((t) => a[t])
  const soc = pick(r.eEnd).map((e) => e / b.energy_mwh)
  const shown = cursor ?? hours.indexOf(19)
  const yr = useMemo(() => yearMetrics(data, r, b), [data, r, b])
  const set = (patch) => setP({ ...p, ...patch })
  const nlDay = rows.map((t) => data.hours.nl[t])
  const peakCut = Math.max(...nlDay) - Math.max(...nlDay.map((v, i) => v + r.charge[rows[i]] - r.discharge[rows[i]]))
  return (
    <section className="scene">
      <div className="scene-head"><h2><Icon name="zoom" />4 · Zoom in: how one battery works<Info text={'One 100 MW / 400 MWh battery, the size of AES Alamitos in Long Beach. MW is how fast it can charge or discharge (the pipe); MWh is how much it holds (the tank).\nHover over a bar to see why the battery did what it did that hour.'} /></h2>
        <p className="scene-lede">The rules the fleet follows, one battery at a time. A “4-hour” battery run between {Math.round(b.soc_min * 100)}% and {Math.round(b.soc_max * 100)}% delivers {hi(d.deliverable_mwh.toFixed(0) + ' MWh')}: {hi(d.hours_full_power_discharge.toFixed(1) + ' hours')} at full power.</p></div>
      <div className="card">
        <div className="zoom-controls">
          <div className="seg light" role="group" aria-label="Operating approach">{Object.entries(STRATS).map(([k, n]) => <button key={k} aria-pressed={strat === k} onClick={() => setStrat(k)}>{n}</button>)}</div>
          <div className="sliders">
            <Slider label="Power" value={p.power_mw} min={25} max={200} step={25} fmt={(v) => v + ' MW'} onChange={(power_mw) => set({ power_mw, reserve_mw: Math.min(p.reserve_mw, power_mw) })} />
            <Slider label="Energy" value={p.energy_mwh} min={100} max={800} step={50} fmt={(v) => v + ' MWh'} onChange={(energy_mwh) => set({ energy_mwh })} />
            <Slider label="Round-trip efficiency" value={Math.round(p.rte * 100)} min={80} max={92} fmt={(v) => v + '%'} onChange={(v) => set({ rte: v / 100 })} />
            <Slider label="Reserve held" value={p.reserve_mw} min={0} max={Math.min(50, p.power_mw)} step={5} fmt={(v) => v + ' MW'} onChange={(reserve_mw) => set({ reserve_mw })} />
          </div>
        </div>
        <div className="zoom">
          <div><Tank b={b} soc={soc[Math.max(0, shown)] ?? b.soc_init} /><p className="foot center">State of charge at {hourLabel(hours[Math.max(0, shown)] ?? 19)}{cursor == null ? ' (play the day to watch it)' : ''}</p></div>
          <div>
            <BatteryBars hours={hours} charge={pick(r.charge)} discharge={pick(r.discharge)} reasons={pick(r.reason)} power={b.power_mw} cursor={cursor} />
            <p className="finding small">On {dateLabel(day)}, {STRATS[strat].toLowerCase()} cut that day’s net-load peak by {hi(peakCut.toFixed(0) + ' MW')}.</p>
          </div>
        </div>
        <div className="mini-kpis">
          <div><small>Average cut to the daily peak</small><b>{yr.meanPeakCut.toFixed(0)} MW</b></div>
          <div><small>Days the full dispatch power reached the peak</small><b>{yr.daysFull}</b></div>
          <div><small>Energy delivered in 2025</small><b>{(yr.discharged / 1000).toFixed(0)} GWh</b><i>{yr.cycles.toFixed(0)} full cycles</i></div>
          <div><small>Grid-stress hours with reserve below {p.reserve_mw} MW</small><b>{yr.stressShort} of {yr.stressHours}</b></div>
        </div>
      </div>
    </section>
  )
}

function yearMetrics(data, r, b) {
  const H = data.hours
  let cut = 0, full = 0, nd = 0, stressHours = 0, stressShort = 0, dis = 0
  const days = new Map()
  H.d.forEach((d, t) => { if (!days.has(d)) days.set(d, []); days.get(d).push(t) })
  for (const ts of days.values()) {
    let pb = -Infinity, pa = -Infinity, pk = ts[0]
    for (const t of ts) { if (H.nl[t] > pb) { pb = H.nl[t]; pk = t } pa = Math.max(pa, H.nl[t] + r.charge[t] - r.discharge[t]) }
    cut += pb - pa; nd++
    if (r.discharge[pk] >= b.p_energy - 0.5) full++
  }
  H.nl.forEach((v, t) => {
    dis += r.discharge[t]
    if (r.stress[t]) { stressHours++; if (Math.min(b.power_mw - r.discharge[t], (r.eEnd[t] - b.e_min) * b.eta) < b.reserve_mw - 1e-6) stressShort++ }
  })
  return { meanPeakCut: cut / nd, daysFull: full, discharged: dis, cycles: dis / ((b.e_max - b.e_min) * b.eta), stressHours, stressShort }
}

function Signals({ data, day, rows, hours, xTicks, xLabel, tipTitle, cursor }) {
  const month = +day.slice(5, 7)
  const tou = hours.map((h) => touPeriod(data.tou, month, h))
  const FILL = { peak: 'rgba(178,24,43,0.09)', partial_peak: 'rgba(219,99,76,0.06)', super_off_peak: 'rgba(33,102,172,0.07)' }
  const bands = []
  tou.forEach((p, i) => { if (FILL[p]) { const last = bands.at(-1); if (last && last.p === p && last.to === i - 1) last.to = i; else bands.push({ p, from: i, to: i, fill: FILL[p] }) } })
  const avg = (k) => { const s = new Array(24).fill(0), n = new Array(24).fill(0); data.hours.h.forEach((h, t) => { s[h] += k[t]; n[h]++ }); return s.map((x, i) => x / n[i]) }
  const avgLmp = useMemo(() => avg(data.hours.lmp_da), [data]), avgNl = useMemo(() => avg(data.hours.nl), [data])
  const h24 = [...Array(24).keys()]
  return (
    <section className="scene">
      <div className="scene-head"><h2><Icon name="signal" />5 · Market and operating signals<Info text={'LMP (locational marginal price) is the wholesale price CAISO sets every hour at each location: the operator’s main signal.\nTOU (time-of-use) is a retail tariff a customer pays: an extra, behind-the-meter layer that shifts demand, not a grid dispatch signal.'} /></h2>
        <p className="scene-lede">Prices follow net load closely (correlation 0.87 over 2025), so a battery that follows prices mostly helps the grid. They part ways on some winter days, and in grid-stress hours where reserve matters more than price.</p></div>
      <div className="cols g-2">
        <div className="card chart">
          <h3>Wholesale price (LMP) on {dateLabel(day)}, with PG&amp;E time-of-use periods</h3>
          <p className="sub">SP15 hub, $/MWh. Shaded: <span className="key peak" />TOU peak, <span className="key part" />partial peak, <span className="key sop" />super off-peak.</p>
          <Lines x={rows} xLabel={xLabel} xTicks={xTicks} tipTitle={tipTitle} yFmt={(v) => '$' + v.toFixed(0)} unit="$/MWh" scale={1} bands={bands} cursor={cursor}
            series={[
              { key: 'da', label: 'Day-ahead', values: rows.map((t) => data.hours.lmp_da[t]), color: C.base, width: 2.2 },
              { key: 'rt', label: 'Real-time', values: rows.map((t) => data.hours.lmp_rt[t]), color: C.charge, width: 1.6 },
            ]} />
        </div>
        <div className="card chart">
          <h3>An average 2025 hour: price and net load move together</h3>
          <p className="sub">Two small charts, one scale each.</p>
          <div className="pair">
            <Lines x={h24} xTicks={[0, 6, 12, 18, 23]} xLabel={hourLabel} tipTitle={hourLabel} yFmt={(v) => '$' + v.toFixed(0)} unit="$/MWh" scale={1} height={170} labels={false}
              series={[{ key: 'p', label: 'Day-ahead LMP', values: avgLmp, color: C.base }]} />
            <Lines x={h24} xTicks={[0, 6, 12, 18, 23]} xLabel={hourLabel} tipTitle={hourLabel} yFmt={(v) => fmtGW(v)} unit="GW" height={170} labels={false}
              series={[{ key: 'n', label: 'Net load (no storage)', values: avgNl, color: C.ink }]} />
          </div>
        </div>
      </div>
      <div className="cols g-3 gap">
        <div className="card"><h3>LMP: the operator’s signal</h3><p>Set by CAISO’s market every hour at each node. Grid batteries see it directly. Negative midday prices ({fmtInt(data.hours.lmp_da.filter((v) => v < 0).length)} day-ahead hours in 2025) say “please consume”.</p></div>
        <div className="card"><h3>TOU: a retail layer</h3><p>A fixed tariff schedule (PG&amp;E B-19: peak 4–9 pm all year). It moves customer demand and behind-the-meter batteries, which is why it sits with demand response as a lever, not as a dispatch signal.</p></div>
        <div className="card"><h3>Where policy fits</h3><p>Shifting demand needs TOU periods that match the duck curve, and emergency demand-response programs. Flexible data centers need connection agreements that let them be curtailed in a few stress hours.</p></div>
      </div>
    </section>
  )
}

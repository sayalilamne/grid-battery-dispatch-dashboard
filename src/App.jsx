import { useEffect, useMemo, useState } from 'react'
import { useSectionMotion } from './lib/motion'
import { Grid } from './lib/levers'
import Stepper, { STEPS } from './components/Stepper'
import InputsBar from './components/InputsBar'
import Dashboard, { Summary } from './components/Dashboard'
import { Method, Overview, Recommendation } from './components/Pages'

const LOGO = import.meta.env.BASE_URL + 'logo.svg'
const DEFAULT_LV = { dc_mw: 1800, dc_flexible: false, dc_flex_share: 0.5, operate_smarter: true, shift_mw: 1000, shift_hours: 4 }
const fromHash = () => STEPS.find(([id]) => '#' + id === location.hash)?.[0] ?? 'overview'

export default function App() {
  const [step, setStep] = useState(fromHash)
  const [data, setData] = useState(null)
  const [day, setDay] = useState(null)
  const [lv, setLv] = useState(DEFAULT_LV)
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const full = step !== 'overview'
  const grid = useMemo(() => (data ? new Grid(data) : null), [data])
  useSectionMotion(step + (data ? '1' : '0'))

  useEffect(() => {
    fetch(import.meta.env.BASE_URL + 'data/grid_2025.json')
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json() })
      .then((d) => { setData(d); setDay(d.featured.summer_peak.date) })
      .catch(() => setFailed(true))
  }, [])

  // Re-run the year when the levers change (about half a second), a moment after the last change.
  useEffect(() => {
    if (!grid) return
    setBusy(true)
    const id = setTimeout(() => { setRes(grid.evaluate(lv)); setBusy(false) }, 180)
    return () => clearTimeout(id)
  }, [grid, lv])

  useEffect(() => {
    const sync = () => setStep(fromHash())
    addEventListener('popstate', sync); addEventListener('hashchange', sync)
    return () => { removeEventListener('popstate', sync); removeEventListener('hashchange', sync) }
  }, [])

  const select = (id) => {
    if (id !== step) { history.pushState(null, '', '#' + id); setStep(id) }
    scrollTo({ top: 0, behavior: 'instant' })
  }
  const ready = data && res && day

  return (
    <div className={full ? 'full' : ''}>
      <div className="lift" inert={full ? '' : undefined}>
        <header className="hero">
          <div className="wrap">
            <div>
              <h1>Grid Operations &amp; Battery Dispatch – Dashboard</h1>
              <p className="sub">CAISO grid · 44 GW peak · every hour of 2025</p>
              <p className="lede"><b>A planning tool for grid operators and utility planners</b> to keep California’s evening grid reliable as solar and new data-center demand grow: which levers close the gap, and how fast.</p>
            </div>
            <img className="mark" src={LOGO} alt="" width="128" height="128" />
          </div>
        </header>
      </div>
      <Stepper step={step} onSelect={select} compact={full} />
      {(step === 'dashboard' || step === 'summary') && ready && <InputsBar data={data} day={day} setDay={setDay} lv={lv} setLv={setLv} busy={busy} onReset={() => { setLv(DEFAULT_LV); setDay(data.featured.summer_peak.date) }} />}

      <main className="wrap">
        {!ready && !failed && <p className="loading" role="status">Loading 8,760 hours of CAISO data…</p>}
        {failed && <p className="loading" role="alert">The 2025 CAISO data could not be loaded. Check your connection and reload the page.</p>}
        {ready && step === 'overview' && <section className="page" key="overview"><Overview data={data} onOpen={() => select('summary')} /></section>}
        {ready && step === 'summary' && <section className="page" key="summary"><Summary data={data} grid={grid} res={res} lv={lv} /><PageNav step={step} onSelect={select} /></section>}
        {ready && step === 'dashboard' && <section className="page" key="dashboard"><Dashboard data={data} grid={grid} res={res} day={day} setDay={setDay} lv={lv} /><PageNav step={step} onSelect={select} /></section>}
        {ready && step === 'recommendation' && <section className="page" key="recommendation"><Recommendation data={data} /><PageNav step={step} onSelect={select} /></section>}
        {ready && step === 'method' && <section className="page" key="method"><Method data={data} /><PageNav step={step} onSelect={select} /></section>}
      </main>
    </div>
  )
}

function PageNav({ step, onSelect }) {
  const i = STEPS.findIndex(([id]) => id === step), prev = STEPS[i - 1], next = STEPS[i + 1]
  return (
    <nav className="page-nav" aria-label="Pages">
      {prev ? <button className="btn" onClick={() => onSelect(prev[0])} aria-label={'Back to ' + prev[1]}><span className="arr back" aria-hidden="true">←</span> {prev[2]}</button> : <span />}
      {next && <button className="btn primary" onClick={() => onSelect(next[0])} aria-label={'Next: ' + next[1]}>{next[1].replace(/ \(.*\)$/, '')} <span className="arr" aria-hidden="true">→</span></button>}
    </nav>
  )
}

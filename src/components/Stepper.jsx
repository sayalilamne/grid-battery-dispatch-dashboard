import { useEffect, useRef, useState } from 'react'

// id, full label, short label (narrow screens). The full label wraps onto two lines when space is tight.
export const STEPS = [
  ['overview', 'Overview (Problem, target & answer)', 'Overview'],
  ['summary', 'Executive summary', 'Summary'],
  ['dashboard', 'Dashboard (Inputs & Results)', 'Dashboard'],
  ['recommendation', 'Recommendation & delivery', 'Decision'],
  ['method', 'Method & sources', 'Method'],
]

const DOT = 9.5, ARC = 16, Y = 22, EASE = 4

const linePath = (x, h, w) => {
  const r = ARC, y = Y - EASE * (h / r)
  return `M0,${Y}L${Math.max(0, x - r - EASE)},${Y}Q${x - r},${Y} ${x - r},${y}A${r},${h} 0 0 1 ${x + r},${y}Q${x + r},${Y} ${Math.min(w, x + r + EASE)},${Y}L${w},${Y}`
}

// A thin rule with one dot per section and a chevron between each pair. A half circle lifts over the
// current section and glides to whichever one is hovered or opened; the chevrons it passes light up in turn.
export default function Stepper({ step, onSelect, compact }) {
  const box = useRef(null), line = useRef(null), now = useRef(null), prev = useRef(step)
  const [w, setW] = useState(0)
  const [over, setOver] = useState(null)
  const [run, setRun] = useState(null) // chevrons to light: { from, to, key }
  const [intro, setIntro] = useState(true) // the opening animation, played once

  useEffect(() => { const id = setTimeout(() => setIntro(false), 2600); return () => clearTimeout(id) }, [])

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])

  const n = STEPS.length, narrow = w < 760
  const at = (i) => (w * (i + 0.5)) / n
  const cur = Math.max(0, STEPS.findIndex(([id]) => id === step))
  const target = over ?? cur

  // Moving to another section runs a pulse along the chevrons between the two.
  useEffect(() => {
    const from = STEPS.findIndex(([id]) => id === prev.current)
    prev.current = step
    if (from < 0 || from === cur) return
    setRun({ from, to: cur, key: performance.now() })
    const id = setTimeout(() => setRun(null), 300 + Math.abs(cur - from) * 110 + 700)
    return () => clearTimeout(id)
  }, [step])

  useEffect(() => {
    if (!w) return
    const to = at(target), from = now.current?.w === w ? now.current.x : to
    const put = (x, h) => { now.current = { x, w }; line.current.setAttribute('d', linePath(x, h, w)) }
    if (Math.abs(to - from) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return put(to, ARC)
    const t0 = performance.now(), ms = Math.min(620, 340 + Math.abs(to - from) * 0.35)
    let id
    const tick = (t1) => {
      const t = Math.max(0, Math.min(1, (t1 - t0) / ms)), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
      put(from + (to - from) * e, ARC * (1 - 0.6 * Math.sin(Math.PI * e)))
      if (t < 1) id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [target, w])

  // Order in which a chevron lights during a move (null when it is not on the way).
  const order = (i) => {
    if (!run) return null
    const lo = Math.min(run.from, run.to), hi = Math.max(run.from, run.to)
    if (i < lo || i >= hi) return null
    return run.to > run.from ? i - lo : hi - 1 - i
  }

  return (
    <nav className={'steps' + (intro ? ' intro' : '') + (compact ? ' compact' : '') + (narrow ? ' narrow' : '')} aria-label="Sections">
      <div className="wrap">
        <div className="steps-in" ref={box} onPointerLeave={() => setOver(null)}>
          {w > 0 && (
            <svg width={w} height={Y + DOT + 3} aria-hidden="true">
              <path ref={line} className="rule" pathLength="1" />
              {STEPS.slice(1).map((_, i) => {
                const k = order(i), back = run && run.to < run.from
                return (
                  <path key={i + (k != null ? '-' + run.key : '')} className={'chev' + (k != null ? ' run' + (back ? ' back' : '') : '')}
                    d={back ? `M${(at(i) + at(i + 1)) / 2 + 3},${Y - 5}l-5,5l5,5` : `M${(at(i) + at(i + 1)) / 2 - 3},${Y - 5}l5,5l-5,5`}
                    style={{ '--i': i, '--k': k ?? 0 }} />
                )
              })}
              {STEPS.map(([id], i) => <circle key={id} cx={at(i)} cy={Y} r={narrow ? 7.5 : DOT} className={i === cur || over === i ? 'on' : ''} style={{ '--i': i }} />)}
            </svg>
          )}
          {w > 0 && STEPS.map(([id, label, short], i) => (
            <button key={id} style={{ left: at(i), maxWidth: Math.floor(w / n) - 6, '--i': i }} aria-current={id === step ? 'page' : undefined} aria-label={label}
              onPointerEnter={(e) => e.pointerType !== 'touch' && setOver(i)} onFocus={(e) => e.target.matches(':focus-visible') && setOver(i)} onBlur={() => setOver(null)}
              onClick={() => { setOver(null); onSelect(id) }}>
              {narrow ? short : label}
            </button>
          ))}
        </div>
      </div>
    </nav>
  )
}

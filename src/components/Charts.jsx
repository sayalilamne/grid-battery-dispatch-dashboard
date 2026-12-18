// Hand-drawn SVG charts. One y-axis each, thin marks, direct end labels, a crosshair tooltip on hover.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { C, diverging, ticks } from '../lib/util'

// Measure the chart's real width so text and strokes stay at their true pixel size.
function useWidth(fallback = 760) {
  const ref = useRef(null)
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setW(Math.round(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

const useTip = () => {
  const box = useRef(null)
  const [tip, setTip] = useState(null)
  const show = (e, content) => {
    const r = box.current.getBoundingClientRect()
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, content })
  }
  const el = tip && (
    <div className="tip" style={{ left: Math.min(tip.x + 14, tip.w - 210), top: tip.y + 14 }} role="status">{tip.content}</div>
  )
  return { box, show, hide: () => setTip(null), el }
}

// Spread end labels so they never overlap.
function spread(items, gap, lo, hi) {
  const s = [...items].sort((a, b) => a.y - b.y)
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < gap) s[i].y = s[i - 1].y + gap
  const over = s.length ? s[s.length - 1].y - hi : 0
  if (over > 0) { s[s.length - 1].y -= over; for (let i = s.length - 2; i >= 0; i--) if (s[i + 1].y - s[i].y < gap) s[i].y = s[i + 1].y - gap }
  for (const it of s) it.y = Math.max(lo, it.y)
  return s
}

/* Lines over an index x (hours of a day, or days of a year).
   series: [{ key, label, values (MW), color, dash, width, area, fillOpacity, muted }]
   bands: [{ from, to, fill, label }] shaded columns; refs: [{ value, label }] horizontal reference lines
   cursor: index revealed up to (Play the day), or null. */
export function Lines({ x, xLabel, xTicks, series, refs = [], bands = [], yFmt, unit, tipTitle, tipRow, cursor = null, height = 300, yMin, yMax, labels = true, scale = 1000 }) {
  const id = useId().replace(/:/g, '')
  const [wref, W] = useWidth()
  const narrow = W < 560, ends0 = labels && !narrow
  const H = height, m = { l: 46, r: ends0 ? Math.min(170, W * 0.26) : 16, t: 14, b: 30 }
  const every = Math.max(1, Math.ceil((xTicks.length * 58) / Math.max(1, W - 62)))
  xTicks = xTicks.filter((_, k) => k % every === 0)
  const n = x.length
  const all = series.flatMap((s) => s.values).concat(refs.map((r) => r.value)).filter(Number.isFinite)
  let lo = yMin ?? Math.min(0, ...all), hi = yMax ?? Math.max(...all)
  const pad = (hi - lo) * 0.06; if (yMax == null) hi += pad; if (yMin == null && lo < 0) lo -= pad
  const yt = ticks(lo / scale, hi / scale, 5)
  lo = Math.min(lo, yt[0] * scale); hi = Math.max(hi, yt[yt.length - 1] * scale)
  const X = (i) => m.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - m.l - m.r))
  const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b)
  const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('')
  const area = (vals) => `${path(vals)}L${X(n - 1)},${Y(Math.max(lo, 0))}L${X(0)},${Y(Math.max(lo, 0))}Z`
  const { box, show, hide, el } = useTip()
  const [hover, setHover] = useState(null)
  const reveal = cursor == null ? W : X(Math.min(cursor, n - 1)) + 0.5

  const ends = ends0 ? spread(series.filter((s) => s.label && !s.noLabel).map((s) => ({ key: s.key, label: s.label, color: s.color, y: Y(s.values[n - 1]) })).concat(
    refs.filter((r) => r.label).map((r) => ({ key: 'ref' + r.label, label: r.label, color: C.ink, y: Y(r.value), ref: true }))), 15, m.t + 4, H - m.b) : []

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (n - 1))))
    setHover(i)
    show(e, <>
      <b>{tipTitle(i)}</b>
      {series.filter((s) => s.label).map((s) => <div key={s.key} className="tip-row"><i style={{ background: s.color }} />{s.label}<span>{tipRow ? tipRow(s, i) : yFmt(s.values[i])}</span></div>)}
    </>)
  }

  return (
    <div className="chartbox" ref={(el) => { box.current = el; wref.current = el }}>
      {labels && narrow && <div className="legend small">{series.filter((s) => s.label).map((s) => <span key={s.key}><i className="sw" style={{ background: s.color }} />{s.label}</span>)}{refs.filter((r) => r.label).map((r) => <span key={r.label}><i className="sw dash" />{r.label}</span>)}</div>}
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={series.map((s) => s.label).filter(Boolean).join(', ')} onPointerMove={onMove} onPointerLeave={() => { hide(); setHover(null) }}>
        <defs><clipPath id={'c' + id}><rect x="0" y="0" width={reveal} height={H} /></clipPath></defs>
        {bands.map((b, k) => <rect key={k} x={X(b.from) - (X(1) - X(0)) / 2} width={(b.to - b.from + 1) * (X(1) - X(0))} y={m.t} height={H - m.t - m.b} fill={b.fill} />)}
        {yt.map((v) => <g key={v}><line className="grid" x1={m.l} x2={W - m.r} y1={Y(v * scale)} y2={Y(v * scale)} /><text className="t sm mute" x={m.l - 8} y={Y(v * scale) + 4} textAnchor="end">{v}</text></g>)}
        <text className="t sm mute" x={m.l - 8} y={m.t - 2} textAnchor="end">{unit}</text>
        {lo < 0 && <line className="axis" x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} />}
        {xTicks.map((i) => <text key={i} className="t sm mute" x={X(i)} y={H - 8} textAnchor="middle">{xLabel(i)}</text>)}
        <g clipPath={`url(#c${id})`} key={series.map((s) => s.key).join()} className="draw">
          {series.filter((s) => s.area).map((s) => <path key={s.key + 'a'} d={area(s.values)} fill={s.color} fillOpacity={s.fillOpacity ?? 0.35} stroke="none" />)}
          {series.map((s) => <path key={s.key} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" opacity={s.muted ? 0.55 : 1} pathLength={s.dash ? undefined : 1} className={s.dash ? '' : 'stroke-in'} />)}
        </g>
        {refs.map((r) => <line key={r.label} x1={m.l} x2={W - m.r} y1={Y(r.value)} y2={Y(r.value)} stroke={C.ink} strokeWidth="1.2" strokeDasharray="5 4" />)}
        {cursor != null && <line x1={X(cursor)} x2={X(cursor)} y1={m.t} y2={H - m.b} stroke={C.accent} strokeWidth="1.5" />}
        {hover != null && <line x1={X(hover)} x2={X(hover)} y1={m.t} y2={H - m.b} stroke={C.axis} strokeWidth="1" />}
        {hover != null && series.filter((s) => s.label).map((s) => Number.isFinite(s.values[hover]) && <circle key={s.key} cx={X(hover)} cy={Y(s.values[hover])} r="4" fill={s.color} stroke="#fff" strokeWidth="1.5" />)}
        {ends.map((e) => <g key={e.key}>{!e.ref && <circle cx={W - m.r + 8} cy={e.y} r="3.5" fill={e.color} />}<text className="t sm" x={W - m.r + (e.ref ? 4 : 16)} y={e.y + 4}>{e.label}</text></g>)}
        <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} fill="transparent" />
      </svg>
      {el}
    </div>
  )
}

// A year of net load: 365 columns x 24 hours, blue = surplus, red = high. Click a day to open it.
export function Heatmap({ data, values, selected, onSelect, lo, mid, hi, unit = 'GW' }) {
  const [wref, W] = useWidth()
  const H = 230, m = { l: 46, r: 8, t: 8, b: 26 }, nd = data.dates.length
  const cw = (W - m.l - m.r) / nd, ch = (H - m.t - m.b) / 24
  const cells = useMemo(() => {
    const out = []
    values.forEach((v, t) => {
      const d = data.hours.d[t], h = data.hours.h[t]
      out.push(<rect key={t} x={m.l + d * cw} y={m.t + h * ch} width={cw + 0.4} height={ch + 0.4} fill={diverging(v, lo, mid, hi)} />)
    })
    return out
  }, [values, lo, mid, hi, W])
  const { box, show, hide, el } = useTip()
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const d = Math.floor((((e.clientX - r.left) / r.width) * W - m.l) / cw), h = Math.floor((((e.clientY - r.top) / r.height) * H - m.t) / ch)
    if (d < 0 || d >= nd || h < 0 || h > 23) return hide()
    const t = data.hours.d.findIndex((x, k) => x === d && data.hours.h[k] === h)
    if (t < 0) return hide()
    show(e, <><b>{new Date(data.dates[d] + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, {h}:00</b><div>{(values[t] / 1000).toFixed(1)} {unit} net load</div><div className="tip-hint">Click to open this day</div></>)
  }
  const onClick = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const d = Math.floor((((e.clientX - r.left) / r.width) * W - m.l) / cw)
    if (d >= 0 && d < nd) onSelect(data.dates[d])
  }
  const sel = data.dates.indexOf(selected)
  const months = data.dates.map((x, i) => [x, i]).filter(([x]) => x.endsWith('-01'))
  return (
    <div className="chartbox" ref={(el) => { box.current = el; wref.current = el }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Net load for every hour of 2025" onPointerMove={onMove} onPointerLeave={hide} onClick={onClick} style={{ cursor: 'pointer' }}>
        <g className="heat-in">{cells}</g>
        {[0, 6, 12, 18].map((h) => <text key={h} className="t sm mute" x={m.l - 8} y={m.t + (h + 0.5) * ch + 4} textAnchor="end">{h === 0 ? '12 am' : h === 12 ? '12 pm' : h < 12 ? h + ' am' : h - 12 + ' pm'}</text>)}
        {months.map(([x, i]) => <text key={x} className="t sm mute" x={m.l + i * cw + 2} y={H - 8}>{new Date(x + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short' })}</text>)}
        {sel >= 0 && <rect x={m.l + sel * cw - 1.5} y={m.t - 2} width={cw + 3} height={24 * ch + 4} fill="none" stroke={C.ink} strokeWidth="1.5" rx="2" />}
      </svg>
      <div className="scale"><span>{(lo / 1000).toFixed(0)} GW · surplus</span><i style={{ background: `linear-gradient(90deg, ${[lo, (lo + mid) / 2, mid, (mid + hi) / 2, hi].map((v) => diverging(v, lo, mid, hi)).join(',')})` }} /><span>{(hi / 1000).toFixed(0)} GW · high</span></div>
      {el}
    </div>
  )
}

// Gap waterfall: the year's worst evening peak above the target, closed lever by lever.
export function Waterfall({ steps, limit, onHover }) {
  const [wref, W] = useWidth()
  const H = 320, m = { l: 46, r: 16, t: 44, b: 64 }
  const vals = steps.map((s) => s.gap)
  const hi = Math.max(1000, ...vals, limit ? limit.gap : 0) * 1.12
  const yt = ticks(0, hi / 1000, 4)
  const Y = (v) => m.t + (1 - v / (yt[yt.length - 1] * 1000)) * (H - m.t - m.b)
  const cols = steps.length + 1, bw = (W - m.l - m.r) / cols
  const last = steps[steps.length - 1]
  return (
    <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="waterfall" role="img" aria-label="Gap to the peak target after each lever">
      {yt.map((v) => <g key={v}><line className="grid" x1={m.l} x2={W - m.r} y1={Y(v * 1000)} y2={Y(v * 1000)} /><text className="t sm mute" x={m.l - 8} y={Y(v * 1000) + 4} textAnchor="end">{v}</text></g>)}
      <text className="t sm mute" x={m.l - 8} y={m.t - 10} textAnchor="end">GW</text>
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].gap : null, x = m.l + i * bw + bw * 0.18, w = bw * 0.64
        const isStart = i === 0
        const top = isStart ? s.gap : prev, bot = isStart ? 0 : s.gap
        const h = Math.max(0, Y(bot) - Y(top))
        const cut = isStart ? s.gap : prev - s.gap
        return (
          <g key={s.key} className="wf-bar" style={{ '--i': i }} onPointerEnter={() => onHover?.(s.key)} onPointerLeave={() => onHover?.(null)}>
            <rect x={x} y={Y(top)} width={w} height={Math.max(h, 1)} rx="4" fill={isStart ? C.base : C.sim} opacity={isStart ? 0.9 : 0.85} />
            {i > 0 && <line x1={x - bw * 0.36} x2={x} y1={Y(prev)} y2={Y(prev)} stroke={C.axis} strokeDasharray="3 3" />}
            <text className="t sm val" x={x + w / 2} y={Y(top) - 7} textAnchor="middle">{isStart ? '+' : '−'}{(cut / 1000).toFixed(2)}</text>
            <foreignObject x={x - bw * 0.16} y={H - m.b + 6} width={bw * 0.96} height={m.b}><div className="wf-label">{s.label}</div></foreignObject>
          </g>
        )
      })}
      {(() => {
        const i = steps.length, x = m.l + i * bw + bw * 0.18, w = bw * 0.64, g = limit ? limit.gap : last.gap
        const met = g <= 1
        return (
          <g className="wf-bar" style={{ '--i': i }}>
            {met ? <text className="t big" x={x + w / 2} y={Y(0) - 10} textAnchor="middle">✓ met</text>
              : <><rect x={x} y={Y(g)} width={w} height={Y(0) - Y(g)} rx="4" fill={C.base} /><text className="t sm val" x={x + w / 2} y={Y(g) - 7} textAnchor="middle">{(g / 1000).toFixed(2)}</text></>}
            <foreignObject x={x - bw * 0.16} y={H - m.b + 6} width={bw * 0.96} height={m.b}><div className="wf-label">{met ? 'Target met' : 'Still over: needs firm capacity or more flexible load'}</div></foreignObject>
          </g>
        )
      })()}
      <line className="axis" x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} />
    </svg></div>
  )
}

// Horizontal bars: new load the grid can host, as levers are added.
export function HostingBars({ rows, mark }) {
  const [wref, W] = useWidth()
  const rowH = 44, m = { l: Math.min(250, W * 0.42), r: 70, t: 6 }, H = m.t + rows.length * rowH
  const hi = Math.max(...rows.map((r) => r.mw), mark ?? 0) * 1.05
  const X = (v) => m.l + (v / hi) * (W - m.l - m.r)
  return (
    <div ref={wref}><svg viewBox={`0 0 ${W} ${H + 24}`} width={W} height={H + 24} role="img" aria-label="New data-center load the grid can host with each set of levers">
      {rows.map((r, i) => (
        <g key={r.key} className="wf-bar" style={{ '--i': i }}>
          <text className="t sm" x={m.l - 12} y={m.t + i * rowH + 26} textAnchor="end">{r.label}</text>
          <rect x={m.l} y={m.t + i * rowH + 10} width={Math.max(2, X(r.mw) - m.l)} height="22" rx="4" fill={r.color ?? C.sim} opacity={0.88} />
          <text className="t sm val" x={X(r.mw) + 8} y={m.t + i * rowH + 26}>{(r.mw / 1000).toFixed(1)} GW</text>
        </g>
      ))}
      {mark != null && <g><line x1={X(mark)} x2={X(mark)} y1={m.t} y2={H} stroke={C.accent} strokeWidth="1.5" strokeDasharray="4 3" /><text className="t sm" x={X(mark)} y={H + 18} textAnchor="middle" fill={C.accent}>your stress test: {(mark / 1000).toFixed(1)} GW</text></g>}
    </svg></div>
  )
}

// One battery's day: charge (blue, below zero) and discharge (coral, above), MW.
export function BatteryBars({ hours, charge, discharge, reasons, power, cursor }) {
  const [wref, W] = useWidth()
  const H = 220, m = { l: 46, r: 16, t: 14, b: 30 }, n = hours.length
  const hi = Math.max(power, 1) * 1.1
  const bw = (W - m.l - m.r) / n
  const Y = (v) => m.t + (1 - (v + hi) / (2 * hi)) * (H - m.t - m.b)
  const yt = ticks(-hi, hi, 4)
  const { box, show, hide, el } = useTip()
  return (
    <div className="chartbox" ref={(el) => { box.current = el; wref.current = el }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Battery charging and discharging by hour">
        {yt.map((v) => <g key={v}><line className="grid" x1={m.l} x2={W - m.r} y1={Y(v)} y2={Y(v)} /><text className="t sm mute" x={m.l - 8} y={Y(v) + 4} textAnchor="end">{Math.abs(v)}</text></g>)}
        <text className="t sm mute" x={m.l - 8} y={m.t - 2} textAnchor="end">MW</text>
        <text className="t sm mute" x={m.l + 6} y={m.t + 12}>Discharging ↑</text>
        <text className="t sm mute" x={m.l + 6} y={H - m.b - 6}>Charging ↓</text>
        {hours.map((h, i) => {
          const c = charge[i], d = discharge[i], x = m.l + i * bw + 2, w = bw - 4, dim = cursor != null && i > cursor
          return (
            <g key={i} opacity={dim ? 0.15 : 1} onPointerMove={(e) => show(e, <><b>{h}:00</b><div>{d > 0.05 ? `Discharging ${d.toFixed(1)} MW` : c > 0.05 ? `Charging ${c.toFixed(1)} MW` : 'Idle'}</div><div className="tip-hint">{reasons[i]}</div></>)} onPointerLeave={hide}>
              <rect x={x} y={m.t} width={w} height={H - m.t - m.b} fill="transparent" />
              {d > 0.05 && <rect className="bar-in" x={x} y={Y(d)} width={w} height={Y(0) - Y(d)} rx="3" fill={C.discharge} />}
              {c > 0.05 && <rect className="bar-in" x={x} y={Y(0)} width={w} height={Y(-c) - Y(0)} rx="3" fill={C.charge} />}
            </g>
          )
        })}
        <line className="axis" x1={m.l} x2={W - m.r} y1={Y(0)} y2={Y(0)} />
        {hours.map((h, i) => i % 3 === 0 && <text key={i} className="t sm mute" x={m.l + (i + 0.5) * bw} y={H - 8} textAnchor="middle">{h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? h + 'a' : h - 12 + 'p'}</text>)}
      </svg>
      {el}
    </div>
  )
}

// The tank: MW is the pipe, MWh is the tank. Fill = state of charge; lines = limits and reserve floor.
export function Tank({ b, soc }) {
  const W = 300, H = 230, tx = 70, tw = 150, ty = 20, th = 180
  const Yf = (f) => ty + (1 - f) * th
  const pipe = Math.max(6, Math.min(40, (b.power_mw / b.energy_mwh) * 100))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="tank" role="img" aria-label={`Battery tank at ${(soc * 100).toFixed(0)}% state of charge`}>
      <rect x={tx} y={ty} width={tw} height={th} rx="10" fill="#fff" stroke={C.ink} strokeWidth="1.5" />
      <rect x={tx + 1.5} y={Yf(soc)} width={tw - 3} height={Math.max(0, ty + th - 1.5 - Yf(soc))} rx="8" fill={C.charge} opacity="0.75" className="tank-fill" />
      {[[b.soc_max, 'max ' + Math.round(b.soc_max * 100) + '%', 0], [b.e_reserve / b.energy_mwh, 'reserve', -9], [b.soc_min, 'min ' + Math.round(b.soc_min * 100) + '%', 9]].map(([f, l, dy]) => (
        <g key={l}><line x1={tx} x2={tx + tw} y1={Yf(f)} y2={Yf(f)} stroke={C.ink} strokeDasharray="4 3" strokeWidth="1" /><text className="t sm" x={tx + tw + 8} y={Yf(f) + 4 + (Math.abs(b.e_reserve / b.energy_mwh - b.soc_min) < 0.08 ? dy : 0)}>{l}</text></g>
      ))}
      <rect x={tx - 52} y={ty + 40 - pipe / 2} width="52" height={pipe} fill={C.ink} opacity="0.85" />
      <text className="t sm" x={tx - 54} y={ty + 30 - pipe / 2} textAnchor="start">{b.power_mw} MW</text>
      <text className="t sm mute" x={tx - 54} y={ty + 56 + pipe / 2} textAnchor="start">the pipe</text>
      <text className="t val" x={tx + tw / 2} y={ty + th / 2 - 8} textAnchor="middle">{b.energy_mwh} MWh</text><text className="t sm mute" x={tx + tw / 2} y={ty + th / 2 + 34} textAnchor="middle">the tank</text>
      <text className="t sm" x={tx + tw / 2} y={ty + th / 2 + 12} textAnchor="middle">{(soc * 100).toFixed(0)}% full</text>
    </svg>
  )
}

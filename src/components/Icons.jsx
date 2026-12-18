// Small grey line icons (24 grid, 1.7 strokes, round ends) that mark the key sections so a reader can scan.
// Decorative: each sits beside a text label, so it is hidden from screen readers.
const P = {
  problem: <><path d="M12 3.5 2.6 19.8h18.8z" /><path d="M12 9.5v4.8" /><path d="M12 17.2h.01" /></>,
  target: <><circle cx="12" cy="12" r="8.6" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /></>,
  answer: <><path d="M9.3 18h5.4M10.2 21h3.6" /><path d="M12 3a6 6 0 0 0-3.7 10.7c.7.6 1 1.3 1 2.1v.2h5.4v-.2c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z" /></>,
  peak: <><path d="M3 20.5h18" /><path d="M3 9c3 0 3.7 7.5 7 7.5S15 6 18.5 6" /><circle cx="18.5" cy="6" r="1.8" fill="currentColor" /></>,
  gap: <><path d="M3 5.5h18" strokeDasharray="2.4 2.6" /><path d="M3 20.5h18" /><path d="M12 9v8.5" /><path d="M9.5 11.5 12 9l2.5 2.5M9.5 15 12 17.5l2.5-2.5" /></>,
  storage: <><rect x="2.8" y="7" width="16" height="10" rx="2.2" /><path d="M21.2 10.3v3.4" /><path d="M11.8 8.8 8.6 12.6h3.2l-1 2.8 3.3-3.9h-3.2z" fill="currentColor" strokeWidth="1" /></>,
  ramp: <><path d="M3 17.5 9 11.5l4 4 8-8" /><path d="M15 7.5h6v6" /></>,
  days: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.2" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.3h.01M12 17.3h.01" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  memo: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 16.8h4" /></>,
  recommend: <><circle cx="12" cy="12" r="9" /><path d="m8 12.4 2.7 2.7L16.2 9.6" /></>,
  risk: <><path d="M2.2 12S5.7 5.5 12 5.5 21.8 12 21.8 12 18.3 18.5 12 18.5 2.2 12 2.2 12z" /><circle cx="12" cy="12" r="3" /></>,
  owners: <><circle cx="9" cy="8" r="3.4" /><path d="M2.8 20.5c0-3.4 2.8-6.1 6.2-6.1s6.2 2.7 6.2 6.1" /><path d="M16 4.7a3.4 3.4 0 0 1 0 6.6M21.2 20.5c0-2.8-1.8-5.1-4.4-5.9" /></>,
  options: <><path d="M9 6.5h11M9 12h11M9 17.5h11" /><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" /></>,
  baseline: <><ellipse cx="12" cy="5.8" rx="7.2" ry="2.6" /><path d="M4.8 5.8v12.4c0 1.4 3.2 2.6 7.2 2.6s7.2-1.2 7.2-2.6V5.8" /><path d="M4.8 12c0 1.4 3.2 2.6 7.2 2.6s7.2-1.2 7.2-2.6" /></>,
  inputs: <><path d="M3.5 7h9.5M18.5 7h2M3.5 17h3M12 17h8.5" /><circle cx="15.7" cy="7" r="2.3" /><circle cx="9.3" cy="17" r="2.3" /></>,
  assume: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5" /><path d="M12 7.6h.01" /></>,
  zoom: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.3 15.3 5.2 5.2" /><path d="M8 10.5h5M10.5 8v5" /></>,
  signal: <><path d="M2.5 12h4l2.8-7 5 14 2.7-7h4.5" /></>,
  summary: <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M8 16.5v-4M12 16.5v-8.5M16 16.5v-6" /></>,
}

export default function Icon({ name, badge, className = '' }) {
  const svg = (
    <svg className={'ico ' + className} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {P[name]}
    </svg>
  )
  return badge ? <span className="ico-badge" aria-hidden="true">{svg}</span> : svg
}

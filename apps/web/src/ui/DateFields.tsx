import { useState } from 'react'
import { calendarToJd, wallFields, wallToJd } from '../engine/time'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad = (n: number) => String(n).padStart(2, '0')

export function useDateFields(jd: number) {
  const [v, setV] = useState(() => { const f = wallFields(jd); return { d: String(f.d), m: f.m, y: String(f.y), t: `${pad(f.hh)}:${pad(f.mm)}` } })
  const reset = (to: number) => { const f = wallFields(to); setV({ d: String(f.d), m: f.m, y: String(f.y), t: `${pad(f.hh)}:${pad(f.mm)}` }) }
  /** Returns the date, or a sentence saying what to fix. */
  const read = (lo: number, hi: number): number | string => {
    const y = Number(v.y), d = Number(v.d), [hh, mm] = v.t.split(':').map(Number)
    if (!Number.isInteger(y) || !v.y) return 'Enter a year, such as 1995 or 7026.'
    const days = new Date(Date.UTC(2000 + (((y % 400) + 400) % 400), v.m, 0)).getUTCDate()
    if (!Number.isInteger(d) || d < 1 || d > days) return `${MONTHS[v.m - 1]} ${y} has ${days} days.`
    if (!Number.isInteger(hh) || !Number.isInteger(mm)) return 'Enter a time, such as 21:30.'
    if (calendarToJd(y, v.m, d) < lo - 1 || calendarToJd(y, v.m, d) > hi + 1) return `Choose a date between 1900 and ${wallFields(hi).y}.`
    return wallToJd(y, v.m, d, hh, mm)
  }
  const fields = (
    <div className="datefields">
      <label>Day<input inputMode="numeric" value={v.d} maxLength={2} onChange={(e) => setV({ ...v, d: e.target.value })} /></label>
      <label>Month
        <select value={v.m} onChange={(e) => setV({ ...v, m: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
      </label>
      <label>Year<input inputMode="numeric" value={v.y} maxLength={4} onChange={(e) => setV({ ...v, y: e.target.value })} /></label>
      <label>Time<input type="time" value={v.t} onChange={(e) => setV({ ...v, t: e.target.value })} /></label>
    </div>
  )
  return { fields, read, reset }
}

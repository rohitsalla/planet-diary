import { useEffect, useId, useMemo, useRef, useState, type DependencyList, type ReactNode } from 'react'
import { BODIES } from '../bodies'
import type { Body } from '../engine/ephemeris'
import { fromEcliptic } from '../engine/sky'
import { runtime } from '../runtime'
import { set } from '../store'
import { makeBirth, setBirth, useBirth } from './birth'
import { cities, type City } from './data'
import type { Stage } from './stage'

/** One hue each for what really happens, what the pattern says and what the visitor says. */
export const TRUE = '#d17d14', PATTERN = '#5b8cff', YOU = '#17a08a', PLAIN = '#8e9bd0'

/** Build a scene; everything is removed again when the inputs change. */
export function useScene(stage: Stage, build: (alive: () => boolean) => void | Promise<void>, deps: DependencyList): string {
  const [error, setError] = useState('')
  useEffect(() => {
    let on = true
    setError('')
    Promise.resolve().then(() => { if (on) return build(() => on) }).catch((e) => { console.error(e); if (on) setError('Some data couldn’t be downloaded. Check your connection, then change a setting to try again.') })
    return () => { on = false; stage.clear() }
  }, [stage, ...deps])
  return error
}
export function useLoad<T>(f: () => Promise<T>): T | null | 'failed' {
  const [v, setV] = useState<T | null | 'failed'>(null)
  useEffect(() => { let on = true; f().then((x) => on && setV(() => x), () => on && setV('failed')); return () => { on = false } }, [f])
  return v
}
export const Loading = ({ of }: { of: unknown }) => of === 'failed'
  ? <p className="bad" role="alert">This experiment’s data couldn’t be downloaded. Check your connection, then open it again.</p>
  : <p className="quiet" role="status">Loading data…</p>

export function Slider({ label, value, min, max, step = 1, text, onChange }: { label: string; value: number; min: number; max: number; step?: number; text: string; onChange: (v: number) => void }) {
  const id = useId()
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label><output htmlFor={id}>{text}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  )
}
export const Facts = ({ rows }: { rows: [ReactNode, ReactNode][] }) => <dl className="labfacts">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
export function Pick<T extends string | number>({ legend, value, options, onChange }: { legend: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset><legend>{legend}</legend>
      <div className="chips">{options.map(([v, n]) => <button key={v} type="button" className="chip plain" aria-pressed={v === value} onClick={() => onChange(v)}>{n}</button>)}</div>
    </fieldset>
  )
}
export function Bodies({ legend, value, options, onChange, name = (b: Body) => BODIES[b].name }: { legend: string; value: Body[]; options: Body[]; onChange: (b: Body) => void; name?: (b: Body) => string }) {
  return (
    <fieldset><legend>{legend}</legend>
      <div className="chips">{options.map((b) => <button key={b} type="button" className="chip" aria-pressed={value.includes(b)} onClick={() => onChange(b)}><i style={{ background: BODIES[b].color }} />{name(b)}</button>)}</div>
    </fieldset>
  )
}
export const Key = ({ items }: { items: [string, string, boolean?][] }) => (
  <ul className="key">{items.map(([c, t, hollow]) => <li key={t}><i style={hollow ? { border: `3px solid ${c}` } : { background: c }} />{t}</li>)}</ul>
)

/** Names of the constellations the planets travel through, around a circle. */
export function zodiac(stage: Stage, r: number, z = 0) {
  let from = 0, last = ''
  const at = (l: number) => runtime.catalog.constellation(fromEcliptic([Math.cos((l * Math.PI) / 180), Math.sin((l * Math.PI) / 180), 0]))
  let s = 0
  while (at(s) === at(0) && s > -90) s-- // start at a boundary
  from = s + 1
  last = at(from)
  for (let l = from + 1; l <= s + 361; l++) {
    const n = at(l)
    if (n === last && l < s + 361) continue
    const m = (((from + l - 1) / 2) * Math.PI) / 180, e = ((l - 0.5) * Math.PI) / 180
    stage.labels.push({ at: [r * 1.06 * Math.cos(m), r * 1.06 * Math.sin(m), z], text: last })
    stage.line([r * 0.98 * Math.cos(e), r * 0.98 * Math.sin(e), z, r * 1.03 * Math.cos(e), r * 1.03 * Math.sin(e), z], PLAIN, { width: 1.2, opacity: 0.7 })
    from = l; last = n
  }
}
export const goToMap = (jd: number) => { set({ lab: null }); void runtime.jump(jd) }
export const num = (x: number, d = 0) => x.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export function CitySearch({ label, q, setQ, choose }: { label: string; q: string; setQ: (q: string) => void; choose: (c: City) => void }) {
  const id = useId(), [open, setOpen] = useState(false), list = useLoad(cities), box = useRef<HTMLDivElement>(null)
  const region = useMemo(() => new Intl.DisplayNames(['en'], { type: 'region' }), [])
  const hits = useMemo(() => {
    const k = fold(q.trim())
    if (!open || k.length < 2 || !Array.isArray(list)) return []
    return list.filter((c) => fold(c.name).startsWith(k) || fold(c.plain).startsWith(k)).slice(0, 7)
  }, [q, open, list])
  const take = (c: City) => { choose(c); setOpen(false) }
  return (
    <div className="field city" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false) }}>
      <label htmlFor={id}>{label}</label>
      <input id={id} value={q} autoComplete="off" placeholder="Type a city" onFocus={(e) => e.target.select()} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } if (e.key === 'Enter' && hits.length) { e.preventDefault(); take(hits[0]) } }} />
      {open && q.trim().length > 1 && <ul>{hits.map((c, i) => <li key={i}><button type="button" onClick={() => take(c)}>{c.name}<small>{region.of(c.country)}</small></button></li>)}{!hits.length && <li className="quiet small">{Array.isArray(list) ? 'No city by that name. Try the nearest large one.' : list === 'failed' ? 'The city list couldn’t be downloaded.' : 'Loading cities…'}</li>}</ul>}
    </div>
  )
}
export function BirthForm({ withPlace }: { withPlace: boolean }) {
  const b = useBirth()
  const [v, setV] = useState({ d: b.example ? '' : String(b.d), m: b.m, y: b.example ? '' : String(b.y), t: b.time })
  const [place, setPlace] = useState(b.place), [q, setQ] = useState(b.example ? '' : b.place.name), [bad, setBad] = useState('')
  const choose = (c: City) => { setPlace(c); setQ(c.name); setBad('') }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const y = Number(v.y), d = Number(v.d), days = new Date(Date.UTC(2000 + (y % 400), v.m, 0)).getUTCDate(), last = new Date().getFullYear()
    if (!/^\d{4}$/.test(v.y) || y < 1901 || y > last) return setBad(`Enter a year from 1901 to ${last}.`)
    if (!/^\d{1,2}$/.test(v.d) || d < 1 || d > days) return setBad(`${MONTHS[v.m - 1]} ${y} has ${days} days.`)
    if (!/^\d\d:\d\d/.test(v.t)) return setBad('Enter a time, such as 06:00.')
    if (withPlace && fold(q.trim()) !== fold(place.name)) return setBad('Choose your city from the list, so its position and clock history are known.')
    const next = makeBirth(y, v.m, d, v.t, place)
    if (next.jd > Date.now() / 86400000 + 2440587.5) return setBad('That moment is still in the future.')
    setBad('')
    setBirth(next)
  }
  return (
    <form className="card" onSubmit={submit} noValidate>
      <div className="datefields">
        <label>Day<input inputMode="numeric" maxLength={2} placeholder="1" value={v.d} onChange={(e) => setV({ ...v, d: e.target.value })} /></label>
        <label>Month<select value={v.m} onChange={(e) => setV({ ...v, m: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
        <label>Year<input inputMode="numeric" maxLength={4} placeholder="2000" value={v.y} onChange={(e) => setV({ ...v, y: e.target.value })} /></label>
        <label>Time<input type="time" value={v.t} onChange={(e) => setV({ ...v, t: e.target.value })} /></label>
      </div>
      {withPlace && <CitySearch label="Birthplace" q={q} setQ={setQ} choose={choose} />}
      {bad && <p className="bad small" role="alert">{bad}</p>}
      <button className="btn primary">Use this moment</button>
      <p className="quiet small">{b.example ? 'Showing an example until you enter yours. ' : b.note ? `${b.note} ` : ''}Your details stay in this browser tab.</p>
    </form>
  )
}

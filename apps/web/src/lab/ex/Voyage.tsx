import { useEffect, useMemo, useRef, useState } from 'react'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { AU, toEcliptic } from '../../engine/sky'
import { formatDate, nowJd } from '../../engine/time'
import { coastOrbit, flightRange, fuelShare, trip, type Trip } from '../../engine/voyage'
import { runtime } from '../../runtime'
import { Facts, num, Pick, Slider, TRUE, useScene } from '../parts'
import { Plot } from '../plot'
import type { P3, Stage } from '../stage'

const TO: Body[] = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'], A: Partial<Record<Body, number>> = { mercury: 0.387, venus: 0.723, earth: 1, mars: 1.524, jupiter: 5.2, saturn: 9.58, uranus: 19.2, neptune: 30.1 }
const ROCKET: [string, number, string][] = [['chem', 4.4, 'Chemical'], ['nuclear', 9, 'Nuclear'], ['ion', 30, 'Ion']]
const wait = () => new Promise<void>((r) => setTimeout(r)), len = (d: number) => (d < 700 ? `${num(d)} days` : `${num(d / 365.25, 1)} years`)
export default function Voyage({ stage }: { stage: Stage }) {
  const { eph } = runtime, [to, setTo] = useState<Body>('mars'), [rows, setRows] = useState<Trip[]>([]), [done, setDone] = useState(false), [bad, setBad] = useState(false), [go, setGo] = useState<number | null>(null), [days, setDays] = useState(0), [rocket, setRocket] = useState('chem'), [x, setX] = useState(0), [play, setPlay] = useState(false)
  const range = useMemo(() => flightRange(1, A[to]!), [to]), t0 = useMemo(() => Math.floor(nowJd()), []), span = to === 'mars' ? 1700 : to === 'venus' ? 1250 : 800
  useEffect(() => { // cheapest flight for every possible launch day
    let on = true; setRows([]); setDone(false); setGo(null); setBad(false)
    void (async () => {
      await eph.ensure(t0, t0 + span + range[1] * 1.1); const out: Trip[] = [], n = 260
      for (let i = 0; i <= n; i++) {
        let best: Trip | null = null; for (let k = 0; k <= 36; k++) { const r = trip(eph, 'earth', to, t0 + (span * i) / n, range[0] + ((range[1] - range[0]) * k) / 36); if (r && r.total < (best?.total ?? Infinity)) best = r }
        if (best) out.push(best); if (i % 24 === 23) { await wait(); if (!on) return; setRows([...out]) }
      }
      const b = out.reduce((a, r) => (r.total < a.total ? r : a)); setRows(out); setGo(b.go); setDays(b.days); setDone(true); setX(0); setPlay(!stage.calm)
    })().catch(() => on && setBad(true))
    return () => { on = false }
  }, [to, eph, t0, span, range, stage])
  const best = rows.length ? rows.reduce((a, r) => (r.total < a.total ? r : a)) : null, now = useMemo(() => (go === null ? null : trip(eph, 'earth', to, go, days)), [go, days, to, eph]), far = Math.max(1, A[to]!), k = 2.6 / far
  const live = useRef({ x, play }); live.current = { x, play }
  const put = useRef<((x: number) => void) | null>(null)
  useEffect(() => { put.current?.(x); stage.dirty = true }, [x, stage])
  useEffect(() => stage.view({ pos: [0, -5.4, 4.4], min: 0.7, max: 20 }), [stage, to])
  useScene(stage, () => {
    put.current = null; stage.lamp(); stage.cine.glow(0.5, 0.5); stage.ball('sun', far > 3 ? 0.07 : 0.12); stage.galaxy(0.5)
    const at = (b: Body, jd: number): P3 => toEcliptic(eph.state(b, jd, new Float64Array(6))).map((v) => (v / AU) * k) as P3, start = go ?? t0
    const orbit = (b: Body, c: string) => { const T = 365.25 * A[b]! ** 1.5, p: number[] = [], span = Math.min(T, 25000); for (let i = 0; i <= 200; i++) p.push(...at(b, start + (i / 200) * span)); stage.line(p, c, { width: 1.4, opacity: 0.45 }) }
    orbit(to, BODIES[to].color); orbit('earth', BODIES.earth.color)
    const dest = stage.ball(to, 0.075, at(to, start)), earth = stage.ball('earth', far > 3 ? 0.05 : 0.07, at('earth', start)), le = { at: at('earth', start) as ArrayLike<number>, text: 'Earth', strong: true }, ld = { at: at(to, start) as ArrayLike<number>, text: BODIES[to].name, strong: true }; stage.labels.push(le, ld)
    if (!now) return
    const n = 160, path: P3[] = []; for (let i = 0; i <= n; i++) path.push(toEcliptic(coastOrbit(now.r1, now.v1, (i / n) * now.days * 86400).r).map((v: number) => (v / AU) * k) as P3)
    stage.line(path.flat(), '#ffffff', { width: 1.6, opacity: 0.3 }); stage.marker(path[n], '#ffd18a', 16, 'thin'); stage.marker(path[0], '#8fd3ff', 16, 'thin')
    const trail = stage.line(path.flat(), '#ffc27a', { width: 3.4 }), ship = stage.marker(path[0], '#ffffff', 11), tag = { at: path[0] as ArrayLike<number>, text: 'Your ship', dy: -14 }; stage.labels.push(tag)
    put.current = (v) => {
      const f = v * n, i = Math.min(n - 1, Math.floor(f)), p = path[i].map((q, j) => q + (path[i + 1][j] - q) * (f - i)) as P3, jd = start + v * days, e = at('earth', jd), d = at(to, jd)
      ;(trail.geometry as unknown as { instanceCount: number }).instanceCount = Math.ceil(f); stage.move(ship, p); tag.at = p; earth.position.set(...e); dest.position.set(...d); le.at = e; ld.at = d
    }
    put.current(live.current.x)
    stage.tick = (dt) => { if (!live.current.play) return; const v = Math.min(1, live.current.x + dt / 11); setX(v); live.current.x = v; if (v >= 1) setPlay(false); return true }
  }, [to, now, go === null])
  const ex = ROCKET.find((r) => r[0] === rocket)!, lo = Math.floor(Math.min(...rows.map((r) => r.total), 4)), hi = Math.min(40, Math.max(12, ...rows.map((r) => r.total))), late = go === null ? 0 : (() => { const jd = go + days, a = eph.state('earth', jd, new Float64Array(6)), b = eph.state(to, jd, new Float64Array(6)); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 299792.458 / 60 })()
  const y = (jd: number) => new Date((jd - 2440587.5) * 864e5).getUTCFullYear(), ticks: [number, string][] = []; for (let q = y(t0) + 1; q <= y(t0 + span); q++) ticks.push([(Date.UTC(q, 0, 1) / 864e5) + 2440587.5, String(q)])
  return (
    <>
      <p className="quiet">Planets move, so you aim at where one will be. Pick a destination and find the days when the trip is cheapest.</p>
      <Pick legend="Fly from Earth to" value={to} options={TO.map((b) => [b, BODIES[b].name])} onChange={setTo} />
      {bad && <p className="bad" role="alert">The planet positions couldn’t be downloaded. Check your connection, then choose a destination again.</p>}
      {!done && !bad && <p className="quiet" role="status">Trying every launch day…</p>}
      {now && go !== null && (
        <>
          <div><p className="big">Leave {formatDate(go, 'short')}</p><p>Arrive {formatDate(go + days, 'short')}, after {len(days)}.</p></div>
          <Slider label="Along the way" value={x} min={0} max={1} step={0.002} text={`day ${num(x * days)}`} onChange={(v) => { setPlay(false); setX(v) }} />
          <div className="row"><button className="btn primary" onClick={() => { if (x >= 1) setX(0); setPlay(!play) }}>{play ? 'Pause' : 'Fly'}</button>{best && best.go !== go && <button className="btn" onClick={() => { setGo(best.go); setDays(best.days); setX(0) }}>Back to the best day</button>}</div>
        </>
      )}
      {rows.length > 3 && <Plot title="Speed change needed, by launch day (km/s)" label={`Cheapest launch: ${best ? formatDate(best.go) : ''}, ${num(best?.total ?? 0, 1)} kilometres a second.`} series={[{ pts: rows.map((r) => [r.go, r.total]), color: TRUE, fill: true }]} x={[t0, t0 + span]} y={[lo - 1, hi]} xt={ticks} yt={[[lo, String(lo)], [Math.round((lo + hi) / 2), String(Math.round((lo + hi) / 2))], [Math.floor(hi), String(Math.floor(hi))]]} now={go ?? undefined} read={(v) => { const r = rows.reduce((a, b) => (Math.abs(b.go - v) < Math.abs(a.go - v) ? b : a)); return `${formatDate(r.go, 'short')}: ${num(r.total, 1)} km/s, ${len(r.days)}` }} note="The dips are launch windows. Click the chart to pick a day." pick={(v) => { const r = rows.reduce((a, b) => (Math.abs(b.go - v) < Math.abs(a.go - v) ? b : a)); setGo(r.go); setDays(r.days); setX(0) }} />}
      {go !== null && <Slider label="Flight time" value={days} min={Math.round(range[0])} max={Math.round(range[1])} step={1} text={len(days)} onChange={(v) => { setDays(v); setPlay(false) }} />}
      {now ? <>
        <Pick legend="Engine" value={rocket} options={ROCKET.map((r) => [r[0], r[2]])} onChange={setRocket} />
        <Facts rows={[['Leaving low Earth orbit', `${num(now.out, 1)} km/s`], ['Slowing into orbit there', `${num(now.back, 1)} km/s`], ['Share of the ship that is fuel', `${num(100 * fuelShare(now.total, ex[1]), fuelShare(now.total, ex[1]) > 0.97 ? 1 : 0)}%`], ['A message home on arrival takes', late > 90 ? `${num(late / 60, 1)} hours` : `${num(late)} minutes`]]} />
        <div className="meter" role="img" aria-label={`${num(100 * fuelShare(now.total, ex[1]))}% fuel`}><i style={{ width: `${100 * fuelShare(now.total, ex[1])}%`, background: TRUE }} /></div>
      </> : go !== null && <p className="bad small">No direct path takes exactly that long. Move the flight time a little.</p>}
      <p className="quiet small"><b>How it works:</b> real planet positions, and the one coasting orbit that links them in the time chosen. It counts a direct flight only. Real missions to Mercury and the outer planets swing past other planets to save fuel, and ion engines push for months, which takes more speed change than shown. Sizes of ship and planets are not to scale.</p>
    </>
  )
}




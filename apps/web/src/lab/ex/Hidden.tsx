import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { H, openCase, tryPlanet, type Mystery } from '../../engine/hidden'
import { AU, DEG, lonLat, mod360, toEcliptic, wrap180 } from '../../engine/sky'
import { calendarToJd, yearOf } from '../../engine/time'
import { runtime } from '../../runtime'
import { Facts, Key, num, PATTERN, Pick, PLAIN, Slider, TRUE, useScene, YOU } from '../parts'
import type { Stage } from '../stage'

const S = 0.05 // scene units per AU
const CASES: [number, string][] = [[1920, '1920 to 2020'], [2030, '2030 to 2130'], [2300, '2300 to 2400'], [3000, '3000 to 3100']]
interface Best { lon: number; a: number; mass: number; unexplained: number }

export default function Hidden({ stage }: { stage: Stage }) {
  const [year, setYear] = useState(1920), [m, setM] = useState<Mystery | null>(null)
  const [lon, setLon] = useState(60), [a, setA] = useState(36), [run, setRun] = useState<number | null>(null), [best, setBest] = useState<Best | null>(null), [shown, setShown] = useState(false)
  const [truth, setTruth] = useState({ lon: 0, r: 0, worst: 0 })
  const g = useRef<{ put: (lon: number, a: number) => void; dot: (lon: number, a: number, fit: number) => void } | null>(null), job = useRef(0)
  useEffect(() => stage.view({ pos: [0, -3.4, 4.6], min: 1.5, max: 14 }), [stage])
  useEffect(() => () => { job.current++ }, [])
  const error = useScene(stage, async (alive) => {
    job.current++
    setM(null); setBest(null); setShown(false); setRun(null)
    const { eph } = runtime, jd = calendarToJd(year, 1, 1)
    await eph.ensure(jd - 1, jd + 36600, ['p'])
    if (!alive()) return
    const c = openCase(eph, jd, 100), mid = (c.jd0 + c.jd1) / 2, st = new Float64Array(6)
    const n = toEcliptic(eph.state('neptune', mid, st)).map((x) => x / AU)
    let worst = 0
    for (let i = 0; i <= c.n; i++) worst = Math.max(worst, Math.hypot(c.leftover[3 * i], c.leftover[3 * i + 1], c.leftover[3 * i + 2]))
    setTruth({ lon: lonLat(n)[0], r: Math.hypot(...n), worst: worst * AU })
    stage.ball('sun', 0.05); stage.lamp()
    for (const b of ['jupiter', 'saturn'] as const) {
      const p = toEcliptic(eph.state(b, mid, st)).map((x) => (x / AU) * S), r = Math.hypot(...p)
      stage.circle(r, PLAIN, { opacity: 0.25 }); stage.ball(b, b === 'jupiter' ? 0.035 : 0.03, p); stage.labels.push({ at: p, text: b === 'jupiter' ? 'Jupiter' : 'Saturn' })
    }
    const path: number[] = [], k = 0.55 / worst
    for (let i = 0; i <= c.n; i += 4) path.push(c.u[6 * i] * S, c.u[6 * i + 1] * S, c.u[6 * i + 2] * S)
    stage.line(path, '#9ee0e2', { width: 2 })
    const hair = Math.max(1, Math.round(c.n / 70))
    for (let i = 0; i <= c.n; i += hair) {
      const p = [0, 1, 2].map((q) => c.u[6 * i + q] * S), e = p.map((v, q) => v + c.leftover[3 * i + q] * k)
      stage.line([...p, ...e], '#ffd9a0', { width: 2 })
      stage.tips.push({ at: e, text: `${yearOf(c.jd0 + i * H)}: ${num(Math.hypot(...[0, 1, 2].map((q) => c.leftover[3 * i + q])) * AU)} km\nleft unexplained` })
    }
    const u = [0, 1, 2].map((q) => c.u[3 * c.n + q] * S)
    stage.ball('uranus', 0.04, u); stage.labels.push({ at: u, text: 'Uranus', strong: true })
    stage.circle(24 * S, PLAIN, { opacity: 0.3 }); stage.circle(42 * S, PLAIN, { opacity: 0.3 })
    const ring = stage.circle(1, YOU, { opacity: 0.5 }), me = stage.marker([0, 0, 0], YOU, 20), tag = { at: [0, 0, 0] as ArrayLike<number>, text: 'Your planet', strong: true }
    stage.labels.push(tag)
    const put = (l: number, r: number) => { const p = [r * S * Math.cos(l / DEG), r * S * Math.sin(l / DEG), 0]; stage.move(me, p); ring.scale.setScalar(r * S); tag.at = p; stage.dirty = true }
    const cool = new THREE.Color('#26357c'), bright = new THREE.Color('#d9e3ff')
    g.current = { put, dot: (l, r, fit) => { const q = new THREE.Color().lerpColors(cool, bright, (1 - fit) ** 1.5); stage.dots(Float32Array.from([r * S * Math.cos(l / DEG), r * S * Math.sin(l / DEG), -0.01]), `#${q.getHexString()}`, 9) } }
    stage.onPlane = (p, phase) => {
      const r = Math.hypot(p.x, p.y) / S
      if (phase === 'down' && (r < 22.5 || r > 44)) return false
      setLon(Math.round(mod360(Math.atan2(p.y, p.x) * DEG))); setA(Math.min(42, Math.max(24, Math.round(r))))
      return true
    }
    setM(c)
  }, [year])
  useEffect(() => { if (m) g.current?.put(lon, a) }, [m, lon, a])
  const fit = m ? tryPlanet(m, lon, a) : null
  const search = async () => {
    if (!m) return
    const me = ++job.current
    let top: Best = { lon: 0, a: 0, mass: 0, unexplained: 1 }
    setBest(null); setRun(0)
    const go = async (lons: number[], as: number[], from: number, share: number, draw: boolean) => {
      let done = 0
      for (const l of lons) {
        for (const r of as) { const f = tryPlanet(m, l, r); if (draw) g.current?.dot(l, r, f.unexplained); if (f.unexplained < top.unexplained) top = { lon: mod360(l), a: r, ...f } }
        setRun(from + (share * ++done) / lons.length)
        await new Promise((ok) => setTimeout(ok, 0))
        if (me !== job.current) return false
      }
      return true
    }
    const seq = (lo: number, hi: number, st: number) => Array.from({ length: Math.round((hi - lo) / st) + 1 }, (_, i) => lo + i * st)
    if (!(await go(seq(0, 350, 10), seq(24, 42, 3), 0, 0.8, true))) return
    if (!(await go(seq(top.lon - 8, top.lon + 8, 2), seq(Math.max(22, top.a - 3), top.a + 3, 1), 0.8, 0.2, false))) return
    setRun(null); setBest(top); setLon(Math.round(top.lon)); setA(Math.min(42, Math.max(24, top.a)))
  }
  const reveal = () => {
    if (!m) return
    setShown(true)
    const p = [truth.r * S * Math.cos(truth.lon / DEG), truth.r * S * Math.sin(truth.lon / DEG), 0]
    stage.ball('neptune', 0.05, p); stage.marker(p, TRUE, 26, true); stage.labels.push({ at: p, text: 'Neptune', strong: true, dy: -14 })
  }
  const err = Math.abs(wrap180(lon - truth.lon))
  return (
    <>
      <p className="quiet">In 1846 Neptune was found because Uranus kept drifting off its predicted path. Here Neptune is hidden. Use Uranus to find it.</p>
      <Pick legend="Watch Uranus from" value={year} options={CASES} onChange={setYear} />
      {error ? <p className="bad">{error}</p> : !m || !fit ? <p className="quiet" role="status">Tracing Uranus for 100 years…</p> : (
        <>
          <p>The Sun, Jupiter and Saturn can’t fully explain its path. The pale hairs show what is left over, up to {num(truth.worst, 0)} km, drawn hugely enlarged.</p>
          <h3>Place a planet</h3>
          <Slider label="Direction" value={lon} min={0} max={359} text={`${lon}°`} onChange={setLon} />
          <Slider label="Distance from the Sun" value={a} min={24} max={42} text={`${a} AU`} onChange={setA} />
          <div><p className="big">Explains {num(100 * (1 - fit.unexplained))}% of the drift</p><div className="meter" role="presentation"><i style={{ width: `${100 * (1 - fit.unexplained)}%` }} /></div></div>
          <Facts rows={[['Mass it would need', fit.mass > 0 ? `${num(fit.mass, 2)} × Neptune` : 'Impossible: it would have to push']]} />
          <div className="row">
            <button className="btn" disabled={run !== null} onClick={() => void search()}>Search every spot</button>
            <button className="btn primary" disabled={shown} onClick={reveal}>Reveal Neptune</button>
          </div>
          {run !== null && <p className="quiet" role="status">Trying positions: {Math.round(run * 100)}%</p>}
          {best && <p role="status">Best spot: {num(best.lon)}° at {best.a} AU, which explains {num(100 * (1 - best.unexplained))}% of the drift. Brighter dots explain more.</p>}
          {shown && (
            <div className="card" role="status">
              <p className="big">Your planet is {num(err)}° from Neptune’s direction</p>
              <Key items={[[YOU, 'Your planet'], [TRUE, 'Neptune', true], [PATTERN, 'Spots tried']].slice(0, best ? 3 : 2) as [string, string, boolean?][]} />
              <Facts rows={[['Neptune’s direction', `${num(truth.lon)}°`], ['Its distance then', `${num(truth.r, 1)} AU`]]} />
            </div>
          )}
          <p className="quiet small">Uranus gives away the direction well, but not the distance: a heavier planet farther out pulls in almost the same way. The path comes from JPL’s model, which does include Neptune. The search here is never told that. Directions are for the middle of the 100 years.</p>
        </>
      )}
    </>
  )
}

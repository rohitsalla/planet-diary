import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { before, catchRadius, kick, megatons, miss, plane, rock, swarm } from '../../engine/deflect'
import { AU, norm, toEcliptic, type Vec } from '../../engine/sky'
import { calendarToJd, nowJd, yearOf } from '../../engine/time'
import { coastOrbit } from '../../engine/voyage'
import { runtime } from '../../runtime'
import { rockMesh } from '../paint'
import { Facts, Key, num, Pick, Slider, useLoad, useScene, YOU } from '../parts'
import type { P3, Stage } from '../stage'

const HIT = '#ff7a59', SAFE = YOU, impact = calendarToJd(yearOf(nowJd()) + 24, 4, 13, 21, 46), ready = async () => { await runtime.eph.ensure(impact - 1, impact + 1); return true }
const NAMES: [number, string][] = [[50, 'a city block. Tunguska flattened 2,000 km² of forest'], [140, 'a stadium. Enough to destroy a region'], [500, 'larger than most skyscrapers. It would wreck a country'], [1000, 'a mountain. The dust would affect the whole world']]
export default function Deflect({ stage }: { stage: Stage }) {
  const ok = useLoad(ready), [size, setSize] = useState(160), [years, setYears] = useState(10), [ships, setShips] = useState(1), [nights, setNights] = useState(60), [view, setView] = useState<'aim' | 'orbit'>('aim')
  const k = useMemo(() => { if (ok !== true) return null; const e = runtime.eph.state('earth', impact, new Float64Array(6)); return rock(toEcliptic(e), toEcliptic([e[3] / 86400, e[4] / 86400, e[5] / 86400])) }, [ok])
  const dv = kick(size, 1000, 8, ships) // m/s
  const r = useMemo(() => {
    if (!k) return null
    const s = before(k, years), u = s.v.map((x) => x / norm(s.v)) as Vec, push = u.map((x) => -x * dv) as Vec, R = catchRadius(k.vinf)
    let need = 0.0001; while (need < 50 && miss(k, years, u.map((x) => -x * need)).b < R * 1.02) need *= 1.03
    return { push, R, need, b: miss(k, years, push).b, was: swarm(k, years, [0, 0, 0], nights, 700), now: swarm(k, years, push, nights, 700), s }
  }, [k, years, dv, nights])
  const chance = r ? r.now.filter((q) => q.hit).length / r.now.length : 0, before0 = r ? r.was.filter((q) => q.hit).length / r.was.length : 0
  useEffect(() => stage.view(view === 'aim' ? { pos: [1.5, -9.5, 3.4], min: 1.6, max: 60 } : { pos: [0.8, -7.6, 6], target: [0.6, 0, 0], min: 0.6, max: 20 }), [stage, view])
  useScene(stage, () => {
    if (!k || !r) return
    stage.galaxy(0.5); stage.cine.glow(0.2, 0.5)
    if (view === 'orbit') {
      stage.lamp(); stage.ball('sun', 0.1); const S = 1.9 / AU, line = (r0: Vec, v0: Vec, c: string, w: number, o: number) => { const a = 1 / (2 / norm(r0) - norm(v0) ** 2 / 132712440042), T = 2 * Math.PI * Math.sqrt(a ** 3 / 132712440042), p: number[] = []; for (let i = 0; i <= 240; i++) p.push(...coastOrbit(r0, v0, (i / 240) * T).r.map((x) => x * S)); stage.line(p, c, { width: w, opacity: o }) }
      line(k.r, k.earthV, '#69c4ff', 1.6, 0.7); line(k.r, k.v, HIT, 2.2, 0.9)
      const e = k.r.map((x) => x * S) as P3, q = r.s.r.map((x) => x * S) as P3; stage.ball('earth', 0.055, e); stage.marker(q, '#ffffff', 14, 'thin'); stage.labels.push({ at: e, text: 'Where they would meet', strong: true }, { at: q, text: `Push it here, ${num(years)} years before` })
      const rk = stage.add(rockMesh(stage, 5)); rk.scale.setScalar(0.035); let t = 0; const T = 2 * Math.PI * Math.sqrt((1 / (2 / norm(k.r) - norm(k.v) ** 2 / 132712440042)) ** 3 / 132712440042)
      const put = () => { const p = coastOrbit(k.r, k.v, ((t % 1) - 1) * T).r.map((x) => x * S); rk.position.set(p[0], p[1], p[2]); rk.rotation.z = t * 40 }; put(); stage.tick = (dt) => { t += dt / 14; put(); return !stage.calm }
      return
    }
    // Looking at Earth along the incoming path: every dot is one path that fits the observations.
    const [e1, e2, u] = plane(k), s = 1 / 6378, at = (x: number, y: number): P3 => [x * s, 0, y * s]
    const sun = k.r.map((x) => -x / norm(k.r)), d = [e1, u, e2].map((a) => a[0] * sun[0] + a[1] * sun[1] + a[2] * sun[2]); stage.lamp([d[0] * 400, -Math.abs(d[1]) * 400 - 60, d[2] * 400])
    stage.ball('earth', 1, [0, 0, 0], true)
    const ring: number[] = []; for (let i = 0; i <= 160; i++) { const a = (i / 80) * Math.PI; ring.push(Math.cos(a) * r.R * s, 0, Math.sin(a) * r.R * s) } stage.line(ring, '#ffffff', { width: 1.6, opacity: 0.6 })
    stage.labels.push({ at: [r.R * s * 0.71, 0, r.R * s * 0.71], text: 'Inside this ring, it hits' })
    const col = (c: string) => { const q = new THREE.Color(c); return [q.r, q.g, q.b] }, a = col(HIT), b = col(SAFE), g = col('#5d6ba6'), cap = 60, cl = (p: { x: number; y: number }) => { const n = Math.hypot(p.x, p.y) * s; return n > cap ? cap / n : 1 }
    stage.dots(Float32Array.from(r.was.flatMap((p) => at(p.x * cl(p), p.y * cl(p)))), '#5d6ba6', 4, Float32Array.from(r.was.flatMap(() => g)))
    stage.dots(Float32Array.from(r.now.flatMap((p) => at(p.x * cl(p), p.y * cl(p)))), '#fff', 6, Float32Array.from(r.now.flatMap((p) => (p.hit ? a : b).map((v) => v * 0.45))))
    const off = miss(k, years, r.push).off, m = [off[0] * e1[0] + off[1] * e1[1] + off[2] * e1[2], off[0] * e2[0] + off[1] * e2[1] + off[2] * e2[2]], c = cl({ x: m[0], y: m[1] }), end = at(m[0] * c, m[1] * c)
    if (Math.hypot(...end) > 0.05) stage.line([0, 0, 0, ...end], '#ffd18a', { width: 2 })
    // The rock itself comes in along the pushed path, again and again.
    const rk = stage.add(rockMesh(stage, 5)); rk.scale.setScalar(0.16); let t = 0
    stage.tick = (dt) => { t = (t + dt / 7) % 1; const y = -13 + t * 24, q = Math.hypot(end[0], end[2]), bend = Math.max(0, 1 - 0.5 * Math.exp(-((y - 1) ** 2) / 14) * Math.min(1, r.R * s / Math.max(q, 0.4) - 0.2)); rk.position.set(end[0] * bend, y, end[2] * bend); rk.rotation.set(t * 9, t * 5, 0); rk.visible = !(rk.position.length() < 0.98); return !stage.calm }
    rk.position.set(end[0], -6, end[2])
  }, [k, r, view])
  const like = NAMES.filter((n) => size >= n[0]).at(-1)?.[1] ?? 'a house. Most of it would burn up'
  return (
    <>
      <p className="quiet">An asteroid is on course to hit Earth. Push it early enough and a nudge slower than a snail is enough.</p>
      <p className="bad small">This asteroid is invented. No known asteroid is expected to hit Earth in the next hundred years.</p>
      <Pick legend="View" value={view} options={[['aim', 'Arrival at Earth'], ['orbit', 'Its orbit']]} onChange={setView} />
      {ok === 'failed' && <p className="bad" role="alert">Earth’s position couldn’t be downloaded. Check your connection, then open this again.</p>}
      {r && <div aria-live="polite"><p className="big">{chance === 0 ? 'Earth is safe' : chance > 0.99 ? 'It hits' : `${num(chance * 100, chance < 0.1 ? 1 : 0)}% chance it hits`}</p><p>{chance === 0 ? `It passes about ${num(r.b / 1000)} thousand km from Earth’s centre.` : dv >= r.need ? 'The push is strong enough, but its path isn’t known well enough to be sure. Track it for longer.' : `The push is ${num(dv * 1000, dv < 0.001 ? 3 : 1)} mm/s. It needs about ${num(r.need * 1000, r.need < 0.01 ? 1 : 0)} mm/s.`}</p></div>}
      <Slider label="Warning time" value={years} min={0.5} max={20} step={0.5} text={`${num(years, years % 1 ? 1 : 0)} years`} onChange={setYears} />
      <Slider label="Asteroid’s width" value={size} min={30} max={1000} step={10} text={`${num(size)} m`} onChange={setSize} />
      <Slider label="Spacecraft sent to ram it" value={ships} min={0} max={20} text={num(ships)} onChange={setShips} />
      <Slider label="Nights spent tracking it" value={nights} min={10} max={400} step={5} text={num(nights)} onChange={setNights} />
      {view === 'aim' && <Key items={[[SAFE, 'Possible path that misses'], [HIT, 'Possible path that hits'], ['#5d6ba6', 'Without your push']]} />}
      {k && <Facts rows={[['Chance without a push', `${num(before0 * 100, 1)}%`], ['It would arrive at', `${num(Math.sqrt(k.vinf ** 2 + 11.18 ** 2), 1)} km/s`], ['Energy', `${num(megatons(size, k.vinf))} megatons`], ['About the size of', like]]} />}
      <div className="row"><button className="btn" onClick={() => { setYears(10); setShips(1); setSize(160); setNights(200) }}>Early warning</button><button className="btn" onClick={() => { setYears(1); setShips(1); setSize(300); setNights(200) }}>Too late</button></div>
      <p className="quiet small"><b>Simulation:</b> the real pull of the Sun, a path invented to meet Earth, and spacecraft of one tonne hitting at 8 km/s. Each push is multiplied by 3.6, as measured when NASA’s DART hit Dimorphos in 2022. Real rocks may differ widely. Dots far away are drawn at the edge.</p>
    </>
  )
}

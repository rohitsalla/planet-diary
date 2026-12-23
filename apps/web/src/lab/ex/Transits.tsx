import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { feed, type World } from '../../engine/feeds'
import { azAlt, clockIn, horizonFrame, seenFrom, toHorizon, type Place } from '../../engine/local'
import { fromRaDec } from '../../engine/sky'
import { nowJd } from '../../engine/time'
import { compass } from '../../engine/tonight'
import { hours, light, limb, next, path } from '../../engine/transit'
import { runtime } from '../../runtime'
import { corona, sunSurface } from '../../view/cinema'
import { CitySearch, Facts, fold, Loading, num, Pick, TRUE, useLoad, useScene } from '../parts'
import { setPlace, usePlace } from '../place'
import { Plot, Source, span } from '../plot'
import type { Stage } from '../stage'

const FAMOUS = ['HD 209458 b', 'HD 189733 b', '55 Cnc e', 'WASP-121 b', 'KELT-9 b', 'WASP-18 b', 'HD 219134 b', 'AU Mic b', 'TOI-178 g', 'WASP-69 b']
const load = () => feed('worlds', 720)
/** Star colour from temperature, as light rather than paint. */
function starHue(T: number): THREE.Color {
  const f = (l: number, t: number) => 1 / (Math.exp(14388 / (l * t)) - 1), c = [0.61, 0.55, 0.465].map((l) => f(l, T) / f(l, 5800)), m = Math.max(...c)
  return new THREE.Color().setRGB(...(c.map((v) => (v / m) ** 0.8) as [number, number, number]))
}
/** Transit times are quoted for the Solar System's centre; Earth can be up to 8 minutes nearer or farther. */
function atEarth(jd: number, u: ArrayLike<number>): number {
  const e = runtime.eph.state('earth', jd, new Float64Array(6))
  return jd - (e[0] * u[0] + e[1] * u[1] + e[2] * u[2]) / (299792.458 * 86400)
}
interface Soon { w: World; jd: number; sigma: number; alt: number; az: number }
/** Every transit in the next week whose middle is high in a dark sky here. */
function visible(worlds: World[], p: Place): Soon[] {
  const { eph } = runtime, t0 = nowJd(), n = 24 * 7 * 2, frames = Array.from({ length: n + 1 }, (_, i) => { const t = t0 + i / 48, f = horizonFrame(eph, t, p); return { f, dark: azAlt(seenFrom(eph, f, 'sun', t).v)[1] < -13 } }), out: Soon[] = []
  for (const w of worlds) {
    if (w.k ** 2 < 0.002 || w.mag > 12.8) continue
    const u = fromRaDec(w.ra, w.dec), a = next(w.t0, w.e0, w.period, w.eP, t0)
    if (a.sigma === null || a.sigma > 0.02) continue
    for (let t = a.jd; t < t0 + 7; t += w.period) { const q = frames[Math.round((t - t0) * 48)]; if (!q?.dark) continue; const [az, alt] = azAlt(toHorizon(q.f, u)); if (alt > 32) { out.push({ w, jd: atEarth(t, u), sigma: a.sigma, alt, az }); break } }
  }
  return out.sort((a, b) => a.jd - b.jd)
}
export default function Transits({ stage }: { stage: Stage }) {
  const d = useLoad(load)
  return (
    <>
      <p className="quiet">When a planet crosses its star, the star dims a little. That is how most known worlds were found.</p>
      {d && d !== 'failed' ? <Watch stage={stage} worlds={d.value} at={d.at} /> : <Loading of={d} />}
    </>
  )
}
function Watch({ stage, worlds, at }: { stage: Stage; worlds: World[]; at: number }) {
  const place = usePlace(), [ready, setReady] = useState(false), [cq, setCq] = useState<string | null>(null), [mode, setMode] = useState<'here' | 'famous' | 'find'>('famous'), [q, setQ] = useState('')
  const [name, setName] = useState(FAMOUS.find((n) => worlds.some((w) => w.name === n)) ?? worlds[0].name), w = worlds.find((x) => x.name === name)!
  const [ph, setPh] = useState(0), cur = useRef(0), told = useRef(0)
  useEffect(() => { let on = true; const t = nowJd(); runtime.eph.ensure(t - 1, t + 8).then(() => on && setReady(true), () => {}); return () => { on = false } }, [])
  const here = useMemo(() => (ready && place ? visible(worlds, place) : []), [ready, place, worlds])
  const dur = hours(w.period, w.k, w.a, w.b ?? 0), half = Math.min(0.24, (dur / 24 / w.period) * 0.95), L = useMemo(() => limb(w.teff), [w])
  const curve = useMemo(() => Array.from({ length: 121 }, (_, i): [number, number] => { const p = -half + (2 * half * i) / 120, s = path(p, w.a, w.b ?? 0); return [p * w.period * 24, light(Math.hypot(s.x, s.y), w.k, ...L)] }), [w, half, L])
  useEffect(() => stage.view({ pos: [0, -17, 0], min: 3, max: 60, fov: 13 }), [stage])
  useScene(stage, () => {
    cur.current = -half
    const hue = starHue(w.teff), m = sunSurface(stage.light)
    m.uniforms.heat.value = new THREE.Color(hue.r / 1, hue.g / 0.86, hue.b / 0.62); const big = Math.max(m.uniforms.heat.value.r, m.uniforms.heat.value.g, m.uniforms.heat.value.b); m.uniforms.heat.value.multiplyScalar(1.15 / big)
    const star = stage.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 80).rotateX(Math.PI / 2), m)); star.add(corona(stage.light, 4.2, hue))
    stage.lamp()
    const far = 1.3 + w.k
    const o = stage.ball(w.radius > 8 ? 'jupiter' : w.radius > 2.5 ? 'neptune' : 'mercury', w.k)
    const tag = { at: [0, 0, 0] as ArrayLike<number>, text: w.name, strong: true }; stage.labels.push(tag)
    const spot = (p: number) => { const s = path(p, w.a, w.b ?? 0); return [s.x, -far, s.y] }
    const line: number[] = []; for (let i = 0; i <= 60; i++) line.push(...spot(-half * 1.4 + (2.8 * half * i) / 60)); stage.line(line, '#ffcf90', { width: 1.4, opacity: 0.5 })
    stage.tick = (dt) => {
      if (!stage.calm) cur.current += (dt / 11) * 2 * half
      if (cur.current > half) cur.current = -half
      const p = spot(cur.current); o.position.set(p[0], p[1], p[2]); tag.at = [p[0], p[1], p[2] + w.k + 0.05]; o.rotation.z += dt * 0.3
      told.current += dt; if (told.current > 0.1) { told.current = 0; setPh(cur.current) }
      return true
    }
  }, [w])
  const u = useMemo(() => fromRaDec(w.ra, w.dec), [w]), nx = next(w.t0, w.e0, w.period, w.eP, nowJd()), jd = ready ? atEarth(nx.jd, u) : nx.jd, depth = 1 - Math.min(...curve.map((c) => c[1])), H = half * w.period * 24, lo = 1 - depth * 1.2
  const zone = place?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, when = (t: number) => clockIn(zone, t, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const found = useMemo(() => { const k = fold(q.trim()); return k.length < 2 ? [] : worlds.filter((x) => fold(x.name).includes(k)).slice(0, 12) }, [q, worlds])
  const row = (x: World, note: string) => <button key={x.name} aria-pressed={x === w} onClick={() => setName(x.name)}><b>{x.name}</b><small>{note}</small></button>
  const kind = (x: World) => (x.radius > 8 ? 'giant' : x.radius > 3 ? 'like Neptune' : x.radius > 1.6 ? 'super-Earth' : 'rocky size')
  return (
    <>
      <Pick legend="Choose a world" value={mode} options={[['famous', 'Well known'], ['here', 'Visible from my city'], ['find', 'Search']]} onChange={setMode} />
      {mode === 'famous' && <div className="picks">{FAMOUS.map((n) => worlds.find((x) => x.name === n)).filter((x): x is World => !!x).map((x) => row(x, kind(x)))}</div>}
      {mode === 'here' && (
        <>
          <CitySearch label="Where you are" q={cq ?? place?.name ?? ''} setQ={setCq} choose={(c) => { setPlace(c); setCq(null) }} />
          {!ready ? <p className="quiet" role="status">Working out the next 7 nights…</p> : here.length ? <div className="picks">{here.slice(0, 40).map((s) => row(s.w, `${when(s.jd)}, ${num(100 * s.w.k ** 2, 1)}%`))}</div> : <p>None in the next 7 nights.</p>}
          <p className="quiet small">Dark sky, more than 32° up in the middle of the transit, and a dip of at least 0.2%. You need a telescope with a camera.</p>
        </>
      )}
      {mode === 'find' && <><div className="field"><label htmlFor="world">Planet name</label><input id="world" value={q} placeholder="WASP, HD, TOI, Kepler…" autoComplete="off" onChange={(e) => setQ(e.target.value)} /></div>{q.trim().length > 1 && (found.length ? <div className="picks">{found.map((x) => row(x, kind(x)))}</div> : <p>No match among {num(worlds.length)} bright transiting planets.</p>)}</>}
      <p className="big">{w.name} blocks {num(100 * depth, depth < 0.001 ? 3 : 2)}% of its star</p>
      <Plot title="Light from the star" label={`Starlight dips by ${num(100 * depth, 2)}% for ${num(dur, 1)} hours`} series={[{ pts: curve, color: TRUE, width: 2.4 }]} x={[-H, H]} y={[lo, 1 + depth * 0.12]} xt={[[-H, `−${num(H, 1)} h`], [0, 'middle'], [H, `+${num(H, 1)} h`]]} yt={[[1, '100%'], [1 - depth, `${num(100 * (1 - depth), depth < 0.001 ? 3 : 2)}%`]]} now={ph * w.period * 24}
        read={(x) => { const c = curve.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)); return `${num(Math.abs(c[0]), 1)} hours ${c[0] < 0 ? 'before' : 'after'} the middle: ${num(100 * c[1], 3)}%` }} note="The white line follows the planet on screen." />
      <Facts rows={[
        ['Next crossing, your clock', nx.sigma !== null && nx.sigma > w.period / 4 ? 'Too uncertain to say' : when(jd)],
        ['That could be off by', nx.sigma === null ? 'Not published' : nx.sigma > w.period / 4 ? 'More than a quarter of its orbit' : `about ${span(Math.max(1, Math.round(nx.sigma * 1440)))}`.replace('1 minutes', '1 minute')],
        ['It lasts', `${num(w.hours ?? dur, 1)} hours`], ['Its year', w.period < 3 ? `${num(w.period * 24, 1)} hours` : `${num(w.period, 1)} days`],
        ['Size', `${num(w.radius, 1)} × Earth`], ...(w.heat ? [['Temperature, roughly', `${num(w.heat - 273)} °C`]] as [string, string][] : []), ...(w.pc ? [['Distance', `${num(w.pc * 3.26156)} light-years`]] as [string, string][] : []), ['Discovered', String(w.year)],
        ...(ready && place ? [['From your city then', (() => { const f = horizonFrame(runtime.eph, runtime.eph.ready(jd) ? jd : nowJd(), place), [az, alt] = azAlt(toHorizon(f, u)); return !runtime.eph.ready(jd) ? 'Beyond this week' : alt < 0 ? 'Below the horizon' : `${num(alt)}° up, ${compass(az)}, ${azAlt(seenFrom(runtime.eph, f, 'sun', jd).v)[1] < -12 ? 'dark' : 'not dark'}` })()]] as [string, string][] : []),
      ]} />
      <p className="quiet small"><b>Measured:</b> sizes, orbits and times come from published studies, and the planet and star are drawn to scale with each other. <b>Illustrative:</b> surfaces, and how far the planet floats in front of its star. No telescope has seen these surfaces. The curve assumes a circular orbit and simple edge darkening. The one-sigma timing error grows with every orbit since it was last measured.</p>
      <Source href="https://exoplanetarchive.ipac.caltech.edu/" name="NASA Exoplanet Archive" at={at} made="copied" />
    </>
  )
}

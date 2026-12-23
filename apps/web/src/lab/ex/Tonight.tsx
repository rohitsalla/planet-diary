import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Body } from '../../engine/ephemeris'
import { FEEDS, feed } from '../../engine/feeds'
import { calendarFrom, clockIn, horizonFrame, seenFrom, toHorizon, type Place } from '../../engine/local'
import { DEG, fromEcliptic } from '../../engine/sky'
import { formatDate, nowJd } from '../../engine/time'
import { compass, passes, plan, skyOf, type Pass, type Plan, type Sky, type Target } from '../../engine/tonight'
import { runtime } from '../../runtime'
import { BODIES } from '../../bodies'
import { deepSky } from '../data'
import { CitySearch, Facts, Loading, num, Pick, PLAIN, Slider, TRUE, useLoad, useScene } from '../parts'
import { setPlace, usePlace } from '../place'
import { Plot, Source } from '../plot'
import type { Stage } from '../stage'

const WANDER: Body[] = ['moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
const GEAR: [string, string][] = [['Just your eyes', 'Eyes'], ['Binoculars', 'Binoculars'], ['A telescope', 'Telescope']]
export default function Tonight({ stage }: { stage: Stage }) {
  const place = usePlace(), deep = useLoad(deepSky), [q, setQ] = useState<string | null>(null), [ahead, setAhead] = useState(0)
  return (
    <>
      <p className="quiet">The best things to look at from your city, and exactly when to look.</p>
      <CitySearch label="Where you are" q={q ?? place?.name ?? ''} setQ={setQ} choose={(c) => { setPlace(c); setQ(null) }} />
      <Slider label="Night" value={ahead} min={0} max={60} text={ahead === 0 ? 'Tonight' : ahead === 1 ? 'Tomorrow' : `In ${ahead} days`} onChange={setAhead} />
      {place && deep && deep !== 'failed' ? <Planner key={`${place.lat},${place.lon}`} stage={stage} place={place} deep={deep} ahead={ahead} /> : <Loading of={deep} />}
    </>
  )
}
function Planner({ stage, place, deep, ahead }: { stage: Stage; place: Place; deep: Target[]; ahead: number }) {
  const [sky, setSky] = useState<Sky | null>(null), [bad, setBad] = useState(false), [gear, setGear] = useState('Just your eyes'), [id, setId] = useState<string | null>(null), [jd, setJd] = useState(0), [iss, setIss] = useState<Pass[] | null | 'failed'>(null)
  useEffect(() => {
    let on = true
    const mid = calendarFrom(place.zone, nowJd() + ahead)
    runtime.eph.ensure(mid - 1.5, mid + 1.5).then(() => { if (on) { setSky(skyOf(runtime.eph, place, mid)); setId(null); setBad(false) } }, () => on && setBad(true))
    return () => { on = false }
  }, [place, ahead])
  useEffect(() => {
    let on = true
    ;(feed('stations', 180) as ReturnType<typeof FEEDS.stations>).then(async (d) => {
      const o = d.value.find((x) => /ISS/.test(x.OBJECT_NAME)), t = nowJd()
      await runtime.eph.ensure(t - 1, t + 7)
      if (on) setIss(o ? passes(runtime.eph, o, place, t, 5) : 'failed')
    }).catch(() => on && setIss('failed'))
    return () => { on = false }
  }, [place])
  const all = useMemo(() => {
    if (!sky) return []
    const t: Target[] = [...WANDER.map((b): Target => ({ id: b, name: b === 'moon' ? 'The Moon' : BODIES[b].name, kind: b === 'moon' ? 'Moon' : 'Planet', body: b, mag: 0 })), ...deep]
    return t.map((x) => plan(runtime.eph, sky, x)).filter((p): p is Plan => !!p).sort((a, b) => b.score - a.score)
  }, [sky, deep])
  const list = all.filter((p) => p.aid === gear || (gear !== 'Just your eyes' && p.t.body && p.aid === 'Just your eyes')).slice(0, 14), sel = all.find((p) => p.t.id === id) ?? list[0] ?? null
  useEffect(() => { if (sel) setJd(sel.best) }, [sel])
  useDome(stage, place, sky, sel, jd)
  if (bad) return <p className="bad">The planet data for that night couldn’t be downloaded. Check your connection and try again.</p>
  if (!sky) return <p className="quiet" role="status">Working out the night…</p>
  const c = (t: number) => clockIn(place.zone, t), n = sky.night, i0 = sky.times[0], i1 = sky.times.at(-1)!
  return (
    <>
      <Facts rows={[['Night of', formatDate(i0, 'short')], ['Sunset and sunrise', n.set && n.rise ? `${c(n.set)} to ${c(n.rise)}` : 'The Sun does not cross the horizon'], ['Properly dark', n.dark ? `${c(n.dark[0])} to ${c(n.dark[1])}${n.full ? '' : ' (never fully)'}` : 'Not tonight'], ['Moon', `${num(100 * sky.moonLit)}% lit${sky.moonAlt.some((h) => h > 0) ? '' : ', below the horizon'}`]]} />
      <Pick legend="Looking with" value={gear} options={GEAR} onChange={(g) => { setGear(g); setId(null) }} />
      {!list.length && <p>Nothing suitable climbs high enough in a dark sky on this night.</p>}
      <div className="picks">{list.map((p) => <button key={p.t.id} aria-pressed={p === sel} onClick={() => setId(p.t.id)}><b>{p.t.name}</b><small>{c(p.best)}, {compass(p.az)}</small></button>)}</div>
      {sel && (
        <>
          <p className="big">{sel.t.name}: look {compass(sel.az)} at {c(sel.best)}</p>
          <p>{fists(sel.alt)} You need {sel.aid === 'Just your eyes' ? 'only your eyes' : sel.aid.toLowerCase()}.{sel.t.id !== 'moon' && sky.moonLit > 0.5 && sel.moonGap < 40 && sel.mag > 1 ? ' The bright Moon is close by, which will wash it out.' : ''}</p>
          <Slider label="Time" value={jd} min={i0} max={i1} step={1 / 1440} text={c(jd)} onChange={setJd} />
          <Plot title="How high it climbs" label={`Height of ${sel.t.name} through the night, best ${num(sel.alt)}° at ${c(sel.best)}`} series={[{ pts: sel.curve.map((h, i) => [sky.times[i], h]), color: TRUE, name: sel.t.name, width: 2.4 }, ...(sel.t.id === 'moon' ? [] : [{ pts: sky.moonAlt.map((h, i) => [sky.times[i], h] as [number, number]), color: PLAIN, name: 'Moon', width: 1.4 }])]} x={[i0, i1]} y={[0, 90]} xt={[[i0, c(i0)], [(i0 + i1) / 2, c((i0 + i1) / 2)], [i1, c(i1)]]} yt={[[0, '0°'], [30, '30°'], [60, '60°'], [90, '90°']]} bands={n.dark ? [[n.dark[0], n.dark[1], 'rgba(91,140,255,.12)']] : []} now={jd}
            read={(x) => { const k = Math.round(((x - i0) / (i1 - i0)) * (sel.curve.length - 1)); return `${c(sky.times[k])}: ${num(sel.curve[k])}° up` }} note="The shaded part is properly dark." pick={setJd} />
          <Facts rows={[['Good from', `${c(sel.from)} to ${c(sel.to)}`], ['Kind', sel.t.kind], ['Brightness', `Magnitude ${num(sel.mag, 1)}`], ['Air in the way', `${num(sel.air, 1)} times straight up`]]} />
        </>
      )}
      <h3>Space Station overhead, next 5 days</h3>
      {iss === null ? <p className="quiet small" role="status">Working out its path…</p> : iss === 'failed' ? <p className="bad small">Its orbit couldn’t be downloaded.</p> : iss.length ? <Facts rows={iss.slice(0, 5).map((p) => { const a = p.path.find((x) => x.lit)!, z = p.path.filter((x) => x.lit).at(-1)!; return [<>{clockIn(place.zone, p.from, { weekday: 'long', hour: '2-digit', minute: '2-digit' })}<br /><small className="quiet">{compass(a.az)} to {compass(z.az)}</small></>, <>{num(p.alt)}° high<br /><small className="quiet">{num((p.to - p.from) * 1440)} minutes</small></>] })} /> : <p>No good passes. They come in runs, so check again next week.</p>}
      <p className="quiet small">Times are for {place.name}, on its own clock. Clouds, hills and city light are not included, and nothing here checks the weather. Station passes shift by a minute or so when it adjusts its orbit.</p>
      <Source href="https://github.com/mattiaverga/OpenNGC" name="OpenNGC (CC BY-SA 4.0)" />
    </>
  )
}
const fists = (alt: number) => (alt > 80 ? 'It is almost straight overhead.' : `It is ${num(alt)}° up, about ${Math.max(1, Math.round(alt / 10))} fist${Math.round(alt / 10) > 1 ? 's' : ''} at arm’s length above the horizon.`)

function useDome(stage: Stage, place: Place, sky: Sky | null, sel: Plan | null, jd: number) {
  const ref = useRef<((jd: number) => void) | null>(null), facing = useRef('')
  useScene(stage, () => {
    ref.current = null
    if (!sky || !sel) return
    const { eph, catalog } = runtime, dirs = catalog.directions(jd || sel.best), seg: number[] = []
    for (const [, l] of catalog.lines) for (const s of l) seg.push(dirs[s][0], dirs[s][1], dirs[s][2])
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3))
    const lines = stage.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.16, depthTest: false }))); lines.renderOrder = -9; lines.frustumCulled = false; lines.scale.setScalar(900)
    stage.starSize(1.55); stage.galaxy(1.7)
    // Hills, so the horizon reads as a place; their shape is invented.
    const hill: number[] = [], idx: number[] = [], M = 360
    for (let i = 0; i <= M; i++) { const a = (i / M) * 2 * Math.PI, h = 1.1 + 0.9 * Math.sin(a * 3 + 1) + 0.6 * Math.sin(a * 7 + 2) + 0.35 * Math.sin(a * 17) + 0.16 * Math.sin(a * 43 + 1); hill.push(80 * Math.sin(a), 80 * Math.cos(a), Math.max(0, h * 0.9), 80 * Math.sin(a), 80 * Math.cos(a), -90); if (i < M) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2) }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hill, 3)); hg.setIndex(idx)
    stage.add(new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ color: 0x010207, side: THREE.DoubleSide, depthTest: false }))).renderOrder = 2
    // Twilight glow near the Sun's direction.
    const glow = { sun: { value: new THREE.Vector3() }, k: { value: 0 } }
    const air = stage.add(new THREE.Mesh(new THREE.SphereGeometry(700, 48, 32), new THREE.ShaderMaterial({ uniforms: glow, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 vD; uniform vec3 sun; uniform float k; void main(){ vec3 d=normalize(vD); float h=max(d.z,0.), t=.5+.5*dot(normalize(d.xy),normalize(sun.xy)); vec3 c=vec3(.95,.34,.1)*exp(-h*9.)*pow(t,3.)+vec3(.1,.2,.5)*exp(-h*2.2)*(.35+.65*t)+vec3(.004,.007,.016)*exp(-h*5.)/max(k,.05); gl_FragColor=vec4(c*k,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }))); air.renderOrder = -8; air.frustumCulled = false
    ;['North', 'East', 'South', 'West'].forEach((w, i) => stage.labels.push({ at: [70 * Math.sin((i * Math.PI) / 2), 70 * Math.cos((i * Math.PI) / 2), -2.4], text: w, strong: true }))
    const base = stage.labels.slice()
    const path: number[] = [], P = (v: ArrayLike<number>, r: number) => [v[0] * r, v[1] * r, v[2] * r]
    const seen = (i: number) => (sel.t.body ? seenFrom(eph, sky.frames[i], sel.t.body, sky.times[i]).v : toHorizon(sky.frames[i], sel.t.icrf!))
    const col: number[] = []
    sky.times.forEach((_, i) => { const v = seen(i); if (v[2] < 0.02) return; path.push(...P(v, 60)); const k = sky.sunAlt[i] < -12 ? 0.9 : 0.28; col.push(k, k * 0.68, k * 0.32) })
    if (path.length > 5) stage.line(path, TRUE, { colors: col, width: 2 }).material.depthTest = false
    const balls = (['sun', ...WANDER] as Body[]).map((b) => { const o = stage.ball(b, { sun: 0.7, moon: 0.62, jupiter: 0.3, saturn: 0.24, venus: 0.26 }[b as string] ?? 0.17, [0, 0, -500]); return { b, o } })
    const ring = stage.marker([0, 0, -500], '#ffcf90', 52, 'thin')
    ref.current = (t) => {
      const f = horizonFrame(eph, t, place), c = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => new THREE.Vector3(...toHorizon(f, fromEcliptic(v))))
      stage.sky.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(c[0], c[1], c[2])); lines.quaternion.copy(stage.sky.quaternion)
      const s = seenFrom(eph, f, 'sun', t).v, h = Math.asin(s[2]) * DEG
      glow.sun.value.set(s[0], s[1], s[2]); glow.k.value = Math.max(0.12, Math.min(1, Math.max(0, (h + 18) / 18)) ** 2.2 * 1.6)
      stage.galaxy(1.7 * Math.min(1, Math.max(0, (-6 - h) / 12))); stage.starSize(h < -6 ? 1.55 : 1.55 * Math.max(0.35, (-h) / 6))
      stage.lamp(P(s, 3000)); stage.labels = base.slice()
      const at = sel.t.body ? seenFrom(eph, f, sel.t.body, t).v : toHorizon(f, sel.t.icrf!)
      for (const q of balls) { const v = seenFrom(eph, f, q.b, t).v, p = P(v, 62); q.o.position.set(p[0], p[1], p[2]); if (v[2] > 0 && q.b !== sel.t.body) stage.labels.push({ at: p, text: q.b === 'moon' ? 'Moon' : BODIES[q.b].name }) }
      const d = catalog.directions(t)
      for (const [i, n] of catalog.names) if (catalog.stars[i].mag < 1.5) { const v = toHorizon(f, fromEcliptic(d[i])); if (v[2] > 0.03) stage.labels.push({ at: P(v, 60), text: n }) }
      stage.move(ring, P(at, 60)); stage.labels.push({ at: P(at, 60), text: sel.t.name, strong: true, dy: -26 })
      stage.dirty = true
    }
    ref.current(jd || sel.best)
    const key = sel.t.id + sky.times[0]
    if (facing.current !== key) { facing.current = key; const a = sel.az / DEG, h = Math.min(50, sel.alt * 0.62) / DEG; stage.view({ pos: [-0.01 * Math.sin(a) * Math.cos(h), -0.01 * Math.cos(a) * Math.cos(h), -0.01 * Math.sin(h)], inside: true, fov: Math.min(86, 58 + sel.alt * 0.3) }) }
  }, [sky, sel])
  useEffect(() => { if (jd) ref.current?.(jd) }, [jd])
}

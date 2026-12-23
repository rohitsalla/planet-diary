import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { addBody, advance, CAST, orbitOf, recentre, worldAt, type World } from '../../engine/nbody'
import { formatDate, nowJd } from '../../engine/time'
import { runtime } from '../../runtime'
import { Facts, num, Pick, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

type Id = 'none' | 'nojupiter' | 'swap' | 'closer' | 'stretched' | 'stop' | 'rogue' | 'binary' | 'hole' | 'flung'
const WHAT: [Id, string][] = [['none', 'Nothing changed'], ['nojupiter', 'Jupiter vanishes'], ['swap', 'Jupiter and Saturn swap'], ['closer', 'Earth 10% closer'], ['stretched', 'Earth on a stretched orbit'], ['stop', 'Earth stops'], ['rogue', 'A stray star passes'], ['binary', 'A second Sun'], ['hole', 'The Sun becomes a black hole'], ['flung', 'Earth is flung away']]
const E = CAST.indexOf('earth'), J = CAST.indexOf('jupiter'), SA = CAST.indexOf('saturn')
const TRAIL = 700

function change(w: World, id: Id, sun: number, g: number, speed: number) {
  const vec = (i: number, k: number, f: number) => { for (let q = 0; q < 3; q++) { w.x[3 * i + q] = w.x[q] + (w.x[3 * i + q] - w.x[q]) * k; w.v[3 * i + q] = w.v[q] + (w.v[3 * i + q] - w.v[q]) * f } }
  if (id === 'nojupiter') w.gm[J] = 0
  if (id === 'swap') for (const q of [w.x, w.v]) for (let k = 0; k < 3; k++) [q[3 * J + k], q[3 * SA + k]] = [q[3 * SA + k], q[3 * J + k]]
  if (id === 'closer') vec(E, 0.9, 1 / Math.sqrt(0.9))
  if (id === 'stretched') vec(E, 1, 0.75)
  if (id === 'stop') vec(E, 1, 0)
  if (id === 'flung') vec(E, 1, 1.5)
  const s = w.gm[0]
  if (id === 'rogue') addBody(w, 'Stray star', s * 0.5, [40, -30, 4], [-0.0088, 0.0079, -0.0008], 0.0047)
  if (id === 'binary') { const d = 20, v = Math.sqrt((2 * s) / d); addBody(w, 'Second Sun', s, [d, 0, 0], [0, v, 0], 0.0047) }
  vec(E, 1, speed)
  w.gm[0] = s * sun
  w.g = g
  recentre(w)
}
const hit0 = (r: Read | null) => !!r?.hit
interface Read { years: number; orbit: ReturnType<typeof orbitOf>; hit: string | null; dist: number }

export default function WhatIf({ stage }: { stage: Stage }) {
  const [id, setId] = useState<Id>('rogue'), [sun, setSun] = useState(1), [g, setG] = useState(1), [speed, setSpeed] = useState(1), [rate, setRate] = useState(1), [go, setGo] = useState(0), [on, setOn] = useState(true)
  const [r, setR] = useState<Read | null>(null), [first, setFirst] = useState<ReturnType<typeof orbitOf>>(null)
  const live = useRef({ rate, on }); live.current = { rate, on }
  useEffect(() => stage.view({ pos: [0, -7, 5.6], min: 0.4, max: 30 }), [stage])
  const error = useScene(stage, async (alive) => {
    const jd = nowJd()
    await runtime.eph.ensure(jd)
    if (!alive()) return
    const w = worldAt(runtime.eph, jd)
    setFirst(orbitOf(w, E))
    change(w, id, sun, g, speed)
    setOn(true)
    stage.lamp(); if (id === 'hole') stage.light.lit.value = 0.12
    const place = (i: number, o: Float32Array, at: number) => { const d = [0, 1, 2].map((k) => w.x[3 * i + k] - w.x[k]), q = Math.hypot(...d), f = q > 1e-9 ? q ** -0.45 : 0; for (let k = 0; k < 3; k++) o[at + k] = d[k] * f }
    const things = w.names.flatMap((n, i) => {
      if (i === J && id === 'nojupiter') return []
      const known = n in BODIES, b = (known ? n : 'sun') as Body
      const dead = n === 'sun' && id === 'hole', ball = dead ? stage.add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 30), new THREE.MeshBasicMaterial({ color: 0x000000 }))) : stage.ball(b, { sun: 0.09, jupiter: 0.085, saturn: 0.07, uranus: 0.055, neptune: 0.055 }[b as string] ?? 0.04)
      if (dead) { ball.scale.setScalar(0.05); for (const [q, o] of [[1.3, 0.9], [1.45, 0.4]]) { const c = stage.circle(q * 0.05, '#ffc27a', { width: 1.6, opacity: o }); c.renderOrder = 5 } }
      const buf = new Float32Array(TRAIL * 3), geo = new THREE.BufferGeometry()
      for (let q = 0; q < TRAIL; q++) place(i, buf, 3 * q)
      geo.setAttribute('position', new THREE.BufferAttribute(buf, 3))
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: known ? BODIES[b].color : '#ffe2a0', transparent: true, opacity: n === 'earth' ? 0.95 : 0.55 }))
      line.frustumCulled = false
      if (i) stage.add(line)
      const l = { at: [0, 0, 0] as ArrayLike<number>, text: n === 'sun' && id === 'hole' ? 'Black hole, 6 km wide' : known ? BODIES[b].name : n, strong: n === 'earth' || !known }
      stage.labels.push(l)
      return [{ i, ball, buf, geo, l }]
    })
    const p = new Float32Array(3)
    const show = () => things.forEach((t) => { place(t.i, p, 0); t.ball.position.set(p[0], p[1], p[2]); t.l.at = [p[0], p[1], p[2]]; t.geo.attributes.position.needsUpdate = true })
    const tell = () => setR({ years: w.days / 365.25, orbit: orbitOf(w, E), hit: w.hit, dist: Math.hypot(w.x[3 * E] - w.x[0], w.x[3 * E + 1] - w.x[1], w.x[3 * E + 2] - w.x[2]) })
    show(); tell()
    let told = 0, owed = 0
    stage.tick = (dt) => {
      if (!live.current.on || w.hit) return
      owed = Math.min(60, owed + dt * live.current.rate * 365.25)
      const t0 = performance.now()
      while (owed > 0 && !w.hit && performance.now() - t0 < 10) {
        const h = Math.min(owed, 3)
        advance(w, h); owed -= h
        for (const t of things) { t.buf.copyWithin(0, 3); place(t.i, t.buf, 3 * (TRAIL - 1)) }
      }
      show()
      told += dt
      if (told > 0.2 || w.hit) { told = 0; tell() }
      return true
    }
  }, [id, sun, g, speed, go])
  const o = r?.orbit, light = o ? 1 / (o.a ** 2 * Math.sqrt(1 - o.e ** 2)) : 0, base = first ? 1 / (first.a ** 2 * Math.sqrt(1 - first.e ** 2)) : 1
  const near = o && !hit0(r) ? o.a : r?.dist ?? 1, warm = id === 'hole' ? null : 255 * Math.sqrt(1 / near) * (o ? (1 - o.e ** 2) ** -0.125 : 1) + 33 - 273
  const name = (n: string) => (n in BODIES ? (n === 'sun' ? 'the Sun' : BODIES[n as Body].name) : `the ${n.toLowerCase()}`)
  const hit = r?.hit?.split('|').map(name)
  return (
    <>
      <p className="quiet">Change the Solar System, starting from where the planets are today, and let gravity decide.</p>
      <Pick legend="What if" value={id} options={WHAT} onChange={setId} />
      <Slider label="The Sun’s mass" value={sun} min={0.4} max={3} step={0.1} text={`${num(sun, 1)} ×`} onChange={setSun} />
      <Slider label="Strength of gravity" value={g} min={0.5} max={1.5} step={0.01} text={`${num(g, 2)} ×`} onChange={setG} />
      <Slider label="Earth’s speed" value={speed} min={0.2} max={1.6} step={0.05} text={`${num(speed, 2)} ×`} onChange={setSpeed} />
      <Pick legend="Speed" value={rate} options={[[0.2, 'Slow'], [1, '1 year a second'], [4, '4 years a second']]} onChange={setRate} />
      <div className="row"><button className="btn primary" onClick={() => setOn(!on)}>{on ? 'Pause' : 'Play'}</button><button className="btn" onClick={() => setGo(go + 1)}>Start over</button><button className="btn" onClick={() => { setId('none'); setSun(1); setG(1); setSpeed(1); setGo(go + 1) }}>Undo every change</button></div>
      {error && <p className="bad">{error}</p>}
      {r && (
        <div>
          <p className="big" role="status">{hit ? `${hit[0].replace(/^the/, 'The')} and ${hit[1]} collide` : !o ? 'Earth is no longer bound to the Sun' : `Earth’s year: ${num(o.year)} days`}</p>
          <Facts rows={[['Simulated time', `${num(r.years, 1)} years`], ['Earth’s temperature would settle near', warm === null ? '−230 °C, in darkness' : `${num(warm)} °C`], ['Earth to Sun now', `${num(r.dist, 2)} AU`], ...(o && !hit ? [['Average distance (half the long axis)', `${num(o.a, 2)} AU`], ['Orbit shape', o.e < 0.05 ? `Nearly round (${num(o.e, 3)})` : o.e < 0.3 ? `Oval (${num(o.e, 2)})` : `Very stretched (${num(o.e, 2)})`], ...(o.e < 0.9 ? [['Sunlight over a year', `${num(light / base * 100)}% of today`]] : [])] as [string, string][] : [])]} />
        </div>
      )}
      <p className="quiet small">Illustrative simulation, started on {formatDate(nowJd(), 'short')}. It uses Newton’s gravity for the Sun and planets only. {id === 'hole' && 'With the same mass, a black hole pulls exactly as hard as the Sun did, so nothing is sucked in. '}Temperature counts only the average distance from today’s Sun and today’s air. Sunlight counts distance, not a change in the Sun’s own brightness, or light from a second star. Distances are squeezed so all the planets fit.</p>
    </>
  )
}

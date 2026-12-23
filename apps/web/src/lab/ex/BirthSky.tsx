import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { ALL, BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { azAlt, clockIn, clockToJd, horizonFrame, riseSet, seenFrom, toHorizon, type RiseSet } from '../../engine/local'
import { astrometric, dot, fromEcliptic, lonLat, mod360, toEcliptic } from '../../engine/sky'
import { nowJd } from '../../engine/time'
import { runtime } from '../../runtime'
import { useBirth } from '../birth'
import { BirthForm, Facts, goToMap, num, Pick, PLAIN, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

const WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const wind = (az: number) => WIND[Math.round(az / 45) % 8]
const PHASES = ['New Moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full Moon', 'Waning gibbous', 'Last quarter', 'Waning crescent']
/** Quarter names only within about a day of the exact moment. */
const phase = (d: number) => { const q = Math.round(d / 90) % 4; return Math.abs(((d + 45) % 90) - 45) < 7 ? PHASES[q * 2] : PHASES[Math.floor(d / 90) * 2 + 1] }
const mixHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex()
interface Out { up: [Body, number, number][]; down: Body[]; sun: number; moon: string; lit: number }

export default function BirthSky({ stage }: { stage: Stage }) {
  const b = useBirth()
  const [when, setWhen] = useState<'birth' | 'now'>('birth'), [shift, setShift] = useState(0), [stars, setStars] = useState(true), [out, setOut] = useState<Out | null>(null), [day, setDay] = useState<{ sun: RiseSet; moon: RiseSet } | null>(null)
  const base = useMemo(() => (when === 'birth' ? b.jd : nowJd()), [when, b]), jd = base + shift / 1440, { place } = b, zone = place.zone
  useEffect(() => setShift(0), [base])
  useEffect(() => {
    // Face the equator side of the sky, where the planets travel.
    const y = place.lat >= 0 ? 1 : -1
    stage.view({ pos: [0, 0.01 * y, -0.0052], inside: true, fov: 80 })
  }, [stage, place.lat >= 0])
  useEffect(() => {
    let on = true
    const f = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date((base - 2440587.5) * 86400000)).map((p) => [p.type, Number(p.value)]))
    const a = clockToJd(zone, f.year, f.month, f.day, 0, 0).jd
    void runtime.eph.ensure(a - 1, a + 2).then(() => { if (on) setDay({ sun: riseSet(runtime.eph, place, 'sun', a), moon: riseSet(runtime.eph, place, 'moon', a) }) }, () => {})
    return () => { on = false }
  }, [base, place])
  const error = useScene(stage, async (alive) => {
    const { eph, catalog } = runtime
    await eph.ensure(jd - 1, jd + 1)
    if (!alive()) return
    const f = horizonFrame(eph, jd, place)
    const cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => toHorizon(f, fromEcliptic(v)))
    const rot = new THREE.Matrix4().makeBasis(...(cols.map((c) => new THREE.Vector3(...c)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]))
    stage.sky.quaternion.setFromRotationMatrix(rot)
    const at = (body: Body) => seenFrom(eph, f, body, jd).v, sun = at('sun'), alt = azAlt(sun)[1]
    stage.backdrop(alt > 0 ? mixHex(0x2a4a86, 0x3566ad, Math.min(1, alt / 30)) : alt > -18 ? mixHex(0x02040c, 0x2a4a86, (1 + alt / 18) ** 1.6) : 0x02040c)
    const showStars = stars || alt < -6
    stage.sky.visible = showStars
    stage.starSize(1.7)
    stage.galaxy(alt > -8 ? 0 : 1.3 * Math.min(1, (-8 - alt) / 10))
    if (showStars) {
      const d = catalog.directions(jd), seg: number[] = []
      for (const [, l] of catalog.lines) for (const s of l) seg.push(d[s][0] * 900, d[s][1] * 900, d[s][2] * 900)
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3))
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.3, depthTest: false }))
      lines.renderOrder = -9; lines.frustumCulled = false; lines.quaternion.copy(stage.sky.quaternion)
      stage.add(lines)
      for (const [i, name] of catalog.names) if (catalog.stars[i].mag < 1.6) { const v = toHorizon(f, fromEcliptic(d[i])); if (v[2] > 0.02) stage.labels.push({ at: v.map((x) => x * 900), text: name }) }
    }
    const ground = stage.add(new THREE.Mesh(new THREE.SphereGeometry(800, 48, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x05070f, side: THREE.DoubleSide, transparent: true, opacity: 0.97, depthWrite: false })))
    ground.renderOrder = -5
    stage.circle(10, '#c6d3ff', { width: 1.6, opacity: 0.6 })
    WIND.forEach((w, i) => { if (i % 2 === 0) stage.labels.push({ at: [10 * Math.sin((i * Math.PI) / 4), 10 * Math.cos((i * Math.PI) / 4), -0.35], text: w[0].toUpperCase() + w.slice(1), strong: true }) })
    // The planets' road: the ecliptic.
    const road: number[] = []
    for (let i = 0; i <= 120; i++) { const v = toHorizon(f, fromEcliptic([Math.cos(i * 0.05236), Math.sin(i * 0.05236), 0])); if (v[2] > 0) road.push(...v.map((x) => x * 10)); else if (road.length > 3) { stage.line(road, PLAIN, { width: 1.2, opacity: 0.4 }); road.length = 0 } else road.length = 0 }
    if (road.length > 3) stage.line(road, PLAIN, { width: 1.2, opacity: 0.4 })
    stage.lamp([sun[0] * 3000, sun[1] * 3000, sun[2] * 3000])
    const up: Out['up'] = [], down: Body[] = []
    for (const body of ALL) {
      if (body === 'earth' || body === 'pluto') continue
      const v = at(body), [az, h] = azAlt(v)
      if (h < -0.3) { down.push(body); continue }
      up.push([body, az, h])
      const p = v.map((x) => x * 10)
      stage.ball(body, { sun: 0.26, moon: 0.24, jupiter: 0.13, saturn: 0.1, venus: 0.1 }[body as string] ?? 0.075, p)
      stage.labels.push({ at: p, text: BODIES[body].name, strong: true })
      stage.tips.push({ at: p, text: `${BODIES[body].name}\n${num(h)}° up in the ${wind(az)}` })
    }
    const S = astrometric(eph, 'sun', jd).u, M = astrometric(eph, 'moon', jd).u
    setOut({ up: up.sort((x, y) => y[2] - x[2]), down, sun: alt, moon: phase(mod360(lonLat(toEcliptic(M))[0] - lonLat(toEcliptic(S))[0])), lit: (1 - dot(S, M)) / 2 })
  }, [jd, place, stars])
  const t = (x: number) => clockIn(zone, x)
  const span = (r: RiseSet) => (r.always ? (r.always === 'up' ? 'Up all day' : 'Down all day') : `${r.rise ? t(r.rise) : 'none'} / ${r.set ? t(r.set) : 'none'}`)
  return (
    <>
      <p className="quiet">Stand where you were born, at that minute, and look up. Drag to look around.</p>
      <BirthForm withPlace />
      <Pick legend={`The sky over ${place.name}`} value={when} options={[['birth', b.example ? 'Example moment' : 'When I was born'], ['now', 'Right now']]} onChange={setWhen} />
      <Slider label="Move the clock" value={shift} min={-720} max={720} step={5} text={clockIn(zone, jd, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} onChange={setShift} />
      {error && <p className="bad">{error}</p>}
      {out && (
        <>
          <p className="big">{out.sun > -0.83 ? 'Daylight' : out.sun > -6 ? 'Bright twilight' : out.sun > -18 ? 'Twilight' : 'A dark sky'}, {out.moon[0].toLowerCase() + out.moon.slice(1).replace('moon', 'Moon')}</p>
          <label className="radio"><input type="checkbox" checked={stars} onChange={(e) => setStars(e.target.checked)} /><span><b>Show the stars through daylight</b></span></label>
          <Facts rows={[['Moon lit', `${num(out.lit * 100)}%`], ...(day ? [['Sunrise / sunset', span(day.sun)], ['Moonrise / moonset', span(day.moon)]] as [string, string][] : []), ...out.up.map(([x, az, h]): [string, string] => [BODIES[x].name, `${num(h)}° up, ${wind(az)}`]), ...(out.down.length ? [['Below the horizon', out.down.map((x) => BODIES[x].name).join(', ')] as [string, string]] : [])]} />
          <button className="btn" onClick={() => goToMap(jd)}>See this moment on the map</button>
        </>
      )}
      <p className="quiet small">Times are clock times in {place.name}. Checked against JPL Horizons to within 0.2 arcminutes. The horizon is flat, and bending of light by the air is included only in rise and set times. Globes are enlarged. Uranus and Neptune can’t be seen without binoculars or a telescope.</p>
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { alike, gapCloud, type Nights, type PatternMeta } from '../../engine/patterns'
import { angle, sightline, toEcliptic } from '../../engine/sky'
import { formatDate, yearOf } from '../../engine/time'
import { runtime } from '../../runtime'
import { nights as load } from '../data'
import { Facts, goToMap, Loading, num, Pick, Slider, useLoad, useScene } from '../parts'
import type { Stage } from '../stage'

const TRIOS: [string, string][] = [['venus,mars,jupiter', 'Venus, Mars, Jupiter'], ['mars,jupiter,saturn', 'Mars, Jupiter, Saturn'], ['mercury,venus,mars', 'Mercury, Venus, Mars'], ['sun,mercury,venus', 'Sun, Mercury, Venus'], ['jupiter,saturn,uranus', 'Jupiter, Saturn, Uranus']]
const K = 1 / 90
const to = (a: number, b: number, c: number): [number, number, number] => [a * K - 1, b * K - 1, c * K - 1]

export default function Cloud({ stage }: { stage: Stage }) {
  const data = useLoad(load)
  return (
    <>
      <p className="quiet">Take three planets and measure the three gaps between them in the sky. Those three numbers make one point. Here are 24,000 nights from 1900 to 7026.</p>
      {data && data !== 'failed' ? <View stage={stage} meta={data.meta} nights={data.nights} /> : <Loading of={data} />}
    </>
  )
}
function View({ stage, meta, nights }: { stage: Stage; meta: PatternMeta; nights: Nights }) {
  const [trio, setTrio] = useState(TRIOS[0][0]), [tol, setTol] = useState(6), [jd, setJd] = useState(() => runtime.jd)
  const t = trio.split(',') as [Body, Body, Body], names = t.map((b) => BODIES[b].name)
  const cloud = useMemo(() => gapCloud(nights, t), [nights, trio])
  const [here, setHere] = useState<number[] | null>(null)
  useEffect(() => stage.view({ pos: [2.7, -3.6, 2.1], min: 1, max: 12, spin: true }), [stage])
  useEffect(() => {
    let on = true
    void runtime.eph.ensure(jd, jd, ['p']).then(() => {
      if (!on) return
      const o = new Float64Array(6); runtime.eph.emb(jd, o)
      const u = t.map((b) => toEcliptic(sightline(runtime.eph, b, jd, o).u))
      setHere([angle(u[0], u[1]), angle(u[0], u[2]), angle(u[1], u[2])])
    }, () => {})
    return () => { on = false }
  }, [jd, trio])
  const like = useMemo(() => (here ? alike(cloud, here, tol) : null), [cloud, here, tol])
  useScene(stage, () => {
    if (!here) return
    const pos = new Float32Array(cloud.length), col = new Float32Array(cloud.length)
    const dim = new THREE.Color('#3557b8'), hot = new THREE.Color('#ffd9a0')
    for (let i = 0; i < cloud.length; i += 3) {
      pos.set(to(cloud[i], cloud[i + 1], cloud[i + 2]), i)
      const near = ((cloud[i] - here[0]) ** 2 + (cloud[i + 1] - here[1]) ** 2 + (cloud[i + 2] - here[2]) ** 2) / 3 <= tol * tol, c = near ? hot : dim
      col.set([c.r, c.g, c.b], i)
    }
    stage.dots(pos, '#fff', 3.4, col)
    const C = [to(0, 0, 0), to(180, 180, 0), to(180, 0, 180), to(0, 180, 180)]
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) stage.line([...C[i], ...C[j]], '#8e9bd0', { width: 1.2, opacity: 0.55 })
    const [a, b, c] = names
    ;['All three together', `${a} opposite the other two`, `${b} opposite the other two`, `${c} opposite the other two`].forEach((text, i) => stage.labels.push({ at: C[i], text }))
    const p = to(here[0], here[1], here[2])
    stage.marker(p, '#ffffff', 15)
    stage.labels.push({ at: p, text: formatDate(jd, 'short'), strong: true })
    stage.cloud = { pos, text: (i) => `${formatDate(nights.jd[i], 'short')}\nTap to measure this night`, go: (i) => setJd(nights.jd[i]) }
  }, [cloud, here, tol])
  const share = like ? like.count / nights.jd.length : 0
  return (
    <>
      <Pick legend="Planets" value={trio} options={TRIOS} onChange={setTrio} />
      <Slider label="Year" value={yearOf(jd)} min={1901} max={7025} text={formatDate(jd, 'short')} onChange={(y) => setJd(Math.min(meta.rarity.to, Math.max(meta.rarity.from, jd + (y - yearOf(jd)) * 365.2425)))} />
      <Slider label="Counts as alike if within" value={tol} min={1} max={20} text={`${tol}°`} onChange={setTol} />
      {here && like && (
        <>
          <p className="big">{like.count ? `About 1 night in ${num(Math.max(1, 1 / share), share > 0.2 ? 1 : 0)} looks like this` : 'None of these 24,000 nights looks like this'}</p>
          <Facts rows={[[`${names[0]} to ${names[1]}`, `${num(here[0], 1)}°`], [`${names[0]} to ${names[2]}`, `${num(here[1], 1)}°`], [`${names[1]} to ${names[2]}`, `${num(here[2], 1)}°`], ['Similar nights in the sample', num(like.count)]]} />
          <button className="btn" onClick={() => goToMap(jd)}>See this date on the map</button>
        </>
      )}
      <p className="quiet small">The points lie almost entirely on the four faces of a pyramid. The planets all stay close to one path across the sky, so two of the gaps nearly always add up to the third, or all three add up to a full circle. Drag to turn it.{like && like.count < 10 ? ' With so few similar nights, the count is only a rough guide.' : ''}</p>
    </>
  )
}

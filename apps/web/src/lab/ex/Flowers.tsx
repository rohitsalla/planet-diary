import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { angle, AU, toEcliptic } from '../../engine/sky'
import { formatDate, nowJd } from '../../engine/time'
import { runtime } from '../../runtime'
import { Bodies, Facts, num, Pick, Slider, useScene, zodiac } from '../parts'
import type { Stage } from '../stage'

const YEARS: Partial<Record<Body, number[]>> = { mercury: [1, 7, 13], venus: [2, 8, 40], mars: [2, 15, 32], jupiter: [1, 12, 36], saturn: [1, 30, 59] }
const Y = 365.25
interface Shape { near: number; far: number; meets: number; miss: number; from: number; to: number }

export default function Flowers({ stage }: { stage: Stage }) {
  const [body, setBody] = useState<Body>('venus'), [years, setYears] = useState(8), [lift, setLift] = useState(0), [go, setGo] = useState(0)
  const [s, setS] = useState<Shape | null>(null)
  useEffect(() => stage.view({ pos: lift > 0 ? [0, -5.4, 1.5] : [0, -3.4, 4.2], min: 1, max: 14 }), [stage, lift > 0])
  const error = useScene(stage, async (alive) => {
    const { eph } = runtime, a = nowJd(), z = a + years * Y
    await eph.ensure(a - 1, z + 1, ['p'])
    if (!alive()) return
    const n = Math.min(5000, Math.max(400, Math.round(years * (body === 'mercury' ? 130 : 70))))
    const p = new Float64Array(6), e = new Float64Array(6), raw: number[][] = [], r: number[] = []
    for (let i = 0; i <= n; i++) {
      const t = a + ((z - a) * i) / n
      eph.state(body, t, p); eph.emb(t, e)
      const v = toEcliptic([p[0] - e[0], p[1] - e[1], p[2] - e[2]]).map((x) => x / AU)
      raw.push(v); r.push(Math.hypot(...v))
    }
    const far = Math.max(...r), near = Math.min(...r), k = 1.6 / far, H = lift * 1.6
    const pts = new Float32Array(3 * n + 3), col = new Float32Array(3 * n + 3), c = new THREE.Color(BODIES[body].color)
    raw.forEach((v, i) => {
      pts.set([v[0] * k, v[1] * k, v[2] * k + H * (i / n - 0.5)], 3 * i)
      const g = 0.3 + (0.7 * i) / n // older is darker
      col.set([c.r * g, c.g * g, c.b * g], 3 * i)
    })
    const line = stage.line(pts, '#fff', { width: 2.2, colors: col })
    stage.circle(1.75, '#8e9bd0', { opacity: 0.3 })
    zodiac(stage, 1.75)
    stage.ball('earth', 0.075)
    stage.labels.push({ at: [0, 0, 0], text: 'Earth', strong: true })
    if (H) stage.line([0, 0, -H / 2, 0, 0, H / 2], '#68acff', { width: 1.5, opacity: 0.6 })
    const ball = stage.ball(body, body === 'jupiter' || body === 'saturn' ? 0.06 : 0.045), tag = { at: [0, 0, 0], text: BODIES[body].name, strong: true }
    stage.labels.push(tag)
    let meets = 0
    for (let i = 1; i < n; i++) if (r[i] < r[i - 1] && r[i] <= r[i + 1]) {
      meets++
      const at = pts.slice(3 * i, 3 * i + 3)
      stage.tips.push({ at, text: `Closest on ${formatDate(a + ((z - a) * i) / n, 'short')}\n${num(r[i], 2)} times the Sun’s distance` })
      if (n < 5000) stage.dots(at, '#ffffff', 7)
    }
    setS({ near, far, meets, miss: angle(raw[0], raw[n]), from: a, to: z })
    let x = stage.calm ? 1 : 0
    const show = () => {
      const i = Math.min(n, Math.floor(x * n))
      line.geometry.instanceCount = Math.max(1, i)
      ball.position.fromArray(pts, 3 * i)
      tag.at = [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]]
      stage.dirty = true
    }
    show()
    stage.tick = (dt) => { if (x >= 1) return; x = Math.min(1, x + dt / 9); show(); return true }
  }, [body, years, lift > 0, lift, go])
  const pick = (b: Body) => { setBody(b); setYears(YEARS[b]![1]) }
  const name = BODIES[body].name
  return (
    <>
      <p className="quiet">Hold Earth still and trace where a planet goes around it. Its loops draw a flower.</p>
      <Bodies legend="Planet" value={[body]} options={Object.keys(YEARS) as Body[]} onChange={pick} />
      <Pick legend="How long" value={years} options={YEARS[body]!.map((y) => [y, `${y} year${y > 1 ? 's' : ''}`])} onChange={setYears} />
      <Slider label="Lift the path up through time" value={lift} min={0} max={1} step={0.25} text={lift ? `${lift * 100}%` : 'Flat'} onChange={setLift} />
      <button className="btn" onClick={() => setGo(go + 1)}>Draw it again</button>
      {error && <p className="bad">{error}</p>}
      {s && (
        <>
          <p className="big">{s.meets} close {s.meets === 1 ? 'pass' : 'passes'} in {years} year{years > 1 ? 's' : ''}</p>
          <Facts rows={[['Drawn from', formatDate(s.from, 'short')], ['To', formatDate(s.to, 'short')], ['Nearest to Earth', `${num(s.near, 2)} AU`], ['Farthest', `${num(s.far, 2)} AU`], ['Gap between start and end', `${num(s.miss, 1)}°`]]} />
          <p className="quiet small">{body === 'venus' && years === 8 ? 'Venus makes five petals in eight years and ends almost where it began, so the flower nearly repeats itself. ' : s.miss < 6 ? `${name} ends close to where it started, so this span is nearly a repeating cycle. ` : `${name} ends well away from where it started, so this span is not a repeating cycle. `}White dots are its closest passes. Tap one for the date. AU is the average distance from Earth to the Sun.</p>
        </>
      )}
    </>
  )
}

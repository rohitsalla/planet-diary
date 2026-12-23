import { useEffect, useState } from 'react'
import { BODIES, ORBITING } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { birthday, PERIOD, trips } from '../../engine/patterns'
import { AU, toEcliptic } from '../../engine/sky'
import { formatDate, nowJd, yearOf } from '../../engine/time'
import { runtime } from '../../runtime'
import { useStore } from '../../store'
import { useBirth } from '../birth'
import { BirthForm, Bodies, goToMap, num, useScene } from '../parts'
import type { Stage } from '../stage'

const TALL = 3.2
export default function Life({ stage }: { stage: Stage }) {
  const b = useBirth(), entries = useStore((s) => s.entries)
  const [show, setShow] = useState<Body[]>(['earth', 'mars', 'jupiter', 'saturn']), [go, setGo] = useState(0), [at, setAt] = useState(0)
  const [ages, setAges] = useState<{ body: Body; age: number; next: number | null }[]>([])
  useEffect(() => stage.view({ pos: [0.5, -6.2, 1.9], min: 1.5, max: 20 }), [stage])
  useEffect(() => {
    let on = true
    const { eph } = runtime, now = nowJd()
    setAges([])
    void (async () => {
      await eph.ensure(b.jd, now)
      if (!on) return
      const rows = ORBITING.map((body) => ({ body, age: trips(eph, body, b.jd, now), next: null as number | null }))
      setAges(rows)
      for (const r of rows) {
        const next = await birthday(eph, r.body, b.jd, Math.floor(r.age) + 1)
        if (!on) return
        r.next = next
        setAges([...rows])
      }
    })().catch(() => {})
    return () => { on = false }
  }, [b])
  const error = useScene(stage, async (alive) => {
    const { eph } = runtime, now = nowJd(), n = now - b.jd, s = new Float64Array(6)
    await eph.ensure(b.jd, now)
    if (!alive()) return
    const pos = (body: Body, t: number) => { const v = toEcliptic(eph.state(body, t, s)).map((x) => x / AU), r = Math.hypot(...v), k = r ** -0.5 * 0.42; return [v[0] * k, v[1] * k, v[2] * k + TALL * ((t - b.jd) / n - 0.5)] as [number, number, number] }
    stage.line([0, 0, -TALL / 2, 0, 0, TALL / 2], '#ffde8c', { width: 2, opacity: 0.8 })
    const coils = show.map((body) => {
      const m = Math.min(9000, Math.max(60, Math.ceil((n / PERIOD[body]!) * 40))), pts: number[] = []
      for (let i = 0; i <= m; i++) pts.push(...pos(body, b.jd + (n * i) / m))
      const l = { at: [0, 0, 0] as ArrayLike<number>, text: BODIES[body].name, strong: true }
      stage.labels.push(l)
      return { body, m, line: stage.line(pts, BODIES[body].color, { width: body === 'earth' ? 2 : 1.6, opacity: 0.85 }), ball: stage.ball(body, body === 'jupiter' || body === 'saturn' ? 0.07 : 0.045), l }
    })
    const sun = stage.ball('sun', 0.09)
    const edge = Math.max(0.6, ...show.map((x) => 0.42 * Math.sqrt({ mercury: 0.4, venus: 0.7, earth: 1, mars: 1.6, jupiter: 5.3, saturn: 9.8, uranus: 20, neptune: 30, pluto: 45 }[x as string] ?? 1))) + 0.15
    const y0 = yearOf(b.jd), y1 = yearOf(now), step = y1 - y0 > 40 ? 20 : y1 - y0 > 15 ? 10 : 5
    stage.labels.push({ at: [edge, 0, -TALL / 2], text: b.example ? 'Example birth' : 'You were born', strong: true }, { at: [edge, 0, TALL / 2], text: 'Today', strong: true })
    for (let y = Math.ceil((y0 + 1) / step) * step; y < y1; y += step) stage.labels.push({ at: [edge, 0, TALL * ((y - y0) / Math.max(1, y1 - y0) - 0.5)], text: String(y) })
    for (const e of entries) if (e.jd > b.jd && e.jd < now) { const p = pos('earth', e.jd); stage.marker(p, '#ffffff', 11); stage.labels.push({ at: p, text: e.title, strong: true }); stage.tips.push({ at: p, text: `${e.title}\n${formatDate(e.jd, 'short')}`, go: () => goToMap(e.jd) }) }
    let x = stage.calm ? 1 : 0, told = 1
    const put = () => {
      const t = b.jd + n * x
      for (const c of coils) { const p = pos(c.body, t); c.line.geometry.instanceCount = Math.max(1, Math.floor(c.m * x)); c.ball.position.set(...p); c.l.at = p }
      sun.position.z = TALL * (x - 0.5)
      stage.dirty = true
    }
    put(); setAt(x)
    stage.tick = (dt) => { if (x >= 1) return; x = Math.min(1, x + dt / 14); told += dt; put(); if (told > 0.15 || x >= 1) { told = 0; setAt(x) } return true }
  }, [b, show, go, entries])
  const now = nowJd(), t = b.jd + (now - b.jd) * at
  return (
    <>
      <p className="quiet">Time runs upward. Every turn of a coil is one of that planet’s years since you were born.</p>
      <BirthForm withPlace={false} />
      <Bodies legend="Coils" value={show} options={ORBITING} onChange={(x) => setShow(show.includes(x) ? (show.length > 1 ? show.filter((q) => q !== x) : show) : ORBITING.filter((q) => q === x || show.includes(q)))} />
      <div className="row"><button className="btn primary" onClick={() => setGo(go + 1)}>{b.example ? 'Play this example' : 'Play my life'}</button></div>
      {error && <p className="bad">{error}</p>}
      <p className="big">{formatDate(t)}, age {num(Math.floor((t - b.jd) / 365.2425 + 1e-6))}</p>
      <h3>Your age in each planet’s years</h3>
      {ages.length ? (
        <table>
          <thead><tr><th>Planet</th><th>Age</th><th>Next birthday</th></tr></thead>
          <tbody>{ages.map((r) => <tr key={r.body}><td>{BODIES[r.body].name}</td><td>{num(Math.floor(r.age * 100) / 100, 2)}</td><td>{r.next ? <button className="link" onClick={() => goToMap(r.next!)}>{formatDate(r.next, 'short')}</button> : '…'}</td></tr>)}</tbody>
        </table>
      ) : <p className="quiet" role="status">Counting orbits…</p>}
      <p className="quiet small">Ages follow each planet’s real position, not its average speed, so a birthday is the moment it returns to the same direction from the Sun. {entries.length ? 'White dots are your diary entries.' : 'Entries you save in the diary appear here as white dots.'}</p>
    </>
  )
}

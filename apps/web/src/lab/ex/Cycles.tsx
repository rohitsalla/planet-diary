import { useEffect, useMemo, useRef, useState } from 'react'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { findCycles, miss, testCycle, YEAR, type Curves, type Cycle, type PatternMeta, type Trial } from '../../engine/patterns'
import { angle, sightline, toEcliptic, type Vec } from '../../engine/sky'
import { formatDate } from '../../engine/time'
import { runtime } from '../../runtime'
import { curves as loadCurves } from '../data'
import { Bodies, Facts, Key, Loading, num, PATTERN, Pick, PLAIN, TRUE, useLoad, useScene, zodiac } from '../parts'
import type { Stage } from '../stage'

const label = (b: Body) => (b === 'sun' ? 'Sun (time of year)' : BODIES[b].name)

export default function Cycles({ stage }: { stage: Stage }) {
  const data = useLoad(loadCurves)
  return (
    <>
      <p className="quiet">Which waits bring the same sky back? The lab compared every night from 2000 to 4500 with every night up to 1,000 years later.</p>
      {data && data !== 'failed' ? <Hunt stage={stage} meta={data.meta} curves={data.curves} /> : <Loading of={data} />}
    </>
  )
}

function Hunt({ stage, meta, curves }: { stage: Stage; meta: PatternMeta; curves: Curves }) {
  const [bodies, setBodies] = useState<Body[]>(['sun', 'venus', 'mars']), [span, setSpan] = useState(100)
  const cycles = useMemo(() => findCycles(curves, bodies, span), [curves, bodies, span])
  const [days, setDays] = useState(0), [start, setStart] = useState(() => meta.test[0] + 0.45 * (meta.test[1] - meta.test[0]))
  const [now, setNow] = useState<{ jd: number; off: number[] } | null>(null)
  const [trial, setTrial] = useState<Trial | null>(null), [run, setRun] = useState<number | null>(null)
  const job = useRef(0)
  const c = cycles.find((x) => x.days === days) ?? cycles[cycles.length - 1]
  useEffect(() => { job.current++; setTrial(null); setRun(null) }, [c?.days, bodies])
  useEffect(() => () => { job.current++ }, [])
  useEffect(() => stage.view({ pos: [0.6, -2.6, 1.5], min: 1.2, max: 8 }), [stage])
  const error = useScene(stage, async (alive) => {
    if (!c) return
    const { eph } = runtime, o = new Float64Array(6)
    await Promise.all([eph.ensure(start - 1, start + 800, ['p']), eph.ensure(start - c.days - 1, start - c.days + 800, ['p'])])
    if (!alive()) return
    stage.circle(1, PLAIN); stage.circle(1, PLAIN, { opacity: 0.15 }, 0)
    const up = stage.circle(1, PLAIN, { opacity: 0.14 }); up.rotation.x = Math.PI / 2
    const side = stage.circle(1, PLAIN, { opacity: 0.14 }); side.rotation.y = Math.PI / 2
    zodiac(stage, 1.12)
    stage.ball('earth', 0.08)
    stage.labels.push({ at: [0, 0, 0], text: 'Earth' })
    const set = bodies.map((b) => {
      const l = { at: [0, 0, 0] as ArrayLike<number>, text: BODIES[b].name, strong: true }
      stage.labels.push(l)
      return { b, ball: stage.ball(b, b === 'sun' ? 0.05 : 0.036), ghost: stage.marker([0, 0, 0], PATTERN, 24, true), real: stage.marker([0, 0, 0], TRUE, 9), l, arc: null as ReturnType<Stage['line']> | null }
    })
    const at = (b: Body, t: number): Vec => { eph.emb(t, o); return toEcliptic(sightline(eph, b, t, o).u) }
    let x = 0, told = 1
    const show = () => {
      const jd = start + x, off = set.map((s) => {
        const u = at(s.b, jd), g = at(s.b, jd - c.days), q: number[] = []
        s.ball.position.set(...u); stage.move(s.real, u); stage.move(s.ghost, g); s.l.at = u
        for (let i = 0; i <= 12; i++) { const m = [0, 1, 2].map((k) => u[k] + ((g[k] - u[k]) * i) / 12), r = Math.hypot(...m); q.push(...m.map((v) => (v / r) * 1.0)) }
        if (!s.arc) s.arc = stage.line(q, PATTERN, { width: 2.5 })
        else { const a = s.arc.geometry.attributes.instanceStart as unknown as { data: { array: Float32Array; needsUpdate: boolean } }; for (let i = 0; i < 12; i++) a.data.array.set([q[3 * i], q[3 * i + 1], q[3 * i + 2], q[3 * i + 3], q[3 * i + 4], q[3 * i + 5]], 6 * i); a.data.needsUpdate = true }
        return angle(u, g)
      })
      if (told > 0.15) { told = 0; setNow({ jd, off }) }
      stage.dirty = true
    }
    show()
    if (!stage.calm) stage.tick = (dt) => { x = (x + dt * 14) % 760; told += dt; show(); return true }
  }, [bodies, c?.days, start])
  const toggle = (b: Body) => setBodies((l) => (l.includes(b) ? (l.length > 1 ? l.filter((x) => x !== b) : l) : meta.bodies.filter((x) => x === b || l.includes(x))))
  const test = async () => {
    const me = ++job.current
    setTrial(null); setRun(0)
    try {
      const t = await testCycle(runtime.eph, bodies, c.days, meta.test, (d) => { if (me === job.current) setRun(d) })
      if (me === job.current) { setTrial(t); setRun(null) }
    } catch { if (me === job.current) setRun(-1) }
  }
  const yrs = (d: number) => num(d / YEAR, 2)
  return (
    <>
      <Bodies legend="Bring back these together" value={bodies} options={meta.bodies} onChange={toggle} name={label} />
      <Pick legend="Search up to" value={span} options={[[20, '20 years'], [100, '100 years'], [1000, '1,000 years']]} onChange={setSpan} />
      <MissChart curves={curves} bodies={bodies} span={span} cycles={cycles} on={c} pick={setDays} />
      {c ? (
        <>
          <div className="picks">{cycles.map((x) => <button key={x.days} aria-pressed={x === c} onClick={() => setDays(x.days)}><b>{yrs(x.days)} years</b><small>typically {num(x.miss, x.miss < 10 ? 1 : 0)}° off</small></button>)}</div>
          <h3>Watch the prediction</h3>
          <Key items={[[TRUE, 'Where they really are'], [PATTERN, `Where they were ${yrs(c.days)} years before`, true]]} />
          {now && <Facts rows={[['Date shown', formatDate(now.jd, 'short')], ...bodies.map((b, i): [string, string] => [BODIES[b].name, `${num(now.off[i] ?? 0, 1)}° off`])]} />}
          <div className="row">
            <button className="btn" onClick={() => setStart(meta.test[0] + c.days + Math.random() * (meta.test[1] - meta.test[0] - c.days - 900))}>Another date</button>
            <button className="btn primary" disabled={run !== null && run >= 0} onClick={() => void test()}>Test on unseen years</button>
          </div>
          {run !== null && <p role="status" className={run < 0 ? 'bad' : 'quiet'}>{run < 0 ? 'The test stopped because some years couldn’t be downloaded. Try again.' : `Checking 400 nights after the year 4500: ${Math.round(run * 100)}%`}</p>}
          {trial && (
            <div className="card" role="status">
              <p className="big">{num(trial.miss, 1)}° off on nights it never saw</p>
              <Facts rows={[['On the years it learned from', `${num(c.miss, 1)}°`], [`On ${trial.nights} nights after 4500`, `${num(trial.miss, 1)}°`], ['Guessing a random night', `${num(trial.chance, 0)}°`]]} />
              <p className="quiet small">{trial.miss < 1.25 * c.miss + 0.3 ? 'The cycle holds as well as it did on the years it learned from.' : 'The cycle is weaker here than on the years it learned from.'} “Unseen” means unseen by the pattern. The true positions come from JPL’s model.</p>
            </div>
          )}
        </>
      ) : <p>Nothing repeats well within {span} years for this set. Search further, or choose fewer planets.</p>}
      {error && <p className="bad">{error}</p>}
      <p className="quiet small">Astronomers have known many of these for centuries, such as the 8 years of Venus. The lab was not told them.</p>
    </>
  )
}

const W = 332, H = 150, L = 30, B = 24
function MissChart({ curves, bodies, span, cycles, on, pick }: { curves: Curves; bodies: Body[]; span: number; cycles: Cycle[]; on?: Cycle; pick: (d: number) => void }) {
  const [hot, setHot] = useState<number | null>(null)
  const pts = useMemo(() => {
    const n = 300, end = Math.min(curves.get('sun')!.length - 1, Math.round(span * YEAR)), out: { days: number; miss: number }[] = []
    for (let i = 0; i < n; i++) {
      let best = { days: 0, miss: Infinity }
      for (let d = Math.max(30, Math.floor((i * end) / n)); d < Math.max(31, ((i + 1) * end) / n); d++) { const m = miss(curves, bodies, d); if (m < best.miss) best = { days: d, miss: m } }
      out.push(best)
    }
    return out
  }, [curves, bodies, span])
  const top = Math.max(30, Math.ceil(Math.max(...pts.map((p) => p.miss)) / 30) * 30)
  const X = (d: number) => L + (d / (span * YEAR)) * (W - L - 6), Yy = (m: number) => 8 + (1 - m / top) * (H - B - 8)
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W
    setHot(Math.max(0, Math.min(pts.length - 1, Math.floor(((x - L) / (W - L - 6)) * pts.length))))
  }
  const h = hot === null ? null : pts[hot], step = span === 20 ? 5 : span / 4
  return (
    <div className="misschart">
      <h3>How far off, after each wait</h3>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Typical miss against waiting time. The dips are cycles, listed below." onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHot(null)} onClick={() => { if (h && cycles.length) pick(cycles.reduce((a, b) => (Math.abs(b.days - h.days) < Math.abs(a.days - h.days) ? b : a)).days) }}>
        {[0, top / 2, top].map((v) => <g key={v}><line x1={L} x2={W - 6} y1={Yy(v)} y2={Yy(v)} stroke="#8e9bd0" strokeOpacity={v ? 0.18 : 0.5} /><text x={L - 5} y={Yy(v) + 4} textAnchor="end">{v}°</text></g>)}
        {Array.from({ length: Math.round(span / step) + 1 }, (_, i) => i * step).map((y) => <text key={y} x={X(y * YEAR)} y={H - 6} textAnchor={y === span ? 'end' : 'middle'}>{y ? `${num(y)}${y === span ? ' yr' : ''}` : '0'}</text>)}
        <polyline fill="none" stroke={PATTERN} strokeWidth={1.8} strokeLinejoin="round" points={pts.map((p) => `${X(p.days).toFixed(1)},${Yy(p.miss).toFixed(1)}`).join(' ')} />
        {h && <line x1={X(h.days)} x2={X(h.days)} y1={8} y2={H - B} stroke="#fff" strokeOpacity={0.6} />}
        {cycles.map((c) => <circle key={c.days} cx={X(c.days)} cy={Yy(c.miss)} r={c === on ? 5.5 : 4} fill={c === on ? '#fff' : PATTERN} stroke="#0a1030" strokeWidth={2} />)}
      </svg>
      <p aria-hidden="true">{h ? `After ${num(h.days / YEAR, 2)} years: ${num(h.miss, 1)}° off` : 'Low is good. Dots mark the cycles listed below.'}</p>
    </div>
  )
}

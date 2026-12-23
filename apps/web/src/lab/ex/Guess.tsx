import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { DRIFT, findCycles, skyLon, YEAR, type Curves } from '../../engine/patterns'
import { DEG, mod360, wrap180 } from '../../engine/sky'
import { formatDate, nowJd } from '../../engine/time'
import { runtime } from '../../runtime'
import { curves as loadCurves } from '../data'
import { Facts, Key, Loading, num, PATTERN, PLAIN, Slider, TRUE, useLoad, useScene, YOU, zodiac } from '../parts'
import type { Stage } from '../stage'

const ASK: Body[] = ['venus', 'mars', 'jupiter', 'mercury', 'saturn']
const off = (a: number, b: number) => Math.abs(wrap180(a - b))
interface Round { body: Body; jd: number; past: number[]; truth: number; cycle: number; years: number; steady: number }

export default function Guess({ stage }: { stage: Stage }) {
  const data = useLoad(loadCurves)
  return data && data !== 'failed' ? <Game stage={stage} curves={data.curves} /> : <Loading of={data} />
}
function Game({ stage, curves }: { stage: Stage; curves: Curves }) {
  const [n, setN] = useState(0), [game, setGame] = useState(0), [r, setR] = useState<Round | null>(null), [bad, setBad] = useState(false)
  const [lon, setLon] = useState(0), [shown, setShown] = useState(false), [score, setScore] = useState<[number, number, number][]>([])
  const hand = useRef<{ move: (l: number) => void } | null>(null)
  useEffect(() => stage.view({ pos: [0, -2.2, 2.3], min: 1.2, max: 7 }), [stage])
  useEffect(() => {
    let on = true
    setR(null); setShown(false); setBad(false)
    const body = ASK[n], jd = nowJd() + (4 + Math.random() * 300) * YEAR, best = findCycles(curves, ['sun', body], 100).at(-1)!
    const { eph } = runtime
    Promise.all([eph.ensure(jd - 4.1 * YEAR, jd + 1, ['p']), eph.ensure(jd - best.days, jd - best.days, ['p'])]).then(() => {
      if (!on) return
      const past = [4, 3, 2, 1].map((y) => skyLon(eph, body, jd - y * YEAR))
      setR({ body, jd, past, truth: skyLon(eph, body, jd), cycle: skyLon(eph, body, jd - best.days), years: best.days / YEAR, steady: mod360(past[3] + DRIFT[body]! * YEAR) })
      setLon(Math.round(mod360(past[3] + 60)))
    }, () => on && setBad(true))
    return () => { on = false }
  }, [n, game, curves])
  useScene(stage, () => {
    if (!r) return
    const at = (l: number, q = 1): [number, number, number] => [q * Math.cos(l / DEG), q * Math.sin(l / DEG), 0]
    stage.circle(1, PLAIN, { opacity: 0.7 })
    const disc = stage.add(new THREE.Mesh(new THREE.CircleGeometry(1, 90), new THREE.MeshBasicMaterial({ color: 0x1a2660, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })))
    disc.renderOrder = -1
    zodiac(stage, 1.16)
    stage.ball('earth', 0.07)
    stage.labels.push({ at: [0, 0, 0], text: 'Earth' })
    r.past.forEach((l, i) => {
      stage.ball(r.body, 0.022 + 0.004 * i, at(l))
      stage.labels.push({ at: at(l), text: `${4 - i} year${i === 3 ? '' : 's'} before`, dy: i % 2 ? 13 : -9, strong: true })
    })
    const arm = stage.line([0, 0, 0, 1, 0, 0], YOU, { width: 3 }), tip = stage.marker(at(lon), YOU, 20), tag = { at: at(lon, 1.0) as ArrayLike<number>, text: 'Your guess', strong: true, dy: 18 }
    stage.labels.push(tag)
    const move = (l: number) => { arm.rotation.z = l / DEG; stage.move(tip, at(l)); tag.at = at(l) }
    move(lon)
    hand.current = { move }
    if (!shown) {
      stage.onPlane = (p, phase) => {
        if (phase === 'down' && Math.hypot(p.x, p.y) > 1.35) return false
        const l = mod360(Math.atan2(p.y, p.x) * DEG)
        move(l); setLon(l)
        return true
      }
      return
    }
    for (const [l, c, t, dy] of [[r.cycle, PATTERN, 'The cycle', -14], [r.steady, PLAIN, 'Steady pace', 28]] as const) { stage.line([0, 0, 0, ...at(l)], c, { width: 2 }); stage.marker(at(l), c, 16, true); stage.labels.push({ at: at(l), text: t, strong: true, dy }) }
    stage.line([0, 0, 0, ...at(r.truth, 1.08)], TRUE, { width: 3.5 })
    stage.ball(r.body, 0.05, at(r.truth, 1.08))
    stage.labels.push({ at: at(r.truth, 1.08), text: `${BODIES[r.body].name} is here`, strong: true })
  }, [r, shown])
  const set = useCallback((l: number) => { setLon(l); hand.current?.move(l) }, [])
  const lock = () => { if (!r) return; setScore((s) => [...s, [off(lon, r.truth), off(r.cycle, r.truth), off(r.steady, r.truth)]]); setShown(true) }
  const total = [0, 1, 2].map((k) => score.reduce((s, x) => s + x[k], 0) / Math.max(1, score.length)), over = shown && n === ASK.length - 1
  if (bad) return <><p className="bad">That round couldn’t be downloaded.</p><button className="btn" onClick={() => setGame(game + 1)}>Try again</button></>
  if (!r) return <p className="quiet" role="status">Setting up the round…</p>
  const name = BODIES[r.body].name, me = off(lon, r.truth), cy = off(r.cycle, r.truth), st = off(r.steady, r.truth)
  return (
    <>
      <p className="quiet">Round {n + 1} of {ASK.length}. The four small globes show {name} on this same calendar date in each of the four years before.</p>
      <p className="big">Where will {name} be on {formatDate(r.jd)}?</p>
      {!shown ? (
        <>
          <Slider label="Drag around the circle, or use this" value={Math.round(lon)} min={0} max={359} text={`${Math.round(lon)}°`} onChange={set} />
          <button className="btn primary wide" onClick={lock}>Lock in my guess</button>
        </>
      ) : (
        <div className="card" role="status">
          <p className="big">{me <= Math.min(cy, st) ? 'You win this one' : st < cy ? 'Steady pace wins' : 'The cycle wins'}</p>
          <Key items={[[TRUE, 'True place'], [YOU, 'You'], [PATTERN, 'The cycle', true], [PLAIN, 'Steady pace', true]]} />
          <Facts rows={[['You', `${num(me, 1)}° off`], [`The cycle: ${num(r.years, 0)} years earlier`, `${num(cy, 1)}° off`], ['Steady pace', `${num(off(r.steady, r.truth), 1)}° off`]]} />
          {!over && <button className="btn primary" onClick={() => setN(n + 1)}>Next planet</button>}
        </div>
      )}
      {over && (
        <div className="card">
          <h3>Average over five rounds</h3>
          <Facts rows={[['You', `${num(total[0], 1)}°`], ['The cycle', `${num(total[1], 1)}°`], ['Steady pace', `${num(total[2], 1)}°`]]} />
          <button className="btn primary" onClick={() => { setScore([]); setN(0); setGame(game + 1) }}>Play again</button>
        </div>
      )}
      <p className="quiet small">The cycle copies where the planet was one full cycle earlier. Steady pace moves it along at its average speed from last year’s spot, which misses the loops. The truth is JPL’s model.</p>
    </>
  )
}
